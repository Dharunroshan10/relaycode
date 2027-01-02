<div align="center">

<a href="https://relaycode-pi.vercel.app/">
  <img src="docs/images/banner.png" alt="RelayCode — Guarded auto-resume for Google Antigravity, Claude Code, and OpenAI Codex" width="100%" />
</a>

<br />

# RelayCode

**Local-first auto-resume, quota tracking, and alerts for AI coding agents.**

<p>
  <a href="https://github.com/Dharunroshan10/relaycode/actions/workflows/ci.yml"><img src="https://github.com/Dharunroshan10/relaycode/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522.13-22c55e?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13 (node:sqlite)" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" /></a>
  <a href="https://modelcontextprotocol.io/"><img src="https://img.shields.io/badge/MCP-Ready-111114?style=flat-square" alt="MCP Ready" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-09090b?style=flat-square" alt="MIT License" /></a>
  <a href="https://relaycode-pi.vercel.app/"><img src="https://img.shields.io/badge/Website-relaycode--pi.vercel.app-09090b?style=flat-square&logo=vercel&logoColor=white" alt="Live Website" /></a>
</p>

<p>
  <a href="#30-second-quickstart">Quickstart</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#why-its-safe">Why It's Safe</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="#roadmap">Roadmap</a> ·
  <a href="docs/architecture.md">Docs</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

</div>

---

## The Problem

Five-hour credit quotas and rate limits stall **Google Antigravity**, **Claude Code**, and **OpenAI Codex** right in the middle of multi-file builds, leaving uncommitted edits parked until you manually check reset timers and rebuild context. **RelayCode** checkpoints your task state via MCP, tracks waits in `node:sqlite`, alerts you across `ntfy.sh`, desktop, or messaging gateways, and resumes work headlessly in an isolated git worktree once your quota resets.

---

## Architecture

```mermaid
flowchart LR
  A["Antigravity / Claude Code / Codex<br/>(IDE &amp; CLI Sessions)"] -->|"MCP Checkpoint + Hook (&lt;150ms)"| B["RelayCode Checkpoint<br/>(node:sqlite + Isolated Git Worktree)"]
  B -->|"Quota Reset / Account Switch"| C["Alert Dispatcher<br/>(ntfy.sh / Desktop / Telegram / Discord / SMS / WhatsApp)"]
  B -->|"Manual-Edit Guard Passed"| D["Auto-Resume on Quota Reset<br/>(Headless CLI in relaycode/&lt;job-id&gt;)"]
  D -->|"verify_command"| E["Branch Commit or [WIP]<br/>(main Never Mutated)"]
```

- **Local-first storage:** Job queues, run attempts, audit logs, and sleep/wake-resilient `resume_at_utc` timers live in built-in `node:sqlite` (`~/.relaycode/`).
- **Zero GUI macros:** Interactive IDE and CLI agents write checkpoints through one shared `SKILL.md` + stdio MCP server (`relaycode mcp`); headless recovery uses official CLIs (`agy`, `claude`, `codex`).
- Read the deep dive in [docs/architecture.md](docs/architecture.md).

---

## 30-Second Quickstart

### Prerequisites

- **Node.js `>= 22.13.0`** (required for built-in `node:sqlite` — zero native addons)
- **Git** installed on `PATH`
- At least one supported coding agent (`agy`, `claude`, or `codex`)

### Windows One-Line Install

Installs the SHA-256-verified `relaycode.cjs` bundle (~2 MB), adds `relaycode` to `PATH`, enables login autostart, starts the background daemon, and opens the local Control Center:

```powershell
irm https://relaycode-pi.vercel.app/i | iex
```

*(Install Node.js LTS first if needed: `winget install OpenJS.NodeJS.LTS`.)*

### From Source (macOS / Linux / Windows)

Exact commands matching `package.json` scripts:

```bash
# 1. Install
git clone https://github.com/Dharunroshan10/relaycode.git
cd relaycode
npm ci
npm run typecheck
npm run build
npm test
npm link

# 2. Configure (non-destructive merge + automatic backups)
relaycode init --global --dry-run   # preview changes safely
relaycode init --global             # install hooks, MCP server & SKILL.md

# 3. Run
relaycode ui                        # open Control Center at http://127.0.0.1:4321
relaycode daemon start              # start background recovery daemon
relaycode doctor                    # verify Node, Git, CLIs & config
```

