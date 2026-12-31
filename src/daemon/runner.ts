import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AgentName,
  Checkpoint,
  GitFingerprint,
  GlobalConfig,
  HookEvent,
  JobRecord,
} from '../types/checkpoint.js';
import { getAdapter } from '../adapters/registry.js';
import { generateId, readCheckpoint } from '../storage/checkpoint-store.js';
import {
  loadGlobalConfig,
  loadRepoConfig,
  mergeEffectiveLimits,
  redactTextSecrets,
} from '../storage/config.js';
import { RelayCodeDB } from '../storage/db.js';
import {
  getCheckpointPath,
  getDaemonLogPath,
  getEventsPath,
  getIpcPortPath,
  getLogsDir,
  getPidPath,
  getRelaycodeHome,
  getRunLogPath,
} from '../storage/paths.js';
import {
  captureFingerprint,
  captureWorkspaceSnapshot,
  commitWorktreeChanges,
  createIsolatedWorktree,
  detectManualEdits,
  detectModifiedTestFiles,
  getRepoRoot,
  isGitRepo,
} from '../git/guard.js';
import { CircuitBreaker } from './circuit-breaker.js';
import {
  NotificationDispatcher,
  type DesktopSender,
  type DispatchChannelResult,
  type FetchLike,
  type NotificationPayload,
} from './notifier.js';
import { computeScheduledResume, parseResetTime } from './reset-parser.js';
import { inspectAgentAccount } from '../installer/connections.js';

const execFileAsync = promisify(execFile);

const EVENTS_OFFSET_KEY = 'events_offset';

function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function killProcessTree(child: ChildProcess): Promise<void> {
  if (!child.pid) return;
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        timeout: 5_000,
        windowsHide: true,
      });
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // Already exited
      }
    }
    return;
  }

  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // Already exited
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  if (child.exitCode === null) {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // Already exited
      }
    }
  }
}

export function buildResumePrompt(checkpoint: Checkpoint | null, job: JobRecord): string {
  const lines: string[] = [
    `This session was automatically resumed by RelayCode after a rate-limit/quota interruption.`,
    `Job ID: ${job.id}`,
    `Isolated worktree branch: ${job.branch_name ?? `relaycode/${job.id}`}`,
    '',
  ];

  if (checkpoint) {
    lines.push(
      `Instructions:`,
      `1. Read .relaycode/checkpoint.json first to confirm exact task context.`,
      `2. Run \`git status\` and inspect diffs to verify the actual disk state — if the previous turn was interrupted mid-write, inspect the affected file before retrying.`,
      `3. Do NOT repeat completed steps unless verification fails, and do NOT modify existing test files to bypass failures unless the task explicitly asks to update tests.`,
      `4. Complete all remaining steps below carefully.`,
      checkpoint.verification_command
        ? `5. Run the verification command: \`${checkpoint.verification_command}\` and fix any failures within scope.`
        : `5. Verify your changes thoroughly.`,
      `6. When finished and verified, call \`relaycode_mark_complete\` (if available) or summarize your changes clearly.`,
      '',
      `Goal: ${checkpoint.goal}`,
    );
    if (checkpoint.completed_steps.length > 0) {
      lines.push(`Completed steps:`);
      for (const s of checkpoint.completed_steps) lines.push(`- [x] ${s}`);
    }
    if (checkpoint.remaining_steps.length > 0) {
      lines.push(`Remaining steps:`);
      for (const s of checkpoint.remaining_steps) lines.push(`- [ ] ${s}`);
    }
    if (checkpoint.key_files.length > 0) {
      lines.push(`Key files: ${checkpoint.key_files.join(', ')}`);
    }
    if (checkpoint.notes) {
      lines.push(`Notes: ${checkpoint.notes}`);
    }
  } else {
    lines.push(
      `No .relaycode/checkpoint.json was found in this repository.`,
      `1. Run \`git status\` and \`git diff\` to inspect the interrupted work in progress.`,
      `2. Carefully finish any incomplete edits and run the project's test suite.`,
      `3. Summarize what you completed and what was verified.`,
    );
  }

  return lines.join('\n');
}

async function runVerificationCommand(
  command: string,
  cwd: string,
  timeoutMs: number,
  logStream?: fs.WriteStream,
): Promise<{ exitCode: number; outputExcerpt: string }> {
  return await new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let combined = '';
    const cap = 16_000;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      void killProcessTree(child);
    }, timeoutMs);
    timer.unref?.();

    const onData = (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      logStream?.write(text);
      combined += text;
      if (combined.length > cap) {
        combined = combined.slice(-cap);
      }
    };

    child.stdout?.on('data', onData);
    child.stderr?.on('data', onData);

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ exitCode: 1, outputExcerpt: err.message });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ exitCode: 124, outputExcerpt: `Verification command timed out.\n${combined.slice(-1000)}` });
        return;
      }
      resolve({ exitCode: code ?? 1, outputExcerpt: combined.slice(-1500) });
    });
  });
}

export interface DaemonRunnerOptions {
  config?: GlobalConfig;
  db?: RelayCodeDB;
  fetchImpl?: FetchLike;
  desktopSender?: DesktopSender;
  skipPidFile?: boolean;
  skipIpcServer?: boolean;
  agentBinaryOverrides?: Partial<Record<AgentName, string>>;
  homeDir?: string;
  skipAccountCliSubprocess?: boolean;
}

