# RelayCode

[![Live Site](https://img.shields.io/badge/Live_Site-relaycode--k36z.vercel.app-000000?logo=vercel&logoColor=white)](https://relaycode-k36z.vercel.app/)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)
[![Node](https://img.shields.io/badge/Node.js-%E2%89%A522.13-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-000000.svg)](LICENSE)

> [!TIP]
> **Live Website:** [https://relaycode-k36z.vercel.app/](https://relaycode-k36z.vercel.app/) — Interactive walkthrough, setup guide, zero-SID phone push calculator, and direct [Download ZIP](https://github.com/Dharunroshan10/relaycode/archive/refs/heads/main.zip). *(RelayCode's daemon, MCP server, hooks, and git worktrees run locally on your machine.)*

**Never lose momentum to 5-hour AI coding agent rate limits again.**

RelayCode (`relaycode`) is an open-source TypeScript CLI, MCP server, background daemon, and local Control Center dashboard that automatically **checkpoints**, **detects quota/rate-limit interruptions**, **waits safely across laptop sleep/wake or account switches**, **notifies you on your devices**, and **resumes your coding session headlessly inside an isolated git worktree** across both IDEs and CLIs for:

1. **Google Antigravity** (IDE, App & `agy` CLI)
2. **Claude Code** (IDE extension & `claude` CLI)
3. **OpenAI Codex** (IDE extension & `codex` CLI)

---

## Why RelayCode?

When an AI coding agent hits a 5-hour quota cap or rate limit mid-build and you step away:

- **Without RelayCode:** Your agent stalls, uncommitted edits sit untouched, and you have to manually babysit the timer, re-explain context, and re-run checks hours later.
- **With RelayCode:** Your agent writes a structured checkpoint via MCP, a sub-150ms lifecycle hook queues the recovery job in SQLite, a persistent daemon waits for quota reset (or wakes early if you switch IDE/CLI accounts), alerts you via OS/Telegram/Discord/SMS/WhatsApp/Webhook, verifies no manual edits occurred, and resumes the task in an isolated `relaycode/<job-id>` git worktree.

---

## Architecture

```mermaid
flowchart LR
  A["IDE / CLI Agent<br/>(Antigravity, Claude Code, Codex)"] -->|"MCP: save_checkpoint"| B[".relaycode/checkpoint.json"]
  A -->|"Native Hook (&lt;150ms) / watch"| C["~/.relaycode/events.jsonl"]
  C --> D["RelayCode Daemon<br/>(node:sqlite + 15s heartbeat)"]
  D -->|"Quota Probe / Account Switch"| D
  D -->|"OS / Telegram / Discord / SMS / WhatsApp / Webhook"| E["Developer Notifications"]
  D -->|"Manual-Edit Guard + Worktree Snapshot"| F["git worktree<br/>relaycode/&lt;job-id&gt;"]
  F -->|"Headless CLI Resume + Verify"| G["Clean Branch Commit or [WIP]"]
```

---

## Key Features

- **Pure-Black Control Center Dashboard (`relaycode ui`):** Minimalist local web UI (`http://127.0.0.1:4321`) with zero login friction, localhost-only `Origin` protection, and five focused views: **Overview**, **Apps**, **Projects**, **Alerts**, and **Settings**.
- **IDE + CLI Unified Handoff:** Interactive IDE and CLI sessions share one `SKILL.md` and local stdio MCP server (`relaycode mcp`); headless recovery runs through official CLIs (`agy`, `claude`, `codex`) without fragile GUI macros.
- **Live Account-Switch Detection:** Automatically detects when you switch accounts in Antigravity, Claude Code, or Codex and wakes waiting jobs early so work resumes immediately under the new quota.
- **Multi-Project Discovery:** Discovers and tracks active projects across Antigravity, Claude Code, and Codex with folder path and live runner state.
- **5-Channel Notifications + Secret Redaction:**
  - Native OS desktop notifications (Windows PowerShell toast, macOS `osascript`, Linux `notify-send`)
  - **Telegram** Bot API
  - **Discord** Webhook
  - **SMS** (Twilio)
  - **WhatsApp** (Twilio or Meta WhatsApp Cloud API)
  - **Generic JSON Webhooks** with `${ENV_VAR}` interpolation and automatic token redaction in logs and API responses
- **Non-Destructive Config Merging:** `relaycode init` backs up existing `.agents/`, `.claude/`, `.codex/`, `.mcp.json`, and `~/.gemini/config/` files and merges only tagged RelayCode entries. `relaycode disconnect` removes them cleanly.
- **Zero Native Addons:** Uses Node.js 22.13+/24+ built-in `node:sqlite` (`DatabaseSync`) and native `fetch`.

---

## Platform Integration Matrix

| Capability | Google Antigravity (IDE, App & CLI) | Claude Code (IDE & CLI) | OpenAI Codex (IDE & CLI) |
| :--- | :--- | :--- | :--- |
| **Skill Path** | `.agents/skills/relaycode/SKILL.md`<br/>`~/.gemini/config/skills/relaycode/SKILL.md` | `.claude/skills/relaycode/SKILL.md`<br/>`~/.claude/skills/relaycode/SKILL.md` | `.agents/skills/relaycode/SKILL.md`<br/>`AGENTS.md` |
| **Hook Config** | `.agents/hooks.json`<br/>`~/.gemini/config/hooks.json` | `.claude/settings.json`<br/>`~/.claude/settings.json` | `.codex/hooks.json`<br/>`~/.codex/config.toml` |
| **Limit Detection** | `agy usage --json` + `PostInvocation` / `Stop` hooks | `StopFailure` hook (`rate_limit\|overloaded`) | `Stop` hook + `codex exec --json` + `relaycode watch codex` |
| **MCP Registration** | `.agents/mcp_config.json`<br/>`~/.gemini/config/mcp_config.json` | `.mcp.json` / `--mcp-config` | `codex mcp add` / `[mcp_servers.relaycode]` |
| **Headless Resume** | `agy -p "<prompt>" --output-format stream-json` | `claude -p --continue ... --permission-mode dontAsk --output-format stream-json` | `codex exec --sandbox workspace-write --json -C <worktree> "<prompt>"` |

---

## Quickstart

### Prerequisites

- **Node.js** `>= 22.13.0` (tested on Node 22.13+ and Node 24)
- **Git** installed on `PATH`
- At least one supported AI coding agent (`agy`, `claude`, or `codex`)

### 1. Install & Build

```bash
git clone https://github.com/Dharunroshan10/relaycode.git
cd relaycode
npm install
npm run build
npm test
```

Optionally expose `relaycode` globally on your `PATH`:

```bash
npm link
```

### 2. Launch the Control Center Dashboard

```bash
relaycode ui
```

Open `http://127.0.0.1:4321` in your browser to:

- Connect or disconnect **Google Antigravity**, **Claude Code**, and **OpenAI Codex** globally or per-project with one click
- View live detected account emails/identities and multi-project status
- Configure & test **Desktop**, **Telegram**, **Discord**, **SMS**, **WhatsApp**, and **Webhook** alerts
- Start/stop the background daemon and run an isolated end-to-end self-test

### 3. Or Initialize from the CLI

```bash
# Preview changes without modifying files
relaycode init --global --dry-run

# Global setup (~/.gemini/config/, ~/.claude/, ~/.codex/, ~/.agents/)
relaycode init --global

# Project-local setup (.agents/, .claude/, .mcp.json, .codex/)
relaycode init

# Start the background daemon and verify setup
relaycode daemon start
relaycode doctor
relaycode status
```

Optional OS autostart (Windows Task Scheduler, macOS `launchd`, or Linux `systemd --user`):

```bash
relaycode daemon install-service
```

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `relaycode ui [--port <n>] [--no-open]` | Launch the local Control Center dashboard (default `http://127.0.0.1:4321`). |
| `relaycode init [--global] [--project <dir>] [--agents <list>] [--bin <cmd>] [--dry-run]` | Non-destructively install `SKILL.md`, MCP server config, and lifecycle hooks. |
| `relaycode disconnect [--global] [--project <dir>] [--agents <list>] [--dry-run]` | Cleanly remove RelayCode hooks, MCP entries, and skills without touching unrelated config. |
| `relaycode status [--json]` | Show daemon health, active repository checkpoint, and queued/recent jobs. |
| `relaycode doctor [--json]` | Inspect Node, Git, installed CLIs, config validity, daemon health, and redacted notifications. |
| `relaycode watch <agent> [-- <args...>]` | Wrap an interactive or scripted agent CLI to catch rate-limit output and extract reset times. |
| `relaycode daemon start\|stop\|status\|run\|install-service\|uninstall-service` | Manage the persistent background daemon and OS autostart service. |
| `relaycode resume-now [jobId] [--force]` | Immediately resume a queued or aborted job (`--force` bypasses the Manual-Edit Guard). |
| `relaycode pause [jobId]` | Pause a waiting job so the daemon does not auto-resume it. |
| `relaycode logs [jobId] [--tail <n>]` | Show redacted audit logs, daemon log tail, or job run logs. |
| `relaycode hook-event --agent <agent>` | Fast non-blocking (`<150ms`) hook relay invoked by IDE/CLI hooks. |
| `relaycode mcp` | Start the RelayCode stdio MCP server (`relaycode_save_checkpoint`, `relaycode_get_checkpoint`, `relaycode_get_status`, `relaycode_mark_complete`). |

---

## Configuration (`~/.relaycode/config.json`)

RelayCode supports `${ENV_VAR}` interpolation for all secrets and redacts sensitive fields from logs and dashboard API responses:

```json
{
  "heartbeatSeconds": 15,
  "safetyBufferSeconds": 60,
  "maxRuntimeMinutes": 20,
  "maxTurns": 25,
  "maxConsecutiveErrors": 3,
  "maxRequeues": 2,
  "fallbackBackoffMinutes": [30, 60, 120],
  "daemon": {
    "autoStart": true,
    "ipcPort": 0
  },
  "notifications": {
    "desktop": true,
    "telegram": {
      "enabled": false,
      "botToken": "${RELAYCODE_TELEGRAM_TOKEN}",
      "chatId": "${RELAYCODE_TELEGRAM_CHAT_ID}"
    },
    "discord": {
      "enabled": false,
      "webhookUrl": "${RELAYCODE_DISCORD_WEBHOOK}"
    },
    "sms": {
      "enabled": false,
      "provider": "twilio",
      "accountSid": "${TWILIO_ACCOUNT_SID}",
      "authToken": "${TWILIO_AUTH_TOKEN}",
      "fromNumber": "+14155550100",
      "toNumber": "+14155550199"
    },
    "whatsapp": {
      "enabled": false,
      "provider": "twilio",
      "accountSid": "${TWILIO_ACCOUNT_SID}",
      "authToken": "${TWILIO_AUTH_TOKEN}",
      "fromNumber": "+14155238886",
      "toNumber": "+14155550199"
    },
    "webhook": {
      "enabled": false,
      "url": "https://example.com/relaycode",
      "headers": {
        "Authorization": "Bearer ${RELAYCODE_WEBHOOK_TOKEN}"
      }
    }
  }
}
```

> **WhatsApp Cloud API:** Set `"provider": "meta"` with `"phoneNumberId"` and `"accessToken"` instead of Twilio credentials if using Meta's WhatsApp Cloud API directly.

---

## Safety Guardrails

1. **Manual-Edit Guard:** Captures `git rev-parse HEAD` plus SHA-256 fingerprints of `git status --porcelain`, unstaged/staged diffs, and non-ignored untracked files at pause time. If you edit files manually during the wait window, auto-resume aborts cleanly (`aborted_manual_edit`) and notifies you so you can inspect or run `relaycode resume-now --force`.
2. **Git Worktree Isolation:** Never mutates `main` or your dirty working tree unattended. Resumes run in `.relaycode/worktrees/<job-id>` on branch `relaycode/<job-id>`, run your `verification_command`, and commit clean results (or a `[WIP]` snapshot on circuit-breaker trip).
3. **Sleep / Wake Resilience:** Persists `resume_at_utc` in SQLite (`~/.relaycode/relaycode.db`) and checks overdue jobs on a 15-second heartbeat tick as soon as your laptop wakes.
4. **Loop & Budget Circuit Breaker:** Halts execution if wall-clock runtime (`maxRuntimeMinutes`), turn count (`maxTurns`), consecutive identical normalized errors (`maxConsecutiveErrors`), or rate-limit requeues (`maxRequeues`) exceed configured limits.
5. **Localhost-Only Control Center:** Binds strictly to `127.0.0.1`, enforces `Origin` / `Host` validation (`403` on cross-origin requests), and sets `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.

---

## Project Structure

```text
relaycode/
├── src/
│   ├── adapters/       # Antigravity, Claude Code, Codex adapters + PTY/stream wrapper
│   ├── daemon/         # Background runner, circuit breaker, reset parser, multi-channel notifier
│   ├── git/            # Manual-Edit Guard fingerprinting & isolated worktree management
│   ├── installer/      # CLI/IDE detection, account detection, project discovery, safe config merge
│   ├── mcp/            # Stdio MCP server for structured checkpoints
│   ├── storage/        # Paths, Zod-validated config, checkpoint store, node:sqlite wrapper
│   ├── types/          # Shared TypeScript & Zod schemas
│   ├── ui/             # Localhost Control Center HTTP server & pure-black UI
│   ├── hook-event.ts   # Non-blocking (<150ms) hook event relay
│   └── index.ts        # Commander CLI entrypoint
├── skill/              # Universal Agent Skill (SKILL.md + checkpoint schema reference)
├── tests/              # Isolated Vitest unit, integration, dashboard, and E2E tests
├── .github/workflows/  # GitHub Actions CI
├── AGENTS.md           # Engineering architecture & platform integration spec
└── package.json
```

---

## Development & Testing

```bash
npm run typecheck
npm run build
npm test
```

All tests run against isolated temporary directories (`RELAYCODE_HOME` and temp git repos) and never touch real `~/.claude`, `~/.codex`, `~/.gemini`, or `~/.relaycode` directories.

---

## License

[MIT](LICENSE)
