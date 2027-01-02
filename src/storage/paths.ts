import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function canonicalizePath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

export function getRelaycodeHome(): string {
  const envHome = process.env.RELAYCODE_HOME?.trim();
  if (envHome) {
    return path.resolve(envHome);
  }
  return path.join(os.homedir(), '.relaycode');
}

export function getDbPath(): string {
  return path.join(getRelaycodeHome(), 'relaycode.sqlite');
}

export function getGlobalConfigPath(): string {
  return path.join(getRelaycodeHome(), 'config.json');
}

export function getEventsPath(): string {
  return path.join(getRelaycodeHome(), 'events.jsonl');
}

export function getPidPath(): string {
  return path.join(getRelaycodeHome(), 'daemon.pid');
}

export function getIpcPortPath(): string {
  return path.join(getRelaycodeHome(), 'daemon.port');
}

export function getLogsDir(): string {
  return path.join(getRelaycodeHome(), 'logs');
}

export function getDaemonLogPath(): string {
  return path.join(getLogsDir(), 'daemon.log');
}

export function getRunLogPath(jobId: string, attempt: number): string {
  return path.join(getLogsDir(), `${jobId}-run-${attempt}.log`);
}

export function getRepoRelaycodeDir(repoPath: string): string {
  return path.join(path.resolve(repoPath), '.relaycode');
}

export function getCheckpointPath(repoPath: string): string {
  return path.join(getRepoRelaycodeDir(repoPath), 'checkpoint.json');
}

export function getRepoConfigPath(repoPath: string): string {
  return path.join(getRepoRelaycodeDir(repoPath), 'config.json');
}

export function getWorktreesDir(repoPath: string): string {
  return path.join(getRepoRelaycodeDir(repoPath), 'worktrees');
}

export function getWorktreePath(repoPath: string, jobId: string): string {
  return path.join(getWorktreesDir(repoPath), jobId);
}

export function getSnapshotsDir(repoPath: string): string {
  return path.join(getRepoRelaycodeDir(repoPath), 'snapshots');
}

export function getSnapshotDir(repoPath: string, jobId: string): string {
  return path.join(getSnapshotsDir(repoPath), jobId);
}