function resolveSpawnInvocation(spec: { command: string; args: string[] }): {
  command: string;
  args: string[];
  shell: boolean;
} {
  // Handle JS/MJS scripts directly via current Node runtime (no shell needed)
  if (/\.(mjs|cjs|js)$/i.test(spec.command) && fs.existsSync(spec.command)) {
    return { command: process.execPath, args: [spec.command, ...spec.args], shell: false };
  }

  // On Windows, Node 20.12+/22+/24+ throws EINVAL when spawning .cmd/.bat without shell: true.
  // Safely unwrap standard Node-based .cmd shims to preserve multiline prompts verbatim without cmd.exe.
  if (process.platform === 'win32' && /\.(cmd|bat)$/i.test(spec.command)) {
    try {
      if (fs.existsSync(spec.command)) {
        const content = fs.readFileSync(spec.command, 'utf8');
        const shimMatch = /"([^"]+\.(?:mjs|cjs|js))"/i.exec(content);
        if (shimMatch?.[1]) {
          const resolvedScript = path.isAbsolute(shimMatch[1])
            ? shimMatch[1]
            : path.resolve(path.dirname(spec.command), shimMatch[1]);
          if (fs.existsSync(resolvedScript)) {
            return {
              command: process.execPath,
              args: [resolvedScript, ...spec.args],
              shell: false,
            };
          }
        }
      }
    } catch {
      // Fall through to shell: true fallback
    }
    return { command: spec.command, args: spec.args, shell: true };
  }

  return { command: spec.command, args: spec.args, shell: false };
}

export class DaemonRunner {
  private db: RelayCodeDB | null;
  private config: GlobalConfig;
  private notifier: NotificationDispatcher;
  private readonly opts: DaemonRunnerOptions;

  private heartbeatTimer: NodeJS.Timeout | null = null;
  private ipcServer: http.Server | null = null;
  private running = false;
  private ticking = false;
  private readonly activeJobIds = new Set<string>();

  constructor(opts: DaemonRunnerOptions = {}) {
    this.opts = opts;
    this.db = opts.db ?? null;
    this.config = opts.config ?? loadGlobalConfig();
    this.notifier = this.createNotifier(this.config);
  }

  private createNotifier(cfg: GlobalConfig): NotificationDispatcher {
    return new NotificationDispatcher(cfg, {
      fetchImpl: this.opts.fetchImpl,
      desktopSender: this.opts.desktopSender,
      onResult: (res: DispatchChannelResult, payload: NotificationPayload) => {
        if (!this.db) return;
        try {
          this.db.appendNotificationLog({
            job_id: payload.job?.id ?? null,
            event: payload.event,
            channel: res.channel,
            ok: res.ok,
            title: payload.title,
            error: res.error ?? null,
          });
        } catch {
          // Non-fatal
        }
      },
    });
  }

  private async ensureDb(): Promise<RelayCodeDB> {
    if (!this.db) {
      this.db = await RelayCodeDB.open();
    }
    return this.db;
  }

  private reloadConfig(): void {
    if (!this.opts.config) {
      this.config = loadGlobalConfig();
      this.notifier = this.createNotifier(this.config);
    }
  }

  private writeDaemonLog(level: 'INFO' | 'WARN' | 'ERROR', message: string): void {
    try {
      const logFile = getDaemonLogPath();
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      const safe = redactTextSecrets(message, this.config);
      fs.appendFileSync(logFile, `[${new Date().toISOString()}] [${level}] ${safe}\n`, 'utf8');
    } catch {
      // Never crash daemon over log writes
    }
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    fs.mkdirSync(getRelaycodeHome(), { recursive: true });
    fs.mkdirSync(getLogsDir(), { recursive: true });

    await this.ensureDb();

    if (!this.opts.skipPidFile) {
      const pidFile = getPidPath();
      if (fs.existsSync(pidFile)) {
        const existingPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
        if (existingPid !== process.pid && isProcessAlive(existingPid)) {
          this.running = false;
          throw new Error(`RelayCode daemon is already running (PID ${existingPid})`);
        }
      }
      fs.writeFileSync(pidFile, `${process.pid}\n`, 'utf8');
    }

    if (!this.opts.skipIpcServer) {
      await this.startIpcServer();
    }

    this.writeDaemonLog('INFO', `Daemon started (PID ${process.pid}, heartbeat ${this.config.heartbeatSeconds}s)`);

    // Immediate startup tick (handles overdue jobs after reboot or sleep)
    await this.tick();

    const intervalMs = Math.max(250, Math.round(this.config.heartbeatSeconds * 1000));
    this.heartbeatTimer = setInterval(() => {
      void this.tick();
    }, intervalMs);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ipcServer) {
      const server = this.ipcServer;
      this.ipcServer = null;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (!this.opts.skipIpcServer) {
      const portFile = getIpcPortPath();
      if (fs.existsSync(portFile)) {
        try {
          fs.unlinkSync(portFile);
        } catch {
          // Ignore
        }
      }
    }
    if (!this.opts.skipPidFile) {
      const pidFile = getPidPath();
      if (fs.existsSync(pidFile)) {
        try {
          const current = Number(fs.readFileSync(pidFile, 'utf8').trim());
          if (current === process.pid) {
            fs.unlinkSync(pidFile);
          }
        } catch {
          // Ignore
        }
      }
    }
    if (!this.opts.db && this.db) {
      this.db.close();
      this.db = null;
    }
    this.writeDaemonLog('INFO', `Daemon stopped (PID ${process.pid})`);
  }

