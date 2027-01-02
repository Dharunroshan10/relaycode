import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { GitFingerprint } from '../types/checkpoint.js';
import { canonicalizePath, getSnapshotDir, getWorktreePath } from '../storage/paths.js';

const execFileAsync = promisify(execFile);

const GIT_MAX_BUFFER = 32 * 1024 * 1024;

async function runGit(
  cwd: string,
  args: string[],
  opts?: { allowFailure?: boolean },
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  try {
    const res = await execFileAsync('git', args, {
      cwd,
      maxBuffer: GIT_MAX_BUFFER,
      windowsHide: true,
    });
    return { stdout: res.stdout, stderr: res.stderr, exitCode: 0 };
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; code?: number };
    if (opts?.allowFailure) {
      return {
        stdout: e.stdout ?? '',
        stderr: e.stderr ?? '',
        exitCode: typeof e.code === 'number' ? e.code : 1,
      };
    }
    throw new Error(
      `git ${args.join(' ')} failed in ${cwd}: ${(e.stderr ?? '').trim() || (err instanceof Error ? err.message : String(err))}`,
    );
  }
}

async function runGitBuffer(cwd: string, args: string[]): Promise<Buffer> {
  const res = await execFileAsync('git', args, {
    cwd,
    maxBuffer: GIT_MAX_BUFFER,
    encoding: 'buffer',
    windowsHide: true,
  });
  return res.stdout;
}

function sha256(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function isRelaycodeInternalPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/');
  return normalized === '.relaycode' || normalized.startsWith('.relaycode/');
}

function filterStatusPorcelain(porcelain: string): string {
  return porcelain
    .split(/\r?\n/)
    .filter((line) => {
      if (!line.trim()) return false;
      const filePart = line.slice(3).trim().replace(/^"|"$/g, '');
      const arrowIdx = filePart.indexOf(' -> ');
      const target = arrowIdx >= 0 ? filePart.slice(arrowIdx + 4) : filePart;
      return !isRelaycodeInternalPath(target);
    })
    .join('\n');
}

export async function isGitRepo(dirPath: string): Promise<boolean> {
  const res = await runGit(dirPath, ['rev-parse', '--is-inside-work-tree'], {
    allowFailure: true,
  });
  return res.exitCode === 0 && res.stdout.trim() === 'true';
}

export async function getRepoRoot(cwd: string): Promise<string | null> {
  const res = await runGit(cwd, ['rev-parse', '--show-toplevel'], {
    allowFailure: true,
  });
  if (res.exitCode !== 0) return null;
  const trimmed = res.stdout.trim();
  return trimmed ? canonicalizePath(trimmed) : null;
}

export async function getCurrentBranch(repoPath: string): Promise<string | null> {
  const res = await runGit(repoPath, ['rev-parse', '--abbrev-ref', 'HEAD'], {
    allowFailure: true,
  });
  if (res.exitCode !== 0) return null;
  const branch = res.stdout.trim();
  return branch || null;
}

export async function ensureRelaycodeExcluded(repoPath: string): Promise<void> {
  const res = await runGit(repoPath, ['rev-parse', '--git-common-dir'], {
    allowFailure: true,
  });
  if (res.exitCode !== 0) return;
  const gitDir = path.resolve(repoPath, res.stdout.trim());
  const excludeFile = path.join(gitDir, 'info', 'exclude');
  fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
  const existing = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
  const lines = existing.split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes('.relaycode/') && !lines.includes('.relaycode')) {
    const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(excludeFile, `${prefix}.relaycode/\n`, 'utf8');
  }
}

export async function listUntrackedFiles(repoPath: string): Promise<string[]> {
  const res = await runGit(repoPath, ['ls-files', '--others', '--exclude-standard', '-z']);
  return res.stdout
    .split('\0')
    .map((f) => f.trim())
    .filter((f) => f.length > 0 && !isRelaycodeInternalPath(f))
    .sort();
}

