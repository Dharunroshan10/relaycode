# AGENTS.md — RelayCode Build Specification & Agent Instructions

## 1. Project Overview & Core Mission

You are a Staff Systems & Developer Tools Engineer building **RelayCode** (`relaycode`), an open-source TypeScript developer tool that solves AI coding agent 5-hour quota/rate-limit interruptions across **both IDEs and CLIs** for:

1. **Google Antigravity** (IDE, App, and `agy` CLI)
2. **Claude Code** (IDE extension and `claude` CLI)
3. **OpenAI Codex** (IDE extension and `codex` CLI)

### Core Workflow
When a developer hits a rate limit or 5-hour credit cap mid-build and walks away:
1. **Checkpoint:** Capture a clean, structured task checkpoint + git repository fingerprint before or at the moment of interruption.
2. **Detect:** Catch the rate limit via official native hooks or quota probes (with a lightweight CLI/PTY wrapper fallback).
3. **Wait & Recover:** Run a persistent local background daemon that waits until credits reset—and survives laptop sleep by checking overdue jobs immediately upon OS wake.
4. **Notify:** Alert the user via OS desktop notifications and optional Telegram, Discord, or generic Webhooks when credits refill and when an unattended resume starts, finishes, or pauses for safety.
5. **Guarded Auto-Resume:** Automatically resume the project headlessly in an isolated **git worktree / branch** without human intervention—strictly guarded against overwriting manual user edits, infinite error loops, or destructive commands.

---

## 2. Verified Platform Integration Matrix (IDE + CLI)

All three ecosystems support the open `.agents/skills/` or `.claude/skills/` convention and expose native hooks plus headless CLI execution. **One npm package** (`SKILL.md` + local MCP server + background daemon) powers both IDE and terminal sessions without fragile GUI automation.

| Capability | Google Antigravity (IDE, App & CLI) | Claude Code (IDE & CLI) | OpenAI Codex (IDE & CLI) |
| :--- | :--- | :--- | :--- |
| **Skill Path** | `.agents/skills/relaycode/SKILL.md` (project) and `~/.gemini/config/skills/relaycode/SKILL.md` (global) | `.claude/skills/relaycode/SKILL.md` (project) and `~/.claude/skills/relaycode/SKILL.md` (global) | `.agents/skills/relaycode/SKILL.md` and `AGENTS.md` |
| **Hook Config** | `.agents/hooks.json` (workspace) and `~/.gemini/config/hooks.json` (global — do NOT use `antigravity-cli/settings.json`) | `.claude/settings.json` or `~/.claude/settings.json` | `.codex/hooks.json` or `[[hooks.Stop]]` and `notify` in `~/.codex/config.toml` |
| **Limit Detection** | `agy usage --json` (for Google account plans; fallback if raw Gemini API key) + `PostInvocation` / `Stop` hooks | Native `StopFailure` hook filtered by matcher `rate_limit\|overloaded` (`error_type`, `error`, `error_message`) | `Stop` hook + JSONL event inspection via `codex exec --json` + PTY fallback wrapper |
| **MCP Registration** | `.agents/mcp_config.json` / `~/.gemini/config/mcp_config.json` | `.mcp.json` or `--mcp-config` | `codex mcp add` or `[mcp_servers.relaycode]` in `config.toml` |
| **Headless Resume** | `agy -p "<prompt>" --output-format stream-json` (or `agy -c` for recent session) | `claude -p --continue "<prompt>" --allowedTools ... --permission-mode dontAsk --output-format stream-json` | `codex exec --sandbox workspace-write --worktree --json "<prompt>"` or `codex exec resume --last "<prompt>"` |

---

## 3. Strict Engineering Rules

