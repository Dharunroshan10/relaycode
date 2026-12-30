import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AgentName } from '../types/checkpoint.js';

export interface ProjectRunnerInfo {
  agent: AgentName;
  appLabel: string;
  state: 'running' | 'active' | 'recent';
  lastSeenAt: string;
  taskPreview?: string;
}

export interface DiscoveredProject {
  path: string;
  name: string;
  runners: ProjectRunnerInfo[];
  lastSeenAt: string;
}

type SqliteModule = {
  DatabaseSync: new (path: string, opts?: { readOnly?: boolean }) => {
    prepare(sql: string): { all(...params: unknown[]): Record<string, unknown>[] };
    close(): void;
  };
};

let cachedSqlite: SqliteModule | null = null;

async function loadReadOnlySqlite(): Promise<SqliteModule> {
  if (cachedSqlite) return cachedSqlite;
  const orig = process.emitWarning;
  process.emitWarning = ((warning: string | Error, ...args: unknown[]) => {
    const msg = typeof warning === 'string' ? warning : warning?.message ?? '';
    if (msg.includes('SQLite is an experimental feature')) return;
    return (orig as (...a: unknown[]) => void).call(process, warning, ...args);
  }) as typeof process.emitWarning;
  try {
    cachedSqlite = (await import('node:sqlite')) as unknown as SqliteModule;
    return cachedSqlite;
  } finally {
    process.emitWarning = orig;
  }
}

