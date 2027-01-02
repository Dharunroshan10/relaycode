# Changelog

All notable changes to RelayCode are documented in this file. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — Initial Public Release

### Added
- **Multi-Agent Support (IDE + CLI):** Google Antigravity (`agy`), Claude Code (`claude`), and OpenAI Codex (`codex`) adapters with shared `SKILL.md` and stdio MCP server (`relaycode mcp`).
- **Fast Non-Blocking Hook Relay (`relaycode hook-event`):** Writes JSONL events in under 150ms and exits `0` cleanly.
- **Background Recovery Daemon:** Persistent `node:sqlite` job queue, 15-second sleep/wake-resilient heartbeat, account-switch early wakeup, and OS autostart service (`Task Scheduler`, `launchd`, `systemd --user`).
- **Safety Guardrails:** Manual-Edit Guard (SHA-256 fingerprint of `HEAD`, staged/unstaged diffs, and non-ignored untracked files), isolated `relaycode/<job-id>` git worktrees, verification-command gating, and loop/budget circuit breakers.
- **Control Center Dashboard (`relaycode ui`):** Localhost-only Modern Dark & White UI with **Overview**, **Apps**, **Projects**, **Alerts**, **Feedback**, and **Settings** tabs.
- **Multi-Channel Notifications:** Native OS desktop banners, free Telegram Bot (with 4-step `@BotFather` guide), ntfy mobile push, Discord webhooks, Twilio SMS, Twilio/Meta WhatsApp Cloud API, and generic JSON webhooks with `${ENV_VAR}` interpolation and secret redaction.
- **Self-Hosted Installer & Telemetry:** SHA-256-verified Windows PowerShell one-line installer (`irm https://relaycode-pi.vercel.app/i | iex`), opt-out anonymous install counting, opt-in release email updates, and private `/admin` dashboard endpoints.
- **Documentation & Community Templates:** Architecture, platform integration, notifications, and security guides under `docs/`, plus GitHub issue/PR templates.
