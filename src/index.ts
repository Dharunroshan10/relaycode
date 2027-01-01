#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Ultra-fast bypass for hook invocations: avoid importing commander, SQLite, or MCP SDK
void (async () => {
  if (process.argv[2] === 'hook-event') {
    const { runHookEvent } = await import('./hook-event.js');
    await runHookEvent(process.argv.slice(3));
  } else {
    await runMainCli();
  }
})().catch(async (err) => {
  console.error('\nRelayCode encountered an error:\n', err instanceof Error ? err.message : err);
  if (process.argv.length <= 2 && process.stdin.isTTY) {
    console.error('\nPress Enter to close this window...');
    await new Promise<void>((resolve) => {
      process.stdin.resume();
      process.stdin.once('data', () => resolve());
      setTimeout(resolve, 15_000);
    });
  }
  process.exitCode = 1;
});

function getPackageSkillDir(): string {
  try {
    if (import.meta.url) {
      const thisFile = fileURLToPath(import.meta.url);
      const candidate = path.resolve(path.dirname(thisFile), '..', 'skill');
      if (fs.existsSync(candidate)) return candidate;
    }
  } catch {
    // Fallback for bundled SEA executables
  }
  const nearExe = path.resolve(path.dirname(process.execPath), 'skill');
  if (fs.existsSync(nearExe)) return nearExe;
  return path.resolve(process.cwd(), 'skill');
}

function getEntryScriptPath(): string {
  try {
    if (import.meta.url) {
      return fileURLToPath(import.meta.url);
    }
  } catch {
    // Fallback for bundled CJS or SEA executables
  }
  const argScript = process.argv[1];
  if (argScript && /\.(c|m)?js$/i.test(argScript) && fs.existsSync(argScript)) {
    return path.resolve(argScript);
  }
  return process.execPath;
}

async function probeRelaycodeDashboard(port: number): Promise<boolean> {
  return await new Promise<boolean>((resolve) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/api/overview', method: 'GET', timeout: 1_200 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(false);
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
            resolve(Array.isArray(data.connections) && typeof data.daemon === 'object');
          } catch {
            resolve(false);
          }
        });
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

function isLikelyProjectWorkspace(dirPath: string): boolean {
  if (!fs.existsSync(dirPath)) return false;
  return ['.git', '.relaycode', '.agents', '.claude', '.codex'].some((marker) =>
    fs.existsSync(path.join(dirPath, marker)),
  );
}

