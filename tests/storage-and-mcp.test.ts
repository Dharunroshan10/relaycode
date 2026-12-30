import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getDefaultGlobalConfig,
  loadGlobalConfig,
  redactConfigSecrets,
  redactTextSecrets,
  resolveEnvVars,
  saveGlobalConfig,
} from '../src/storage/config.js';
import { RelayCodeDB } from '../src/storage/db.js';
import {
  handleGetCheckpoint,
  handleGetStatus,
  handleMarkComplete,
  handleSaveCheckpoint,
} from '../src/mcp/server.js';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('Storage, Config, SQLite & MCP Handlers', () => {
  let relayHome: string;
  let repoDir: string;
  const origRelayHome = process.env.RELAYCODE_HOME;

  beforeEach(() => {
    relayHome = makeTempDir('relaycode-home-');
    repoDir = makeTempDir('relaycode-repo-');
    process.env.RELAYCODE_HOME = relayHome;
  });

  afterEach(() => {
    if (origRelayHome === undefined) {
      delete process.env.RELAYCODE_HOME;
    } else {
      process.env.RELAYCODE_HOME = origRelayHome;
    }
    fs.rmSync(relayHome, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  it('resolves ${ENV_VAR} placeholders and redacts secrets', () => {
    const raw = getDefaultGlobalConfig();
    raw.notifications.telegram = {
      enabled: true,
      botToken: '${TEST_TG_TOKEN}',
      chatId: '123456',
    };
    raw.notifications.webhook = {
      enabled: true,
      url: 'https://example.com/hooks/secret-endpoint',
      headers: { Authorization: 'Bearer super-secret-token-value' },
    };

    const configPath = path.join(relayHome, 'config.json');
    saveGlobalConfig(raw, configPath);

    const loaded = loadGlobalConfig(configPath, { TEST_TG_TOKEN: '999999:ABCDEFGHIJKLMNOPQRSTUVWXYZ' });
    expect(loaded.notifications.telegram?.botToken).toBe('999999:ABCDEFGHIJKLMNOPQRSTUVWXYZ');

    const redacted = redactConfigSecrets(loaded);
    expect(redacted.notifications.telegram?.botToken).not.toContain('ABCDEF');
    expect(redacted.notifications.webhook?.headers.Authorization).not.toContain('super-secret');

    const scrubbed = redactTextSecrets(
      'Failed POST bot999999:ABCDEFGHIJKLMNOPQRSTUVWXYZ with Bearer super-secret-token-value',
      loaded,
    );
    expect(scrubbed).not.toContain('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
    expect(scrubbed).not.toContain('super-secret-token-value');

    expect(resolveEnvVars('prefix-${MISSING_VAR}-suffix', {})).toBe('prefix-${MISSING_VAR}-suffix');
  });

  it('persists jobs, runs, audit logs, and daemon state in SQLite via node:sqlite', async () => {
    const db = await RelayCodeDB.open(path.join(relayHome, 'relaycode.sqlite'));
    try {
      const past = new Date(Date.now() - 5_000).toISOString();
      const future = new Date(Date.now() + 60_000).toISOString();

      db.createJob({
        id: 'job_due',
        repo_path: repoDir,
        agent: 'claude-code',
        status: 'waiting',
        resume_at_utc: past,
        reset_source: 'iso',
      });
      db.createJob({
        id: 'job_later',
        repo_path: repoDir,
        agent: 'codex',
        status: 'waiting',
        resume_at_utc: future,
        reset_source: 'relative',
      });

      const due = db.findDueJobs(Date.now());
      expect(due.map((j) => j.id)).toEqual(['job_due']);

      expect(db.findActiveJobForRepo(repoDir)?.id).toBeTruthy();

      const updated = db.updateJob('job_due', { status: 'running', requeue_count: 1 });
      expect(updated?.status).toBe('running');
      expect(updated?.requeue_count).toBe(1);

      db.createRun({ id: 'run_1', job_id: 'job_due', attempt: 1, status: 'running' });
      db.updateRun('run_1', { status: 'completed', exit_code: 0, turns: 4 });
      expect(db.listRuns('job_due')).toHaveLength(1);
      expect(db.listRuns('job_due')[0]?.turns).toBe(4);

      db.appendAuditLog({
        job_id: 'job_due',
        level: 'info',
        event: 'started',
        message: 'Job started',
        metadata: { attempt: 1 },
      });
      expect(db.listAuditLogs({ jobId: 'job_due' })[0]?.event).toBe('started');

      db.setState('events_offset', '42');
      expect(db.getState('events_offset')).toBe('42');
      db.setState('events_offset', '128');
      expect(db.getState('events_offset')).toBe('128');
    } finally {
      db.close();
    }
  });

  it('saves, reads, marks complete, and reports status via MCP tool handlers', async () => {
    const empty = await handleGetCheckpoint(repoDir);
    expect(empty.found).toBe(false);

    const saved = await handleSaveCheckpoint({
      repo_path: repoDir,
      goal: 'Add rate-limit retry logic',
      completed_steps: ['Created parser'],
      remaining_steps: ['Wire daemon', 'Run tests'],
      key_files: ['src/daemon/runner.ts'],
      verification_command: 'npm test',
      agent: 'claude-code',
      notes: 'Keep hook fast',
    });
    expect(saved.checkpoint.status).toBe('active');
    expect(fs.existsSync(saved.checkpointPath)).toBe(true);

    const fetched = await handleGetCheckpoint(repoDir);
    expect(fetched.found).toBe(true);
    expect(fetched.checkpoint?.goal).toBe('Add rate-limit retry logic');

    const status = await handleGetStatus(repoDir);
    expect(status.daemon.running).toBe(false);
    expect(status.checkpoint?.id).toBe(saved.checkpoint.id);

    const completed = await handleMarkComplete({
      repo_path: repoDir,
      summary: 'All tests passed',
    });
    expect(completed.updated).toBe(true);
    expect(completed.checkpoint?.status).toBe('completed');
    expect(completed.checkpoint?.remaining_steps).toEqual([]);
    expect(completed.checkpoint?.completed_steps).toContain('Wire daemon');
    expect(completed.checkpoint?.notes).toContain('All tests passed');
  });
});
