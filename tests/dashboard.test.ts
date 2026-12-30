import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeCheckpoint } from '../src/storage/checkpoint-store.js';
import { getDefaultGlobalConfig, loadRawGlobalConfig, saveGlobalConfig } from '../src/storage/config.js';
import { RelayCodeDB } from '../src/storage/db.js';
import { getGlobalConfigPath } from '../src/storage/paths.js';
import { startDashboardServer } from '../src/ui/server.js';

describe('Dashboard Control Center HTTP server', () => {
  let relayHome: string;
  let fakeHome: string;
  let repoDir: string;
  const origHome = process.env.RELAYCODE_HOME;

  beforeEach(() => {
    relayHome = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-ui-home-'));
    fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-ui-userhome-'));
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-ui-repo-'));
    process.env.RELAYCODE_HOME = relayHome;

    // Seed fake home account metadata so account detection is verified without touching real ~
    fs.mkdirSync(path.join(fakeHome, '.gemini'), { recursive: true });
    fs.writeFileSync(
      path.join(fakeHome, '.gemini', 'google_accounts.json'),
      JSON.stringify({ active: 'alice@example.com' }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(fakeHome, '.claude.json'),
      JSON.stringify({
        numStartups: 5,
        oauthAccount: { emailAddress: 'alice@anthropic.example', accountUuid: 'uuid-1' },
      }),
      'utf8',
    );
  });

  afterEach(() => {
    if (origHome === undefined) delete process.env.RELAYCODE_HOME;
    else process.env.RELAYCODE_HOME = origHome;
    fs.rmSync(relayHome, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  it('serves dashboard directly with security headers, manages connections, preserves secrets, logs deliveries, and runs self-test', async () => {
    const cfg = getDefaultGlobalConfig();
    cfg.notifications.telegram = {
      enabled: true,
      botToken: '123456789:SECRET_TELEGRAM_TOKEN_XYZ',
      chatId: '42',
    };
    saveGlobalConfig(cfg, getGlobalConfigPath());

    writeCheckpoint({
      repoPath: repoDir,
      goal: 'Build Apple-crafted pure black dashboard UI',
      completed_steps: ['Removed login gate'],
      remaining_steps: ['Verify tests'],
      verification_command: 'npm test',
      agent: 'claude-code',
    });

    const desktopSender = vi.fn(async () => {});
    const mockFetch = vi.fn(async () => ({ ok: true, status: 200, statusText: 'OK' }));

    const db = await RelayCodeDB.open();
    const dash = await startDashboardServer({
      port: 0,
      entryScriptPath: path.resolve('dist/index.js'),
      repoDir,
      homeDir: fakeHome,
      db,
      skipAccountCliSubprocess: true,
      skipServiceQuery: true,
      desktopSender,
      fetchImpl: mockFetch,
    });

    try {
      db.createJob({
        id: 'job_ui_1',
        repo_path: repoDir,
        agent: 'claude-code',
        status: 'waiting',
        resume_at_utc: new Date(Date.now() + 300_000).toISOString(),
        last_error: 'HTTP 429 bot123456789:SECRET_TELEGRAM_TOKEN_XYZ',
      });

      // 1. HTML page served directly (no login redirect) with security headers
      const htmlRes = await fetch(`${dash.url}/`);
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(htmlRes.headers.get('x-frame-options')).toBe('DENY');
      expect(htmlRes.headers.get('referrer-policy')).toBe('no-referrer');
      const htmlText = await htmlRes.text();
      expect(htmlText).toContain('RelayCode Control Center');
      expect(htmlText).toContain('prefers-reduced-motion: reduce');

      // 1b. Cross-origin request from external host is blocked with 403
      const evilRes = await fetch(`${dash.url}/api/overview`, {
        headers: { Origin: 'https://evil.example' },
      });
      expect(evilRes.status).toBe(403);

      // 2. Overview JSON includes connections, account info, and redacted secrets
      const ovRes = await fetch(`${dash.url}/api/overview`);
      expect(ovRes.status).toBe(200);
      const ov = (await ovRes.json()) as {
        counts: { waiting: number; connectedGlobal: number };
        connections: Array<{
          agent: string;
          account: { loggedIn: boolean; accountLabel: string; accountFingerprint: string };
          global: { status: string };
        }>;
        notifications: { telegram: { botToken: string } };
        jobs: Array<{ id: string; last_error: string }>;
      };
      expect(ov.counts.waiting).toBe(1);
      expect(ov.counts.connectedGlobal).toBe(0);
      expect(ov.notifications.telegram.botToken).not.toContain('SECRET_TELEGRAM_TOKEN_XYZ');
      expect(ov.jobs[0]?.last_error).not.toContain('SECRET_TELEGRAM_TOKEN_XYZ');

      const agyConn = ov.connections.find((c) => c.agent === 'antigravity')!;
      expect(agyConn.account.loggedIn).toBe(true);
      expect(agyConn.account.accountLabel).toContain('alice@example.com');
      expect(agyConn.account.accountFingerprint).toHaveLength(8);

      // 3. One-click Connect Global & Disconnect Global in sandboxed fakeHome
      const connRes = await fetch(`${dash.url}/api/connections/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agents: ['antigravity', 'claude-code', 'codex'], scope: 'global' }),
      });
      expect(connRes.status).toBe(200);
      const connData = (await connRes.json()) as {
        connections: Array<{ agent: string; global: { status: string } }>;
      };
      expect(connData.connections.every((c) => c.global.status === 'connected')).toBe(true);

      const claudeUserJson = JSON.parse(
        fs.readFileSync(path.join(fakeHome, '.claude.json'), 'utf8'),
      ) as { numStartups: number; mcpServers: Record<string, unknown> };
      expect(claudeUserJson.numStartups).toBe(5);
      expect(claudeUserJson.mcpServers.relaycode).toBeTruthy();

      const discRes = await fetch(`${dash.url}/api/connections/disconnect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agents: ['codex'], scope: 'global' }),
      });
      expect(discRes.status).toBe(200);
      const discData = (await discRes.json()) as {
        connections: Array<{ agent: string; global: { status: string } }>;
      };
      expect(discData.connections.find((c) => c.agent === 'codex')?.global.status).toBe('disconnected');
      expect(discData.connections.find((c) => c.agent === 'claude-code')?.global.status).toBe('connected');

      // 4. Settings PUT preserves existing botToken when __KEEP__ is sent
      const putRes = await fetch(`${dash.url}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resumeOnAccountSwitch: true,
          notifications: {
            desktop: true,
            telegram: { enabled: true, botToken: '__KEEP__', chatId: '99999' },
          },
        }),
      });
      expect(putRes.status).toBe(200);
      const savedRaw = loadRawGlobalConfig();
      expect(savedRaw.notifications.telegram?.botToken).toBe('123456789:SECRET_TELEGRAM_TOKEN_XYZ');
      expect(savedRaw.notifications.telegram?.chatId).toBe('99999');

      // 5. Channel-specific notification test records delivery history in SQLite
      const testNotifRes = await fetch(`${dash.url}/api/notifications/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'telegram' }),
      });
      expect(testNotifRes.status).toBe(200);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      const nLogs = db.listNotificationLogs();
      expect(nLogs.some((l) => l.channel === 'telegram' && l.ok)).toBe(true);

      // 5b. Save SMS & WhatsApp settings and test both channels
      const putPhoneRes = await fetch(`${dash.url}/api/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notifications: {
            sms: {
              enabled: true,
              provider: 'twilio',
              accountSid: 'AC999',
              authToken: 'SMS_SECRET_TOKEN',
              fromNumber: '+14155550100',
              toNumber: '+919876543210',
            },
            whatsapp: {
              enabled: true,
              provider: 'twilio',
              toNumber: '+919876543210',
              fromNumber: '+14155238886',
              authToken: '__KEEP__',
            },
          },
        }),
      });
      expect(putPhoneRes.status).toBe(200);
      const putPhoneBody = (await putPhoneRes.json()) as {
        config: { notifications: { sms: { authToken: string }; whatsapp: { authToken: string } } };
      };
      expect(putPhoneBody.config.notifications.sms.authToken).not.toContain('SMS_SECRET_TOKEN');
      expect(putPhoneBody.config.notifications.whatsapp.authToken).not.toContain('SMS_SECRET_TOKEN');

      const smsTestRes = await fetch(`${dash.url}/api/notifications/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'sms' }),
      });
      expect(smsTestRes.status).toBe(200);
      const waTestRes = await fetch(`${dash.url}/api/notifications/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'whatsapp' }),
      });
      expect(waTestRes.status).toBe(200);
      expect(db.listNotificationLogs().some((l) => l.channel === 'sms' && l.ok)).toBe(true);
      expect(db.listNotificationLogs().some((l) => l.channel === 'whatsapp' && l.ok)).toBe(true);

      // 6. Pause & Cancel actions
      const pauseRes = await fetch(`${dash.url}/api/jobs/job_ui_1/pause`, { method: 'POST' });
      expect(pauseRes.status).toBe(200);
      expect(db.getJob('job_ui_1')?.status).toBe('paused_user');

      const cancelRes = await fetch(`${dash.url}/api/jobs/job_ui_1/cancel`, { method: 'POST' });
      expect(cancelRes.status).toBe(200);
      expect(db.getJob('job_ui_1')?.status).toBe('cancelled');

      // 7. End-to-end Self-Test endpoint executes real git worktree pipeline
      const selfTestRes = await fetch(`${dash.url}/api/diagnostics/self-test`, { method: 'POST' });
      expect(selfTestRes.status).toBe(200);
      const selfTestData = (await selfTestRes.json()) as { ok: boolean; job: { status: string; diff_summary: string } };
      expect(selfTestData.ok).toBe(true);
      expect(selfTestData.job.status).toBe('completed');
      expect(selfTestData.job.diff_summary).toContain('app.js');
    } finally {
      await dash.close();
      db.close();
    }
  });

  it('discovers multiple active projects across Antigravity and Codex with folder path and runner state', async () => {
    const secondProjectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-ui-proj2-'));
    const codexProjectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-ui-codex-'));

    try {
      const agyDir = path.join(fakeHome, '.gemini', 'antigravity');
      fs.mkdirSync(agyDir, { recursive: true });
      const { DatabaseSync } = await import('node:sqlite');
      const convDb = new DatabaseSync(path.join(agyDir, 'conversation_summaries.db'));
      convDb.exec(`
        CREATE TABLE conversation_summaries (
          conversation_id TEXT PRIMARY KEY,
          workspace_uris TEXT NOT NULL,
          status TEXT NOT NULL,
          not_fully_idle INTEGER NOT NULL,
          last_modified_time TEXT NOT NULL,
          preview TEXT NOT NULL
        );
      `);
      const nowIso = new Date().toISOString();
      const { pathToFileURL } = await import('node:url');
      convDb
        .prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)')
        .run('conv-1', JSON.stringify([pathToFileURL(repoDir).href]), 'CASCADE_RUN_STATUS_RUNNING', 1, nowIso, 'Build RelayCode');
      convDb
        .prepare('INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?)')
        .run('conv-2', JSON.stringify([pathToFileURL(secondProjectDir).href]), 'CASCADE_RUN_STATUS_IDLE', 0, nowIso, 'Second App');
      convDb.close();

      const codexDir = path.join(fakeHome, '.codex');
      fs.mkdirSync(codexDir, { recursive: true });
      fs.writeFileSync(
        path.join(codexDir, '.codex-global-state.json'),
        JSON.stringify({
          'local-projects': {
            p1: { id: 'p1', name: 'codex-app', rootPaths: [codexProjectDir], updatedAt: Date.now() },
          },
          'electron-owner-value:selected-project:signed-out': { type: 'local', projectId: 'p1' },
        }),
        'utf8',
      );

      const db = await RelayCodeDB.open();
      const dash = await startDashboardServer({
        port: 0,
        entryScriptPath: path.resolve('dist/index.js'),
        repoDir,
        homeDir: fakeHome,
        db,
        skipAccountCliSubprocess: true,
        skipServiceQuery: true,
      });

      try {
        const res = await fetch(`${dash.url}/api/projects`);
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          projects: Array<{
            path: string;
            runners: Array<{ agent: string; appLabel: string; state: string; taskPreview?: string }>;
          }>;
        };
        const p1 = body.projects.find((p) => p.path.toLowerCase() === repoDir.toLowerCase());
        const p2 = body.projects.find((p) => p.path.toLowerCase() === secondProjectDir.toLowerCase());
        const p3 = body.projects.find((p) => p.path.toLowerCase() === codexProjectDir.toLowerCase());

        expect(p1?.runners[0]?.appLabel).toBe('Antigravity');
        expect(p1?.runners[0]?.state).toBe('running');
        expect(p2?.runners[0]?.appLabel).toBe('Antigravity');
        expect(p2?.runners[0]?.taskPreview).toBe('Second App');
        expect(p3?.runners[0]?.appLabel).toBe('Codex');
        expect(p3?.runners[0]?.state).toBe('active');
      } finally {
        await dash.close();
        db.close();
      }
    } finally {
      fs.rmSync(secondProjectDir, { recursive: true, force: true });
      fs.rmSync(codexProjectDir, { recursive: true, force: true });
    }
  });
});