export async function captureFingerprint(repoPath: string): Promise<GitFingerprint> {
  const headRes = await runGit(repoPath, ['rev-parse', 'HEAD'], { allowFailure: true });
  const headSha = headRes.exitCode === 0 ? headRes.stdout.trim() : 'UNBORN';

  const statusRes = await runGit(repoPath, ['status', '--porcelain=v1', '-uall']);
  const statusPorcelain = filterStatusPorcelain(statusRes.stdout);

  const trackedDiffBuf = await runGitBuffer(repoPath, ['diff', '--binary', '--', '.', ':!.relaycode']);
  const stagedDiffBuf = await runGitBuffer(repoPath, [
    'diff',
    '--cached',
    '--binary',
    '--',
    '.',
    ':!.relaycode',
  ]);

  const trackedDiffHash = sha256(trackedDiffBuf);
  const stagedDiffHash = sha256(stagedDiffBuf);

  const untrackedFiles = await listUntrackedFiles(repoPath);
  const untrackedHasher = crypto.createHash('sha256');
  for (const relPath of untrackedFiles) {
    const absPath = path.join(repoPath, relPath);
    untrackedHasher.update(relPath.replace(/\\/g, '/'));
    untrackedHasher.update('\0');
    if (fs.existsSync(absPath)) {
      const stat = fs.lstatSync(absPath);
      if (stat.isSymbolicLink()) {
        untrackedHasher.update(`symlink:${fs.readlinkSync(absPath)}`);
      } else if (stat.isFile()) {
        untrackedHasher.update(fs.readFileSync(absPath));
      }
    }
    untrackedHasher.update('\0');
  }
  const untrackedFilesHash = untrackedHasher.digest('hex');

  const combinedHash = sha256(
    [headSha, statusPorcelain, trackedDiffHash, stagedDiffHash, untrackedFilesHash].join('\n--\n'),
  );

  return {
    headSha,
    statusPorcelain,
    trackedDiffHash,
    stagedDiffHash,
    untrackedFilesHash,
    untrackedFiles,
    combinedHash,
    capturedAt: new Date().toISOString(),
  };
}

const TEST_FILE_PATTERN =
  /(^|\/)(__tests__|tests?|spec)\/|\.(test|spec)\.[a-z0-9]+$|_test\.[a-z0-9]+$|(^|\/)test_[^/]+\.py$/i;

export function isTestFilePath(filePath: string): boolean {
  return TEST_FILE_PATTERN.test(filePath.replace(/\\/g, '/'));
}

async function listChangedFiles(repoPath: string): Promise<string[]> {
  const names = new Set<string>();
  const [unstaged, staged, untracked] = await Promise.all([
    runGit(repoPath, ['diff', '--name-only'], { allowFailure: true }),
    runGit(repoPath, ['diff', '--cached', '--name-only'], { allowFailure: true }),
    runGit(repoPath, ['ls-files', '--others', '--exclude-standard'], { allowFailure: true }),
  ]);
  for (const out of [unstaged.stdout, staged.stdout, untracked.stdout]) {
    for (const raw of out.split(/\r?\n/)) {
      const f = raw.trim().replace(/\\/g, '/');
      if (f && f !== '.relaycode' && !f.startsWith('.relaycode/')) {
        names.add(f);
      }
    }
  }
  return Array.from(names).sort();
}

export async function detectModifiedTestFiles(worktreePath: string): Promise<string[]> {
  const changed = await listChangedFiles(worktreePath);
  return changed.filter((f) => isTestFilePath(f));
}

