<div align="center">

<a href="https://relaycode-pi.vercel.app/">
  <img src="docs/images/banner.png" alt="RelayCode — Guarded auto-resume for Google Antigravity, Claude Code, and OpenAI Codex" width="100%" />
</a>

<br />

# RelayCode

**Never lose momentum to 5-hour AI coding agent rate limits again.**

Open-source TypeScript CLI, MCP server, sleep/wake-resilient daemon, and local Control Center dashboard that **checkpoints**, **detects quota caps**, **alerts your devices**, and **auto-resumes work headlessly inside an isolated git worktree** across both IDEs and CLIs.

<p>
  <a href="https://relaycode-pi.vercel.app/"><img src="https://img.shields.io/badge/Website-relaycode--pi.vercel.app-09090b?style=flat-square&logo=vercel&logoColor=white" alt="Live Website" /></a>
  <a href=".github/workflows/ci.yml"><img src="https://github.com/Dharunroshan10/relaycode/actions/workflows/ci.yml/badge.svg" alt="CI Status" /></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-%E2%89%A522.13-22c55e?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 22.13" /></a>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" /></a>
  <a href="https://modelcontextprotocol.io/"><img src="https://img.shields.io/badge/MCP-Ready-111114?style=flat-square" alt="MCP Ready" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-09090b?style=flat-square" alt="MIT License" /></a>
</p>

<p>
  <a href="#quickstart">Quickstart</a> ·
  <a href="#screenshots">Screenshots</a> ·
  <a href="docs/architecture.md">Architecture</a> ·
  <a href="docs/platforms.md">Platform Matrix</a> ·
  <a href="docs/notifications.md">Alerts</a> ·
  <a href="docs/security.md">Security</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

</div>

---

## Why RelayCode?

When an AI coding agent hits a 5-hour quota cap or rate limit mid-build and you step away:

- **Without RelayCode:** Your agent stalls, uncommitted edits sit untouched, and you babysit reset timers and re-explain context hours later.
- **With RelayCode:** Your agent saves a structured checkpoint via MCP, a sub-150ms lifecycle hook queues recovery in `node:sqlite`, a local daemon waits across laptop sleep/wake (or wakes early if you switch accounts), sends alerts to your phone or desktop, verifies no manual edits occurred, and resumes work headlessly in an isolated `relaycode/<job-id>` git worktree.

Supported across **both IDEs and CLIs** for:

1. **Google Antigravity** (IDE, App & `agy` CLI)
2. **Claude Code** (IDE extension & `claude` CLI)
3. **OpenAI Codex** (IDE extension & `codex` CLI)

---

## Quickstart

### Prerequisites

- **Node.js `>= 22.13.0`** (uses built-in `node:sqlite` — zero native addons)
- **Git** installed on `PATH`
- At least one supported coding agent (`agy`, `claude`, or `codex`)

### Windows One-Line Installer

Installs the SHA-256-verified `relaycode.cjs` bundle (~2 MB), adds `relaycode` to `PATH`, creates shortcuts, enables login autostart, starts the background daemon, and opens the local Control Center:

```powershell
irm https://relaycode-pi.vercel.app/i | iex
```

*(Install Node.js LTS first if needed: `winget install OpenJS.NodeJS.LTS`.)*

### Cross-Platform (Source)

```bash
git clone https://github.com/Dharunroshan10/relaycode.git
cd relaycode
npm ci
npm run build
npm test
npm link
```

### Launch the Control Center or Initialize via CLI

```bash
# Open the local Control Center at http://127.0.0.1:4321
relaycode ui

# Or set up everything from the terminal
relaycode init --global --dry-run   # preview changes safely
relaycode init --global             # install hooks, MCP server & SKILL.md
relaycode daemon start              # start background recovery daemon
relaycode doctor                    # verify Node, Git, CLIs & config
```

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

## Architecture

```mermaid
flowchart LR
  A["IDE / CLI Agent<br/>(Antigravity, Claude Code, Codex)"] -->|"MCP: save_checkpoint"| B[".relaycode/checkpoint.json"]
  A -->|"Native Hook (&lt;150ms) / watch"| C["~/.relaycode/events.jsonl"]
  C --> D["RelayCode Daemon<br/>(node:sqlite + 15s heartbeat)"]
  D -->|"Quota Probe / Account Switch"| D
  D -->|"OS / Telegram / Discord / SMS / WhatsApp / Webhook"| E["Developer Alerts"]
  D -->|"Manual-Edit Guard + Worktree Snapshot"| F["git worktree<br/>relaycode/&lt;job-id&gt;"]
  F -->|"Headless CLI Resume + Verify"| G["Clean Branch Commit or [WIP]"]
```