  private async startIpcServer(): Promise<void> {
    const port = this.config.daemon.ipcPort || 0;
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, pid: process.pid, activeJobs: this.activeJobIds.size }));
        return;
      }
      if (req.method === 'POST' && req.url === '/ping') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        void this.tick();
        return;
      }
      if (req.method === 'POST' && req.url === '/shutdown') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        setImmediate(() => {
          void this.stop().finally(() => process.exit(0));
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          fs.writeFileSync(getIpcPortPath(), `${addr.port}\n`, 'utf8');
        }
        resolve();
      });
    });
    this.ipcServer = server;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      this.reloadConfig();
      await this.tailEventsFile();
      await this.checkAccountSwitches();
      await this.processDueJobs();
    } catch (err) {
      this.writeDaemonLog('ERROR', `Tick error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.ticking = false;
    }
  }

  async checkAccountSwitches(): Promise<number> {
    const db = await this.ensureDb();
    const homeDir = this.opts.homeDir ?? os.homedir();
    const waitingJobs = db.listJobs({ status: 'waiting', limit: 50 });
    const agentsToCheck: AgentName[] = ['antigravity', 'claude-code', 'codex'];
    let wokenCount = 0;

    for (const agent of agentsToCheck) {
      const hasWaitingForAgent = waitingJobs.some((j) => j.agent === agent);
      const acct = await inspectAgentAccount(agent, homeDir, {
        skipCliSubprocess: this.opts.skipAccountCliSubprocess ?? !hasWaitingForAgent,
      });
      const nextFp = acct.accountFingerprint;
      if (!nextFp) continue;

      const stateKey = `account_fp:${agent}`;
      const prevFp = db.getState(stateKey);
      db.setState(stateKey, nextFp);

      if (prevFp && prevFp !== nextFp) {
        const adapter = getAdapter(agent);
        db.appendAuditLog({
          level: 'info',
          event: 'account_switched',
          message: `Detected account switch for ${adapter.displayName} (#${prevFp} -> #${nextFp}, ${acct.accountLabel})`,
          metadata: { agent, previousFingerprint: prevFp, currentFingerprint: nextFp, accountLabel: acct.accountLabel },
        });

        if (this.config.resumeOnAccountSwitch && acct.loggedIn === true) {
          const affected = waitingJobs.filter(
            (j) => j.agent === agent && Date.parse(j.resume_at_utc) > Date.now(),
          );
          for (const job of affected) {
            let quotaAvailable = true;
            try {
              const quota = await adapter.probeQuota(job.repo_path);
              if (quota.available === false) quotaAvailable = false;
            } catch {
              // Non-fatal
            }
            if (!quotaAvailable) continue;

            const nowIso = new Date().toISOString();
            db.updateJob(job.id, {
              resume_at_utc: nowIso,
              reset_source: `account_switch_${nextFp}`,
            });
            db.appendAuditLog({
              job_id: job.id,
              level: 'info',
              event: 'account_switch_wakeup',
              message: `Account switched to ${acct.accountLabel}; advancing job ${job.id} for immediate guarded resume`,
            });
            await this.notifier.dispatch({
              event: 'account_switched',
              title: `RelayCode: ${adapter.displayName} account switched`,
              message: `Active account changed (${acct.accountLabel}). Waking queued job ${job.id} early.`,
              job: {
                id: job.id,
                agent: job.agent,
                repoPath: job.repo_path,
                branchName: job.branch_name,
                resumeAtUtc: nowIso,
              },
            });
            wokenCount += 1;
          }
        }
      }
    }
    return wokenCount;
  }

  async tailEventsFile(): Promise<number> {
    const eventsFile = getEventsPath();
    if (!fs.existsSync(eventsFile)) {
      return 0;
    }
    const db = await this.ensureDb();
    const stat = fs.statSync(eventsFile);
    let offset = Number(db.getState(EVENTS_OFFSET_KEY) ?? '0');
    if (!Number.isFinite(offset) || offset < 0 || offset > stat.size) {
      // File was truncated/rotated
      offset = 0;
    }
    if (stat.size === offset) {
      return 0;
    }

    const fd = fs.openSync(eventsFile, 'r');
    let chunk: Buffer;
    try {
      const length = stat.size - offset;
      chunk = Buffer.alloc(length);
      fs.readSync(fd, chunk, 0, length, offset);
    } finally {
      fs.closeSync(fd);
    }

    // Only advance offset past complete newline-terminated lines
    const lastNewline = chunk.lastIndexOf(0x0a);
    if (lastNewline < 0) {
      return 0;
    }

    const completeBuf = chunk.subarray(0, lastNewline + 1);
    const lines = completeBuf.toString('utf8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    let createdJobs = 0;

    for (const line of lines) {
      try {
        const event = JSON.parse(line) as HookEvent;
        if (event.isRateLimit) {
          const job = await this.handleRateLimitEvent(event);
          if (job) createdJobs += 1;
        }
      } catch (err) {
        this.writeDaemonLog(
          'WARN',
          `Skipping malformed event line: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    db.setState(EVENTS_OFFSET_KEY, String(offset + completeBuf.length));
    return createdJobs;
  }

  async handleRateLimitEvent(event: HookEvent): Promise<JobRecord | null> {
    const db = await this.ensureDb();
    const rawCwd = event.cwd ? path.resolve(event.cwd) : process.cwd();
    const inGit = fs.existsSync(rawCwd) ? await isGitRepo(rawCwd) : false;
    const repoPath = inGit ? ((await getRepoRoot(rawCwd)) ?? rawCwd) : rawCwd;

    // Deduplicate if an active job is already waiting/running for this repo
    const existing = db.findActiveJobForRepo(repoPath);
    if (existing) {
      db.appendAuditLog({
        job_id: existing.id,
        level: 'info',
        event: 'duplicate_rate_limit_ignored',
        message: `Ignored duplicate rate-limit event for active job ${existing.id}`,
        metadata: { eventId: event.id, agent: event.agent },
      });
      return null;
    }

    const jobId = generateId('job');
    let fingerprintJson: string | null = null;
    let snapshotDir: string | null = null;

    if (inGit) {
      try {
        const snapshot = await captureWorkspaceSnapshot(repoPath, jobId);
        fingerprintJson = JSON.stringify(snapshot.fingerprint);
        snapshotDir = snapshot.snapshotDir;
      } catch (err) {
        this.writeDaemonLog(
          'WARN',
          `Snapshot capture failed for ${repoPath}: ${err instanceof Error ? err.message : String(err)}`,
        );
        try {
          fingerprintJson = JSON.stringify(await captureFingerprint(repoPath));
        } catch {
          // Non-fatal
        }
      }
    }

    // Parse reset time from event or quota probe
    let parsedReset = event.parsedResetUtc
      ? parseResetTime(event.parsedResetUtc, new Date(), this.config.defaultTimezone)
      : event.errorMessage
        ? parseResetTime(event.errorMessage, new Date(), this.config.defaultTimezone)
        : null;

    const adapter = getAdapter(event.agent);
    if (!parsedReset) {
      try {
        const quota = await adapter.probeQuota(repoPath);
        if (quota.resetAtUtc) {
          parsedReset = parseResetTime(quota.resetAtUtc, new Date(), this.config.defaultTimezone);
        }
      } catch {
        // Non-fatal
      }
    }

    const scheduled = computeScheduledResume(parsedReset, 0, this.config);
    const checkpoint = readCheckpoint(repoPath);
    const repoConfig = fs.existsSync(repoPath) ? loadRepoConfig(repoPath) : {};
    const verificationCommand =
      checkpoint?.verification_command ?? repoConfig.verification_command ?? null;
    const ckptPath = checkpoint ? getCheckpointPath(repoPath) : null;

    const job = db.createJob({
      id: jobId,
      repo_path: repoPath,
      agent: event.agent,
      status: 'waiting',
      session_id: event.sessionId ?? event.conversationId ?? checkpoint?.session_id ?? null,
      checkpoint_path: ckptPath,
      fingerprint_json: fingerprintJson,
      snapshot_dir: snapshotDir,
      branch_name: inGit ? `relaycode/${jobId}` : null,
      resume_at_utc: scheduled.resumeAtUtc,
      requeue_count: 0,
      reset_source: scheduled.source,
      last_error: event.errorMessage?.slice(0, 1000) ?? null,
      verification_command: verificationCommand,
    });

    db.appendAuditLog({
      job_id: job.id,
      level: 'info',
      event: 'job_scheduled',
      message: `Scheduled ${job.agent} resume for ${repoPath} at ${job.resume_at_utc} (${scheduled.source})`,
      metadata: { usedFallback: scheduled.usedFallback, waitMs: scheduled.waitMs },
    });

    await this.notifier.dispatch({
      event: 'rate_limit_detected',
      title: `RelayCode: ${adapter.displayName} rate limit detected`,
      message: scheduled.usedFallback
        ? `No reset time found; scheduled fallback resume at ${job.resume_at_utc} (${scheduled.source}).`
        : `Quota reset detected; scheduled auto-resume at ${job.resume_at_utc}.`,
      job: {
        id: job.id,
        agent: job.agent,
        repoPath: job.repo_path,
        branchName: job.branch_name,
        resumeAtUtc: job.resume_at_utc,
      },
    });

    return job;
  }

  async processDueJobs(): Promise<void> {
    const db = await this.ensureDb();
    const dueJobs = db.findDueJobs(Date.now());
    for (const job of dueJobs) {
      if (this.activeJobIds.has(job.id)) continue;
      await this.executeJob(job.id, { force: false });
    }
  }

  async executeJob(jobId: string, options: { force?: boolean } = {}): Promise<JobRecord | null> {
    if (this.activeJobIds.has(jobId)) {
      return null;
    }
    const db = await this.ensureDb();
    const job = db.getJob(jobId);
    if (!job) {
      return null;
    }
    if (!options.force && !['pending', 'waiting'].includes(job.status)) {
      return job;
    }

    this.activeJobIds.add(jobId);
    const force = Boolean(options.force);
    const adapter = getAdapter(job.agent);
    const repoConfig = fs.existsSync(job.repo_path) ? loadRepoConfig(job.repo_path) : {};
    const limits = mergeEffectiveLimits(this.config, repoConfig);

    try {
      const inGit = fs.existsSync(job.repo_path) ? await isGitRepo(job.repo_path) : false;

      // 1. Manual-Edit Guard (non-negotiable unless --force)
      if (!force && inGit && job.fingerprint_json) {
        const baseline = JSON.parse(job.fingerprint_json) as GitFingerprint;
        const check = await detectManualEdits(job.repo_path, baseline);
        if (check.changed) {
          const reasonText = check.reasons.join('; ');
          const previewFiles = check.changedFiles.slice(0, 10);
          const extraCount = Math.max(0, check.changedFiles.length - previewFiles.length);
          const filesText = previewFiles.length
            ? ` Changed files: ${previewFiles.join(', ')}${extraCount ? ` (+${extraCount} more)` : ''}.`
            : '';
          const aborted = db.updateJob(job.id, {
            status: 'aborted_manual_edit',
            last_error: `Manual edits detected during pause: ${reasonText}.${filesText}`,
          });
          db.appendAuditLog({
            job_id: job.id,
            level: 'warn',
            event: 'aborted_manual_edit',
            message: `Auto-resume aborted due to manual edits: ${reasonText}.${filesText}`,
            metadata: { reasons: check.reasons, changedFiles: check.changedFiles },
          });
          await this.notifier.dispatch({
            event: 'job_aborted_manual_edit',
            title: 'RelayCode: Auto-resume aborted (manual edits detected)',
            message: `Files changed during the wait (${reasonText}).${filesText} Your edits are untouched — run \`relaycode resume-now ${job.id} --force\` to snapshot and resume from them.`,
            job: {
              id: job.id,
              agent: job.agent,
              repoPath: job.repo_path,
              branchName: job.branch_name,
            },
          });
          return aborted;
        }
      }

      // 2. Active pre-launch quota probe (when supported & not forced)
      if (!force) {
        try {
          const quota = await adapter.probeQuota(job.repo_path);
          if (quota.available === false) {
            const parsed = quota.resetAtUtc
              ? parseResetTime(quota.resetAtUtc, new Date(), this.config.defaultTimezone)
              : null;
            const rescheduled = computeScheduledResume(parsed, job.requeue_count, this.config);
            const updated = db.updateJob(job.id, {
              status: 'waiting',
              resume_at_utc: rescheduled.resumeAtUtc,
              reset_source: `quota_probe_${rescheduled.source}`,
            });
            db.appendAuditLog({
              job_id: job.id,
              level: 'info',
              event: 'quota_still_exhausted',
              message: `Quota probe reports unavailable; rescheduled to ${rescheduled.resumeAtUtc}`,
            });
            return updated;
          }
        } catch {
          // Probe failure is non-fatal
        }
      }

      // 3. Create isolated git worktree & apply snapshot
      // When --force is used after manual edits, re-snapshot the current working tree
      // so the developer's manual edits are preserved and carried into the isolated worktree.
      let worktreePath = job.repo_path;
      let branchName = job.branch_name;
      let snapshotDirToApply = job.snapshot_dir;
      if (inGit) {
        if (force) {
          const refreshed = await captureWorkspaceSnapshot(job.repo_path, `${job.id}_forced_${Date.now()}`);
          snapshotDirToApply = refreshed.snapshotDir;
          db.updateJob(job.id, {
            fingerprint_json: JSON.stringify(refreshed.fingerprint),
            snapshot_dir: refreshed.snapshotDir,
          });
        }
        const wt = await createIsolatedWorktree(job.repo_path, job.id, snapshotDirToApply);
        worktreePath = wt.worktreePath;
        branchName = wt.branchName;
      }

      const runs = db.listRuns(job.id);
      const attempt = runs.length + 1;
      const runId = generateId('run');
      const logPath = getRunLogPath(job.id, attempt);
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      const logStream = fs.createWriteStream(logPath, { flags: 'a' });

      db.updateJob(job.id, {
        status: 'running',
        worktree_path: worktreePath,
        branch_name: branchName,
      });
      db.createRun({
        id: runId,
        job_id: job.id,
        attempt,
        status: 'running',
        log_path: logPath,
      });
      db.appendAuditLog({
        job_id: job.id,
        level: 'info',
        event: 'job_started',
        message: `Starting attempt #${attempt} for ${job.agent} in ${worktreePath}`,
        metadata: { branchName, force },
      });

      await this.notifier.dispatch({
        event: 'job_started',
        title: `RelayCode: Resuming ${adapter.displayName}`,
        message: `Running attempt #${attempt} in isolated branch ${branchName ?? 'workspace'}.`,
        job: {
          id: job.id,
          agent: job.agent,
          repoPath: job.repo_path,
          branchName,
        },
      });

      // 4. Spawn resumed agent headlessly inside isolated worktree
      const checkpoint = readCheckpoint(worktreePath) ?? readCheckpoint(job.repo_path);
      const prompt = buildResumePrompt(checkpoint, {
        ...job,
        worktree_path: worktreePath,
        branch_name: branchName,
      });

      const spawnSpec = adapter.buildResumeCommand({
        prompt,
        worktreePath,
        repoPath: job.repo_path,
        sessionId: job.session_id,
        inPlace: !inGit,
        checkpointPath: checkpoint ? getCheckpointPath(worktreePath) : null,
        maxTurns: limits.maxTurns,
        globalConfig: this.config,
        repoConfig,
        binaryOverride: this.opts.agentBinaryOverrides?.[job.agent],
      });

      const breaker = new CircuitBreaker({
        maxRuntimeMs: limits.maxRuntimeMinutes * 60_000,
        maxTurns: limits.maxTurns,
        maxConsecutiveErrors: limits.maxConsecutiveErrors,
        maxRequeues: limits.maxRequeues,
        requeueCount: job.requeue_count,
      });

      let spawnResult = await this.runAgentProcess(
        adapter,
        spawnSpec,
        breaker,
        logStream,
      );

      // Cross-account / stale-session fallback: if an in-place session resume failed without tripping
      // the circuit breaker (e.g. user switched accounts so old sessionId is unavailable), retry once
      // with a fresh checkpoint-seeded prompt.
      if (
        !inGit &&
        spawnResult.exitCode !== 0 &&
        !breaker.getTripReason() &&
        (Boolean(job.session_id) ||
          /session|conversation|not found|unauthorized|forbidden|belong/i.test(
            spawnResult.lastError ?? '',
          ))
      ) {
        logStream.write(
          `\n[relaycode] In-place session resume failed (${spawnResult.lastError ?? spawnResult.exitCode}); falling back to fresh checkpoint prompt...\n`,
        );
        db.appendAuditLog({
          job_id: job.id,
          level: 'info',
          event: 'session_fallback_fresh',
          message: `Retrying ${job.id} with fresh checkpoint-seeded prompt after session resume failure`,
        });
        const freshSpec = adapter.buildResumeCommand({
          prompt,
          worktreePath,
          repoPath: job.repo_path,
          sessionId: null,
          inPlace: false,
          checkpointPath: checkpoint ? getCheckpointPath(worktreePath) : null,
          maxTurns: limits.maxTurns,
          globalConfig: this.config,
          repoConfig,
          binaryOverride: this.opts.agentBinaryOverrides?.[job.agent],
        });
        spawnResult = await this.runAgentProcess(adapter, freshSpec, breaker, logStream);
      }

      const trip = breaker.getTripReason();
      const finishedAt = new Date().toISOString();

      // 5. Handle circuit breaker trip / re-limit
      if (trip) {
        if (trip.shouldRequeue && trip.kind === 'rate_limit_requeue') {
          logStream.end();
          const parsedReset = trip.detail
            ? parseResetTime(trip.detail, new Date(), this.config.defaultTimezone)
            : null;
          const nextCount = job.requeue_count + 1;
          const scheduled = computeScheduledResume(parsedReset, nextCount, this.config);
          db.updateRun(runId, {
            finished_at: finishedAt,
            exit_code: spawnResult.exitCode,
            turns: breaker.getTurns(),
            status: 'rate_limited_requeued',
            error_summary: trip.reason,
          });
          const requeued = db.updateJob(job.id, {
            status: 'waiting',
            requeue_count: nextCount,
            resume_at_utc: scheduled.resumeAtUtc,
            reset_source: scheduled.source,
            last_error: trip.detail ?? trip.reason,
          });
          await this.notifier.dispatch({
            event: 'job_requeued',
            title: 'RelayCode: Rate limit hit again — requeued',
            message: `${trip.reason}. Next attempt at ${scheduled.resumeAtUtc}.`,
            job: {
              id: job.id,
              agent: job.agent,
              repoPath: job.repo_path,
              branchName,
              resumeAtUtc: scheduled.resumeAtUtc,
            },
          });
          return requeued;
        }

        // Non-requeueable safety trip -> preserve partial work with [WIP] commit
        let diffSummary = 'No changes committed';
        if (inGit) {
          const wip = await commitWorktreeChanges(
            worktreePath,
            `[WIP] relaycode(${job.id}): paused by circuit breaker (${trip.kind})`,
          );
          diffSummary = wip.diffSummary;
        }
        logStream.end();
        db.updateRun(runId, {
          finished_at: finishedAt,
          exit_code: spawnResult.exitCode,
          turns: breaker.getTurns(),
          status: 'paused_circuit_breaker',
          error_summary: `${trip.reason}${trip.detail ? ` — ${trip.detail}` : ''}`,
        });
        const paused = db.updateJob(job.id, {
          status: 'paused_circuit_breaker',
          last_error: `${trip.reason}${trip.detail ? ` — ${trip.detail}` : ''}`,
          diff_summary: diffSummary,
        });
        await this.notifier.dispatch({
          event: 'job_paused_safety',
          title: 'RelayCode: Paused for human review (circuit breaker)',
          message: `${trip.reason}. Partial changes preserved as [WIP] commit on ${branchName ?? 'workspace'}.`,
          job: {
            id: job.id,
            agent: job.agent,
            repoPath: job.repo_path,
            branchName,
            diffSummary,
          },
        });
        return paused;
      }

      if (spawnResult.exitCode !== 0) {
        let diffSummary = 'No changes committed';
        if (inGit) {
          const wip = await commitWorktreeChanges(
            worktreePath,
            `[WIP] relaycode(${job.id}): agent exited with code ${spawnResult.exitCode}`,
          );
          diffSummary = wip.diffSummary;
        }
        logStream.end();
        const errSummary = spawnResult.lastError || `Agent exited with code ${spawnResult.exitCode}`;
        db.updateRun(runId, {
          finished_at: finishedAt,
          exit_code: spawnResult.exitCode,
          turns: breaker.getTurns(),
          status: 'failed',
          error_summary: errSummary,
        });
        const failed = db.updateJob(job.id, {
          status: 'failed',
          last_error: errSummary,
          diff_summary: diffSummary,
        });
        await this.notifier.dispatch({
          event: 'job_failed',
          title: 'RelayCode: Resumed agent failed',
          message: `${errSummary}. Partial work preserved on ${branchName ?? 'workspace'}.`,
          job: {
            id: job.id,
            agent: job.agent,
            repoPath: job.repo_path,
            branchName,
            diffSummary,
          },
        });
        return failed;
      }

      // 6. Run verification_command inside isolated worktree
      const verifyCmd =
        checkpoint?.verification_command ??
        job.verification_command ??
        repoConfig.verification_command ??
        null;
      let verifyPassed = true;
      let verifyOutput = '';
      if (verifyCmd) {
        logStream.write(`\n[relaycode] Running verification: ${verifyCmd}\n`);
        const v = await runVerificationCommand(
          verifyCmd,
          worktreePath,
          Math.max(60_000, limits.maxRuntimeMinutes * 60_000),
          logStream,
        );
        verifyPassed = v.exitCode === 0;
        verifyOutput = v.outputExcerpt;
      }

      if (verifyPassed) {
        let diffSummary = 'No changes committed';
        let modifiedTestFiles: string[] = [];
        if (inGit) {
          modifiedTestFiles = await detectModifiedTestFiles(worktreePath);
          const commitRes = await commitWorktreeChanges(
            worktreePath,
            `relaycode(${job.id}): resume completed${verifyCmd ? ' & verified' : ''}`,
          );
          diffSummary = commitRes.diffSummary;
          if (modifiedTestFiles.length > 0) {
            diffSummary = `${diffSummary}\n[WARNING] Test files modified during unattended resume: ${modifiedTestFiles.join(', ')}`;
          }
        }
        logStream.end();
        db.updateRun(runId, {
          finished_at: new Date().toISOString(),
          exit_code: 0,
          turns: breaker.getTurns(),
          status: 'completed',
        });
        const done = db.updateJob(job.id, {
          status: 'completed',
          last_error: null,
          diff_summary: diffSummary,
        });
        if (modifiedTestFiles.length > 0) {
          db.appendAuditLog({
            job_id: job.id,
            level: 'warn',
            event: 'test_files_modified',
            message: `Test files were modified during unattended resume (${modifiedTestFiles.join(', ')}). Review before merging.`,
            metadata: { modifiedTestFiles },
          });
        }
        db.appendAuditLog({
          job_id: job.id,
          level: 'info',
          event: 'job_completed',
          message: `Completed job ${job.id} on branch ${branchName ?? 'workspace'}`,
          metadata: { diffSummary, modifiedTestFiles },
        });
        const testWarnSuffix =
          modifiedTestFiles.length > 0
            ? ` Warning: test files changed (${modifiedTestFiles.slice(0, 5).join(', ')}). Review before merging.`
            : '';
        await this.notifier.dispatch({
          event: 'job_completed',
          title:
            modifiedTestFiles.length > 0
              ? 'RelayCode: Completed & verified (review test changes)'
              : 'RelayCode: Auto-resume completed & verified',
          message:
            (verifyCmd
              ? `Verification \`${verifyCmd}\` passed. Review branch ${branchName ?? 'workspace'}.`
              : `Resume finished cleanly. Review branch ${branchName ?? 'workspace'}.`) +
            testWarnSuffix,
          job: {
            id: job.id,
            agent: job.agent,
            repoPath: job.repo_path,
            branchName,
            diffSummary,
          },
        });
        return done;
      } else {
        // Verification failed -> preserve changes as [WIP] commit on relaycode/<job-id>
        let diffSummary = 'No changes committed';
        if (inGit) {
          const wip = await commitWorktreeChanges(
            worktreePath,
            `[WIP] relaycode(${job.id}): verification failed`,
          );
          diffSummary = wip.diffSummary;
        }
        logStream.end();
        const errMsg = `Verification failed (${verifyCmd}): ${verifyOutput.slice(-400)}`;
        db.updateRun(runId, {
          finished_at: new Date().toISOString(),
          exit_code: 1,
          turns: breaker.getTurns(),
          status: 'failed_verification',
          error_summary: errMsg,
        });
        const failedVer = db.updateJob(job.id, {
          status: 'failed_verification',
          last_error: errMsg,
          diff_summary: diffSummary,
        });
        db.appendAuditLog({
          job_id: job.id,
          level: 'warn',
          event: 'job_failed_verification',
          message: errMsg,
          metadata: { diffSummary },
        });
        await this.notifier.dispatch({
          event: 'job_failed_verification',
          title: 'RelayCode: Verification failed ([WIP] saved)',
          message: `Command \`${verifyCmd}\` failed. Changes saved as [WIP] on ${branchName ?? 'workspace'}.`,
          job: {
            id: job.id,
            agent: job.agent,
            repoPath: job.repo_path,
            branchName,
            diffSummary,
          },
        });
        return failedVer;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.writeDaemonLog('ERROR', `Job ${job.id} execution error: ${msg}`);
      const failed = db.updateJob(job.id, {
        status: 'failed',
        last_error: msg,
      });
      await this.notifier.dispatch({
        event: 'job_failed',
        title: 'RelayCode: Job execution error',
        message: redactTextSecrets(msg, this.config),
        job: {
          id: job.id,
          agent: job.agent,
          repoPath: job.repo_path,
          branchName: job.branch_name,
        },
      });
      return failed;
    } finally {
      this.activeJobIds.delete(jobId);
    }
  }

  private async runAgentProcess(
    adapter: ReturnType<typeof getAdapter>,
    spec: { command: string; args: string[]; cwd: string; env?: Record<string, string> },
    breaker: CircuitBreaker,
    logStream: fs.WriteStream,
  ): Promise<{ exitCode: number; lastError?: string }> {
    return await new Promise((resolve) => {
      const resolved = resolveSpawnInvocation(spec);
      let child: ChildProcess;
      try {
        child = spawn(resolved.command, resolved.args, {
          cwd: spec.cwd,
          env: { ...process.env, ...spec.env },
          stdio: ['ignore', 'pipe', 'pipe'],
          detached: process.platform !== 'win32',
          shell: resolved.shell,
          windowsHide: true,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        resolve({ exitCode: 127, lastError: msg });
        return;
      }

      let stdoutBuf = '';
      let stderrBuf = '';
      let lastError: string | undefined;
      let killedByBreaker = false;

      const triggerKill = () => {
        if (killedByBreaker) return;
        killedByBreaker = true;
        void killProcessTree(child);
      };

      const runtimeTimer = setInterval(() => {
        if (breaker.checkElapsed()) {
          triggerKill();
        }
      }, 1_000);
      runtimeTimer.unref?.();

      const processLine = (line: string, isStderr: boolean) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const parsed = adapter.parseStreamLine(trimmed);
        if (parsed) {
          if (parsed.isTurnIncrement && breaker.recordTurn()) {
            triggerKill();
            return;
          }
          if (parsed.isRateLimit) {
            breaker.recordRateLimit(parsed.errorMessage ?? trimmed);
            lastError = parsed.errorMessage ?? trimmed;
            triggerKill();
            return;
          }
          if (parsed.type === 'error' && parsed.errorMessage) {
            lastError = parsed.errorMessage;
            if (breaker.recordError(parsed.errorMessage)) {
              triggerKill();
              return;
            }
          }
          if (parsed.type === 'result' || (parsed.type === 'text' && !isStderr)) {
            breaker.recordSuccess();
          }
        }
        if (breaker.recordLine(trimmed)) {
          lastError = trimmed;
          triggerKill();
        }
      };

      child.stdout?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        logStream.write(text);
        stdoutBuf += text;
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() ?? '';
        for (const line of lines) processLine(line, false);
      });

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8');
        logStream.write(text);
        stderrBuf += text;
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop() ?? '';
        for (const line of lines) processLine(line, true);
      });

      child.on('error', (err) => {
        clearInterval(runtimeTimer);
        resolve({ exitCode: 127, lastError: err.message });
      });

      child.on('close', (code) => {
        clearInterval(runtimeTimer);
        if (stdoutBuf.trim()) processLine(stdoutBuf, false);
        if (stderrBuf.trim()) processLine(stderrBuf, true);
        resolve({ exitCode: code ?? 1, lastError });
      });
    });
  }
}

