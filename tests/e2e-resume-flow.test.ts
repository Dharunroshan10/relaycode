import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DaemonRunner } from '../src/daemon/runner.js';
import { writeCheckpoint } from '../src/storage/checkpoint-store.js';
import { getDefaultGlobalConfig } from '../src/storage/config.js';
import { RelayCodeDB } from '../src/storage/db.js';
import { getEventsPath } from '../src/storage/paths.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

describe('E2E Resume Flow (real git repo + mock agent CLI + webhook server)', () => {
  let relayHome: string;
  let repoDir: string;
  let mockBinDir: string;
  let webhookServer: http.Server;
  let webhookUrl: string;
  let receivedWebhooks: Array<{ event: string; title: string; job?: { id: string; branchName?: string } }>;
  const origHome = process.env.RELAYCODE_HOME;

  beforeEach(async () => {
    relayHome = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-e2e-home-'));
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-e2e-repo-'));
    mockBinDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-e2e-bin-'));
    process.env.RELAYCODE_HOME = relayHome;
    receivedWebhooks = [];

    // Local webhook collector
    webhookServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => {
        try {
          receivedWebhooks.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          // ignore
        }
        res.writeHead(200);
        res.end('ok');
      });
    });
    await new Promise<void>((resolve) => {
      webhookServer.listen(0, '127.0.0.1', () => {
        const addr = webhookServer.address();
        webhookUrl = `http://127.0.0.1:${addr && typeof addr === 'object' ? addr.port : 0}/hook`;
        resolve();
      });
    });

    // Real git repo with initial commit
    git(repoDir, 'init', '-b', 'main');
    git(repoDir, 'config', 'user.name', 'Test User');
    git(repoDir, 'config', 'user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'feature.txt'), 'step-0\n', 'utf8');
    git(repoDir, 'add', 'feature.txt');
    git(repoDir, 'commit', '-m', 'init');

    // Uncommitted tracked modification + untracked file captured at rate-limit time
    fs.writeFileSync(path.join(repoDir, 'feature.txt'), 'step-1\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'notes.txt'), 'untracked-wip\n', 'utf8');

    // Save checkpoint with a real verification_command
    writeCheckpoint({
      repoPath: repoDir,
      goal: 'Complete feature.txt to step-2',
      completed_steps: ['Updated feature.txt to step-1'],
      remaining_steps: ['Append step-2 to feature.txt'],
      key_files: ['feature.txt', 'notes.txt'],
      verification_command:
        'node -e "const fs=require(\'fs\'); const c=fs.readFileSync(\'feature.txt\',\'utf8\'); const n=fs.readFileSync(\'notes.txt\',\'utf8\'); if(!c.includes(\'step-1\')||!c.includes(\'step-2\')||!n.includes(\'untracked-wip\')) process.exit(1);"',
      agent: 'claude-code',
      active_branch: 'main',
    });

    // Mock agent CLI executable (Node script wrapped via .cmd on Windows or chmod +x on POSIX)
    const mockScript = path.join(mockBinDir, 'mock-claude.mjs');
    fs.writeFileSync(
      mockScript,
      `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ckpt = JSON.parse(fs.readFileSync(path.join(process.cwd(), '.relaycode', 'checkpoint.json'), 'utf8'));
console.log(JSON.stringify({ type: 'system', subtype: 'init', session_id: 'mock-sess' }));
console.log(JSON.stringify({ type: 'assistant', message: 'Reading checkpoint: ' + ckpt.goal }));
const current = fs.readFileSync(path.join(process.cwd(), 'feature.txt'), 'utf8');
fs.writeFileSync(path.join(process.cwd(), 'feature.txt'), current + 'step-2\\n', 'utf8');
console.log(JSON.stringify({ type: 'result', result: 'Completed step-2', is_error: false }));
`,
      'utf8',
    );
    fs.chmodSync(mockScript, 0o755);

    if (process.platform === 'win32') {
      const cmdShim = path.join(mockBinDir, 'mock-claude.cmd');
      fs.writeFileSync(cmdShim, `@echo off\r\n"${process.execPath}" "${mockScript}" %*\r\n`, 'utf8');
    }
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => webhookServer.close(() => resolve()));
    if (origHome === undefined) delete process.env.RELAYCODE_HOME;
    else process.env.RELAYCODE_HOME = origHome;
    fs.rmSync(relayHome, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(mockBinDir, { recursive: true, force: true });
  });

  function getMockAgentBinary(): string {
    return process.platform === 'win32'
      ? path.join(mockBinDir, 'mock-claude.cmd')
      : path.join(mockBinDir, 'mock-claude.mjs');
  }

  it('completes full flow: event -> snapshot -> wait -> worktree resume -> verify pass -> commit -> webhook', async () => {
    const config = getDefaultGlobalConfig();
    config.safetyBufferSeconds = 0;
    config.notifications = {
      desktop: false,
      webhook: { enabled: true, url: webhookUrl, headers: {} },
    };

    const db = await RelayCodeDB.open();
    const runner = new DaemonRunner({
      db,
      config,
      skipPidFile: true,
      skipIpcServer: true,
      agentBinaryOverrides: { 'claude-code': getMockAgentBinary() },
    });

    try {
      // Simulate rate-limit hook event whose reset time is already due (1 second ago)
      const pastIso = new Date(Date.now() - 1_000).toISOString();
      fs.mkdirSync(path.dirname(getEventsPath()), { recursive: true });
      fs.writeFileSync(
        getEventsPath(),
        JSON.stringify({
          id: 'evt_e2e_1',
          agent: 'claude-code',
          eventType: 'StopFailure',
          cwd: repoDir,
          sessionId: 'sess-e2e',
          errorType: 'rate_limit',
          errorMessage: `rate_limit exceeded. Resets at ${pastIso}`,
          timestamp: new Date().toISOString(),
          isRateLimit: true,
        }) + '\n',
        'utf8',
      );

      // Single daemon tick: tails event -> snapshots -> schedules -> sees due -> executes in worktree
      await runner.tick();

      const jobs = db.listJobs({ repoPath: repoDir });
      expect(jobs).toHaveLength(1);
      const job = jobs[0]!;
      expect(job.last_error).toBeNull();
      expect(job.status).toBe('completed');
      expect(job.branch_name).toBe(`relaycode/${job.id}`);
      expect(job.diff_summary).toContain('feature.txt');

      // Main branch working tree & commit must NOT have step-2
      expect(fs.readFileSync(path.join(repoDir, 'feature.txt'), 'utf8')).toBe('step-1\n');
      expect(git(repoDir, 'show', `${job.branch_name}:feature.txt`)).toContain('step-2');
      expect(git(repoDir, 'show', `${job.branch_name}:notes.txt`)).toContain('untracked-wip');

      const events = receivedWebhooks.map((w) => w.event);
      expect(events).toContain('rate_limit_detected');
      expect(events).toContain('job_started');
      expect(events).toContain('job_completed');
    } finally {
      db.close();
    }
  });

  it('aborts auto-resume on manual edits, notifies user, and allows resume-now --force', async () => {
    const config = getDefaultGlobalConfig();
    config.safetyBufferSeconds = 0;
    config.notifications = {
      desktop: false,
      webhook: { enabled: true, url: webhookUrl, headers: {} },
    };

    const db = await RelayCodeDB.open();
    const runner = new DaemonRunner({
      db,
      config,
      skipPidFile: true,
      skipIpcServer: true,
      agentBinaryOverrides: { 'claude-code': getMockAgentBinary() },
    });

    try {
      const futureIso = new Date(Date.now() + 60_000).toISOString();
      const job = await runner.handleRateLimitEvent({
        id: 'evt_e2e_guard',
        agent: 'claude-code',
        eventType: 'StopFailure',
        cwd: repoDir,
        errorMessage: `rate_limit exceeded. Resets at ${futureIso}`,
        timestamp: new Date().toISOString(),
        isRateLimit: true,
      });
      expect(job).not.toBeNull();

      // Developer manually edits a file during the wait window
      fs.writeFileSync(path.join(repoDir, 'notes.txt'), 'untracked-wip\ndeveloper-manual-edit\n', 'utf8');

      // Make job due and tick -> MUST abort cleanly and name the modified file
      db.updateJob(job!.id, { resume_at_utc: new Date(Date.now() - 1_000).toISOString() });
      await runner.processDueJobs();

      const aborted = db.getJob(job!.id);
      expect(aborted?.status).toBe('aborted_manual_edit');
      expect(aborted?.last_error).toContain('notes.txt');
      expect(receivedWebhooks.some((w) => w.event === 'job_aborted_manual_edit')).toBe(true);

      // Force resume re-snapshots current working tree (preserving manual edit) into isolated worktree
      const forced = await runner.executeJob(job!.id, { force: true });
      expect(forced?.status).toBe('completed');
      expect(git(repoDir, 'show', `${forced!.branch_name}:notes.txt`)).toContain('developer-manual-edit');
    } finally {
      db.close();
    }
  });

  it('wakes a waiting job early and resumes cleanly when the user switches accounts in IDE/CLI', async () => {
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-acct-switch-'));
    const claudeJsonPath = path.join(fakeHome, '.claude.json');
    fs.writeFileSync(
      claudeJsonPath,
      JSON.stringify({ oauthAccount: { emailAddress: 'accountA@example.com', accountUuid: 'acc-a' } }),
      'utf8',
    );

    const config = getDefaultGlobalConfig();
    config.safetyBufferSeconds = 0;
    config.resumeOnAccountSwitch = true;
    config.notifications = {
      desktop: false,
      webhook: { enabled: true, url: webhookUrl, headers: {} },
    };

    const db = await RelayCodeDB.open();
    const runner = new DaemonRunner({
      db,
      config,
      skipPidFile: true,
      skipIpcServer: true,
      homeDir: fakeHome,
      skipAccountCliSubprocess: true,
      agentBinaryOverrides: { 'claude-code': getMockAgentBinary() },
    });

    try {
      // Record initial Account A fingerprint on first check
      await runner.checkAccountSwitches();

      // Hit a 4-hour rate limit under Account A
      const fourHoursLater = new Date(Date.now() + 4 * 3600_000).toISOString();
      const job = await runner.handleRateLimitEvent({
        id: 'evt_acct_switch',
        agent: 'claude-code',
        eventType: 'StopFailure',
        cwd: repoDir,
        sessionId: 'account-a-session-id',
        errorMessage: `5-hour limit reached. Resets at ${fourHoursLater}`,
        timestamp: new Date().toISOString(),
        isRateLimit: true,
      });
      expect(job?.status).toBe('waiting');

      // User logs into Account B in their IDE/CLI!
      fs.writeFileSync(
        claudeJsonPath,
        JSON.stringify({ oauthAccount: { emailAddress: 'accountB@example.com', accountUuid: 'acc-b' } }),
        'utf8',
      );

      // Next daemon tick detects Account A -> Account B switch, wakes job early, and resumes in worktree!
      await runner.tick();

      const completed = db.getJob(job!.id);
      expect(completed?.status).toBe('completed');
      expect(completed?.reset_source).toContain('account_switch_');
      expect(receivedWebhooks.some((w) => w.event === 'account_switched')).toBe(true);
      expect(receivedWebhooks.some((w) => w.event === 'job_completed')).toBe(true);
    } finally {
      db.close();
      fs.rmSync(fakeHome, { recursive: true, force: true });
    }
  });
});