Read the full breakdown in [docs/architecture.md](docs/architecture.md).

---

## Key Features

- **Minimalist Local Control Center (`relaycode ui`):** Pure dark-mode interface bound strictly to `127.0.0.1` with zero login friction and six focused sections: **Overview**, **Apps**, **Projects**, **Alerts**, **Feedback**, and **Settings**.
- **IDE-to-CLI Handoff via MCP:** Interactive IDE and CLI sessions share one `SKILL.md` and stdio MCP server (`relaycode mcp`); recovery runs through official CLIs (`agy`, `claude`, `codex`) without fragile GUI macros.
- **Manual-Edit Guard + Untracked File Snapshots:** Computes SHA-256 fingerprints across `HEAD`, staged/unstaged diffs, and non-ignored untracked files. Aborts safely (`aborted_manual_edit`) if you edited files while away.
- **Isolated Git Worktrees:** Never mutates `main` or a dirty working tree unattended. Executes inside `.relaycode/worktrees/<job-id>`, runs `verification_command`, and commits clean results or `[WIP]`.
- **Sleep/Wake Resilience & Account-Switch Wake:** Persists `resume_at_utc` in `node:sqlite`, checks overdue jobs on a 15s heartbeat upon OS wake, and wakes waiting jobs early when you switch IDE/CLI accounts.
- **Multi-Channel Notifications:** Native OS desktop banners, **free Telegram Bot** (4-step `@BotFather` guide), **ntfy** mobile push, **Discord**, **Twilio SMS**, **WhatsApp** (Twilio or Meta Cloud API), and generic JSON webhooks with `${ENV_VAR}` interpolation and secret redaction.
- **Non-Destructive Config Merging:** Backs up `.agents/`, `.claude/`, `.codex/`, `.mcp.json`, and `~/.gemini/config/` before merging only RelayCode-owned entries.

---

## Platform Integration Matrix

| Capability | Google Antigravity | Claude Code | OpenAI Codex |
| :--- | :--- | :--- | :--- |
| **Skill Path** | `.agents/skills/relaycode/SKILL.md`<br/>`~/.gemini/config/skills/relaycode/SKILL.md` | `.claude/skills/relaycode/SKILL.md`<br/>`~/.claude/skills/relaycode/SKILL.md` | `.agents/skills/relaycode/SKILL.md`<br/>`AGENTS.md` |
| **Hook Config** | `.agents/hooks.json`<br/>`~/.gemini/config/hooks.json` | `.claude/settings.json`<br/>`~/.claude/settings.json` | `.codex/hooks.json`<br/>`~/.codex/config.toml` |
| **Limit Detection** | `agy usage --json` + `PostInvocation` / `Stop` | `StopFailure` (`rate_limit\|overloaded`) | `Stop` + `codex exec --json` + `relaycode watch` |
| **MCP Config** | `.agents/mcp_config.json` / `~/.gemini/config/mcp_config.json` | `.mcp.json` / `--mcp-config` | `codex mcp add` / `[mcp_servers.relaycode]` |
| **Headless Resume** | `agy -p "<prompt>" --output-format stream-json` | `claude -p ... --permission-mode dontAsk` | `codex exec --sandbox workspace-write --json -C <worktree>` |

See [docs/platforms.md](docs/platforms.md) for manual MCP config snippets and tool descriptions.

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

## Documentation

| Guide | What it covers |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | IDE-to-CLI handoff lifecycle, module map, and `node:sqlite` design |
| [docs/platforms.md](docs/platforms.md) | Antigravity, Claude Code, and Codex hook/MCP paths and config examples |
| [docs/notifications.md](docs/notifications.md) | 4-step Telegram Bot setup, ntfy, Discord, SMS, WhatsApp, and `${ENV_VAR}` secrets |
| [docs/security.md](docs/security.md) | Manual-Edit Guard, worktree isolation, circuit breakers, localhost security, and privacy |
| [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md) | Engineering spec and AI contributor guidelines |
| [CHANGELOG.md](CHANGELOG.md) | Release history |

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

## Contributing & Community

Contributions are welcome! Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening a pull request.

- **Security issues:** See [SECURITY.md](SECURITY.md) (email `support@relaycode.dev` privately).
- **Bug reports & ideas:** Open an issue using our [structured templates](.github/ISSUE_TEMPLATE).

## License

Released under the [MIT License](LICENSE).
