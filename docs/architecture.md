# Architecture Deep Dive

RelayCode uses the **IDE-to-CLI Handoff** pattern so one npm package powers both interactive IDE sessions and headless CLI recovery across Google Antigravity, Claude Code, and OpenAI Codex—without fragile GUI macros.

## End-to-End Lifecycle

```mermaid
flowchart TD
  A["Interactive IDE / CLI Session"] -->|"MCP: relaycode_save_checkpoint"| B[".relaycode/checkpoint.json"]
  A -->|"Native hook (&lt;150ms) / watch"| C["~/.relaycode/events.jsonl"]
  C --> D["Background Daemon<br/>(node:sqlite + 15s heartbeat)"]
  D --> E{"Reset due or<br/>account switched?"}
  E -->|"No"| D
  E -->|"Yes"| F{"Manual-Edit Guard<br/>fingerprint match?"}
  F -->|"Mismatch"| G["aborted_manual_edit<br/>Notify developer"]
  F -->|"Match (or --force)"| H["Create git worktree<br/>relaycode/&lt;job-id&gt;"]
  H --> I["Restore tracked patch +<br/>untracked file snapshot"]
  I --> J["Spawn official CLI headlessly<br/>(agy / claude / codex)"]
  J --> K["Run verification_command"]
  K -->|"Pass"| L["Commit result to branch<br/>& notify completion"]
  K -->|"Fail / circuit breaker"| M["Commit [WIP] snapshot<br/>& pause for review"]
```

## Core Components

| Module | Responsibility |
| :--- | :--- |
| `src/mcp/server.ts` | Local stdio MCP server exposing `relaycode_save_checkpoint`, `relaycode_get_checkpoint`, `relaycode_get_status`, and `relaycode_mark_complete`. |
| `src/hook-event.ts` | Sub-150ms hook relay writing structured JSONL events to `~/.relaycode/events.jsonl` and always exiting `0`. |
| `src/daemon/runner.ts` | Persistent background daemon polling SQLite every `heartbeatSeconds` (default `15s`), handling sleep/wake catch-up and account-switch early wakeup. |
| `src/daemon/circuit-breaker.ts` | Stops unattended runs on max wall-clock runtime (`20m`), max turns (`25`), `3` consecutive identical normalized errors, or `> maxRequeues` (`2`). |
| `src/daemon/reset-parser.ts` | Extracts reset countdown timestamps from `agy usage --json`, hook payloads, and CLI stderr/JSONL streams. |
| `src/git/guard.ts` | Computes SHA-256 fingerprints across `HEAD`, `git status --porcelain`, unstaged/staged diffs, and non-ignored untracked files; restores snapshots cleanly into `.relaycode/worktrees/<job-id>`. |
| `src/installer/` | Detects installed IDEs/CLIs, live account identities, and active projects; performs backed-up, idempotent config merging. |
| `src/storage/db.ts` | Thin wrapper around Node.js built-in `node:sqlite` (`DatabaseSync`) storing jobs, runs, audit logs, notification logs, and registered projects. |
| `src/ui/` | Localhost-only Control Center HTTP server (`127.0.0.1:4321`) and zero-gradient Modern Dark & White interface. |

## Why `node:sqlite`?

Using Node.js 22.13+/24+ built-in `node:sqlite` eliminates native C++ compilation (`node-gyp`, Visual Studio Build Tools, Python) and lets RelayCode ship as a clean cross-platform TypeScript package or single `~2 MB` bundled script (`relaycode.cjs`).
