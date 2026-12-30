import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

// NOTE: Keep this module completely free of node:sqlite, commander, and MCP SDK imports
// so editor/CLI hooks finish in <150ms with zero warnings and always exit 0.

type AgentName = 'antigravity' | 'claude-code' | 'codex';

const RATE_LIMIT_RE =
  /\brate[_\s-]?limit|\boverloaded(?:_error)?\b|\bquota(?:\s+exceeded|\s+exhausted|\s+limit|\s+reached)?\b|\bcredit(?:s)?\s+(?:cap|limit|exhausted|depleted)\b|\busage\s+limit|\b5[-\s]?hour\s+(?:limit|quota|cap|window)\b|\btoo\s+many\s+requests\b|\b429\b|\bresource[_\s-]?exhausted\b|\blimit\s+reached\b/i;

function getRelaycodeHome(): string {
  const envHome = process.env.RELAYCODE_HOME?.trim();
  return envHome ? path.resolve(envHome) : path.join(os.homedir(), '.relaycode');
}

function parseAgentFlag(argv: string[]): AgentName {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    let val: string | undefined;
    if (arg === '--agent' && argv[i + 1]) {
      val = argv[i + 1];
    } else if (arg?.startsWith('--agent=')) {
      val = arg.slice('--agent='.length);
    }
    if (val) {
      const lower = val.toLowerCase();
      if (lower === 'antigravity' || lower === 'agy') return 'antigravity';
      if (lower === 'claude-code' || lower === 'claude') return 'claude-code';
      if (lower === 'codex') return 'codex';
    }
  }
  return 'antigravity';
}

function parseEventFlag(argv: string[]): string | undefined {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--event' && argv[i + 1]) return argv[i + 1];
    if (arg?.startsWith('--event=')) return arg.slice('--event='.length);
  }
  return undefined;
}

function readStdinWithTimeout(timeoutMs: number): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    let settled = false;
    const chunks: Buffer[] = [];
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      process.stdin.removeAllListeners('data');
      process.stdin.removeAllListeners('end');
      process.stdin.removeAllListeners('error');
      try {
        process.stdin.pause();
      } catch {
        // Ignore
      }
      resolve(Buffer.concat(chunks).toString('utf8'));
    };

    const timer = setTimeout(finish, timeoutMs);
    timer.unref?.();

    process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
    process.stdin.on('end', finish);
    process.stdin.on('error', finish);
    process.stdin.resume();
  });
}

function normalizeEvent(agent: AgentName, raw: Record<string, unknown> | null, eventFlag?: string) {
  const obj = raw ?? {};
  const eventType = String(
    eventFlag ?? obj.hookEventName ?? obj.hook_event_name ?? obj.event ?? obj.type ?? 'unknown',
  );
  const cwd =
    typeof obj.cwd === 'string' && obj.cwd.trim()
      ? obj.cwd
      : Array.isArray(obj.workspacePaths) && typeof obj.workspacePaths[0] === 'string'
        ? obj.workspacePaths[0]
        : process.cwd();
  const sessionId =
    typeof obj.session_id === 'string'
      ? obj.session_id
      : typeof obj.sessionId === 'string'
        ? obj.sessionId
        : typeof obj.thread_id === 'string'
          ? obj.thread_id
          : undefined;
  const conversationId =
    typeof obj.conversationId === 'string' ? obj.conversationId : undefined;
  const terminationReason =
    typeof obj.terminationReason === 'string' ? obj.terminationReason : undefined;

  const errorObj = obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
  const errorType =
    typeof obj.error_type === 'string'
      ? obj.error_type
      : typeof errorObj?.type === 'string'
        ? errorObj.type
        : typeof errorObj?.code === 'string'
          ? errorObj.code
          : terminationReason;
  const errorMessage =
    typeof obj.error_message === 'string'
      ? obj.error_message
      : typeof obj.error === 'string'
        ? obj.error
        : typeof errorObj?.message === 'string'
          ? errorObj.message
          : typeof obj.last_error === 'string'
            ? obj.last_error
            : typeof obj.message === 'string'
              ? obj.message
              : undefined;

  const combinedText = [eventType, errorType, errorMessage, terminationReason]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .join(' ');
  const isRateLimit =
    terminationReason === 'MAX_TOKEN_BUDGET_EXCEEDED' ||
    terminationReason === 'RESOURCE_EXHAUSTED' ||
    RATE_LIMIT_RE.test(combinedText);

  return {
    id: `evt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    agent,
    eventType,
    cwd,
    sessionId,
    conversationId,
    errorType,
    errorMessage,
    terminationReason,
    rawPayload: obj,
    timestamp: new Date().toISOString(),
    isRateLimit,
  };
}

function isAutoStartEnabled(home: string): boolean {
  try {
    const cfgPath = path.join(home, 'config.json');
    if (!fs.existsSync(cfgPath)) return true;
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      daemon?: { autoStart?: boolean };
    };
    return cfg.daemon?.autoStart !== false;
  } catch {
    return true;
  }
}

function isDaemonPidAlive(home: string): boolean {
  try {
    const pidFile = path.join(home, 'daemon.pid');
    if (!fs.existsSync(pidFile)) return false;
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function pingDaemonIpc(home: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const portFile = path.join(home, 'daemon.port');
      if (!fs.existsSync(portFile)) {
        resolve(false);
        return;
      }
      const port = Number(fs.readFileSync(portFile, 'utf8').trim());
      if (!Number.isInteger(port) || port <= 0) {
        resolve(false);
        return;
      }
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/ping',
          method: 'POST',
          timeout: 60,
        },
        (res) => {
          res.resume();
          resolve(res.statusCode === 200);
        },
      );
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.on('error', () => resolve(false));
      req.end();
    } catch {
      resolve(false);
    }
  });
}

function spawnDetachedDaemon(entryScript: string): void {
  try {
    if (!entryScript || !fs.existsSync(entryScript)) return;
    const child = spawn(process.execPath, [entryScript, 'daemon', 'run'], {
      detached: true,
      stdio: 'ignore',
      env: process.env,
      windowsHide: true,
    });
    child.unref();
  } catch {
    // Non-fatal
  }
}

export async function runHookEvent(argv: string[] = process.argv.slice(2)): Promise<void> {
  const agent = parseAgentFlag(argv);
  const eventFlag = parseEventFlag(argv);
  try {
    const stdinText = await readStdinWithTimeout(50);
    let parsed: Record<string, unknown> | null = null;
    if (stdinText.trim()) {
      try {
        const candidate: unknown = JSON.parse(stdinText);
        if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
          parsed = candidate as Record<string, unknown>;
        }
      } catch {
        // Store raw non-JSON input safely as message
        parsed = { message: stdinText.trim().slice(0, 1000) };
      }
    }

    const event = normalizeEvent(agent, parsed, eventFlag);
    const home = getRelaycodeHome();
    fs.mkdirSync(home, { recursive: true });
    fs.appendFileSync(path.join(home, 'events.jsonl'), JSON.stringify(event) + '\n', 'utf8');

    if (event.isRateLimit) {
      const pinged = await pingDaemonIpc(home);
      if (!pinged && isAutoStartEnabled(home) && !isDaemonPidAlive(home)) {
        const entryScript = process.argv[1] ?? '';
        spawnDetachedDaemon(entryScript);
      }
    }
  } catch {
    // Always swallow errors so hooks never block or break editors/CLIs
  }

  // Antigravity expects strict protojson on stdout for all hooks
  if (agent === 'antigravity') {
    process.stdout.write('{}\n');
  }
  process.exitCode = 0;
}