export class DaemonServiceManager {
  static getStatus(): { running: boolean; pid: number | null; port: number | null } {
    const pidFile = getPidPath();
    const portFile = getIpcPortPath();
    let pid: number | null = null;
    let running = false;

    if (fs.existsSync(pidFile)) {
      const parsed = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (Number.isInteger(parsed) && parsed > 0 && isProcessAlive(parsed)) {
        pid = parsed;
        running = true;
      }
    }

    let port: number | null = null;
    if (running && fs.existsSync(portFile)) {
      const p = Number(fs.readFileSync(portFile, 'utf8').trim());
      if (Number.isInteger(p) && p > 0) {
        port = p;
      }
    }

    return { running, pid, port };
  }

  static startDetached(entryScriptPath: string): { started: boolean; pid: number | null; alreadyRunning: boolean } {
    const status = this.getStatus();
    if (status.running) {
      return { started: false, pid: status.pid, alreadyRunning: true };
    }
    fs.mkdirSync(getRelaycodeHome(), { recursive: true });
    const isSelfExe =
      path.resolve(entryScriptPath).toLowerCase() === path.resolve(process.execPath).toLowerCase();
    const spawnArgs = isSelfExe ? ['daemon', 'run'] : [entryScriptPath, 'daemon', 'run'];
    const child = spawn(process.execPath, spawnArgs, {
      detached: true,
      stdio: 'ignore',
      env: process.env,
      windowsHide: true,
    });
    child.unref();
    return { started: true, pid: child.pid ?? null, alreadyRunning: false };
  }