---

## Why It's Safe

- **Isolated git worktrees — `main` is never mutated:** Every resumed job runs inside `.relaycode/worktrees/<job-id>` on its own `relaycode/<job-id>` branch, with your paused diff and non-ignored untracked files restored cleanly. Passing runs commit to that branch; failures or circuit-breaker trips commit `[WIP]` so nothing is lost.
- **Manual-Edit Guard:** SHA-256 fingerprints cover `git rev-parse HEAD`, `git status --porcelain`, staged/unstaged diffs, and non-ignored untracked files. If you edit code while away, RelayCode aborts auto-resume (`aborted_manual_edit`) and notifies you instead of overwriting your work (`relaycode resume-now --force` overrides intentionally).
- **Exact `node:sqlite` runtime requirement:** Requires **Node.js `>= 22.13.0`** (CI tests Node **22** and **24**). Because `node:sqlite` ships inside Node.js, RelayCode installs with **zero native C++ compilation or addons**.
- **Circuit breakers & localhost-only UI:** Jobs stop safely on max runtime (default 20 min), max turns (25), 3 identical consecutive errors, or repeated rate limits (`maxRequeues: 2`). `relaycode ui` binds strictly to `127.0.0.1`, blocks cross-origin requests (`403`), and masks secrets in logs and API responses.
- **Non-destructive config merging & privacy:** Existing editor/CLI configs are backed up before adding only RelayCode-owned entries. Optional anonymous install counting uses a one-way SHA-256 machine hash (no code, paths, or IDE emails) and can be disabled in Settings or with `RELAYCODE_NO_TELEMETRY=1`.

See [docs/security.md](docs/security.md) for the full threat model.

---

## Screenshots

<table>
  <tr>
    <td width="50%">
      <strong>Overview &amp; Resume Queue</strong><br />
      <img src="docs/images/overview.png" alt="RelayCode Overview Dashboard" width="100%" />
    </td>
    <td width="50%">
      <strong>Connected Apps &amp; Account Tracking</strong><br />
      <img src="docs/images/apps.png" alt="RelayCode Connected Apps" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%">
      <strong>Free Telegram Bot &amp; Multi-Channel Alerts</strong><br />
      <img src="docs/images/alerts.png" alt="RelayCode Alerts Configuration" width="100%" />
    </td>
    <td width="50%">
      <strong>Built-in Feedback Tab</strong><br />
      <img src="docs/images/feedback.png" alt="RelayCode Feedback Tab" width="100%" />
    </td>
  </tr>
</table>

---

## Platform Integration Matrix

| Capability | Google Antigravity | Claude Code | OpenAI Codex |
| :--- | :--- | :--- | :--- |
| **Skill Path** | `.agents/skills/relaycode/SKILL.md`<br/>`~/.gemini/config/skills/relaycode/SKILL.md` | `.claude/skills/relaycode/SKILL.md`<br/>`~/.claude/skills/relaycode/SKILL.md` | `.agents/skills/relaycode/SKILL.md`<br/>`AGENTS.md` |
| **Hook Config** | `.agents/hooks.json`<br/>`~/.gemini/config/hooks.json` | `.claude/settings.json`<br/>`~/.claude/settings.json` | `.codex/hooks.json`<br/>`~/.codex/config.toml` |
| **Limit Detection** | `agy usage --json` + `PostInvocation` / `Stop` | `StopFailure` (`rate_limit\|overloaded`) | `Stop` + `codex exec --json` + `relaycode watch` |
| **MCP Config** | `.agents/mcp_config.json` / `~/.gemini/config/mcp_config.json` | `.mcp.json` / `--mcp-config` | `codex mcp add` / `[mcp_servers.relaycode]` |
| **Headless Resume** | `agy -p "<prompt>" --output-format stream-json` | `claude -p ... --permission-mode dontAsk` | `codex exec --sandbox workspace-write --json -C <worktree>` |

