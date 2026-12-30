import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AntigravityAdapter } from '../src/adapters/antigravity.js';
import { ClaudeCodeAdapter } from '../src/adapters/claude-code.js';
import { CodexAdapter } from '../src/adapters/codex.js';
import { runWatchedCommand } from '../src/adapters/pty-wrapper.js';
import { getDefaultGlobalConfig } from '../src/storage/config.js';

const execFileAsync = promisify(execFile);

describe('Platform Adapters, PTY Wrapper & Fast Hook Relay', () => {
  let relayHome: string;
  let tmpRepo: string;
  const origHome = process.env.RELAYCODE_HOME;

  beforeEach(() => {
    relayHome = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-hook-home-'));
    tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-adapter-repo-'));
    process.env.RELAYCODE_HOME = relayHome;
  });

  afterEach(() => {
    if (origHome === undefined) delete process.env.RELAYCODE_HOME;
    else process.env.RELAYCODE_HOME = origHome;
    fs.rmSync(relayHome, { recursive: true, force: true });
    fs.rmSync(tmpRepo, { recursive: true, force: true });
  });

  it('Antigravity adapter detects rate limits, builds safe resume command, and parses NDJSON', () => {
    const adapter = new AntigravityAdapter();
    const cfg = getDefaultGlobalConfig();

    const rl = adapter.isRateLimitEvent({
      hookEventName: 'Stop',
      terminationReason: 'MAX_TOKEN_BUDGET_EXCEEDED',
      conversationId: 'conv-1',
      cwd: tmpRepo,
    });
    expect(rl.isRateLimit).toBe(true);
    expect(rl.conversationId).toBe('conv-1');

    const cmd = adapter.buildResumeCommand({
      prompt: 'continue',
      worktreePath: tmpRepo,
      repoPath: tmpRepo,
      maxTurns: 20,
      globalConfig: cfg,
    });
    expect(cmd.args).toContain('--output-format');
    expect(cmd.args).toContain('stream-json');
    expect(cmd.args).not.toContain('--dangerously-skip-permissions');

    expect(adapter.parseStreamLine('{"type":"init","conversationId":"c1"}')?.type).toBe('init');
    expect(adapter.parseStreamLine('{"type":"step_update","stepType":"model","message":"thinking"}')?.isTurnIncrement).toBe(true);
    expect(adapter.parseStreamLine('{"type":"result","error":"429 resource_exhausted"}')?.isRateLimit).toBe(true);

    const gPaths = adapter.getConfigPaths('global', tmpRepo, '/fakehome');
    expect(gPaths.hooksFile).toContain(path.join('.gemini', 'config', 'hooks.json'));
    expect(gPaths.hooksFile).not.toContain('antigravity-cli');
  });

  it('Claude Code adapter enforces allowedTools, env flag, and worktree fresh -p', () => {
    const adapter = new ClaudeCodeAdapter();
    const cfg = getDefaultGlobalConfig();
    fs.writeFileSync(path.join(tmpRepo, '.mcp.json'), '{}', 'utf8');

    const rl = adapter.isRateLimitEvent({
      error_type: 'rate_limit',
      error_message: '5-hour limit reached. Resets in 2 hours.',
      session_id: 'sess-123',
      cwd: tmpRepo,
    });
    expect(rl.isRateLimit).toBe(true);
    expect(rl.sessionId).toBe('sess-123');

    const worktreeCmd = adapter.buildResumeCommand({
      prompt: 'resume task',
      worktreePath: path.join(tmpRepo, '.relaycode', 'worktrees', 'j1'),
      repoPath: tmpRepo,
      sessionId: 'sess-123',
      inPlace: false,
      maxTurns: 15,
      globalConfig: cfg,
    });
    expect(worktreeCmd.env?.CLAUDE_CODE_RESUME_INTERRUPTED_TURN).toBe('1');
    expect(worktreeCmd.args).toContain('--allowedTools');
    expect(worktreeCmd.args).toContain('--mcp-config');
    expect(worktreeCmd.args).toContain('--permission-mode');
    expect(worktreeCmd.args).toContain('dontAsk');
    expect(worktreeCmd.args).not.toContain('--resume');

    const inPlaceCmd = adapter.buildResumeCommand({
      prompt: 'resume task',
      worktreePath: tmpRepo,
      repoPath: tmpRepo,
      sessionId: 'sess-123',
      inPlace: true,
      maxTurns: 15,
      globalConfig: cfg,
    });
    expect(inPlaceCmd.args).toContain('--resume');
    expect(inPlaceCmd.args).toContain('sess-123');
  });

  it('Codex adapter never emits --full-auto and parses JSONL events', () => {
    const adapter = new CodexAdapter();
    const cfg = getDefaultGlobalConfig();

    const rl = adapter.isRateLimitEvent({
      type: 'turn.failed',
      error: { code: 'rate_limit_exceeded', message: 'Too many requests, try again in 30 minutes' },
    });
    expect(rl.isRateLimit).toBe(true);

    const cmd = adapter.buildResumeCommand({
      prompt: 'resume codex',
      worktreePath: tmpRepo,
      repoPath: tmpRepo,
      maxTurns: 20,
      globalConfig: cfg,
    });
    expect(cmd.args).toEqual(expect.arrayContaining(['exec', '--sandbox', 'workspace-write', '--json', '-C', tmpRepo]));
    expect(cmd.args).not.toContain('--full-auto');

    expect(adapter.parseStreamLine('{"type":"turn.started"}')?.isTurnIncrement).toBe(true);
    expect(adapter.parseStreamLine('{"type":"error","message":"HTTP 429 rate limit"}')?.isRateLimit).toBe(true);
  });

  it('pty-wrapper catches rate-limit text from a spawned child process and logs event', async () => {
    const res = await runWatchedCommand({
      agent: 'codex',
      command: process.execPath,
      args: ['-e', 'console.log("Working..."); console.error("Error: rate limit exceeded. Try again in 2 hours"); process.exit(1);'],
      cwd: tmpRepo,
      preferPty: false,
      stdout: { write: () => true } as unknown as NodeJS.WritableStream,
      stderr: { write: () => true } as unknown as NodeJS.WritableStream,
    });
    expect(res.exitCode).toBe(1);
    expect(res.rateLimitDetected).toBe(true);
    expect(res.parsedReset?.source).toBe('relative');

    const eventsFile = path.join(relayHome, 'events.jsonl');
    expect(fs.existsSync(eventsFile)).toBe(true);
    const logged = JSON.parse(fs.readFileSync(eventsFile, 'utf8').trim()) as { isRateLimit: boolean };
    expect(logged.isRateLimit).toBe(true);
  });

  it('hook-event fast path exits 0 quickly, emits {} for antigravity, and survives malformed stdin', async () => {
    const distEntry = path.resolve('dist/index.js');
    // Save autoStart: false so test hook doesn't spawn a background daemon
    fs.writeFileSync(
      path.join(relayHome, 'config.json'),
      JSON.stringify({ daemon: { autoStart: false } }),
      'utf8',
    );

    const start = Date.now();
    const { stdout } = await new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
      const child = execFile(
        process.execPath,
        [distEntry, 'hook-event', '--agent', 'antigravity'],
        { env: { ...process.env, RELAYCODE_HOME: relayHome }, timeout: 5_000 },
        (err, out, serr) => {
          resolve({ stdout: out, stderr: serr, code: err ? (err as { code?: number }).code ?? 1 : 0 });
        },
      );
      child.stdin?.write('{not valid json');
      child.stdin?.end();
    });
    const elapsed = Date.now() - start;

    expect(stdout.trim()).toBe('{}');
    expect(elapsed).toBeLessThan(1500); // Generous CI bound for full Node cold start on Windows
    const eventsFile = path.join(relayHome, 'events.jsonl');
    expect(fs.existsSync(eventsFile)).toBe(true);
  });
});