function normalizePathKey(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isIgnoredSystemPath(p: string): boolean {
  const norm = p.replace(/\\/g, '/').toLowerCase();
  if (norm.endsWith('/windows/system32') || norm.endsWith('/appdata/local/programs/antigravity ide')) {
    return true;
  }
  const homeNorm = os.homedir().replace(/\\/g, '/').toLowerCase();
  return norm === homeNorm;
}

function parseWorkspaceUri(uri: string): string | null {
  try {
    if (uri.startsWith('file://')) {
      const parsed = fileURLToPath(uri);
      // Capitalize Windows drive letter cleanly (c:\ -> C:\)
      if (process.platform === 'win32' && /^[a-z]:/.test(parsed)) {
        return parsed.charAt(0).toUpperCase() + parsed.slice(1);
      }
      return path.resolve(parsed);
    }
    return path.resolve(uri);
  } catch {
    return null;
  }
}

function isPresenceLocked(presenceDir: string, conversationId: string): boolean {
  const lockFile = path.join(presenceDir, `${conversationId}.lock`);
  if (!fs.existsSync(lockFile)) return false;
  try {
    const fd = fs.openSync(lockFile, 'r+');
    fs.closeSync(fd);
    return false;
  } catch (err) {
    const code = (err as { code?: string }).code;
    return code === 'EBUSY' || code === 'EACCES' || code === 'EPERM';
  }
}

function parseTimestampMs(raw: string): number {
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : 0;
}

function stateRank(state: ProjectRunnerInfo['state']): number {
  if (state === 'running') return 3;
  if (state === 'active') return 2;
  return 1;
}

export async function discoverIdeProjects(
  homeDir: string = os.homedir(),
  nowMs: number = Date.now(),
): Promise<DiscoveredProject[]> {
  const map = new Map<string, DiscoveredProject>();

  const upsertRunner = (rawPath: string, runner: ProjectRunnerInfo) => {
    if (!rawPath || isIgnoredSystemPath(rawPath)) return;
    if (!fs.existsSync(rawPath)) return;
    const resolved =
      process.platform === 'win32' && /^[a-z]:/.test(path.resolve(rawPath))
        ? path.resolve(rawPath).charAt(0).toUpperCase() + path.resolve(rawPath).slice(1)
        : path.resolve(rawPath);
    const key = normalizePathKey(resolved);

    let entry = map.get(key);
    if (!entry) {
      entry = {
        path: resolved,
        name: path.basename(resolved) || resolved,
        runners: [],
        lastSeenAt: runner.lastSeenAt,
      };
      map.set(key, entry);
    }

    if (parseTimestampMs(runner.lastSeenAt) > parseTimestampMs(entry.lastSeenAt)) {
      entry.lastSeenAt = runner.lastSeenAt;
    }

    const existing = entry.runners.find((r) => r.agent === runner.agent);
    if (!existing) {
      entry.runners.push(runner);
    } else {
      if (stateRank(runner.state) > stateRank(existing.state)) {
        existing.state = runner.state;
      }
      if (parseTimestampMs(runner.lastSeenAt) > parseTimestampMs(existing.lastSeenAt)) {
        existing.lastSeenAt = runner.lastSeenAt;
        if (runner.taskPreview) existing.taskPreview = runner.taskPreview;
      } else if (!existing.taskPreview && runner.taskPreview) {
        existing.taskPreview = runner.taskPreview;
      }
    }
  };

  // 1. Google Antigravity (conversation_summaries.db + presence locks)
  const convDbPath = path.join(homeDir, '.gemini', 'antigravity', 'conversation_summaries.db');
  const presenceDir = path.join(homeDir, '.gemini', 'antigravity', 'presence');
  if (fs.existsSync(convDbPath)) {
    try {
      const { DatabaseSync } = await loadReadOnlySqlite();
      const db = new DatabaseSync(convDbPath, { readOnly: true });
      try {
        const rows = db
          .prepare(
            `SELECT conversation_id, workspace_uris, status, not_fully_idle, last_modified_time, preview
             FROM conversation_summaries
             WHERE workspace_uris != '' AND workspace_uris != '[]'
             ORDER BY last_modified_time DESC
             LIMIT 60`,
          )
          .all();

        for (const row of rows) {
          const convId = String(row.conversation_id ?? '');
          const urisRaw = String(row.workspace_uris ?? '');
          const status = String(row.status ?? '');
          const notIdle = Number(row.not_fully_idle ?? 0) === 1;
          const modifiedRaw = String(row.last_modified_time ?? '');
          const preview = String(row.preview ?? '').trim();

          let uris: string[] = [];
          try {
            const parsed: unknown = JSON.parse(urisRaw);
            if (Array.isArray(parsed)) {
              uris = parsed.filter((u): u is string => typeof u === 'string');
            }
          } catch {
            continue;
          }

          const modifiedMs = parseTimestampMs(modifiedRaw);
          const ageMs = modifiedMs > 0 ? Math.max(0, nowMs - modifiedMs) : Number.MAX_SAFE_INTEGER;
          const locked = convId ? isPresenceLocked(presenceDir, convId) : false;

          let state: ProjectRunnerInfo['state'] = 'recent';
          if (status === 'CASCADE_RUN_STATUS_RUNNING' || notIdle || locked) {
            state = 'running';
          } else if (ageMs <= 6 * 3600_000) {
            state = 'active';
          }

          const isoTs = modifiedMs > 0 ? new Date(modifiedMs).toISOString() : new Date(nowMs).toISOString();
          for (const uri of uris) {
            const fsPath = parseWorkspaceUri(uri);
            if (!fsPath) continue;
            upsertRunner(fsPath, {
              agent: 'antigravity',
              appLabel: 'Antigravity',
              state,
              lastSeenAt: isoTs,
              taskPreview: preview || undefined,
            });
          }
        }
      } finally {
        db.close();
      }
    } catch {
      // Non-fatal if Antigravity DB is temporarily locked or older schema
    }
  }

  // 2. Claude Code (~/.claude/sessions/*.json + ~/.claude.json projects)
  const claudeSessDir = path.join(homeDir, '.claude', 'sessions');
  if (fs.existsSync(claudeSessDir)) {
    try {
      for (const file of fs.readdirSync(claudeSessDir)) {
        if (!file.endsWith('.json')) continue;
        const full = path.join(claudeSessDir, file);
        const st = fs.statSync(full);
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as Record<string, unknown>;
        const cwd = typeof parsed.cwd === 'string' ? parsed.cwd : undefined;
        const pid = typeof parsed.pid === 'number' ? parsed.pid : undefined;
        let alive = false;
        if (pid) {
          try {
            process.kill(pid, 0);
            alive = true;
          } catch {
            alive = false;
          }
        }
        if (cwd) {
          upsertRunner(cwd, {
            agent: 'claude-code',
            appLabel: 'Claude Code',
            state: alive ? 'running' : 'active',
            lastSeenAt: st.mtime.toISOString(),
          });
        }
      }
    } catch {
      // Ignore
    }
  }

  const claudeJsonPath = path.join(homeDir, '.claude.json');
  if (fs.existsSync(claudeJsonPath)) {
    try {
      const st = fs.statSync(claudeJsonPath);
      const parsed = JSON.parse(fs.readFileSync(claudeJsonPath, 'utf8')) as Record<string, unknown>;
      if (parsed.projects && typeof parsed.projects === 'object') {
        for (const projPath of Object.keys(parsed.projects as Record<string, unknown>)) {
          upsertRunner(projPath, {
            agent: 'claude-code',
            appLabel: 'Claude Code',
            state: 'recent',
            lastSeenAt: st.mtime.toISOString(),
          });
        }
      }
    } catch {
      // Ignore
    }
  }

  // 3. OpenAI Codex (~/.codex/.codex-global-state.json -> local-projects)
  const codexStatePath = path.join(homeDir, '.codex', '.codex-global-state.json');
  if (fs.existsSync(codexStatePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(codexStatePath, 'utf8')) as Record<string, unknown>;
      const localProjects = parsed['local-projects'];
      const selectedObj = parsed['electron-owner-value:selected-project:signed-out'] as
        | { projectId?: string }
        | undefined;
      if (localProjects && typeof localProjects === 'object') {
        for (const [id, projVal] of Object.entries(localProjects as Record<string, unknown>)) {
          if (!projVal || typeof projVal !== 'object') continue;
          const pObj = projVal as Record<string, unknown>;
          const roots = Array.isArray(pObj.rootPaths) ? pObj.rootPaths : [];
          const updatedMs =
            typeof pObj.updatedAt === 'number' && Number.isFinite(pObj.updatedAt)
              ? pObj.updatedAt
              : Date.now();
          const isSelected = selectedObj?.projectId === id;
          for (const root of roots) {
            if (typeof root !== 'string') continue;
            upsertRunner(root, {
              agent: 'codex',
              appLabel: 'Codex',
              state: isSelected ? 'active' : 'recent',
              lastSeenAt: new Date(updatedMs).toISOString(),
            });
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const aMax = Math.max(0, ...a.runners.map((r) => stateRank(r.state)));
    const bMax = Math.max(0, ...b.runners.map((r) => stateRank(r.state)));
    if (aMax !== bMax) return bMax - aMax;
    return parseTimestampMs(b.lastSeenAt) - parseTimestampMs(a.lastSeenAt);
  });
}
