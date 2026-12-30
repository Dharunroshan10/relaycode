import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AdapterConfigPaths,
  AgentAdapter,
  AgentDetectionResult,
  QuotaProbeResult,
  RateLimitDetectionResult,
  ResumeCommandOptions,
  SpawnSpec,
  StreamEvent,
} from '../types/adapter.js';
import { isRateLimitText, parseResetTime } from '../daemon/reset-parser.js';
import { mergeEffectiveLimits } from '../storage/config.js';

const execFileAsync = promisify(execFile);

function resolveBinary(override?: string, configuredBin?: string): string {
  return (
    override?.trim() ||
    process.env.RELAYCODE_AGENT_BIN_ANTIGRAVITY?.trim() ||
    configuredBin?.trim() ||
    'agy'
  );
}

function extractQuotaInfoFromJson(raw: unknown): QuotaProbeResult {
  if (!raw || typeof raw !== 'object') {
    return { available: 'unknown', raw };
  }
  const obj = raw as Record<string, unknown>;

  // Handle common shapes of `agy usage --json`
  const windows: Array<Record<string, unknown>> = [];
  if (Array.isArray(obj.windows)) {
    for (const w of obj.windows) {
      if (w && typeof w === 'object') windows.push(w as Record<string, unknown>);
    }
  }
  for (const key of ['fiveHour', 'five_hour', '5h', 'shortWindow', 'quota', 'primary']) {
    if (obj[key] && typeof obj[key] === 'object') {
      windows.push(obj[key] as Record<string, unknown>);
    }
  }
  windows.push(obj);

  let lowestPct: number | undefined;
  let resetAtUtc: string | undefined;
  let windowLabel: string | undefined;

  for (const w of windows) {
    const remPctRaw =
      w.remainingPercent ?? w.remaining_percent ?? w.percentRemaining ?? w.remaining_pct;
    if (typeof remPctRaw === 'number' && Number.isFinite(remPctRaw)) {
      if (lowestPct === undefined || remPctRaw < lowestPct) {
        lowestPct = remPctRaw;
        windowLabel = typeof w.label === 'string' ? w.label : typeof w.window === 'string' ? w.window : undefined;
      }
    }
    const usedPctRaw = w.usedPercent ?? w.used_percent;
    if (lowestPct === undefined && typeof usedPctRaw === 'number' && Number.isFinite(usedPctRaw)) {
      lowestPct = Math.max(0, 100 - usedPctRaw);
    }

    const resetCandidate =
      w.resetAt ?? w.reset_at ?? w.resetsAt ?? w.resets_at ?? w.resetTime ?? w.reset_time ?? w.countdown;
    if (!resetAtUtc && (typeof resetCandidate === 'string' || typeof resetCandidate === 'number')) {
      const parsed = parseResetTime(resetCandidate);
      if (parsed) {
        resetAtUtc = parsed.resumeAtUtc;
      }
    }
  }

  if (lowestPct !== undefined) {
    return {
      available: lowestPct > 0,
      remainingPercent: lowestPct,
      resetAtUtc,
      windowLabel,
      raw,
    };
  }

  if (typeof obj.available === 'boolean') {
    return {
      available: obj.available,
      resetAtUtc,
      reason: typeof obj.reason === 'string' ? obj.reason : undefined,
      raw,
    };
  }

  return { available: 'unknown', resetAtUtc, raw };
}

export class AntigravityAdapter implements AgentAdapter {
  readonly name = 'antigravity' as const;
  readonly displayName = 'Google Antigravity';

  async detectInstalled(): Promise<AgentDetectionResult> {
    const bin = resolveBinary();
    const lookupCmd = process.platform === 'win32' ? 'where' : 'which';
    try {
      const { stdout } = await execFileAsync(lookupCmd, [bin], {
        timeout: 5_000,
        windowsHide: true,
      });
      const binaryPath = stdout.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? bin;
      let version: string | null = null;
      try {
        const ver = await execFileAsync(bin, ['--version'], {
          timeout: 5_000,
          windowsHide: true,
        });
        version = (ver.stdout || ver.stderr).trim().split(/\r?\n/)[0] ?? null;
      } catch {
        // Version flag is optional
      }
      return { installed: true, binaryPath, version };
    } catch {
      return { installed: false, binaryPath: null, version: null, details: `${bin} not found on PATH` };
    }
  }

  async probeQuota(cwd?: string): Promise<QuotaProbeResult> {
    const bin = resolveBinary();
    try {
      const { stdout, stderr } = await execFileAsync(bin, ['usage', '--json'], {
        cwd,
        timeout: 5_000,
        windowsHide: true,
      });
      const text = stdout.trim();
      if (!text) {
        return {
          available: 'unknown',
          reason: stderr.trim() || 'Empty output from agy usage --json',
        };
      }
      const parsed: unknown = JSON.parse(text);
      return extractQuotaInfoFromJson(parsed);
    } catch (err) {
      const e = err as { code?: string; stderr?: string; stdout?: string; message?: string };
      if (e.code === 'ENOENT') {
        return { available: 'unknown', reason: `${bin} CLI not installed` };
      }
      const combined = `${e.stderr ?? ''} ${e.stdout ?? ''} ${e.message ?? ''}`.trim();
      if (/api[_\s-]?key|unsupported|unknown command|not logged in/i.test(combined)) {
        return {
          available: 'unknown',
          reason: 'agy usage unavailable (likely using raw Gemini API key or older CLI)',
        };
      }
      return {
        available: 'unknown',
        reason: combined.slice(0, 200) || 'agy usage probe failed',
      };
    }
  }