See [docs/platforms.md](docs/platforms.md) for manual MCP config snippets and [docs/notifications.md](docs/notifications.md) for `ntfy.sh`, desktop, Telegram, Discord, SMS, WhatsApp, and webhook setup.

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `relaycode ui [--port <n>] [--no-open]` | Launch the local Control Center dashboard (default `http://127.0.0.1:4321`). |
| `relaycode init [--global] [--project <dir>] [--agents <list>] [--dry-run]` | Non-destructively install `SKILL.md`, MCP server, and lifecycle hooks. |
| `relaycode disconnect [--global] [--project <dir>] [--agents <list>]` | Cleanly remove only RelayCode-owned config entries. |
| `relaycode status [--json]` | Show daemon health, checkpoint state, and queued jobs. |
| `relaycode doctor [--json]` | Inspect Node, Git, CLIs, config validity, and redacted notification setup. |
| `relaycode watch <agent> [-- <args...>]` | Wrap an agent CLI to detect rate-limit output and extract reset times. |
| `relaycode daemon start\|stop\|status\|run\|service install\|uninstall` | Manage the background daemon and OS login autostart service. |
| `relaycode resume-now [jobId] [--force]` | Resume a queued or aborted job (`--force` overrides Manual-Edit Guard). |
| `relaycode pause [jobId]` | Pause a waiting job from auto-resuming. |
| `relaycode logs [jobId] [--tail <n>]` | Show redacted audit logs, daemon log tail, or job logs. |
| `relaycode update [--no-launch]` | Update Windows installations via the SHA-256-verified installer script. |
| `relaycode hook-event --agent <agent>` | Fast non-blocking (`<150ms`) hook relay invoked by IDE/CLI hooks. |
| `relaycode mcp` | Start the RelayCode stdio MCP server. |

---

## Roadmap

- [x] Universal MCP server + `SKILL.md` for Antigravity, Claude Code, and Codex
- [x] `node:sqlite` daemon with sleep/wake recovery and account-switch wake
- [x] Manual-Edit Guard with untracked file snapshots and isolated git worktree resume
- [x] Multi-channel alerts (`ntfy.sh`, desktop, Telegram Bot, Discord, SMS, WhatsApp, webhook)
- [x] Local Control Center (`relaycode ui`) with built-in Feedback tab
- [ ] Rebase/diff preview workflow when resuming after `aborted_manual_edit`
- [ ] Dedicated ESLint check script wired into CI
- [ ] Homebrew / `winget` package manifests and signed release binaries
- [ ] Plugin adapters for additional AI coding CLIs

---

## Repository Layout

```text
relaycode/
├── .github/            # CI workflow, issue forms & PR template
├── api/                # Optional Vercel serverless endpoints (feedback, telemetry, /admin)
├── docs/               # Architecture, platform, alerts, security guides & screenshots
├── public/             # Landing website, /admin UI, /i PowerShell installer & checksums
├── skill/              # Universal Agent Skill (SKILL.md + checkpoint schema)
├── src/
│   ├── adapters/       # Antigravity, Claude Code, Codex adapters + PTY/stream wrapper
│   ├── daemon/         # Runner, circuit breaker, reset parser, multi-channel notifier
│   ├── git/            # Manual-Edit Guard fingerprinting & isolated worktree manager
│   ├── installer/      # IDE/CLI detection, account tracking & safe config merging
│   ├── mcp/            # Stdio MCP server
│   ├── storage/        # Paths, Zod config, checkpoints, telemetry & node:sqlite wrapper
│   ├── types/          # Shared TypeScript & Zod schemas
│   └── ui/             # Localhost Control Center HTTP server & UI
└── tests/              # Isolated Vitest unit, integration & E2E tests
```

---

## Contributing

Contributions are welcome! Check [CONTRIBUTING.md](CONTRIBUTING.md) for setup instructions, branch/commit conventions, and verification steps, and review our [Code of Conduct](CODE_OF_CONDUCT.md) and [AGENTS.md](AGENTS.md).

- **Security vulnerabilities:** Please report privately per [SECURITY.md](SECURITY.md) (`support@relaycode.dev`).
- **Bugs & ideas:** Open an issue using our [structured templates](.github/ISSUE_TEMPLATE).

## License

This project is licensed under the [MIT License](LICENSE).