- **Language & Runtime:** Node.js 22.13+/24+ with TypeScript (strict mode), ESM, `npm`, built-in `node:sqlite` (`DatabaseSync`) behind a thin wrapper for daemon job persistence, `zod` for all config/IPC/checkpoint validation, and `@modelcontextprotocol/sdk` for the MCP server.
- **Zero Fake/Demo Data:** Never hardcode mock quota numbers or fake statuses in runtime code. All status outputs, git checks, and CLI calls must inspect real filesystem, git, and process state (mocks belong strictly inside `tests/`).
- **No Fragile GUI Macros:** Do NOT use mouse/keyboard automation to type into IDE sidebars. Use the **IDE-to-CLI Handoff** pattern: interactive IDE and CLI agents write checkpoints via our shared `SKILL.md` + local MCP server, and the daemon resumes headlessly via the official CLI (`agy`, `claude`, `codex`) on an isolated git worktree.
- **Non-Destructive Config Merging:** When `init` modifies `~/.gemini/config/hooks.json`, `.agents/hooks.json`, `.agents/mcp_config.json`, `.claude/settings.json`, `.mcp.json`, `.codex/hooks.json`, or `~/.codex/config.toml`, it MUST read, parse, safely merge only RelayCode entries (tagged/idempotent), and back up existing files before writing. Never overwrite unrelated user hooks or MCP servers.
- **Fast Non-Blocking Hooks:** Every hook script invoked by Antigravity, Claude Code, or Codex must finish in under 150ms, write a JSONL event to `~/.relaycode/events.jsonl` (or fire a localhost IPC ping with an 80-100ms timeout), and always exit `0` so it never hangs editor/CLI shutdown.

---

## 4. Platform Integration Specifications

### A. Universal Skill (`skill/SKILL.md`)
Follow the open Agent Skills specification so it works identically across Antigravity, Claude Code, and Codex. Instruct the agent to:
- Call MCP tool `relaycode_save_checkpoint` after completing major milestones, before large multi-file refactors, and whenever a plan is broken into steps.
- Record: `goal`, `completed_steps[]`, `remaining_steps[]`, `key_files[]`, `verification_command` (e.g., `npm test`), `active_branch`, and `notes`.
- On any session resumed by RelayCode, read `.relaycode/checkpoint.json` first, verify git status, execute remaining steps, run `verification_command`, and call `relaycode_mark_complete`.

### B. Google Antigravity Adapter (`src/adapters/antigravity.ts`)
- **Paths:** Workspace `.agents/hooks.json`, `.agents/mcp_config.json`, `.agents/skills/relaycode/SKILL.md`; Global `~/.gemini/config/hooks.json`, `~/.gemini/config/mcp_config.json`, `~/.gemini/config/skills/relaycode/SKILL.md` (do NOT put hooks in `~/.gemini/antigravity-cli/settings.json`).
- **Quota Probe:** Support running `agy usage --json` (handling graceful fallback if user is on raw Gemini API key where `agy usage` is unavailable) to inspect remaining 5-hour/weekly quota and parse reset countdown timestamps.
- **Hooks:** Register `Stop` and `PostInvocation` command hooks (flat arrays under top-level `"relaycode"`) in `.agents/hooks.json` calling `relaycode hook-event --agent antigravity`.
- **Headless Resume:** Spawn `agy -p "<structured_resume_prompt>" --output-format stream-json` inside the isolated git worktree with scoped edit/test permissions (never blindly enabling `--dangerously-skip-permissions` unless explicitly opted in by user config). Parse NDJSON `init`, `step_update`, and `result` events.

### C. Claude Code Adapter (`src/adapters/claude-code.ts`)
- **Paths:** `.claude/settings.json`, `.mcp.json`, `.claude/skills/relaycode/SKILL.md` (and `~/.claude/` for global install).
- **Hooks:** Register a `StopFailure` hook in `.claude/settings.json` with matcher `"rate_limit|overloaded"` pointing to `relaycode hook-event --agent claude-code`. Parse stdin JSON fields `error_type`, `error`, `error_message`, `session_id`, and `cwd`.
- **Headless Resume:** Spawn `claude -p` with:
  - `--resume <session_id>` / `--continue` when valid in-place; fallback to fresh `-p` seeded with `.relaycode/checkpoint.json` when running in a new git worktree path.
  - Explicitly re-pass `--allowedTools` using strict permission rule syntax and `--mcp-config` when present.
  - `--permission-mode dontAsk`, `--max-turns <limit>`, and `--output-format stream-json`.
  - Set env `CLAUDE_CODE_RESUME_INTERRUPTED_TURN=1`.

