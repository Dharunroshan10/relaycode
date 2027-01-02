# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `0.1.x` (`main`) | Yes |

## Security Model

RelayCode is designed to run **local-first** with strict safety boundaries:

- **Localhost-only Control Center:** `relaycode ui` binds strictly to `127.0.0.1`, validates `Origin` headers (returning HTTP `403` to cross-origin requests), and sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **No silent credential harvesting:** RelayCode never uploads IDE tokens, code, file paths, or emails. Optional anonymous install telemetry sends only a one-way SHA-256 machine hash, OS, architecture, version, and connected agent names (and can be disabled anytime via Settings or `RELAYCODE_NO_TELEMETRY=1`).
- **Secret redaction:** Notification tokens and webhook URLs support `${ENV_VAR}` interpolation and are automatically masked in logs, SQLite audit records, and Control Center API responses.
- **Git worktree isolation:** Unattended auto-resume never mutates `main` or a dirty working tree. Resumes execute inside `.relaycode/worktrees/<job-id>` on branch `relaycode/<job-id>`.
- **Manual-Edit Guard:** SHA-256 fingerprints of `HEAD`, staged/unstaged diffs, and non-ignored untracked files abort auto-resume if manual edits occur while waiting.
- **Integrity-verified installer:** `install.ps1` verifies the SHA-256 checksum of `relaycode.cjs` against `checksums.txt` before replacing any file.

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report suspected vulnerabilities privately by emailing **support@relaycode.dev** with:

- A clear description of the issue and potential impact
- Steps or a minimal script to reproduce it
- Affected version, OS, and Node.js version

We aim to acknowledge reports within **48 hours** and coordinate a fix before public disclosure.
