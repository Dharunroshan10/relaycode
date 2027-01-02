# Security & Safety Guardrails

RelayCode is built to leave your repository safe even when resuming unattended hours later.

## 1. Manual-Edit Guard

At interruption time, RelayCode computes a SHA-256 repository fingerprint over:

- `git rev-parse HEAD`
- `git status --porcelain`
- Unstaged tracked diff (`git diff`)
- Staged diff (`git diff --cached`)
- Contents of non-ignored untracked files

Before auto-resuming, RelayCode recomputes the fingerprint. If you manually edited files while away, auto-resume aborts cleanly as `aborted_manual_edit` and notifies you—never silently overwriting your edits. You can inspect the diff and explicitly override with `relaycode resume-now --force`.

## 2. Git Worktree Isolation

Unattended recovery never modifies `main` or your dirty working directory:

1. Creates branch `relaycode/<job-id>` in `.relaycode/worktrees/<job-id>`.
2. Applies the paused tracked patch and restores non-ignored untracked files.
3. Runs the resumed CLI agent strictly inside that worktree.
4. Executes the checkpoint's `verification_command`.
5. Commits clean results to `relaycode/<job-id>` (or creates a `[WIP]` commit on failure/trip so partial progress is preserved).

## 3. Loop & Budget Circuit Breaker

Execution stops safely and notifies you for human review if any threshold is hit:

- Wall-clock runtime exceeds `maxRuntimeMinutes` (default `20`)
- Agent turns/steps exceed `maxTurns` (default `25`)
- Same normalized error repeats `maxConsecutiveErrors` times (default `3`)
- Rate-limit errors re-trigger beyond `maxRequeues` (default `2`)

## 4. Control Center & Installer Security

- Localhost bind (`127.0.0.1`) with strict `Origin` checks (`403` on cross-origin browser requests).
- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- PowerShell installer (`public/install.ps1`) verifies the SHA-256 digest of `relaycode.cjs` against `checksums.txt` before installation.

## 5. Privacy & Telemetry

- No IDE tokens, source code, file paths, or emails are ever uploaded automatically.
- Optional anonymous install count sends only a one-way SHA-256 machine hash, OS, architecture, version, and connected agent names. Disable it anytime in **Settings** or with `RELAYCODE_NO_TELEMETRY=1`.
- Release update emails are collected **only** when a user explicitly checks the opt-in box on the Feedback tab.
