import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  captureFingerprint,
  captureWorkspaceSnapshot,
  cleanupWorktree,
  commitWorktreeChanges,
  createIsolatedWorktree,
  detectManualEdits,
  detectModifiedTestFiles,
  isTestFilePath,
} from '../src/git/guard.js';

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}

describe('git/guard', () => {
  let repoDir: string;

  beforeEach(() => {
    repoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'relaycode-git-'));
    git(repoDir, 'init', '-b', 'main');
    git(repoDir, 'config', 'user.name', 'Test User');
    git(repoDir, 'config', 'user.email', 'test@example.com');
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const value = 1;\n', 'utf8');
    git(repoDir, 'add', 'app.ts');
    git(repoDir, 'commit', '-m', 'initial commit');
  });

  afterEach(() => {
    fs.rmSync(repoDir, { recursive: true, force: true });
  });

  it('produces a stable fingerprint and detects tracked, staged, and untracked manual edits', async () => {
    const baseline = await captureFingerprint(repoDir);
    const unchanged = await detectManualEdits(repoDir, baseline);
    expect(unchanged.changed).toBe(false);

    // Unstaged tracked edit
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const value = 2;\n', 'utf8');
    const trackedEdit = await detectManualEdits(repoDir, baseline);
    expect(trackedEdit.changed).toBe(true);
    expect(trackedEdit.reasons.some((r) => r.includes('Unstaged'))).toBe(true);
    expect(trackedEdit.changedFiles).toContain('app.ts');

    // Reset and test untracked file edit
    git(repoDir, 'checkout', '--', 'app.ts');
    fs.writeFileSync(path.join(repoDir, 'extra.ts'), 'export const extra = true;\n', 'utf8');
    const untrackedEdit = await detectManualEdits(repoDir, baseline);
    expect(untrackedEdit.changed).toBe(true);
    expect(untrackedEdit.reasons.some((r) => r.includes('Untracked'))).toBe(true);

    // New baseline with untracked file, then modify its contents
    const baselineWithUntracked = await captureFingerprint(repoDir);
    fs.writeFileSync(path.join(repoDir, 'extra.ts'), 'export const extra = false;\n', 'utf8');
    const modifiedUntracked = await detectManualEdits(repoDir, baselineWithUntracked);
    expect(modifiedUntracked.changed).toBe(true);
  });

  it('snapshots tracked patch + untracked files, restores into isolated worktree, and leaves main untouched', async () => {
    fs.writeFileSync(path.join(repoDir, 'app.ts'), 'export const value = 42;\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'helper.ts'), 'export const helper = () => 99;\n', 'utf8');
    fs.mkdirSync(path.join(repoDir, '.relaycode'), { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, '.relaycode', 'checkpoint.json'),
      JSON.stringify({ version: '1.0', id: 'c1', repoPath: repoDir, goal: 'test', status: 'active', created_at: '', updated_at: '' }),
      'utf8',
    );

    const jobId = 'job_test_wt';
    const snapshot = await captureWorkspaceSnapshot(repoDir, jobId);
    expect(snapshot.manifest.hasTrackedPatch).toBe(true);
    expect(snapshot.manifest.untrackedFiles).toContain('helper.ts');

    const { worktreePath, branchName } = await createIsolatedWorktree(
      repoDir,
      jobId,
      snapshot.snapshotDir,
    );
    expect(branchName).toBe(`relaycode/${jobId}`);
    expect(fs.readFileSync(path.join(worktreePath, 'app.ts'), 'utf8')).toContain('42');
    expect(fs.readFileSync(path.join(worktreePath, 'helper.ts'), 'utf8')).toContain('99');
    expect(fs.existsSync(path.join(worktreePath, '.relaycode', 'checkpoint.json'))).toBe(true);

    // Commit changes inside worktree
    const commitRes = await commitWorktreeChanges(worktreePath, '[WIP] relaycode test');
    expect(commitRes.committed).toBe(true);
    expect(commitRes.commitSha).toBeTruthy();
    expect(commitRes.diffSummary).toContain('app.ts');
    expect(commitRes.diffSummary).toContain('helper.ts');

    // Main branch HEAD must remain unchanged
    expect(git(repoDir, 'rev-parse', 'main')).toBe(snapshot.fingerprint.headSha);

    await cleanupWorktree(repoDir, worktreePath);
    // Branch remains intact even after worktree cleanup
    expect(git(repoDir, 'show-ref', '--verify', `refs/heads/${branchName}`)).toBeTruthy();
  });

  it('detects modified test files to warn against unattended test tampering', async () => {
    expect(isTestFilePath('src/auth.test.ts')).toBe(true);
    expect(isTestFilePath('tests/login.spec.js')).toBe(true);
    expect(isTestFilePath('tests/helper.ts')).toBe(true);
    expect(isTestFilePath('pkg/test_auth.py')).toBe(true);
    expect(isTestFilePath('src/app.ts')).toBe(false);

    fs.mkdirSync(path.join(repoDir, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, 'tests', 'app.test.ts'), 'export const ok = true;\n', 'utf8');
    const modifiedTests = await detectModifiedTestFiles(repoDir);
    expect(modifiedTests).toEqual(['tests/app.test.ts']);
  });
});