  isRateLimitEvent(payload: unknown): RateLimitDetectionResult {
    if (!payload || typeof payload !== 'object') {
      return { isRateLimit: false, eventType: 'unknown' };
    }
    const obj = payload as Record<string, unknown>;
    const eventType = String(obj.hookEventName ?? obj.event ?? obj.type ?? 'unknown');
    const terminationReason =
      typeof obj.terminationReason === 'string' ? obj.terminationReason : undefined;
    const errorMessage =
      typeof obj.error === 'string'
        ? obj.error
        : typeof obj.errorMessage === 'string'
          ? obj.errorMessage
          : typeof obj.message === 'string'
            ? obj.message
            : undefined;
    const conversationId =
      typeof obj.conversationId === 'string' ? obj.conversationId : undefined;
    const sessionId =
      typeof obj.sessionId === 'string'
        ? obj.sessionId
        : conversationId;
    const cwd = typeof obj.cwd === 'string' ? obj.cwd : undefined;

    const reasonHit =
      terminationReason === 'MAX_TOKEN_BUDGET_EXCEEDED' ||
      terminationReason === 'RESOURCE_EXHAUSTED' ||
      (terminationReason !== undefined && /rate|quota|limit/i.test(terminationReason));

    const msgHit = errorMessage ? isRateLimitText(errorMessage) : false;

    return {
      isRateLimit: Boolean(reasonHit || msgHit),
      eventType,
      errorType: terminationReason,
      errorMessage,
      sessionId,
      conversationId,
      cwd,
      terminationReason,
      resetHintText: errorMessage,
    };
  }

  buildResumeCommand(opts: ResumeCommandOptions): SpawnSpec {
    const bin = resolveBinary(opts.binaryOverride, opts.globalConfig.agents.antigravity.bin);
    const effective = mergeEffectiveLimits(opts.globalConfig, opts.repoConfig ?? {});
    const args: string[] = [];

    if (opts.inPlace && opts.sessionId) {
      args.push('-c');
    }
    args.push('-p', opts.prompt, '--output-format', 'stream-json');

    // NEVER pass --dangerously-skip-permissions unless explicitly opted in
    if (effective.antigravityDangerouslySkipPermissions) {
      args.push('--dangerously-skip-permissions');
    }

    return {
      command: bin,
      args,
      cwd: opts.worktreePath,
    };
  }

  parseStreamLine(line: string): StreamEvent | null {
    const trimmed = line.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        const type = String(obj.type ?? obj.event ?? '');
        const sessionId =
          typeof obj.conversationId === 'string'
            ? obj.conversationId
            : typeof obj.session_id === 'string'
              ? obj.session_id
              : undefined;

        if (type === 'init') {
          return { type: 'init', sessionId, raw: obj };
        }
        if (type === 'step_update') {
          const text =
            typeof obj.message === 'string'
              ? obj.message
              : typeof obj.summary === 'string'
                ? obj.summary
                : undefined;
          const isTurn = obj.stepType === 'model' || obj.kind === 'turn' || obj.turnComplete === true;
          return { type: 'turn', text, isTurnIncrement: isTurn, raw: obj };
        }
        if (type === 'result') {
          const errStr = typeof obj.error === 'string' ? obj.error : undefined;
          if (errStr && isRateLimitText(errStr)) {
            return { type: 'rate_limit', errorMessage: errStr, isRateLimit: true, raw: obj };
          }
          if (errStr) {
            return { type: 'error', errorMessage: errStr, raw: obj };
          }
          return {
            type: 'result',
            text: typeof obj.result === 'string' ? obj.result : undefined,
            isTurnIncrement: true,
            raw: obj,
          };
        }
        if (type === 'error') {
          const msg = String(obj.error ?? obj.message ?? '');
          if (isRateLimitText(msg)) {
            return { type: 'rate_limit', errorMessage: msg, isRateLimit: true, raw: obj };
          }
          return { type: 'error', errorMessage: msg, raw: obj };
        }
      } catch {
        // Fall through to plain-text handling
      }
    }

    if (isRateLimitText(trimmed)) {
      return { type: 'rate_limit', errorMessage: trimmed, isRateLimit: true };
    }
    return { type: 'text', text: trimmed };
  }

  getConfigPaths(scope: 'project' | 'global', rootDir: string, homeDir: string): AdapterConfigPaths {
    if (scope === 'global') {
      // Per AGENTS.md: NEVER put hooks in ~/.gemini/antigravity-cli/settings.json
      const base = path.join(homeDir, '.gemini', 'config');
      return {
        hooksFile: path.join(base, 'hooks.json'),
        mcpConfigFile: path.join(base, 'mcp_config.json'),
        skillDir: path.join(base, 'skills', 'relaycode'),
      };
    }
    const base = path.join(rootDir, '.agents');
    return {
      hooksFile: path.join(base, 'hooks.json'),
      mcpConfigFile: path.join(base, 'mcp_config.json'),
      skillDir: path.join(base, 'skills', 'relaycode'),
    };
  }
}

export function findWorkspaceMcpConfig(repoPath: string): string | null {
  const candidates = [
    path.join(repoPath, '.mcp.json'),
    path.join(repoPath, '.agents', 'mcp_config.json'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}