  static stop(): { stopped: boolean; pid: number | null } {
    const status = this.getStatus();
    if (!status.running || !status.pid) {
      for (const f of [getPidPath(), getIpcPortPath()]) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {
            // Ignore
          }
        }
      }
      return { stopped: false, pid: null };
    }
    try {
      process.kill(status.pid, 'SIGTERM');
      return { stopped: true, pid: status.pid };
    } catch {
      return { stopped: false, pid: status.pid };
    }
  }

  static async stopGraceful(): Promise<{ stopped: boolean; pid: number | null }> {
    const status = this.getStatus();
    if (!status.running || !status.pid) {
      return this.stop();
    }

    if (status.port) {
      const ipcOk = await new Promise<boolean>((resolve) => {
        const req = http.request(
          { host: '127.0.0.1', port: status.port!, path: '/shutdown', method: 'POST', timeout: 800 },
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
      });
      if (ipcOk) {
        return { stopped: true, pid: status.pid };
      }
    }

    const res = this.stop();
    await new Promise((r) => setTimeout(r, 150));
    if (!isProcessAlive(status.pid)) {
      for (const f of [getPidPath(), getIpcPortPath()]) {
        if (fs.existsSync(f)) {
          try {
            fs.unlinkSync(f);
          } catch {
            // Ignore
          }
        }
      }
    }
    return res;
  }

  static async installService(entryScriptPath: string): Promise<{ installed: boolean; platform: string; detail: string }> {
    const nodePath = process.execPath;
    const isSelfExe =
      path.resolve(entryScriptPath).toLowerCase() === path.resolve(nodePath).toLowerCase();
    if (process.platform === 'win32') {
      const taskName = 'RelayCodeDaemon';
      const cmd = isSelfExe ? `"${nodePath}" daemon run` : `"${nodePath}" "${entryScriptPath}" daemon run`;
      await execFileAsync(
        'schtasks',
        ['/Create', '/TN', taskName, '/TR', cmd, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/F'],
        { windowsHide: true },
      );
      return { installed: true, platform: 'win32', detail: `Scheduled Task "${taskName}" created (ONLOGON)` };
    }

    if (process.platform === 'darwin') {
      const plistDir = path.join(os.homedir(), 'Library', 'LaunchAgents');
      fs.mkdirSync(plistDir, { recursive: true });
      const plistPath = path.join(plistDir, 'dev.relaycode.daemon.plist');
      const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>dev.relaycode.daemon</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodePath}</string>
    <string>${entryScriptPath}</string>
    <string>daemon</string>
    <string>run</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${getDaemonLogPath()}</string>
  <key>StandardErrorPath</key><string>${getDaemonLogPath()}</string>
</dict>
</plist>
`;
      fs.writeFileSync(plistPath, plist, 'utf8');
      await execFileAsync('launchctl', ['load', plistPath]);
      return { installed: true, platform: 'darwin', detail: `LaunchAgent installed at ${plistPath}` };
    }

    // Linux systemd --user
    const unitDir = path.join(os.homedir(), '.config', 'systemd', 'user');
    fs.mkdirSync(unitDir, { recursive: true });
    const unitPath = path.join(unitDir, 'relaycode-daemon.service');
    const unit = `[Unit]
Description=RelayCode Background Auto-Resume Daemon
After=default.target

[Service]
ExecStart="${nodePath}" "${entryScriptPath}" daemon run
Restart=always
RestartSec=10

[Install]
WantedBy=default.target
`;
    fs.writeFileSync(unitPath, unit, 'utf8');
    await execFileAsync('systemctl', ['--user', 'daemon-reload']);
    await execFileAsync('systemctl', ['--user', 'enable', '--now', 'relaycode-daemon.service']);
    return { installed: true, platform: 'linux', detail: `systemd user unit installed at ${unitPath}` };
  }

  static async uninstallService(): Promise<{ uninstalled: boolean; platform: string; detail: string }> {
    if (process.platform === 'win32') {
      await execFileAsync('schtasks', ['/Delete', '/TN', 'RelayCodeDaemon', '/F'], {
        windowsHide: true,
      });
      return { uninstalled: true, platform: 'win32', detail: 'Scheduled Task "RelayCodeDaemon" removed' };
    }

    if (process.platform === 'darwin') {
      const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', 'dev.relaycode.daemon.plist');
      if (fs.existsSync(plistPath)) {
        try {
          await execFileAsync('launchctl', ['unload', plistPath]);
        } catch {
          // Ignore
        }
        fs.unlinkSync(plistPath);
      }
      return { uninstalled: true, platform: 'darwin', detail: `Removed ${plistPath}` };
    }

    const unitPath = path.join(os.homedir(), '.config', 'systemd', 'user', 'relaycode-daemon.service');
    try {
      await execFileAsync('systemctl', ['--user', 'disable', '--now', 'relaycode-daemon.service']);
    } catch {
      // Ignore
    }
    if (fs.existsSync(unitPath)) {
      fs.unlinkSync(unitPath);
    }
    return { uninstalled: true, platform: 'linux', detail: `Removed ${unitPath}` };
  }

  static async isServiceInstalled(): Promise<boolean> {
    try {
      if (process.platform === 'win32') {
        await execFileAsync('schtasks', ['/Query', '/TN', 'RelayCodeDaemon'], {
          timeout: 3_000,
          windowsHide: true,
        });
        return true;
      }
      if (process.platform === 'darwin') {
        const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', 'dev.relaycode.daemon.plist');
        return fs.existsSync(plistPath);
      }
      const unitPath = path.join(os.homedir(), '.config', 'systemd', 'user', 'relaycode-daemon.service');
      return fs.existsSync(unitPath);
    } catch {
      return false;
    }
  }
}