export async function detectManualEdits(
  repoPath: string,
  baseline: GitFingerprint,
): Promise<{ changed: boolean; reasons: string[]; changedFiles: string[]; current: GitFingerprint }> {
  const current = await captureFingerprint(repoPath);
  const reasons: string[] = [];

  if (current.headSha !== baseline.headSha) {
    reasons.push(`HEAD moved (${baseline.headSha.slice(0, 7)} -> ${current.headSha.slice(0, 7)})`);
  }
  if (current.trackedDiffHash !== baseline.trackedDiffHash) {
    reasons.push('Unstaged tracked file changes modified');
  }
  if (current.stagedDiffHash !== baseline.stagedDiffHash) {
    reasons.push('Staged index changes modified');
  }
  if (current.untrackedFilesHash !== baseline.untrackedFilesHash) {
    reasons.push('Untracked files added, removed, or modified');
  }
  if (reasons.length === 0 && current.combinedHash !== baseline.combinedHash) {
    reasons.push('Repository status changed');
  }

  let changedFiles: string[] = [];
  if (reasons.length > 0) {
    const currentFiles = await listChangedFiles(repoPath);
    const baselineUntracked = new Set(baseline.untrackedFiles.map((f) => f.replace(/\\/g, '/')));
    const combined = new Set<string>(currentFiles);
    for (const f of baselineUntracked) {
      if (!current.untrackedFiles.map((u) => u.replace(/\\/g, '/')).includes(f)) {
        combined.add(f);
      }
    }
    changedFiles = Array.from(combined).sort();
  }

  return { changed: reasons.length > 0, reasons, changedFiles, current };
}

export interface SnapshotManifest {
  jobId: string;
  headSha: string;
  hasTrackedPatch: boolean;
  untrackedFiles: string[];
  hasCheckpoint: boolean;
  capturedAt: string;
}

