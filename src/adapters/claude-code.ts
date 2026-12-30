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
import { isRateLimitText } from '../daemon/reset-parser.js';
import { mergeEffectiveLimits } from '../storage/config.js';

const execFileAsync = promisify(execFile);

function resolveBinary(override?: string, configuredBin?: string): string {
  return (
    override?.trim() ||
    process.env.RELAYCODE_AGENT_BIN_CLAUDE_CODE?.trim() ||
    configuredBin?.trim() ||
    'claude'
  );
}

export class ClaudeCodeAdapter implements AgentAdapter {
  readonly name = 'claude-code' as const;
  readonly displayName = 'Claude Code';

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
        // Optional
      }
      return { installed: true, binaryPath, version };
    } catch {
      return { installed: false, binaryPath: null, version: null, details: `${bin} not found on PATH` };
    }
  }

  async probeQuota(): Promise<QuotaProbeResult> {
    return {
      available: 'unknown',
      reason: 'Claude Code does not expose a local quota probe CLI; relying on StopFailure hook and reset parser',
    };
  }

  isRateLimitEvent(payload: unknown): RateLimitDetectionResult {
    if (!payload || typeof payload !== 'object') {
      return { isRateLimit: false, eventType: 'unknown' };
    }
    const obj = payload as Record<string, unknown>;
    const eventType = String(obj.hook_event_name ?? obj.hookEventName ?? obj.event ?? 'StopFailure');
    const errorType =
      typeof obj.error_type === 'string'
        ? obj.error_type
        : typeof obj.error === 'string'
          ? obj.error
          : undefined;
    const errorDetails =
      obj.error && typeof obj.error === 'object'
        ? JSON.stringify(obj.error)
        : undefined;
    const errorMessage =
      typeof obj.error_message === 'string'
        ? obj.error_message
        : typeof obj.message === 'string'
          ? obj.message
          : typeof obj.error === 'string'
            ? obj.error
            : errorDetails;
    const sessionId = typeof obj.session_id === 'string' ? obj.session_id : undefined;
    const cwd = typeof obj.cwd === 'string' ? obj.cwd : undefined;

    const matcherHit =
      (errorType !== undefined && /rate_limit|overloaded/i.test(errorType)) ||
      (errorMessage !== undefined && /rate_limit|overloaded/i.test(errorMessage));
    const textHit = errorMessage ? isRateLimitText(errorMessage) : false;

    return {
      isRateLimit: Boolean(matcherHit || textHit),
      eventType,
      errorType,
      errorMessage,
      sessionId,
      cwd,
      resetHintText: errorMessage,
    };
  }

  buildResumeCommand(opts: ResumeCommandOptions): SpawnSpec {
    const bin = resolveBinary(opts.binaryOverride, opts.globalConfig.agents.claudeCode.bin);
    const effective = mergeEffectiveLimits(opts.globalConfig, opts.repoConfig ?? {});
    const args: string[] = ['-p'];

    // Only use --resume/--continue when resuming in-place in the original directory.
    // In a new isolated git worktree path, seed a fresh -p session with .relaycode/checkpoint.json.
    if (opts.inPlace) {
      if (opts.sessionId) {
        args.push('--resume', opts.sessionId);
      } else {
        args.push('--continue');
      }
    }

    args.push(opts.prompt);

    if (effective.claudeAllowedTools.length > 0) {
      args.push('--allowedTools', effective.claudeAllowedTools.join(','));
    }

    const mcpCandidate =
      opts.mcpConfigPath ??
      opts.repoConfig?.agents?.claudeCode?.mcpConfigPath ??
      path.join(opts.repoPath, '.mcp.json');
    if (mcpCandidate && fs.existsSync(mcpCandidate)) {
      args.push('--mcp-config', mcpCandidate);
    }

    args.push(
      '--permission-mode',
      'dontAsk',
      '--max-turns',
      String(opts.maxTurns),
      '--output-format',
      'stream-json',
    );

    return {
      command: bin,
      args,
      cwd: opts.worktreePath,
      env: {
        CLAUDE_CODE_RESUME_INTERRUPTED_TURN: '1',
      },
    };
  }

  parseStreamLine(line: string): StreamEvent | null {
    const trimmed = line.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('{')) {
      try {
        const obj = JSON.parse(trimmed) as Record<string, unknown>;
        const type = String(obj.type ?? '');
        const sessionId = typeof obj.session_id === 'string' ? obj.session_id : undefined;

        if (type === 'system' && obj.subtype === 'init') {
          return { type: 'init', sessionId, raw: obj };
        }
        if (type === 'assistant') {
          return { type: 'turn', isTurnIncrement: true, sessionId, raw: obj };
        }
        if (type === 'tool_use') {
          return { type: 'tool_use', raw: obj };
        }
        if (type === 'result') {
          const isError = obj.is_error === true;
          const resultText = typeof obj.result === 'string' ? obj.result : undefined;
          if (isError && resultText && isRateLimitText(resultText)) {
            return { type: 'rate_limit', errorMessage: resultText, isRateLimit: true, sessionId, raw: obj };
          }
          if (isError) {
            return { type: 'error', errorMessage: resultText ?? 'Claude result error', sessionId, raw: obj };
          }
          return { type: 'result', text: resultText, sessionId, raw: obj };
        }
        if (type === 'error') {
          const errObj = obj.error as Record<string, unknown> | string | undefined;
          const msg =
            typeof errObj === 'string'
              ? errObj
              : typeof errObj?.message === 'string'
                ? errObj.message
                : String(obj.message ?? '');
          const errType = typeof errObj === 'object' && typeof errObj?.type === 'string' ? errObj.type : '';
          if (/rate_limit|overloaded/i.test(errType) || isRateLimitText(msg)) {
            return { type: 'rate_limit', errorMessage: msg || errType, isRateLimit: true, raw: obj };
          }
          return { type: 'error', errorMessage: msg, raw: obj };
        }
      } catch {
        // Fall through
      }
    }

    if (isRateLimitText(trimmed)) {
      return { type: 'rate_limit', errorMessage: trimmed, isRateLimit: true };
    }
    return { type: 'text', text: trimmed };
  }

  getConfigPaths(scope: 'project' | 'global', rootDir: string, homeDir: string): AdapterConfigPaths {
    if (scope === 'global') {
      const base = path.join(homeDir, '.claude');
      return {
        hooksFile: path.join(base, 'settings.json'),
        mcpConfigFile: path.join(base, '.mcp.json'),
        skillDir: path.join(base, 'skills', 'relaycode'),
      };
    }
    return {
      hooksFile: path.join(rootDir, '.claude', 'settings.json'),
      mcpConfigFile: path.join(rootDir, '.mcp.json'),
      skillDir: path.join(rootDir, '.claude', 'skills', 'relaycode'),
    };
  }
}
