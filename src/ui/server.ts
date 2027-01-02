import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeAgentName } from '../adapters/registry.js';
import {
  deriveMobilePushTopic,
  NotificationDispatcher,
  type DesktopSender,
  type DispatchChannelResult,
  type FetchLike,
  type NotificationPayload,
} from '../daemon/notifier.js';
import { DaemonRunner, DaemonServiceManager } from '../daemon/runner.js';
import { captureFingerprint, getCurrentBranch, getRepoRoot, isGitRepo } from '../git/guard.js';
import {
  connectAgents,
  disconnectAgents,
  inspectAllConnections,
  inspectScopeFiles,
} from '../installer/connections.js';
import { discoverIdeProjects, type ProjectRunnerInfo } from '../installer/discover-projects.js';
import { detectEnvironment, resolveRelaycodeInvocation } from '../installer/detect.js';
import { readCheckpoint, writeCheckpoint } from '../storage/checkpoint-store.js';
import {
  GlobalConfigSchema,
  type AgentName,
  type GlobalConfig,
  type NotificationChannel,
} from '../types/checkpoint.js';
import {
  loadGlobalConfig,
  loadRawGlobalConfig,
  redactConfigSecrets,
  redactTextSecrets,
  saveGlobalConfig,
} from '../storage/config.js';
import { RelayCodeDB } from '../storage/db.js';
import { getDbPath, getGlobalConfigPath, getRelaycodeHome } from '../storage/paths.js';
import { getTelemetryApiBase, sendTelemetryPing } from '../storage/telemetry.js';
import { getDashboardHtml } from './html.js';
import { SUPPORT_HERO_JPEG_BASE64, UPI_QR_PNG_BASE64 } from './support-art.js';

export interface DashboardServerOptions {
  port?: number;
  host?: string;
  entryScriptPath: string;
  sourceSkillDir?: string;
  repoDir?: string;
  skipInitialRepoUpsert?: boolean;
  homeDir?: string;
  db?: RelayCodeDB;
  skipAccountCliSubprocess?: boolean;
  skipServiceQuery?: boolean;
  skipTelemetry?: boolean;
  telemetryApiBase?: string;
  fetchImpl?: FetchLike;
  desktopSender?: DesktopSender;
}

function defaultPackageSkillDir(): string {
  try {
    if (import.meta.url) {
      const thisFile = fileURLToPath(import.meta.url);
      const candidate = path.resolve(path.dirname(thisFile), '..', '..', 'skill');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // Fallback for bundled SEA executables
  }
  const nearExe = path.resolve(path.dirname(process.execPath), 'skill');
  if (fs.existsSync(nearExe)) return nearExe;
  return path.resolve(process.cwd(), 'skill');
}

const SECURITY_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...SECURITY_HEADERS,
  });
  res.end(JSON.stringify(body));
}

function isAllowedLocalOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return true;
  try {
    const u = new URL(originHeader);
    return (
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

const MAX_BODY_BYTES = 1_048_576;

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let exceeded = false;
    req.on('data', (c: Buffer) => {
      total += c.length;
      if (total > MAX_BODY_BYTES) {
        exceeded = true;
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (exceeded) return;
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        const parsed: unknown = JSON.parse(text);
        resolve(
          parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? (parsed as Record<string, unknown>)
            : {},
        );
      } catch {
        resolve({});
      }
    });
    req.on('error', () => {
      if (!exceeded) resolve({});
    });
  });
}