export async function captureWorkspaceSnapshot(
  repoPath: string,
  jobId: string,
): Promise<{ snapshotDir: string; manifest: SnapshotManifest; fingerprint: GitFingerprint }> {
  await ensureRelaycodeExcluded(repoPath);
  const fingerprint = await captureFingerprint(repoPath);
  const snapshotDir = getSnapshotDir(repoPath, jobId);
  fs.rmSync(snapshotDir, { recursive: true, force: true });
  fs.mkdirSync(snapshotDir, { recursive: true });

  // Capture combined diff against HEAD (both staged & unstaged tracked changes)
  let patchBuf: Buffer = Buffer.alloc(0);
  if (fingerprint.headSha !== 'UNBORN') {
    patchBuf = await runGitBuffer(repoPath, ['diff', 'HEAD', '--binary', '--', '.', ':!.relaycode']);
  }

  const hasTrackedPatch = patchBuf.length > 0;
  if (hasTrackedPatch) {
    fs.writeFileSync(path.join(snapshotDir, 'tracked.patch'), patchBuf);
  }

  // Copy non-ignored untracked files preserving relative paths
  const untrackedDir = path.join(snapshotDir, 'untracked');
  for (const relPath of fingerprint.untrackedFiles) {
    const src = path.join(repoPath, relPath);
    if (!fs.existsSync(src)) continue;
    const stat = fs.lstatSync(src);
    if (!stat.isFile()) continue;
    const dst = path.join(untrackedDir, relPath);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  // Copy .relaycode/checkpoint.json if present so the isolated worktree sees it immediately
  const srcCheckpoint = path.join(repoPath, '.relaycode', 'checkpoint.json');
  const hasCheckpoint = fs.existsSync(srcCheckpoint);
  if (hasCheckpoint) {
    fs.copyFileSync(srcCheckpoint, path.join(snapshotDir, 'checkpoint.json'));
  }

  const manifest: SnapshotManifest = {
    jobId,
    headSha: fingerprint.headSha,
    hasTrackedPatch,
    untrackedFiles: fingerprint.untrackedFiles,
    hasCheckpoint,
    capturedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(snapshotDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  return { snapshotDir, manifest, fingerprint };
}

export async function createIsolatedWorktree(
  repoPath: string,
  jobId: string,
  snapshotDir?: string | null,
): Promise<{ worktreePath: string; branchName: string }> {
  await ensureRelaycodeExcluded(repoPath);
  const branchName = `relaycode/${jobId}`;
  const worktreePath = getWorktreePath(repoPath, jobId);

  fs.mkdirSync(path.dirname(worktreePath), { recursive: true });

  // Clean up any stale worktree directory at the exact same path
  if (fs.existsSync(worktreePath)) {
    await runGit(repoPath, ['worktree', 'remove', '--force', worktreePath], {
      allowFailure: true,
    });
    fs.rmSync(worktreePath, { recursive: true, force: true });
  }

  // Check if branch already exists (e.g. force retry on same job)
  const branchCheck = await runGit(repoPath, ['show-ref', '--verify', `refs/heads/${branchName}`], {
    allowFailure: true,
  });
  if (branchCheck.exitCode === 0) {
    await runGit(repoPath, ['worktree', 'add', worktreePath, branchName]);
  } else {
    await runGit(repoPath, ['worktree', 'add', '-b', branchName, worktreePath, 'HEAD']);
  }

  // Apply snapshot (tracked patch + untracked files + checkpoint)
  if (snapshotDir && fs.existsSync(snapshotDir)) {
    const manifestPath = path.join(snapshotDir, 'manifest.json');
    const manifest: SnapshotManifest | null = fs.existsSync(manifestPath)
      ? (JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as SnapshotManifest)
      : null;

    const patchPath = path.join(snapshotDir, 'tracked.patch');
    if (manifest?.hasTrackedPatch !== false && fs.existsSync(patchPath)) {
      const patchSize = fs.statSync(patchPath).size;
      if (patchSize > 0) {
        const applyRes = await runGit(
          worktreePath,
          ['apply', '--whitespace=nowarn', patchPath],
          { allowFailure: true },
        );
        if (applyRes.exitCode !== 0) {
          // Try 3-way fallback if context differs slightly
          await runGit(worktreePath, ['apply', '--3way', '--whitespace=nowarn', patchPath], {
            allowFailure: true,
          });
        }
      }
    }

    const untrackedDir = path.join(snapshotDir, 'untracked');
    if (manifest?.untrackedFiles && fs.existsSync(untrackedDir)) {
      for (const relPath of manifest.untrackedFiles) {
        const src = path.join(untrackedDir, relPath);
        if (!fs.existsSync(src)) continue;
        const dst = path.join(worktreePath, relPath);
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
    }

    const savedCheckpoint = path.join(snapshotDir, 'checkpoint.json');
    if (fs.existsSync(savedCheckpoint)) {
      const dstCheckpoint = path.join(worktreePath, '.relaycode', 'checkpoint.json');
      fs.mkdirSync(path.dirname(dstCheckpoint), { recursive: true });
      fs.copyFileSync(savedCheckpoint, dstCheckpoint);
    }
  }

  return { worktreePath, branchName };
}

export async function commitWorktreeChanges(
  worktreePath: string,
  message: string,
): Promise<{ committed: boolean; commitSha?: string; diffSummary: string }> {
  await ensureRelaycodeExcluded(worktreePath);
  await runGit(worktreePath, ['add', '-A']);
  await runGit(worktreePath, ['reset', '--quiet', '--', '.relaycode'], { allowFailure: true });

  const statusRes = await runGit(worktreePath, ['status', '--porcelain=v1']);
  const filtered = filterStatusPorcelain(statusRes.stdout);

  if (!filtered.trim()) {
    return { committed: false, diffSummary: 'No changes to commit' };
  }

  await runGit(worktreePath, [
    '-c',
    'user.name=RelayCode',
    '-c',
    'user.email=relaycode@localhost',
    'commit',
    '-m',
    message,
  ]);

  const shaRes = await runGit(worktreePath, ['rev-parse', 'HEAD']);
  const statRes = await runGit(worktreePath, ['show', '--stat', '--format=', 'HEAD'], {
    allowFailure: true,
  });

  return {
    committed: true,
    commitSha: shaRes.stdout.trim(),
    diffSummary: statRes.stdout.trim() || 'Committed changes',
  };
}

export async function cleanupWorktree(repoPath: string, worktreePath: string): Promise<void> {
  await runGit(repoPath, ['worktree', 'remove', '--force', worktreePath], {
    allowFailure: true,
  });
  if (fs.existsSync(worktreePath)) {
    fs.rmSync(worktreePath, { recursive: true, force: true });
  }
  await runGit(repoPath, ['worktree', 'prune'], { allowFailure: true });
}