### D. OpenAI Codex Adapter (`src/adapters/codex.ts`)
- **Paths:** `.codex/hooks.json` (and `~/.codex/config.toml` for `[mcp_servers.relaycode]` and `notify` / `[[hooks.Stop]]`) plus `.agents/skills/relaycode/SKILL.md`.
- **Hooks & Detection:** Register a `Stop` hook in `.codex/hooks.json` calling `relaycode hook-event --agent codex`, plus support wrapping interactive/scripted runs via `relaycode watch codex` to catch rate-limit stderr/JSONL messages and extract reset timestamps.
- **Headless Resume:** Spawn `codex exec --sandbox workspace-write --json -C <worktree_path> "<structured_resume_prompt>"` (do NOT use the removed `--full-auto` flag). Support optional `-c approval_policy="never"` strictly inside the `workspace-write` sandbox, and optional `codex exec resume --last` when resuming in-place.

---

## 5. Safety & Reliability Architecture (Non-Negotiable)

1. **Manual-Edit Guard:** Store `git rev-parse HEAD` plus hashes of `git status --porcelain`, tracked `git diff` / `git diff --cached`, and non-ignored untracked files at pause time. Before auto-resuming, recompute them. If the developer modified files during the 5-hour gap, DO NOT auto-resume—mark job `aborted_manual_edit` and send a notification asking the user to run `relaycode resume-now --force`.
2. **Git Worktree Isolation:** Never mutate `main` or the user's dirty working directory unattended. Create a branch `relaycode/<job-id>` in `.relaycode/worktrees/<job-id>`, apply the paused uncommitted patch + untracked file snapshot cleanly onto the worktree, run the resumed agent there, run the checkpoint's `verification_command`, commit the result to that branch (or `[WIP]` commit on failure/trip to preserve partial work), and report the diff summary.
3. **Sleep/Wake Resilience:** Persist `resume_at_utc` in SQLite and run a lightweight 15-second heartbeat tick checking `Date.now() >= resume_at_utc` plus an active quota probe before launching.
4. **Loop & Budget Circuit Breaker:** Terminate and pause for human review if max wall-clock runtime (default 20 min), max turns/steps (default 25), identical normalized error repeating 3 consecutive times, or another rate-limit error fires (re-schedule cleanly up to `maxRequeues: 2`).
5. **Notification Dispatcher:** Zero-dependency OS native notifications (Windows PowerShell toast, macOS `osascript`, Linux `notify-send`) + Telegram Bot API, Discord Webhook, and generic JSON Webhook via native `fetch`, supporting `${ENV_VAR}` interpolation and secret redaction.

---

## 6. Repository Structure

```text
relaycode/
├── AGENTS.md
├── package.json
├── tsconfig.json
├── vitest.config.ts
├── README.md
├── skill/
│   ├── SKILL.md
│   └── references/
│       └── checkpoint-schema.md
├── src/
│   ├── index.ts
│   ├── hook-event.ts
│   ├── types/
│   │   ├── checkpoint.ts
│   │   └── adapter.ts
│   ├── storage/
│   │   ├── paths.ts
│   │   ├── config.ts
│   │   └── db.ts
│   ├── mcp/
│   │   └── server.ts
│   ├── git/
│   │   └── guard.ts
│   ├── daemon/
│   │   ├── runner.ts
│   │   ├── circuit-breaker.ts
│   │   ├── reset-parser.ts
│   │   └── notifier.ts
│   ├── adapters/
│   │   ├── antigravity.ts
│   │   ├── claude-code.ts
│   │   ├── codex.ts
│   │   ├── registry.ts
│   │   └── pty-wrapper.ts
│   └── installer/
│       ├── detect.ts
│       └── merge-configs.ts
└── tests/
    ├── storage-and-mcp.test.ts
    ├── reset-parser.test.ts
    ├── git-guard.test.ts
    ├── circuit-breaker.test.ts
    ├── notifier.test.ts
    ├── adapters-and-hooks.test.ts
    ├── merge-configs.test.ts
    └── e2e-resume-flow.test.ts
```