export function openBrowser(url: string): void {
  try {
    if (process.platform === 'win32') {
      spawn('cmd.exe', ['/c', 'start', '', url], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    // Non-fatal; user can click printed URL
  }
}

function resolveSecretUpdate(
  incoming: unknown,
  existing: string | undefined,
  maskedExisting: string | undefined,
): string {
  if (incoming === '__CLEAR__') return '';
  if (typeof incoming !== 'string') return existing ?? '';
  const trimmed = incoming.trim();
  if (!trimmed || trimmed === '__KEEP__' || (maskedExisting && trimmed === maskedExisting)) {
    return existing ?? '';
  }
  return trimmed;
}

function parseRequestedAgents(
  raw: unknown,
  available?: Array<{ agent: AgentName; cliInstalled: boolean; ideInstalled: boolean }>,
): AgentName[] {
  if (raw === 'installed' && available) {
    const installed = available
      .filter((a) => a.cliInstalled || a.ideInstalled)
      .map((a) => a.agent);
    return installed.length > 0 ? installed : ['antigravity', 'claude-code', 'codex'];
  }
  if (!raw || raw === 'all') {
    return ['antigravity', 'claude-code', 'codex'];
  }
  if (typeof raw === 'string') {
    const norm = normalizeAgentName(raw);
    return norm ? [norm] : [];
  }
  if (Array.isArray(raw)) {
    return raw
      .map((item) => (typeof item === 'string' ? normalizeAgentName(item) : null))
      .filter((a): a is AgentName => a !== null);
  }
  return [];
}

async function inspectProjectSummary(projectPath: string, homeDir: string) {
  const resolved = path.resolve(projectPath);
  const exists = fs.existsSync(resolved);
  const isGit = exists ? await isGitRepo(resolved) : false;
  const branch = isGit ? await getCurrentBranch(resolved) : null;
  let dirtyCount = 0;
  if (isGit) {
    try {
      const fp = await captureFingerprint(resolved);
      dirtyCount = fp.statusPorcelain
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0).length;
    } catch {
      dirtyCount = 0;
    }
  }
  const checkpoint = exists ? readCheckpoint(resolved) : null;
  const agentStates = {
    antigravity: exists ? inspectScopeFiles('antigravity', 'project', resolved, homeDir).status : 'disconnected',
    'claude-code': exists ? inspectScopeFiles('claude-code', 'project', resolved, homeDir).status : 'disconnected',
    codex: exists ? inspectScopeFiles('codex', 'project', resolved, homeDir).status : 'disconnected',
  };
  return {
    path: resolved,
    name: path.basename(resolved) || resolved,
    exists,
    isGit,
    branch,
    dirtyCount,
    checkpoint,
    agentStates,
  };
}

async function buildUnifiedProjectsList(
  db: RelayCodeDB,
  defaultRepoPath: string,
  homeDir: string,
  skipDefaultRepoUpsert?: boolean,
) {
  if (!skipDefaultRepoUpsert && fs.existsSync(defaultRepoPath)) {
    db.upsertProject(defaultRepoPath);
  }
  const registeredRows = db.listProjects();
  const discovered = await discoverIdeProjects(homeDir);
  const jobs = db.listJobs({ limit: 50 });

  const normKey = (p: string) =>
    process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p);

  const byKey = new Map<
    string,
    {
      path: string;
      registered: boolean;
      runners: ProjectRunnerInfo[];
      lastSeenAt: string;
    }
  >();

  for (const row of registeredRows) {
    byKey.set(normKey(row.path), {
      path: row.path,
      registered: true,
      runners: [],
      lastSeenAt: row.last_seen_at,
    });
  }

  for (const d of discovered) {
    const key = normKey(d.path);
    const existing = byKey.get(key);
    if (existing) {
      existing.runners.push(...d.runners);
      if (Date.parse(d.lastSeenAt) > Date.parse(existing.lastSeenAt)) {
        existing.lastSeenAt = d.lastSeenAt;
      }
    } else {
      byKey.set(key, {
        path: d.path,
        registered: false,
        runners: [...d.runners],
        lastSeenAt: d.lastSeenAt,
      });
    }
  }

  // Include active RelayCode jobs as runner hints
  for (const job of jobs) {
    if (!['running', 'waiting', 'pending'].includes(job.status)) continue;
    const key = normKey(job.repo_path);
    const entry = byKey.get(key);
    if (entry) {
      const hasSameAgent = entry.runners.some((r) => r.agent === job.agent);
      if (!hasSameAgent) {
        entry.runners.push({
          agent: job.agent,
          appLabel: job.agent === 'antigravity' ? 'Antigravity' : job.agent === 'claude-code' ? 'Claude Code' : 'Codex',
          state: job.status === 'running' ? 'running' : 'active',
          lastSeenAt: job.updated_at,
        });
      }
    }
  }

  const rank = (runners: ProjectRunnerInfo[]) => {
    let max = 0;
    for (const r of runners) {
      const val = r.state === 'running' ? 3 : r.state === 'active' ? 2 : 1;
      if (val > max) max = val;
    }
    return max;
  };

  const merged = Array.from(byKey.values()).sort((a, b) => {
    const rDiff = rank(b.runners) - rank(a.runners);
    if (rDiff !== 0) return rDiff;
    return (Date.parse(b.lastSeenAt) || 0) - (Date.parse(a.lastSeenAt) || 0);
  });

  return await Promise.all(
    merged.map(async (item) => ({
      ...(await inspectProjectSummary(item.path, homeDir)),
      registered: item.registered,
      runners: item.runners,
      last_seen_at: item.lastSeenAt,
    })),
  );
}

