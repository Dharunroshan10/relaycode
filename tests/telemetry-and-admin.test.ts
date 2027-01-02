import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getDefaultGlobalConfig,
  loadRawGlobalConfig,
  saveGlobalConfig,
} from '../src/storage/config.js';
import { RelayCodeDB } from '../src/storage/db.js';
import { getGlobalConfigPath } from '../src/storage/paths.js';
import {
  deriveStableInstallId,
  getOrCreateInstallId,
  sendTelemetryPing,
} from '../src/storage/telemetry.js';
import { startDashboardServer } from '../src/ui/server.js';

interface MockReq {
  method: string;
  headers: Record<string, string>;
  body?: unknown;
}

interface MockRes {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  setHeader: (k: string, v: string) => void;
  status: (code: number) => MockRes;
  json: (payload: unknown) => MockRes;
}

function createMockRes(): MockRes {
  const res: MockRes = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(k: string, v: string) {
      res.headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function createInMemoryRedisAndResendFetch() {
  const kv = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const lists = new Map<string, string[]>();
  const resendCalls: Array<{ url: string; body: unknown }> = [];

  const execCmd = (cmd: unknown[]) => {
    const op = String(cmd[0]).toUpperCase();
    const key = String(cmd[1] ?? '');
    if (op === 'GET') return kv.get(key) ?? null;
    if (op === 'SET') {
      kv.set(key, String(cmd[2] ?? ''));
      return 'OK';
    }
    if (op === 'SADD') {
      let s = sets.get(key);
      if (!s) {
        s = new Set();
        sets.set(key, s);
      }
      const member = String(cmd[2] ?? '');
      const added = s.has(member) ? 0 : 1;
      s.add(member);
      return added;
    }
    if (op === 'SMEMBERS') {
      return Array.from(sets.get(key) ?? []);
    }
    if (op === 'EXPIRE') return 1;
    if (op === 'LPUSH') {
      let l = lists.get(key);
      if (!l) {
        l = [];
        lists.set(key, l);
      }
      l.unshift(String(cmd[2] ?? ''));
      return l.length;
    }
    if (op === 'LTRIM') {
      const l = lists.get(key) ?? [];
      const start = Number(cmd[2] ?? 0);
      const stop = Number(cmd[3] ?? l.length - 1);
      lists.set(key, l.slice(start, stop + 1));
      return 'OK';
    }
    if (op === 'LRANGE') {
      const l = lists.get(key) ?? [];
      const start = Number(cmd[2] ?? 0);
      const stop = Number(cmd[3] ?? l.length - 1);
      return l.slice(start, stop + 1);
    }
    throw new Error(`Unsupported mock Redis command: ${op}`);
  };

  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const parsedBody = bodyText ? (JSON.parse(bodyText) as unknown) : undefined;

    if (url.endsWith('/pipeline')) {
      const cmds = parsedBody as unknown[][];
      const results = cmds.map((c) => ({ result: execCmd(c) }));
      return new Response(JSON.stringify(results), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.startsWith('https://api.resend.com/')) {
      resendCalls.push({ url, body: parsedBody });
      return new Response(JSON.stringify({ id: 'email_mock_1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'unexpected url' }), { status: 404 });
  });

  return { fetchMock, resendCalls, kv, sets, lists };
}

type ApiHandler = (req: MockReq, res: MockRes) => Promise<unknown>;

async function loadApiHandler(relPath: string): Promise<ApiHandler> {
  const mod = (await import(relPath)) as { default: ApiHandler };
  return mod.default;
}

describe('Telemetry, Admin API, and Control Center Feedback', () => {
  let relayHome: string;
  let fakeHome: string;
  let repoDir: string;
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'RELAYCODE_HOME',
    'RELAYCODE_NO_TELEMETRY',
    'UPSTASH_REDIS_REST_URL',
    'UPSTASH_REDIS_REST_TOKEN',
    'ADMIN_PASSWORD',
    'ADMIN_SESSION_SECRET',
    'RESEND_API_KEY',
    'RESEND_FROM',
    'CONTACT_EMAIL',
  ];

  beforeEach(() => {
    relayHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-tel-home-'));
    fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-tel-user-'));
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-tel-repo-'));
    for (const k of envKeys) savedEnv[k] = process.env[k];
    process.env.RELAYCODE_HOME = relayHome;
    delete process.env.RELAYCODE_NO_TELEMETRY;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM;
    delete process.env.CONTACT_EMAIL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const k of envKeys) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    fs.rmSync(relayHome, { recursive: true, force: true });
    fs.rmSync(fakeHome, { recursive: true, force: true });
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  it('derives a deterministic installId per machine and respects telemetry opt-out & throttling', async () => {
    const id1 = deriveStableInstallId({
      platform: 'win32',
      arch: 'x64',
      hostname: 'DEV-PC',
      username: 'Alice',
    });
    const id2 = deriveStableInstallId({
      platform: 'win32',
      arch: 'x64',
      hostname: 'dev-pc',
      username: 'alice',
    });
    const idOther = deriveStableInstallId({
      platform: 'win32',
      arch: 'x64',
      hostname: 'OTHER-PC',
      username: 'alice',
    });
    expect(id1).toBe(id2);
    expect(id1).not.toBe(idOther);
    expect(id1).toMatch(/^[a-f0-9]{24}$/);

    const persisted1 = getOrCreateInstallId();
    const persisted2 = getOrCreateInstallId();
    expect(persisted1).toBe(persisted2);

    const mockFetch = vi.fn(async () => ({ ok: true, status: 200 }));
    // Sends first ping, ignores email when emailOptIn is false
    const sentFirst = await sendTelemetryPing({
      agents: ['antigravity'],
      email: 'should-not-send@example.com',
      emailOptIn: false,
      fetchImpl: mockFetch,
      apiBase: 'https://relaycode.test',
    });
    expect(sentFirst).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(String((mockFetch.mock.calls[0] as unknown as [string, RequestInit])[1].body)) as {
      installId: string;
      email: string;
      emailOptIn: boolean;
    };
    expect(sentBody.installId).toBe(persisted1);
    expect(sentBody.email).toBe('');
    expect(sentBody.emailOptIn).toBe(false);

    // Throttled within 6h unless forced
    const sentThrottled = await sendTelemetryPing({
      agents: ['antigravity'],
      fetchImpl: mockFetch,
      apiBase: 'https://relaycode.test',
    });
    expect(sentThrottled).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    // Opting out disables background telemetry pings
    const cfg = getDefaultGlobalConfig();
    cfg.telemetry.enabled = false;
    saveGlobalConfig(cfg, getGlobalConfigPath());
    const sentDisabled = await sendTelemetryPing({
      agents: ['claude-code'],
      force: true,
      fetchImpl: mockFetch,
      apiBase: 'https://relaycode.test',
    });
    expect(sentDisabled).toBe(false);
  });

  it('returns 503 cleanly when env vars are missing, then deduplicates users, guards /admin, persists feedback, and sends single + broadcast email', async () => {
    const telemetryHandler = await loadApiHandler('../api/telemetry.js');
    const authHandler = await loadApiHandler('../api/admin/auth.js');
    const statsHandler = await loadApiHandler('../api/admin/stats.js');
    const sendEmailHandler = await loadApiHandler('../api/admin/send-email.js');
    const contactHandler = await loadApiHandler('../api/contact.js');

    // Missing env vars return 503
    const tel503 = createMockRes();
    await telemetryHandler({ method: 'POST', headers: {}, body: { installId: 'a'.repeat(24) } }, tel503);
    expect(tel503.statusCode).toBe(503);

    const authMissing = createMockRes();
    await authHandler({ method: 'GET', headers: {} }, authMissing);
    expect(authMissing.body).toMatchObject({
      ok: true,
      adminConfigured: false,
      redisConfigured: false,
      emailConfigured: false,
      authenticated: false,
    });

    // Configure env vars and stub fetch with in-memory Redis + Resend
    process.env.UPSTASH_REDIS_REST_URL = 'https://redis.mock.local';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok_mock';
    process.env.ADMIN_PASSWORD = 'super-secret-password';
    process.env.RESEND_API_KEY = 're_mock_123';
    process.env.CONTACT_EMAIL = 'owner@example.com';

    const { fetchMock, resendCalls } = createInMemoryRedisAndResendFetch();
    vi.stubGlobal('fetch', fetchMock);

    // Same installId launches twice -> MUST count as 1 unique user with launchCount === 2 and merged agents
    const u1 = '1'.repeat(24);
    const u2 = '2'.repeat(24);
    const u3 = '3'.repeat(24);

    const r1 = createMockRes();
    await telemetryHandler(
      {
        method: 'POST',
        headers: { 'x-vercel-ip-country': 'IN' },
        body: {
          installId: u1,
          version: '0.1.0',
          os: 'win32',
          arch: 'x64',
          agents: ['antigravity'],
          email: 'ignored@example.com',
          emailOptIn: false,
        },
      },
      r1,
    );
    expect(r1.statusCode).toBe(200);
    expect(r1.body).toMatchObject({ ok: true, isNewUser: true, deduped: false });

    const r2 = createMockRes();
    await telemetryHandler(
      {
        method: 'POST',
        headers: { 'x-vercel-ip-country': 'IN' },
        body: {
          installId: u1,
          version: '0.1.1',
          os: 'win32',
          arch: 'x64',
          agents: ['claude-code'],
          email: 'alice@example.com',
          name: 'Alice',
          emailOptIn: true,
        },
      },
      r2,
    );
    expect(r2.statusCode).toBe(200);
    expect(r2.body).toMatchObject({ ok: true, isNewUser: false, deduped: true });

    // Second unique user with same opted-in email verifies broadcast dedup
    const r3 = createMockRes();
    await telemetryHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          installId: u2,
          os: 'darwin',
          agents: ['codex'],
          email: 'ALICE@example.com',
          emailOptIn: true,
        },
      },
      r3,
    );
    const r4 = createMockRes();
    await telemetryHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          installId: u3,
          os: 'linux',
          agents: ['claude-code'],
          email: 'bob@example.com',
          emailOptIn: true,
        },
      },
      r4,
    );
    expect(r3.statusCode).toBe(200);
    expect(r4.statusCode).toBe(200);

    // Feedback submission persists in Redis AND delivers email to CONTACT_EMAIL
    const fbRes = createMockRes();
    await contactHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          mode: 'feedback',
          topic: 'Feature request',
          rating: 5,
          name: 'Alice',
          email: 'alice@example.com',
          message: 'Love the auto-resume guardrails!',
        },
      },
      fbRes,
    );
    expect(fbRes.statusCode).toBe(200);
    expect(fbRes.body).toMatchObject({ ok: true, provider: 'resend' });
    expect(resendCalls[0]?.body).toMatchObject({
      to: ['owner@example.com'],
      reply_to: 'alice@example.com',
      subject: '[RelayCode Feedback] Feature request (5/5)',
    });

    // Unauthenticated stats request rejected with 401
    const unauth = createMockRes();
    await statsHandler({ method: 'GET', headers: {} }, unauth);
    expect(unauth.statusCode).toBe(401);

    // Wrong password rejected with 401
    const badLogin = createMockRes();
    await authHandler({ method: 'POST', headers: {}, body: { password: 'wrong' } }, badLogin);
    expect(badLogin.statusCode).toBe(401);

    // Valid login sets HttpOnly cookie
    const loginRes = createMockRes();
    await authHandler({ method: 'POST', headers: {}, body: { password: 'super-secret-password' } }, loginRes);
    expect(loginRes.statusCode).toBe(200);
    const cookieHeader = loginRes.headers['set-cookie'] ?? '';
    expect(cookieHeader).toContain('rc_admin_session=');
    expect(cookieHeader).toContain('HttpOnly');
    const cookiePair = cookieHeader.split(';')[0] ?? '';

    // Authenticated stats returns exact deduplicated counts and feedback inbox
    const statsRes = createMockRes();
    await statsHandler({ method: 'GET', headers: { cookie: cookiePair } }, statsRes);
    expect(statsRes.statusCode).toBe(200);
    const statsBody = statsRes.body as {
      summary: { totalUniqueUsers: number; optedInEmails: number; byAgent: Record<string, number> };
      users: Array<{ installId: string; launchCount: number; agents: string[]; email: string }>;
      feedback: Array<{ topic: string; rating: number; message: string }>;
    };
    expect(statsBody.summary.totalUniqueUsers).toBe(3);
    expect(statsBody.summary.optedInEmails).toBe(2);
    expect(statsBody.summary.byAgent.antigravity).toBe(1);
    expect(statsBody.summary.byAgent['claude-code']).toBe(2);
    expect(statsBody.summary.byAgent.codex).toBe(1);
    const user1 = statsBody.users.find((u) => u.installId === u1)!;
    expect(user1.launchCount).toBe(2);
    expect(user1.agents.sort()).toEqual(['antigravity', 'claude-code']);
    expect(user1.email).toBe('alice@example.com');
    expect(statsBody.feedback[0]?.topic).toBe('Feature request');
    expect(statsBody.feedback[0]?.rating).toBe(5);

    // Single email send
    const singleRes = createMockRes();
    await sendEmailHandler(
      {
        method: 'POST',
        headers: { cookie: cookiePair },
        body: { mode: 'single', to: 'bob@example.com', subject: 'Hello Bob', body: 'Thanks for testing RelayCode!' },
      },
      singleRes,
    );
    expect(singleRes.statusCode).toBe(200);
    expect(singleRes.body).toMatchObject({ ok: true, mode: 'single', sentCount: 1, failedCount: 0 });

    // Broadcast deduplicates ALICE@example.com vs alice@example.com -> 2 recipients total
    const bcastRes = createMockRes();
    await sendEmailHandler(
      {
        method: 'POST',
        headers: { cookie: cookiePair },
        body: { mode: 'broadcast', subject: 'RelayCode v0.2', body: 'New release is live.' },
      },
      bcastRes,
    );
    expect(bcastRes.statusCode).toBe(200);
    expect(bcastRes.body).toMatchObject({
      ok: true,
      mode: 'broadcast',
      recipientsCount: 2,
      sentCount: 2,
      failedCount: 0,
    });
    const batchCall = resendCalls.find((c) => c.url.endsWith('/emails/batch'));
    expect(batchCall).toBeTruthy();
    expect((batchCall?.body as unknown[]).length).toBe(2);

    // Campaigns recorded in stats
    const statsAfter = createMockRes();
    await statsHandler({ method: 'GET', headers: { cookie: cookiePair } }, statsAfter);
    const campaigns = (statsAfter.body as { campaigns: Array<{ mode: string; sentCount: number }> }).campaigns;
    expect(campaigns).toHaveLength(2);
    expect(campaigns[0]?.mode).toBe('broadcast');
    expect(campaigns[1]?.mode).toBe('single');
  });

  it('proxies POST /api/feedback from local Control Center and opts in email only when checked', async () => {
    const called: Array<{ url: string; body: Record<string, unknown> }> = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      called.push({
        url,
        body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {},
      });
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => JSON.stringify({ ok: true, provider: 'resend' }),
      };
    });

    const db = await RelayCodeDB.open();
    const dash = await startDashboardServer({
      port: 0,
      entryScriptPath: path.resolve('dist/index.js'),
      repoDir,
      homeDir: fakeHome,
      db,
      skipAccountCliSubprocess: true,
      skipServiceQuery: true,
      skipTelemetry: true,
      telemetryApiBase: 'https://relaycode.test',
      fetchImpl: mockFetch,
    });

    try {
      const badRes = await fetch(`${dash.url}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hi' }),
      });
      expect(badRes.status).toBe(400);

      const okRes = await fetch(`${dash.url}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: 4,
          topic: 'Bug report',
          name: 'Dev User',
          email: 'dev@example.com',
          emailOptIn: true,
          message: 'Works great on Windows PowerShell.',
        }),
      });
      expect(okRes.status).toBe(200);
      expect(await okRes.json()).toMatchObject({ ok: true, emailOptedIn: true });

      const contactCall = called.find((c) => c.url === 'https://relaycode.test/api/contact');
      expect(contactCall?.body).toMatchObject({
        mode: 'feedback',
        rating: 4,
        topic: 'Bug report',
        name: 'Dev User',
        email: 'dev@example.com',
      });

      // Allow fire-and-forget opt-in telemetry ping to flush
      await new Promise((resolve) => setTimeout(resolve, 40));
      const telCall = called.find((c) => c.url === 'https://relaycode.test/api/telemetry');
      expect(telCall?.body).toMatchObject({
        email: 'dev@example.com',
        name: 'Dev User',
        emailOptIn: true,
      });

      const savedCfg = loadRawGlobalConfig();
      expect(savedCfg.telemetry.emailOptIn).toBe(true);
      expect(savedCfg.telemetry.email).toBe('dev@example.com');

      const audit = db.listAuditLogs({ limit: 10 });
      expect(audit.some((a) => a.event === 'feedback_submitted')).toBe(true);
    } finally {
      await dash.close();
      db.close();
    }
  });
});
