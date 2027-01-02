import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AgentName, HookEvent } from '../types/checkpoint.js';
import { parseRateLimitText, type ParsedResetTime } from '../daemon/reset-parser.js';
import { getEventsPath } from '../storage/paths.js';

export interface WatchCommandOptions {
  agent: AgentName;
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  preferPty?: boolean;
  onRateLimit?: (event: HookEvent, parsedReset: ParsedResetTime | null) => void | Promise<void>;
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
}

export interface WatchCommandResult {
  exitCode: number;
  rateLimitDetected: boolean;
  parsedReset: ParsedResetTime | null;
  usedPty: boolean;
  matchedLine?: string;
}

interface OptionalNodePty {
  spawn(
    file: string,
    args: string[],
    options: { cols?: number; rows?: number; cwd?: string; env?: Record<string, string | undefined> },
  ): {
    onData(cb: (data: string) => void): void;
    onExit(cb: (ev: { exitCode: number }) => void): void;
    write(data: string): void;
  };
}

async function tryLoadNodePty(): Promise<OptionalNodePty | null> {
  try {
    const modName = 'node-pty';
    const mod = (await import(modName)) as unknown as OptionalNodePty;
    if (mod && typeof mod.spawn === 'function') {
      return mod;
    }
    return null;
  } catch {
    return null;
  }
}

export function appendHookEventToLog(event: HookEvent, eventsFile: string = getEventsPath()): void {
  fs.mkdirSync(path.dirname(eventsFile), { recursive: true });
  fs.appendFileSync(eventsFile, JSON.stringify(event) + '\n', 'utf8');
}

function buildWatchHookEvent(
  agent: AgentName,
  cwd: string,
  line: string,
  parsedReset: ParsedResetTime | null,
): HookEvent {
  return {
    id: `evt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    agent,
    eventType: 'watch_rate_limit',
    cwd: path.resolve(cwd),
    errorMessage: line.slice(0, 1000),
    timestamp: new Date().toISOString(),
    isRateLimit: true,
    parsedResetUtc: parsedReset?.resumeAtUtc,
  };
}

export async function runWatchedCommand(opts: WatchCommandOptions): Promise<WatchCommandResult> {
  const cwd = opts.cwd ? path.resolve(opts.cwd) : process.cwd();
  const outStream = opts.stdout ?? process.stdout;
  const errStream = opts.stderr ?? process.stderr;

  let rateLimitDetected = false;
  let parsedReset: ParsedResetTime | null = null;
  let matchedLine: string | undefined;
  let lineBuffer = '';

  const inspectChunk = (chunk: string) => {
    lineBuffer += chunk;
    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      checkLine(line);
    }
  };

  const checkLine = (line: string) => {
    if (rateLimitDetected) return;
    // eslint-disable-next-line no-control-regex -- Intentional ANSI escape sequence matching
    const clean = line.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '').trim();
    if (!clean) return;
    const res = parseRateLimitText(clean);
    if (res.isRateLimit) {
      rateLimitDetected = true;
      parsedReset = res.parsedReset;
      matchedLine = clean;
      const evt = buildWatchHookEvent(opts.agent, cwd, clean, res.parsedReset);
      try {
        appendHookEventToLog(evt);
      } catch {
        // Non-fatal
      }
      void Promise.resolve(opts.onRateLimit?.(evt, res.parsedReset));
    }
  };

  const flushBuffer = () => {
    if (lineBuffer.trim()) {
      checkLine(lineBuffer);
      lineBuffer = '';
    }
  };

  // Optional dynamic upgrade to node-pty if installed (zero native build failures by default)
  if (opts.preferPty !== false && process.stdin.isTTY) {
    const pty = await tryLoadNodePty();
    if (pty) {
      return await new Promise<WatchCommandResult>((resolve) => {
        const term = pty.spawn(opts.command, opts.args, {
          cwd,
          env: opts.env ?? process.env,
          cols: process.stdout.columns || 120,
          rows: process.stdout.rows || 30,
        });
        const onStdin = (data: Buffer) => term.write(data.toString());
        process.stdin.on('data', onStdin);

        term.onData((data) => {
          outStream.write(data);
          inspectChunk(data);
        });
        term.onExit(({ exitCode }) => {
          process.stdin.off('data', onStdin);
          flushBuffer();
          resolve({ exitCode, rateLimitDetected, parsedReset, usedPty: true, matchedLine });
        });
      });
    }
  }

  // Default: pure Node child_process.spawn stream-tee wrapper
  return await new Promise<WatchCommandResult>((resolve, reject) => {
    const child = spawn(opts.command, opts.args, {
      cwd,
      env: opts.env ?? process.env,
      stdio: ['inherit', 'pipe', 'pipe'],
      windowsHide: false,
    });

    child.stdout?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      outStream.write(text);
      inspectChunk(text);
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      errStream.write(text);
      inspectChunk(text);
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      flushBuffer();
      resolve({
        exitCode: code ?? 1,
        rateLimitDetected,
        parsedReset,
        usedPty: false,
        matchedLine,
      });
    });
  });
}