async function runMainCli(): Promise<void> {
  const { Command } = await import('commander');
  const { getAllAdapters, normalizeAgentName } = await import('./adapters/registry.js');
  const { runWatchedCommand } = await import('./adapters/pty-wrapper.js');
  const { DaemonRunner, DaemonServiceManager } = await import('./daemon/runner.js');
  const { connectAgents, disconnectAgents, inspectAllConnections } = await import('./installer/connections.js');
  const { detectEnvironment, resolveRelaycodeInvocation } = await import('./installer/detect.js');
  const { readCheckpoint } = await import('./storage/checkpoint-store.js');
  const {
    ensureRelaycodeHome,
    loadGlobalConfig,
    redactConfigSecrets,
    redactTextSecrets,
  } = await import('./storage/config.js');
  const { RelayCodeDB } = await import('./storage/db.js');
  const { getDaemonLogPath, getGlobalConfigPath, getRelaycodeHome } = await import('./storage/paths.js');
  const { startMcpServer } = await import('./mcp/server.js');
  const { getRepoRoot, isGitRepo } = await import('./git/guard.js');

  const program = new Command();
  program
    .name('relaycode')
    .description(
      'Guarded checkpointing, quota-reset waiting, notifications, and isolated git-worktree auto-resume for Google Antigravity, Claude Code, and OpenAI Codex.',
    )
    .version('0.1.0');

  program
    .command('init')
    .description('Install RelayCode skill, MCP server, and non-destructive hooks for Antigravity, Claude Code, and Codex')
    .option('--global', 'Install into global user config dirs (~/.gemini/config, ~/.claude, ~/.codex, ~/.agents)', false)
    .option('--project <dir>', 'Project directory to configure', process.cwd())
    .option('--agents <list>', 'Comma-separated agents to configure (antigravity,claude-code,codex)', 'antigravity,claude-code,codex')
    .option('--bin <cmd>', 'Explicit relaycode executable or command override')
    .option('--dry-run', 'Preview config changes without writing files', false)
    .action(async (opts: { global: boolean; project: string; agents: string; bin?: string; dryRun: boolean }) => {
      const requested = opts.agents
        .split(',')
        .map((s) => normalizeAgentName(s))
        .filter((a): a is NonNullable<typeof a> => a !== null);

      if (requested.length === 0) {
        console.error('No valid agents specified. Choose from: antigravity, claude-code, codex');
        process.exitCode = 1;
        return;
      }

      const entryScript = getEntryScriptPath();
      const invocation = resolveRelaycodeInvocation(entryScript, opts.bin);
      const sourceSkillDir = getPackageSkillDir();
      const projectDir = path.resolve(opts.project);
      const homeDir = os.homedir();
      const scope: 'global' | 'project' = opts.global ? 'global' : 'project';

      if (!opts.dryRun) {
        ensureRelaycodeHome();
      }

      const results = connectAgents({
        agents: requested,
        scope,
        projectDir,
        homeDir,
        entryScriptPath: entryScript,
        sourceSkillDir,
        explicitBin: opts.bin,
        dryRun: opts.dryRun,
      });

      console.log(`RelayCode init (${scope}${opts.dryRun ? ', dry-run' : ''}):`);
      for (const r of results) {
        const bak = r.backupPath ? ` (backup: ${path.basename(r.backupPath)})` : '';
        console.log(`  [${r.action}] (${r.agent}) ${r.filePath}${bak}`);
      }
      console.log(`Hook/MCP command: ${invocation.formatCommand(['hook-event', '--agent', '<agent>'])}`);
    });

  program
    .command('disconnect')
    .description('Cleanly remove RelayCode hooks, MCP entries, and skills without touching unrelated user settings')
    .option('--global', 'Disconnect from global user config dirs', false)
    .option('--project <dir>', 'Project directory to disconnect', process.cwd())
    .option('--agents <list>', 'Comma-separated agents to disconnect (antigravity,claude-code,codex)', 'antigravity,claude-code,codex')
    .option('--dry-run', 'Preview removals without writing files', false)
    .action(async (opts: { global: boolean; project: string; agents: string; dryRun: boolean }) => {
      const requested = opts.agents
        .split(',')
        .map((s) => normalizeAgentName(s))
        .filter((a): a is NonNullable<typeof a> => a !== null);

      if (requested.length === 0) {
        console.error('No valid agents specified. Choose from: antigravity, claude-code, codex');
        process.exitCode = 1;
        return;
      }

      const scope: 'global' | 'project' = opts.global ? 'global' : 'project';
      const results = disconnectAgents({
        agents: requested,
        scope,
        projectDir: path.resolve(opts.project),
        homeDir: os.homedir(),
        dryRun: opts.dryRun,
      });

      console.log(`RelayCode disconnect (${scope}${opts.dryRun ? ', dry-run' : ''}):`);
      for (const r of results) {
        const bak = r.backupPath ? ` (backup: ${path.basename(r.backupPath)})` : '';
        console.log(`  [${r.action}] (${r.agent}) ${r.filePath}${bak}`);
      }
    });

  program
    .command('status')
    .description('Show RelayCode daemon health, repository checkpoint, and recent jobs')
    .option('--json', 'Output JSON', false)
    .action(async (opts: { json: boolean }) => {
      const daemon = DaemonServiceManager.getStatus();
      const cwd = process.cwd();
      const inGit = await isGitRepo(cwd);
      const repoPath = inGit ? ((await getRepoRoot(cwd)) ?? cwd) : cwd;
      const checkpoint = readCheckpoint(repoPath);

      const db = await RelayCodeDB.open();
      try {
        const jobs = db.listJobs({ limit: 20 });
        if (opts.json) {
          console.log(JSON.stringify({ home: getRelaycodeHome(), daemon, repoPath, checkpoint, jobs }, null, 2));
          return;
        }
        console.log(`RelayCode Home: ${getRelaycodeHome()}`);
        console.log(
          `Daemon: ${daemon.running ? `RUNNING (PID ${daemon.pid}${daemon.port ? `, IPC :${daemon.port}` : ''})` : 'STOPPED'}`,
        );
        console.log(`Repo: ${repoPath}`);
        console.log(
          `Checkpoint: ${checkpoint ? `${checkpoint.status} — "${checkpoint.goal}" (${checkpoint.completed_steps.length} done, ${checkpoint.remaining_steps.length} remaining)` : 'none'}`,
        );
        if (jobs.length === 0) {
          console.log('Jobs: none');
        } else {
          console.log('Jobs:');
          for (const j of jobs) {
            console.log(`  ${j.id}  [${j.status}]  ${j.agent}  resume=${j.resume_at_utc}  branch=${j.branch_name ?? '-'}  ${j.repo_path}`);
          }
        }
      } finally {
        db.close();
      }
    });

  program
    .command('watch')
    .description('Wrap an interactive or scripted agent command to detect rate-limit messages')
    .argument('<agent>', 'Agent name (antigravity/agy, claude-code/claude, codex)')
    .argument('[args...]', 'Arguments passed to the underlying agent CLI')
    .action(async (agentArg: string, args: string[]) => {
      const agent = normalizeAgentName(agentArg);
      if (!agent) {
        console.error(`Unknown agent "${agentArg}". Use: antigravity, claude-code, or codex.`);
        process.exitCode = 1;
        return;
      }
      const cmdMap = { antigravity: 'agy', 'claude-code': 'claude', codex: 'codex' } as const;
      const command = cmdMap[agent];
      const result = await runWatchedCommand({
        agent,
        command,
        args,
        cwd: process.cwd(),
        onRateLimit: async (_evt, parsedReset) => {
          const hint = parsedReset ? ` (reset detected: ${parsedReset.resumeAtUtc})` : '';
          process.stderr.write(`\n[relaycode] Rate limit detected for ${agent}${hint}. Logged event.\n`);
          const daemon = DaemonServiceManager.getStatus();
          if (!daemon.running && loadGlobalConfig().daemon.autoStart) {
            DaemonServiceManager.startDetached(getEntryScriptPath());
          }
        },
      });
      process.exitCode = result.exitCode;
    });

  const daemonCmd = program
    .command('daemon')
    .description('Manage the persistent RelayCode background daemon');

  daemonCmd
    .command('start')
    .description('Start the background daemon detached')
    .action(() => {
      const res = DaemonServiceManager.startDetached(getEntryScriptPath());
      if (res.alreadyRunning) {
        console.log(`RelayCode daemon already running (PID ${res.pid})`);
      } else {
        console.log(`RelayCode daemon started (PID ${res.pid})`);
      }
    });

  daemonCmd
    .command('stop')
    .description('Stop the running background daemon')
    .action(async () => {
      const res = await DaemonServiceManager.stopGraceful();
      if (res.stopped) {
        console.log(`Stopped RelayCode daemon (PID ${res.pid})`);
      } else {
        console.log('RelayCode daemon is not running');
      }
    });

  daemonCmd
    .command('status')
    .description('Show daemon PID and IPC port status')
    .action(() => {
      const status = DaemonServiceManager.getStatus();
      console.log(JSON.stringify(status, null, 2));
    });

  daemonCmd
    .command('run')
    .description('Run the daemon in the foreground (used by start/service managers)')
    .action(async () => {
      const runner = new DaemonRunner();
      const shutdown = async () => {
        await runner.stop();
        process.exit(0);
      };
      process.on('SIGINT', () => void shutdown());
      process.on('SIGTERM', () => void shutdown());
      await runner.start();
    });

  daemonCmd
    .command('install-service')
    .description('Register OS autostart service (Windows Task Scheduler / macOS launchd / Linux systemd)')
    .action(async () => {
      const res = await DaemonServiceManager.installService(getEntryScriptPath());
      console.log(`[installed] (${res.platform}) ${res.detail}`);
    });

  daemonCmd
    .command('uninstall-service')
    .description('Remove OS autostart service')
    .action(async () => {
      const res = await DaemonServiceManager.uninstallService();
      console.log(`[uninstalled] (${res.platform}) ${res.detail}`);
    });

  program
    .command('resume-now')
    .description('Immediately resume a queued or aborted job')
    .argument('[jobId]', 'Job ID (defaults to most recent waiting/aborted/paused job)')
    .option('--force', 'Override the manual-edit guard and quota probe', false)
    .action(async (jobIdArg: string | undefined, opts: { force: boolean }) => {
      const db = await RelayCodeDB.open();
      try {
        let targetJob = jobIdArg ? db.getJob(jobIdArg) : null;
        if (!targetJob && !jobIdArg) {
          targetJob =
            db
              .listJobs({ limit: 20 })
              .find((j) =>
                ['waiting', 'pending', 'aborted_manual_edit', 'paused_user', 'paused_circuit_breaker'].includes(
                  j.status,
                ),
              ) ?? null;
        }
        if (!targetJob) {
          console.error(jobIdArg ? `Job not found: ${jobIdArg}` : 'No resumable job found.');
          process.exitCode = 1;
          return;
        }

        const runner = new DaemonRunner({ db, skipPidFile: true, skipIpcServer: true });
        const result = await runner.executeJob(targetJob.id, { force: opts.force });
        console.log(
          JSON.stringify(
            result
              ? {
                  id: result.id,
                  status: result.status,
                  branch: result.branch_name,
                  diffSummary: result.diff_summary,
                  lastError: result.last_error,
                }
              : null,
            null,
            2,
          ),
        );
      } finally {
        db.close();
      }
    });

  program
    .command('pause')
    .description('Pause a waiting job so the daemon will not auto-resume it')
    .argument('[jobId]', 'Job ID (defaults to most recent waiting job)')
    .action(async (jobIdArg?: string) => {
      const db = await RelayCodeDB.open();
      try {
        const target = jobIdArg
          ? db.getJob(jobIdArg)
          : (db.listJobs({ status: 'waiting', limit: 1 })[0] ?? null);
        if (!target) {
          console.error(jobIdArg ? `Job not found: ${jobIdArg}` : 'No waiting job found.');
          process.exitCode = 1;
          return;
        }
        const updated = db.updateJob(target.id, { status: 'paused_user' });
        db.appendAuditLog({
          job_id: target.id,
          level: 'info',
          event: 'paused_user',
          message: `Job ${target.id} paused by user`,
        });
        console.log(`Paused job ${updated?.id} (${updated?.status})`);
      } finally {
        db.close();
      }
    });

  program
    .command('logs')
    .description('Show redacted audit logs, daemon log tail, or job run logs')
    .argument('[jobId]', 'Optional job ID to filter logs')
    .option('--tail <n>', 'Number of entries to show', '30')
    .action(async (jobId: string | undefined, opts: { tail: string }) => {
      const limit = Math.max(1, Number(opts.tail) || 30);
      const cfg = loadGlobalConfig();
      const db = await RelayCodeDB.open();
      try {
        const audit = db.listAuditLogs({ jobId, limit }).reverse();
        if (audit.length > 0) {
          console.log('=== Audit Logs ===');
          for (const entry of audit) {
            console.log(
              redactTextSecrets(
                `[${entry.created_at}] [${entry.level.toUpperCase()}] ${entry.event}: ${entry.message}`,
                cfg,
              ),
            );
          }
        } else {
          console.log('No audit logs found.');
        }

        if (jobId) {
          const runs = db.listRuns(jobId);
          for (const run of runs) {
            if (run.log_path && fs.existsSync(run.log_path)) {
              console.log(`\n=== Run #${run.attempt} (${run.status}) ===`);
              const text = fs.readFileSync(run.log_path, 'utf8');
              const lines = text.split(/\r?\n/).slice(-limit);
              console.log(redactTextSecrets(lines.join('\n'), cfg));
            }
          }
        } else {
          const daemonLog = getDaemonLogPath();
          if (fs.existsSync(daemonLog)) {
            console.log('\n=== Daemon Log ===');
            const lines = fs.readFileSync(daemonLog, 'utf8').split(/\r?\n/).slice(-limit);
            console.log(redactTextSecrets(lines.join('\n'), cfg));
          }
        }
      } finally {
        db.close();
      }
    });

  program
    .command('doctor')
    .description('Inspect environment, installed agent CLIs, config validity, daemon health, and notification setup')
    .option('--json', 'Output JSON', false)
    .action(async (opts: { json: boolean }) => {
      const env = await detectEnvironment(process.cwd(), os.homedir(), getEntryScriptPath());
      const daemon = DaemonServiceManager.getStatus();
      const cfgPath = getGlobalConfigPath();
      let configValid = true;
      let configError: string | null = null;
      let redactedConfig = null;
      try {
        const cfg = loadGlobalConfig(cfgPath);
        redactedConfig = redactConfigSecrets(cfg);
      } catch (err) {
        configValid = false;
        configError = err instanceof Error ? err.message : String(err);
      }

      const probes: Record<string, unknown> = {};
      for (const adapter of getAllAdapters()) {
        if (env.agents[adapter.name].installed && adapter.name === 'antigravity') {
          probes[adapter.name] = await adapter.probeQuota(process.cwd());
        }
      }

      const connections = await inspectAllConnections({
        projectDir: process.cwd(),
        homeDir: os.homedir(),
      });

      const report = {
        nodeVersion: process.version,
        platform: process.platform,
        gitInstalled: env.gitInstalled,
        gitVersion: env.gitVersion,
        relaycodeHome: getRelaycodeHome(),
        globalConfigPath: cfgPath,
        globalConfigExists: fs.existsSync(cfgPath),
        globalConfigValid: configValid,
        globalConfigError: configError,
        relaycodeOnPath: env.relaycodeOnPath,
        daemon,
        agents: env.agents,
        connections,
        quotaProbes: probes,
        notifications: redactedConfig?.notifications ?? null,
      };

      if (opts.json) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }

      console.log(`RelayCode Doctor`);
      console.log(`  Node: ${report.nodeVersion} (${report.platform})`);
      console.log(`  Git: ${report.gitInstalled ? report.gitVersion : 'MISSING'}`);
      console.log(`  RelayCode Home: ${report.relaycodeHome}`);
      console.log(`  Global Config: ${report.globalConfigExists ? (report.globalConfigValid ? 'valid' : `INVALID (${report.globalConfigError})`) : 'defaults (not created yet)'}`);
      console.log(`  relaycode on PATH: ${report.relaycodeOnPath ?? 'no (hooks will use node <dist/index.js>)'}`);
      console.log(`  Daemon: ${daemon.running ? `RUNNING (PID ${daemon.pid})` : 'STOPPED'}`);
      console.log(`  Connected Apps & Accounts:`);
      for (const conn of connections) {
        const fp = conn.account.accountFingerprint ? ` (#${conn.account.accountFingerprint})` : '';
        console.log(
          `    - ${conn.displayName} [${conn.agent}]: IDE=${conn.ideInstalled ? 'yes' : 'no'} | CLI=${conn.cliInstalled ? `yes (${conn.cliVersion ?? conn.cliBinaryPath})` : 'no'} | global=${conn.global.status} | project=${conn.project.status} | account=${conn.account.accountLabel}${fp}`,
        );
      }
      if (report.notifications) {
        console.log(
          `  Notifications: desktop=${report.notifications.desktop}, telegram=${Boolean(report.notifications.telegram?.enabled)}, discord=${Boolean(report.notifications.discord?.enabled)}, webhook=${Boolean(report.notifications.webhook?.enabled)}`,
        );
      }
    });

  program
    .command('mcp')
    .description('Start the RelayCode stdio MCP server')
    .action(async () => {
      await startMcpServer();
    });

  program
    .command('update')
    .description('Download and install the latest RelayCode release directly from terminal')
    .option('--no-launch', 'Update without launching the Control Center')
    .action(async (opts: { launch: boolean }) => {
      const { execFileSync } = await import('node:child_process');
      if (process.platform === 'win32') {
        const extra = opts.launch ? '' : ' -NoLaunch';
        const psCmd = `$s = irm 'https://relaycode-pi.vercel.app/i'; & ([scriptblock]::Create($s))${extra}`;
        execFileSync('powershell.exe', ['-ExecutionPolicy', 'Bypass', '-Command', psCmd], {
          stdio: 'inherit',
        });
        return;
      }
      console.log('Pull latest from git and run: npm install && npm run build');
    });

  program
    .command('ui')
    .description('Launch the local RelayCode web dashboard on http://127.0.0.1:<port>')
    .option('-p, --port <port>', 'Port to listen on (0 for ephemeral)', '4321')
    .option('--no-open', 'Do not automatically open the browser')
    .action(async (opts: { port: string; open: boolean }) => {
      const { openBrowser, startDashboardServer } = await import('./ui/server.js');
      const port = Number(opts.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        console.error(`Invalid port: ${opts.port}`);
        process.exitCode = 1;
        return;
      }
      const dash = await startDashboardServer({
        port,
        entryScriptPath: getEntryScriptPath(),
        repoDir: process.cwd(),
      });
      console.log(`RelayCode Dashboard running at ${dash.url} (Ctrl+C to stop)`);
      if (opts.open) {
        openBrowser(dash.url);
      }
      const shutdown = async () => {
        await dash.close();
        process.exit(0);
      };
      process.on('SIGINT', () => void shutdown());
      process.on('SIGTERM', () => void shutdown());
    });

  if (process.argv.length <= 2) {
    // Double-clicking RelayCode-Windows.exe launches the background daemon + Control Center automatically
    const { discoverIdeProjects } = await import('./installer/discover-projects.js');
    const { openBrowser, startDashboardServer } = await import('./ui/server.js');

    console.log('Starting RelayCode Desktop v0.1.0...');
    const status = DaemonServiceManager.getStatus();
    if (!status.running) {
      try {
        const started = DaemonServiceManager.startDetached(getEntryScriptPath());
        console.log(`  Background daemon: started${started.pid ? ` (PID ${started.pid})` : ''}`);
      } catch (err) {
        console.warn(`  Background daemon: warning (${err instanceof Error ? err.message : String(err)})`);
      }
    } else {
      console.log(`  Background daemon: running (PID ${status.pid})`);
    }

    const cwdLooksLikeRepo = isLikelyProjectWorkspace(process.cwd());
    const discovered = await discoverIdeProjects(os.homedir());
    const initialRepoDir = cwdLooksLikeRepo ? process.cwd() : (discovered[0]?.path ?? process.cwd());
    const skipInitialRepoUpsert = !cwdLooksLikeRepo && !discovered[0]?.path;

    let dash: Awaited<ReturnType<typeof startDashboardServer>> | null = null;
    try {
      dash = await startDashboardServer({
        port: 4321,
        entryScriptPath: getEntryScriptPath(),
        repoDir: initialRepoDir,
        skipInitialRepoUpsert,
      });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'EADDRINUSE') {
        const existingIsRelaycode = await probeRelaycodeDashboard(4321);
        if (existingIsRelaycode) {
          const existingUrl = 'http://127.0.0.1:4321';
          console.log(`  RelayCode Control Center is already running at ${existingUrl}`);
          console.log('  Opening dashboard in your browser...');
          openBrowser(existingUrl);
          await new Promise((r) => setTimeout(r, 1500));
          return;
        }
        // Another application holds 4321 — bind an ephemeral open port cleanly
        dash = await startDashboardServer({
          port: 0,
          entryScriptPath: getEntryScriptPath(),
          repoDir: initialRepoDir,
          skipInitialRepoUpsert,
        });
      } else {
        throw err;
      }
    }

    console.log(`  Detected projects: ${discovered.length}`);
    console.log(`  Control Center:    ${dash.url}`);
    console.log('');
    console.log('Opening RelayCode Control Center in your browser...');
    console.log('Keep this window open or minimize it. Press Ctrl+C to stop.');
    openBrowser(dash.url);

    const shutdown = async () => {
      await dash.close();
      process.exit(0);
    };
    process.on('SIGINT', () => void shutdown());
    process.on('SIGTERM', () => void shutdown());
    return;
  }

  await program.parseAsync(process.argv);
}
