import { execFile } from 'node:child_process';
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
    process.env.RELAYCODE_AGENT_BIN_CODEX?.trim() ||
    configuredBin?.trim() ||
    'codex'
  );
}

export class CodexAdapter implements AgentAdapter {
  readonly name = 'codex' as const;
  readonly displayName = 'OpenAI Codex';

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
      reason: 'OpenAI Codex does not expose a local quota probe CLI; relying on Stop hook and JSONL/watch detection',
    };
  }

  isRateLimitEvent(payload: unknown): RateLimitDetectionResult {
    if (!payload || typeof payload !== 'object') {
      return { isRateLimit: false, eventType: 'unknown' };
    }
    const obj = payload as Record<string, unknown>;
    const eventType = String(obj.type ?? obj.hook_event_name ?? obj.event ?? 'Stop');
    const errorObj = obj.error && typeof obj.error === 'object' ? (obj.error as Record<string, unknown>) : null;
    const errorMessage =
      typeof obj.error === 'string'
        ? obj.error
        : typeof errorObj?.message === 'string'
          ? errorObj.message
          : typeof obj.last_error === 'string'
            ? obj.last_error
            : typeof obj.message === 'string'
              ? obj.message
              : typeof obj.last_assistant_message === 'string'
                ? obj.last_assistant_message
                : undefined;
    const errorType =
      typeof errorObj?.code === 'string'
        ? errorObj.code
        : typeof obj.reason === 'string'
          ? obj.reason
          : undefined;
    const sessionId =
      typeof obj.session_id === 'string'
        ? obj.session_id
        : typeof obj.thread_id === 'string'
          ? obj.thread_id
          : undefined;
    const cwd = typeof obj.cwd === 'string' ? obj.cwd : undefined;

    const hit =
      (errorType !== undefined && /rate|quota|limit|429/i.test(errorType)) ||
      (errorMessage !== undefined && isRateLimitText(errorMessage));

    return {
      isRateLimit: Boolean(hit),
      eventType,
      errorType,
      errorMessage,
      sessionId,
      cwd,
      resetHintText: errorMessage,
    };
  }

  buildResumeCommand(opts: ResumeCommandOptions): SpawnSpec {
    const bin = resolveBinary(opts.binaryOverride, opts.globalConfig.agents.codex.bin);
    const effective = mergeEffectiveLimits(opts.globalConfig, opts.repoConfig ?? {});

    // NOTE: Never use the removed --full-auto flag.
    if (opts.inPlace) {
      return {
        command: bin,
        args: ['exec', 'resume', '--last', '--json', opts.prompt],
        cwd: opts.worktreePath,
      };
    }

    const args: string[] = [
      'exec',
      '--sandbox',
      effective.codexSandbox,
      '--json',
      '-C',
      opts.worktreePath,
    ];

    if (effective.codexSandbox === 'workspace-write' && effective.codexApprovalPolicy) {
      args.push('-c', `approval_policy="${effective.codexApprovalPolicy}"`);
    }

    args.push(opts.prompt);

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
        const type = String(obj.type ?? '');
        const sessionId =
          typeof obj.thread_id === 'string'
            ? obj.thread_id
            : typeof obj.session_id === 'string'
              ? obj.session_id
              : undefined;

        if (type === 'thread.started' || type === 'init') {
          return { type: 'init', sessionId, raw: obj };
        }
        if (type === 'turn.started') {
          return { type: 'turn', isTurnIncrement: true, raw: obj };
        }
        if (type === 'turn.completed') {
          return { type: 'result', text: 'Turn completed', raw: obj };
        }
        if (type === 'item.completed') {
          const item = obj.item as Record<string, unknown> | undefined;
          const text = typeof item?.text === 'string' ? item.text : undefined;
          return { type: 'text', text, raw: obj };
        }
        if (type === 'error' || type === 'turn.failed') {
          const errObj = obj.error as Record<string, unknown> | string | undefined;
          const msg =
            typeof errObj === 'string'
              ? errObj
              : typeof errObj?.message === 'string'
                ? errObj.message
                : String(obj.message ?? 'Codex error');
          if (isRateLimitText(msg)) {
            return { type: 'rate_limit', errorMessage: msg, isRateLimit: true, raw: obj };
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
      return {
        hooksFile: path.join(homeDir, '.codex', 'hooks.json'),
        tomlConfigFile: path.join(homeDir, '.codex', 'config.toml'),
        skillDir: path.join(homeDir, '.agents', 'skills', 'relaycode'),
      };
    }
    return {
      hooksFile: path.join(rootDir, '.codex', 'hooks.json'),
      skillDir: path.join(rootDir, '.agents', 'skills', 'relaycode'),
    };
  }
}