export async function startDashboardServer(opts: DashboardServerOptions): Promise<{
  server: http.Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}> {
  const host = opts.host ?? '127.0.0.1';
  const requestedPort = opts.port ?? 4321;
  const homeDir = path.resolve(opts.homeDir ?? os.homedir());
  const sourceSkillDir = path.resolve(opts.sourceSkillDir ?? defaultPackageSkillDir());
  const rawRepoDir = opts.repoDir ?? process.cwd();
  const inGit = fs.existsSync(rawRepoDir) ? await isGitRepo(rawRepoDir) : false;
  const repoPath = inGit ? ((await getRepoRoot(rawRepoDir)) ?? rawRepoDir) : path.resolve(rawRepoDir);

  const withDb = async <T>(fn: (db: RelayCodeDB) => Promise<T> | T): Promise<T> => {
    if (opts.db) {
      return await fn(opts.db);
    }
    const db = await RelayCodeDB.open();
    try {
      return await fn(db);
    } finally {
      db.close();
    }
  };

  // Register initial workspace in projects table unless launched from a non-project folder (e.g. Downloads)
  await withDb((db) => {
    if (!opts.skipInitialRepoUpsert && fs.existsSync(repoPath)) {
      db.upsertProject(repoPath);
    }
  });

  const server = http.createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url ?? '/', `http://${host}`);
      const pathname = parsedUrl.pathname;
      const method = req.method ?? 'GET';

      // Block cross-origin requests from external websites to localhost
      if (!isAllowedLocalOrigin(req.headers.origin)) {
        sendJson(res, 403, { error: 'Forbidden cross-origin request' });
        return;
      }

      if (method === 'GET' && pathname === '/') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          ...SECURITY_HEADERS,
        });
        res.end(getDashboardHtml());
        return;
      }

      if (method === 'GET' && pathname === '/support-hero.jpg') {
        res.writeHead(200, {
          'Content-Type': 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(Buffer.from(SUPPORT_HERO_JPEG_BASE64, 'base64'));
        return;
      }

      if (method === 'GET' && pathname === '/upi-qr.png') {
        res.writeHead(200, {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=86400',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(Buffer.from(UPI_QR_PNG_BASE64, 'base64'));
        return;
      }

      if (method === 'GET' && (pathname === '/favicon.svg' || pathname === '/favicon.ico')) {
        const svg =
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="none">' +
          '<rect width="100" height="100" rx="22" fill="#09090b"/>' +
          '<path fill="#FFFFFF" d="M22 22H72.5L82 31.5V78H67.5V56.5L72.5 51.5V39.5L32 80L20 68L60.5 27.5H47.5L42.5 32.5H22V22Z"/>' +
          '</svg>';
        res.writeHead(200, {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          ...SECURITY_HEADERS,
        });
        res.end(svg);
        return;
      }

      if (method === 'GET' && pathname === '/api/overview') {
        const selectedProject = parsedUrl.searchParams.get('project')?.trim() || repoPath;
        const cfg = loadGlobalConfig();
        const redacted = redactConfigSecrets(cfg);
        const daemon = DaemonServiceManager.getStatus();
        const checkpoint = fs.existsSync(selectedProject) ? readCheckpoint(selectedProject) : null;
        const connections = await inspectAllConnections({
          projectDir: selectedProject,
          homeDir,
          skipCliSubprocess: opts.skipAccountCliSubprocess,
        });

        const data = await withDb(async (db) => {
          const jobs = db.listJobs({ limit: 50 }).map((j) => ({
            ...j,
            last_error: j.last_error ? redactTextSecrets(j.last_error, cfg) : null,
          }));
          const auditLogs = db.listAuditLogs({ limit: 40 }).reverse().map((a) => ({
            ...a,
            message: redactTextSecrets(a.message, cfg),
          }));
          const notificationLogs = db.listNotificationLogs({ limit: 40 }).map((n) => ({
            ...n,
            error: n.error ? redactTextSecrets(n.error, cfg) : null,
          }));
          const allProjects = await buildUnifiedProjectsList(db, repoPath, homeDir, opts.skipInitialRepoUpsert);
          const connectedGlobal = connections.filter((c) => c.global.status === 'connected').length;
          const installedApps = connections.filter((c) => c.cliInstalled || c.ideInstalled).length;
          const counts = {
            waiting: jobs.filter((j) => j.status === 'waiting' || j.status === 'pending').length,
            running: jobs.filter((j) => j.status === 'running').length,
            completed: jobs.filter((j) => j.status === 'completed').length,
            attention: jobs.filter((j) =>
              ['aborted_manual_edit', 'paused_circuit_breaker', 'failed_verification', 'failed'].includes(
                j.status,
              ),
            ).length,
            connectedGlobal,
            installedApps,
            projects: allProjects.length,
          };
          return {
            jobs,
            auditLogs,
            notificationLogs,
            activeProjects: allProjects.slice(0, 8),
            counts,
          };
        });

        sendJson(res, 200, {
          home: getRelaycodeHome(),
          repoPath: selectedProject,
          daemon,
          checkpoint,
          connections,
          notifications: redacted.notifications,
          ...data,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/connections') {
        const projectDir = parsedUrl.searchParams.get('project')?.trim() || repoPath;
        const refresh = parsedUrl.searchParams.get('refresh') === '1';
        const connections = await inspectAllConnections({
          projectDir,
          homeDir,
          bypassAccountCache: refresh,
          skipCliSubprocess: opts.skipAccountCliSubprocess,
        });
        const invocation = resolveRelaycodeInvocation(opts.entryScriptPath);
        sendJson(res, 200, {
          projectDir,
          hookCommandPreview: invocation.formatCommand(['hook-event', '--agent', '<agent>']),
          connections,
        });
        return;
      }

      if (method === 'POST' && (pathname === '/api/connections/connect' || pathname === '/api/connections/disconnect')) {
        const body = await readJsonBody(req);
        const scope: 'global' | 'project' = body.scope === 'project' ? 'project' : 'global';
        const projectDir =
          typeof body.projectPath === 'string' && body.projectPath.trim()
            ? path.resolve(body.projectPath.trim())
            : repoPath;

        if (scope === 'project' && !fs.existsSync(projectDir)) {
          sendJson(res, 400, { error: `Project directory does not exist: ${projectDir}` });
          return;
        }

        const currentConnections = await inspectAllConnections({
          projectDir,
          homeDir,
          skipCliSubprocess: opts.skipAccountCliSubprocess,
        });
        const agents = parseRequestedAgents(body.agents, currentConnections);
        if (agents.length === 0) {
          sendJson(res, 400, { error: 'No valid agents specified' });
          return;
        }

        const isConnect = pathname.endsWith('/connect');
        const results = isConnect
          ? connectAgents({
              agents,
              scope,
              projectDir,
              homeDir,
              entryScriptPath: opts.entryScriptPath,
              sourceSkillDir,
            })
          : disconnectAgents({
              agents,
              scope,
              projectDir,
              homeDir,
            });

        await withDb((db) => {
          if (scope === 'project' && isConnect) {
            db.upsertProject(projectDir);
          }
          db.appendAuditLog({
            level: 'info',
            event: isConnect ? 'apps_connected' : 'apps_disconnected',
            message: `${isConnect ? 'Connected' : 'Disconnected'} ${agents.join(', ')} (${scope}${scope === 'project' ? `: ${projectDir}` : ''})`,
            metadata: { agents, scope, projectDir, changedFiles: results.length },
          });
        });

        const updatedConnections = await inspectAllConnections({
          projectDir,
          homeDir,
          skipCliSubprocess: opts.skipAccountCliSubprocess,
        });

        sendJson(res, 200, { results, connections: updatedConnections });
        return;
      }

      if (method === 'GET' && pathname === '/api/projects') {
        const projects = await withDb((db) =>
          buildUnifiedProjectsList(db, repoPath, homeDir, opts.skipInitialRepoUpsert),
        );
        sendJson(res, 200, { projects });
        return;
      }

      if (method === 'POST' && pathname === '/api/projects') {
        const body = await readJsonBody(req);
        const rawPath = typeof body.path === 'string' ? body.path.trim() : '';
        if (!rawPath) {
          sendJson(res, 400, { error: 'Project path is required' });
          return;
        }
        const resolved = path.resolve(rawPath);
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
          sendJson(res, 400, { error: `Directory not found: ${resolved}` });
          return;
        }

        await withDb((db) => {
          db.upsertProject(resolved);
          db.appendAuditLog({
            level: 'info',
            event: 'project_added',
            message: `Registered project folder ${resolved}`,
          });
        });

        if (body.connectProject === true) {
          connectAgents({
            agents: ['antigravity', 'claude-code', 'codex'],
            scope: 'project',
            projectDir: resolved,
            homeDir,
            entryScriptPath: opts.entryScriptPath,
            sourceSkillDir,
          });
        }

        const summary = await inspectProjectSummary(resolved, homeDir);
        sendJson(res, 200, { project: summary });
        return;
      }

      if (method === 'DELETE' && pathname === '/api/projects') {
        const body = await readJsonBody(req);
        const rawPath = typeof body.path === 'string' ? body.path.trim() : '';
        if (!rawPath) {
          sendJson(res, 400, { error: 'Project path is required' });
          return;
        }
        const removed = await withDb((db) => db.removeProject(rawPath));
        sendJson(res, 200, { removed });
        return;
      }

      if (method === 'GET' && pathname === '/api/settings') {
        const rawCfg = loadRawGlobalConfig();
        const redacted = redactConfigSecrets(rawCfg);
        const env = await detectEnvironment(repoPath, homeDir, opts.entryScriptPath);
        const serviceInstalled = opts.skipServiceQuery
          ? false
          : await DaemonServiceManager.isServiceInstalled();

        sendJson(res, 200, {
          config: redacted,
          secrets: {
            telegramBotTokenSet: Boolean(rawCfg.notifications.telegram?.botToken),
            telegramUsesEnv: Boolean(rawCfg.notifications.telegram?.botToken?.startsWith('${')),
            discordWebhookSet: Boolean(rawCfg.notifications.discord?.webhookUrl),
            discordUsesEnv: Boolean(rawCfg.notifications.discord?.webhookUrl?.startsWith('${')),
            webhookUrlSet: Boolean(rawCfg.notifications.webhook?.url),
            webhookUsesEnv: Boolean(rawCfg.notifications.webhook?.url?.startsWith('${')),
            smsAuthTokenSet: Boolean(rawCfg.notifications.sms?.authToken),
            whatsappAuthTokenSet: Boolean(rawCfg.notifications.whatsapp?.authToken),
            whatsappAccessTokenSet: Boolean(rawCfg.notifications.whatsapp?.accessToken),
          },
          serviceInstalled,
          doctor: {
            nodeVersion: process.version,
            platform: process.platform,
            gitInstalled: env.gitInstalled,
            gitVersion: env.gitVersion,
            relaycodeOnPath: env.relaycodeOnPath,
            dbPath: getDbPath(),
            configPath: getGlobalConfigPath(),
            home: getRelaycodeHome(),
          },
        });
        return;
      }

      if (method === 'PUT' && pathname === '/api/settings') {
        const body = await readJsonBody(req);
        const existing = loadRawGlobalConfig();
        const masked = redactConfigSecrets(existing);

        const next: GlobalConfig = structuredClone(existing);

        if (typeof body.heartbeatSeconds === 'number') next.heartbeatSeconds = body.heartbeatSeconds;
        if (typeof body.safetyBufferSeconds === 'number') next.safetyBufferSeconds = body.safetyBufferSeconds;
        if (typeof body.maxRuntimeMinutes === 'number') next.maxRuntimeMinutes = body.maxRuntimeMinutes;
        if (typeof body.maxTurns === 'number') next.maxTurns = body.maxTurns;
        if (typeof body.maxConsecutiveErrors === 'number') next.maxConsecutiveErrors = body.maxConsecutiveErrors;
        if (typeof body.maxRequeues === 'number') next.maxRequeues = body.maxRequeues;
        if (typeof body.resumeOnAccountSwitch === 'boolean') next.resumeOnAccountSwitch = body.resumeOnAccountSwitch;
        if (Array.isArray(body.fallbackBackoffMinutes)) {
          const nums = body.fallbackBackoffMinutes
            .map((n) => Number(n))
            .filter((n) => Number.isFinite(n) && n > 0);
          if (nums.length > 0) next.fallbackBackoffMinutes = nums;
        }
        if (body.daemon && typeof body.daemon === 'object') {
          const d = body.daemon as Record<string, unknown>;
          if (typeof d.autoStart === 'boolean') next.daemon.autoStart = d.autoStart;
        }

        if (body.telemetry && typeof body.telemetry === 'object') {
          const t = body.telemetry as Record<string, unknown>;
          if (typeof t.enabled === 'boolean') next.telemetry.enabled = t.enabled;
          if (typeof t.emailOptIn === 'boolean') next.telemetry.emailOptIn = t.emailOptIn;
          if (typeof t.email === 'string') {
            const cleanEmail = t.email.trim().slice(0, 180);
            if (!cleanEmail) delete next.telemetry.email;
            else if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) next.telemetry.email = cleanEmail;
            else {
              sendJson(res, 400, { error: 'Please enter a valid email address.' });
              return;
            }
          }
          if (typeof t.name === 'string') {
            const cleanName = t.name.trim().slice(0, 120);
            if (!cleanName) delete next.telemetry.name;
            else next.telemetry.name = cleanName;
          }
        }

        if (body.notifications && typeof body.notifications === 'object') {
          const n = body.notifications as Record<string, unknown>;
          if (typeof n.desktop === 'boolean') {
            next.notifications.desktop = n.desktop;
          }

          if (n.mobilePush && typeof n.mobilePush === 'object') {
            const mp = n.mobilePush as Record<string, unknown>;
            const enabled =
              typeof mp.enabled === 'boolean'
                ? mp.enabled
                : Boolean(existing.notifications.mobilePush?.enabled);
            const phoneNumber =
              typeof mp.phoneNumber === 'string'
                ? mp.phoneNumber.trim()
                : (existing.notifications.mobilePush?.phoneNumber ?? '');
            const rawTopic = typeof mp.topic === 'string' ? mp.topic.trim() : '';
            const serverUrl =
              typeof mp.serverUrl === 'string' && mp.serverUrl.trim()
                ? mp.serverUrl.trim().replace(/\/+$/, '')
                : (existing.notifications.mobilePush?.serverUrl ?? 'https://ntfy.sh');

            const topic = deriveMobilePushTopic(phoneNumber, rawTopic);
            if (topic) {
              next.notifications.mobilePush = { enabled, phoneNumber, topic, serverUrl };
            } else if (!enabled) {
              delete next.notifications.mobilePush;
            } else {
              sendJson(res, 400, { error: 'Enter a mobile number to enable Phone Alerts.' });
              return;
            }
          }

          if (n.telegram && typeof n.telegram === 'object') {
            const tg = n.telegram as Record<string, unknown>;
            const enabled = typeof tg.enabled === 'boolean' ? tg.enabled : Boolean(existing.notifications.telegram?.enabled);
            const botToken = resolveSecretUpdate(
              tg.botToken,
              existing.notifications.telegram?.botToken,
              masked.notifications.telegram?.botToken,
            );
            const chatId =
              typeof tg.chatId === 'string'
                ? tg.chatId.trim()
                : (existing.notifications.telegram?.chatId ?? '');

            if (botToken && chatId) {
              next.notifications.telegram = { enabled, botToken, chatId };
            } else if (!enabled) {
              delete next.notifications.telegram;
            } else {
              sendJson(res, 400, { error: 'Telegram requires both Bot Token and Chat ID when enabled.' });
              return;
            }
          }

          if (n.discord && typeof n.discord === 'object') {
            const dc = n.discord as Record<string, unknown>;
            const enabled = typeof dc.enabled === 'boolean' ? dc.enabled : Boolean(existing.notifications.discord?.enabled);
            const webhookUrl = resolveSecretUpdate(
              dc.webhookUrl,
              existing.notifications.discord?.webhookUrl,
              masked.notifications.discord?.webhookUrl,
            );

            if (webhookUrl) {
              next.notifications.discord = { enabled, webhookUrl };
            } else if (!enabled) {
              delete next.notifications.discord;
            } else {
              sendJson(res, 400, { error: 'Discord requires a Webhook URL when enabled.' });
              return;
            }
          }

          if (n.webhook && typeof n.webhook === 'object') {
            const wh = n.webhook as Record<string, unknown>;
            const enabled = typeof wh.enabled === 'boolean' ? wh.enabled : Boolean(existing.notifications.webhook?.enabled);
            const url = resolveSecretUpdate(
              wh.url,
              existing.notifications.webhook?.url,
              masked.notifications.webhook?.url,
            );
            let headers: Record<string, string> = { ...(existing.notifications.webhook?.headers ?? {}) };
            if (wh.headers && typeof wh.headers === 'object' && !Array.isArray(wh.headers)) {
              const nextHeaders: Record<string, string> = {};
              for (const [hk, hv] of Object.entries(wh.headers as Record<string, unknown>)) {
                if (typeof hv !== 'string') continue;
                const maskedHeader = masked.notifications.webhook?.headers?.[hk];
                nextHeaders[hk] = resolveSecretUpdate(hv, existing.notifications.webhook?.headers?.[hk], maskedHeader);
              }
              headers = nextHeaders;
            }

            if (url) {
              next.notifications.webhook = { enabled, url, headers };
            } else if (!enabled) {
              delete next.notifications.webhook;
            } else {
              sendJson(res, 400, { error: 'Custom Webhook requires a URL when enabled.' });
              return;
            }
          }

          if (n.sms && typeof n.sms === 'object') {
            const sms = n.sms as Record<string, unknown>;
            const enabled = typeof sms.enabled === 'boolean' ? sms.enabled : Boolean(existing.notifications.sms?.enabled);
            const accountSid =
              typeof sms.accountSid === 'string'
                ? sms.accountSid.trim()
                : (existing.notifications.sms?.accountSid ?? '');
            const authToken = resolveSecretUpdate(
              sms.authToken,
              existing.notifications.sms?.authToken,
              masked.notifications.sms?.authToken,
            );
            const fromNumber =
              typeof sms.fromNumber === 'string'
                ? sms.fromNumber.trim()
                : (existing.notifications.sms?.fromNumber ?? '');
            const toNumber =
              typeof sms.toNumber === 'string'
                ? sms.toNumber.trim()
                : (existing.notifications.sms?.toNumber ?? '');

            if (accountSid && authToken && fromNumber && toNumber) {
              next.notifications.sms = {
                enabled,
                provider: 'twilio',
                accountSid,
                authToken,
                fromNumber,
                toNumber,
              };
            } else if (!enabled) {
              delete next.notifications.sms;
            } else {
              sendJson(res, 400, { error: 'SMS requires Twilio Account SID, Auth Token, From Number, and Your Phone Number when enabled.' });
              return;
            }
          }

          if (n.whatsapp && typeof n.whatsapp === 'object') {
            const wa = n.whatsapp as Record<string, unknown>;
            const enabled = typeof wa.enabled === 'boolean' ? wa.enabled : Boolean(existing.notifications.whatsapp?.enabled);
            const provider = wa.provider === 'meta_cloud' ? 'meta_cloud' : 'twilio';
            const toNumber =
              typeof wa.toNumber === 'string'
                ? wa.toNumber.trim()
                : (existing.notifications.whatsapp?.toNumber ?? '');

            if (provider === 'meta_cloud') {
              const phoneNumberId =
                typeof wa.phoneNumberId === 'string'
                  ? wa.phoneNumberId.trim()
                  : (existing.notifications.whatsapp?.phoneNumberId ?? '');
              const accessToken = resolveSecretUpdate(
                wa.accessToken,
                existing.notifications.whatsapp?.accessToken,
                masked.notifications.whatsapp?.accessToken,
              );
              if (toNumber && phoneNumberId && accessToken) {
                next.notifications.whatsapp = {
                  enabled,
                  provider: 'meta_cloud',
                  toNumber,
                  phoneNumberId,
                  accessToken,
                };
              } else if (!enabled) {
                delete next.notifications.whatsapp;
              } else {
                sendJson(res, 400, { error: 'Meta WhatsApp Cloud API requires Recipient Number, Phone Number ID, and Access Token when enabled.' });
                return;
              }
            } else {
              const accountSid =
                typeof wa.accountSid === 'string' && wa.accountSid.trim()
                  ? wa.accountSid.trim()
                  : (existing.notifications.whatsapp?.accountSid ?? next.notifications.sms?.accountSid ?? '');
              const authToken = resolveSecretUpdate(
                wa.authToken,
                existing.notifications.whatsapp?.authToken ?? next.notifications.sms?.authToken,
                masked.notifications.whatsapp?.authToken,
              );
              const fromNumber =
                typeof wa.fromNumber === 'string'
                  ? wa.fromNumber.trim()
                  : (existing.notifications.whatsapp?.fromNumber ?? '');

              if (toNumber && accountSid && authToken && fromNumber) {
                next.notifications.whatsapp = {
                  enabled,
                  provider: 'twilio',
                  toNumber,
                  accountSid,
                  authToken,
                  fromNumber,
                };
              } else if (!enabled) {
                delete next.notifications.whatsapp;
              } else {
                sendJson(res, 400, { error: 'Twilio WhatsApp requires Your WhatsApp Number, From Number, Account SID, and Auth Token when enabled.' });
                return;
              }
            }
          }
        }

        const validated = GlobalConfigSchema.parse(next);
        saveGlobalConfig(validated, getGlobalConfigPath());

        await withDb((db) => {
          db.appendAuditLog({
            level: 'info',
            event: 'settings_updated',
            message: 'Updated RelayCode configuration from dashboard',
          });
        });

        sendJson(res, 200, {
          ok: true,
          config: redactConfigSecrets(validated),
        });
        return;
      }

      const jobMatch = /^\/api\/jobs\/([^/]+)$/.exec(pathname);
      if (method === 'GET' && jobMatch?.[1]) {
        const jobId = decodeURIComponent(jobMatch[1]);
        const cfg = loadGlobalConfig();
        const detail = await withDb((db) => {
          const job = db.getJob(jobId);
          if (!job) return null;
          const checkpoint =
            (job.worktree_path && fs.existsSync(job.worktree_path) ? readCheckpoint(job.worktree_path) : null) ??
            (fs.existsSync(job.repo_path) ? readCheckpoint(job.repo_path) : null);
          const auditLogs = db.listAuditLogs({ jobId, limit: 50 }).reverse().map((a) => ({
            ...a,
            message: redactTextSecrets(a.message, cfg),
          }));
          const notificationLogs = db.listNotificationLogs({ jobId, limit: 25 }).map((n) => ({
            ...n,
            error: n.error ? redactTextSecrets(n.error, cfg) : null,
          }));
          const runs = db.listRuns(jobId).map((r) => {
            let logTail = '';
            if (r.log_path && fs.existsSync(r.log_path)) {
              const lines = fs.readFileSync(r.log_path, 'utf8').split(/\r?\n/).slice(-80);
              logTail = redactTextSecrets(lines.join('\n'), cfg);
            }
            return { ...r, logTail };
          });
          return {
            job: {
              ...job,
              last_error: job.last_error ? redactTextSecrets(job.last_error, cfg) : null,
            },
            checkpoint,
            auditLogs,
            notificationLogs,
            runs,
          };
        });
        if (!detail) {
          sendJson(res, 404, { error: `Job not found: ${jobId}` });
          return;
        }
        sendJson(res, 200, detail);
        return;
      }

      const actionMatch = /^\/api\/jobs\/([^/]+)\/(pause|cancel|resume)$/.exec(pathname);
      if (method === 'POST' && actionMatch?.[1] && actionMatch[2]) {
        const jobId = decodeURIComponent(actionMatch[1]);
        const action = actionMatch[2];

        if (action === 'pause' || action === 'cancel') {
          const nextStatus = action === 'pause' ? 'paused_user' : 'cancelled';
          const updated = await withDb((db) => {
            const existing = db.getJob(jobId);
            if (!existing) return null;
            const u = db.updateJob(jobId, { status: nextStatus });
            db.appendAuditLog({
              job_id: jobId,
              level: 'info',
              event: nextStatus,
              message: `Job ${jobId} ${action === 'pause' ? 'paused' : 'cancelled'} from dashboard`,
            });
            return u;
          });
          if (!updated) {
            sendJson(res, 404, { error: `Job not found: ${jobId}` });
            return;
          }
          sendJson(res, 200, { job: updated });
          return;
        }

        const body = await readJsonBody(req);
        const force = body.force === true;
        const result = await withDb(async (db) => {
          const existing = db.getJob(jobId);
          if (!existing) return { notFound: true as const };
          const runner = new DaemonRunner({
            db,
            skipPidFile: true,
            skipIpcServer: true,
            homeDir,
            skipAccountCliSubprocess: opts.skipAccountCliSubprocess,
            fetchImpl: opts.fetchImpl,
            desktopSender: opts.desktopSender,
          });
          const job = await runner.executeJob(jobId, { force });
          return { notFound: false as const, job };
        });
        if (result.notFound) {
          sendJson(res, 404, { error: `Job not found: ${jobId}` });
          return;
        }
        sendJson(res, 200, { job: result.job });
        return;
      }

      if (method === 'POST' && pathname === '/api/daemon/start') {
        const resStart = DaemonServiceManager.startDetached(opts.entryScriptPath);
        sendJson(res, 200, resStart);
        return;
      }

      if (method === 'POST' && pathname === '/api/daemon/stop') {
        const resStop = await DaemonServiceManager.stopGraceful();
        sendJson(res, 200, resStop);
        return;
      }

      if (method === 'POST' && pathname === '/api/daemon/service') {
        const body = await readJsonBody(req);
        if (body.action === 'install') {
          const result = await DaemonServiceManager.installService(opts.entryScriptPath);
          sendJson(res, 200, result);
          return;
        }
        if (body.action === 'uninstall') {
          const result = await DaemonServiceManager.uninstallService();
          sendJson(res, 200, result);
          return;
        }
        sendJson(res, 400, { error: 'Expected action "install" or "uninstall"' });
        return;
      }

      if (method === 'POST' && pathname === '/api/feedback') {
        const body = await readJsonBody(req);
        const message = typeof body.message === 'string' ? body.message.trim().slice(0, 4000) : '';
        if (message.length < 4) {
          sendJson(res, 400, { ok: false, error: 'Please write a short message before sending.' });
          return;
        }
        const topic =
          typeof body.topic === 'string' && body.topic.trim()
            ? body.topic.trim().slice(0, 80)
            : 'General feedback';
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
        const email = typeof body.email === 'string' ? body.email.trim().slice(0, 180) : '';
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          sendJson(res, 400, { ok: false, error: 'Please enter a valid email address.' });
          return;
        }
        const rawRating = Number(body.rating);
        const rating = Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : null;
        const emailOptIn = body.emailOptIn === true && Boolean(email);

        const apiBase = (opts.telemetryApiBase ?? getTelemetryApiBase()).replace(/\/+$/, '');
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        const fetchFn = opts.fetchImpl ?? fetch;

        let upstreamOk = false;
        let upstreamStatus = 502;
        let upstreamData: Record<string, unknown> = {};
        try {
          const r = await fetchFn(`${apiBase}/api/contact`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'feedback',
              topic,
              rating,
              name,
              email,
              message,
            }),
            signal: controller.signal,
          });
          upstreamOk = r.ok;
          upstreamStatus = r.status;
          if ('text' in r && typeof r.text === 'function') {
            const rawText = await r.text().catch(() => '');
            if (rawText) {
              try {
                const parsed: unknown = JSON.parse(rawText);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  upstreamData = parsed as Record<string, unknown>;
                }
              } catch {
                // Non-JSON upstream response
              }
            }
          } else if ('json' in r && typeof r.json === 'function') {
            const parsed: unknown = await r.json().catch(() => ({}));
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              upstreamData = parsed as Record<string, unknown>;
            }
          }
        } catch (err) {
          sendJson(res, 502, {
            ok: false,
            error:
              err instanceof Error && err.name === 'AbortError'
                ? 'Feedback service timed out. Please try again or email support@relaycode.dev.'
                : 'Could not reach the feedback server. Check your internet connection or email support@relaycode.dev.',
          });
          return;
        } finally {
          clearTimeout(timer);
        }

        if (!upstreamOk) {
          sendJson(res, upstreamStatus >= 400 && upstreamStatus < 600 ? upstreamStatus : 502, {
            ok: false,
            error:
              typeof upstreamData.error === 'string' && upstreamData.error.trim()
                ? upstreamData.error
                : `Feedback delivery failed (HTTP ${upstreamStatus}).`,
          });
          return;
        }

        let emailOptedIn = false;
        if (emailOptIn && email) {
          try {
            const existingCfg = loadRawGlobalConfig();
            existingCfg.telemetry = {
              ...existingCfg.telemetry,
              email,
              name: name || existingCfg.telemetry.name,
              emailOptIn: true,
            };
            saveGlobalConfig(existingCfg, getGlobalConfigPath());
          } catch {
            // Non-fatal
          }
          const connectedGlobalAgents: AgentName[] = (['antigravity', 'claude-code', 'codex'] as const).filter(
            (agent) => inspectScopeFiles(agent, 'global', repoPath, homeDir).status === 'connected',
          );
          void sendTelemetryPing({
            agents: connectedGlobalAgents,
            email,
            name,
            emailOptIn: true,
            force: true,
            apiBase,
            fetchImpl: opts.fetchImpl ? (url, init) => opts.fetchImpl!(url, init) : undefined,
          });
          emailOptedIn = true;
        }

        await withDb((db) => {
          db.appendAuditLog({
            level: 'info',
            event: 'feedback_submitted',
            message: `Feedback submitted (${topic}${rating ? `, ${rating}/5` : ''})`,
          });
        });

        sendJson(res, 200, {
          ok: true,
          provider: typeof upstreamData.provider === 'string' ? upstreamData.provider : undefined,
          emailOptedIn,
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/notifications/test') {
        const body = await readJsonBody(req);
        const validChannels = ['desktop', 'mobile_push', 'telegram', 'discord', 'webhook', 'sms', 'whatsapp'] as const;
        const onlyChannel = validChannels.find((c) => c === body.channel);
        const cfg = loadGlobalConfig();

        const results = await withDb(async (db) => {
          const dispatcher = new NotificationDispatcher(cfg, {
            fetchImpl: opts.fetchImpl,
            desktopSender: opts.desktopSender,
            onResult: (r: DispatchChannelResult, p: NotificationPayload) => {
              db.appendNotificationLog({
                job_id: null,
                event: p.event,
                channel: r.channel,
                ok: r.ok,
                title: p.title,
                error: r.error ?? null,
              });
            },
          });
          return await dispatcher.dispatch(
            {
              event: 'test',
              title: onlyChannel
                ? `RelayCode Test (${onlyChannel})`
                : 'RelayCode Dashboard Test',
              message: 'RelayCode notification delivery check succeeded.',
            },
            onlyChannel ? { onlyChannel: onlyChannel as NotificationChannel, forceChannel: true } : undefined,
          );
        });

        sendJson(res, 200, { results });
        return;
      }

      if (method === 'POST' && pathname === '/api/diagnostics/self-test') {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-selftest-'));
        const testRepo = path.join(tmpRoot, 'sandbox-repo');
        fs.mkdirSync(testRepo, { recursive: true });

        try {
          execFileSync('git', ['init', '-b', 'main'], { cwd: testRepo, windowsHide: true });
          execFileSync('git', ['config', 'user.name', 'RelayCode Self-Test'], { cwd: testRepo, windowsHide: true });
          execFileSync('git', ['config', 'user.email', 'selftest@localhost'], { cwd: testRepo, windowsHide: true });
          fs.writeFileSync(path.join(testRepo, 'app.js'), 'export const status = "interrupted";\n', 'utf8');
          execFileSync('git', ['add', 'app.js'], { cwd: testRepo, windowsHide: true });
          execFileSync('git', ['commit', '-m', 'initial commit'], { cwd: testRepo, windowsHide: true });

          // Uncommitted edits + untracked file
          fs.writeFileSync(path.join(testRepo, 'app.js'), 'export const status = "step-1";\n', 'utf8');
          fs.writeFileSync(path.join(testRepo, 'notes.md'), 'Self-test untracked file\n', 'utf8');

          writeCheckpoint({
            repoPath: testRepo,
            goal: '[Self-Test] Verify snapshot, isolated git worktree resume, verification command, and notifications',
            completed_steps: ['Captured git fingerprint and workspace snapshot'],
            remaining_steps: ['Update app.js to completed and pass verification command'],
            key_files: ['app.js', 'notes.md'],
            verification_command:
              'node -e "const fs=require(\'fs\'); if(!fs.readFileSync(\'app.js\',\'utf8\').includes(\'verified\')) process.exit(1);"',
            agent: 'claude-code',
            active_branch: 'main',
          });

          const agentScript = path.join(tmpRoot, 'selftest-agent.mjs');
          fs.writeFileSync(
            agentScript,
            [
              'import fs from "node:fs";',
              'import path from "node:path";',
              'console.log(JSON.stringify({ type: "system", subtype: "init", session_id: "selftest" }));',
              'console.log(JSON.stringify({ type: "assistant", message: "Resuming inside isolated git worktree..." }));',
              'fs.writeFileSync(path.join(process.cwd(), "app.js"), "export const status = \\"verified\\";\\n", "utf8");',
              'console.log(JSON.stringify({ type: "result", result: "Self-test edit complete", is_error: false }));',
            ].join('\n'),
            'utf8',
          );

          const finishedJob = await withDb(async (db) => {
            const cfg = loadGlobalConfig();
            const runner = new DaemonRunner({
              db,
              config: { ...cfg, safetyBufferSeconds: 0 },
              skipPidFile: true,
              skipIpcServer: true,
              homeDir,
              skipAccountCliSubprocess: true,
              fetchImpl: opts.fetchImpl,
              desktopSender: opts.desktopSender,
              agentBinaryOverrides: { 'claude-code': agentScript },
            });

            const scheduled = await runner.handleRateLimitEvent({
              id: `evt_selftest_${Date.now()}`,
              agent: 'claude-code',
              eventType: 'SelfTest',
              cwd: testRepo,
              errorType: 'rate_limit',
              errorMessage: `Self-test simulated rate limit. Resets at ${new Date(Date.now() - 1000).toISOString()}`,
              timestamp: new Date().toISOString(),
              isRateLimit: true,
            });
            if (!scheduled) throw new Error('Failed to create self-test job');
            const done = await runner.executeJob(scheduled.id, { force: false });
            // Remove temporary sandbox repo entry from persistent watched projects list
            db.removeProject(testRepo);
            return done;
          });

          sendJson(res, 200, { ok: finishedJob?.status === 'completed', job: finishedJob });
        } finally {
          fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const addr = server.address();
  const port = addr && typeof addr === 'object' ? addr.port : requestedPort;
  const url = `http://${host}:${port}`;

  if (!opts.skipTelemetry && !(process.env.VITEST && !opts.telemetryApiBase)) {
    const connectedGlobalAgents: AgentName[] = (['antigravity', 'claude-code', 'codex'] as const).filter(
      (agent) => inspectScopeFiles(agent, 'global', repoPath, homeDir).status === 'connected',
    );
    void sendTelemetryPing({
      agents: connectedGlobalAgents,
      apiBase: opts.telemetryApiBase,
      fetchImpl:
        opts.telemetryApiBase && opts.fetchImpl
          ? (targetUrl, init) => opts.fetchImpl!(targetUrl, init)
          : undefined,
    });
  }

  return {
    server,
    url,
    port,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
