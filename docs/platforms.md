# Platform Integration Guide

RelayCode integrates natively with **Google Antigravity**, **Claude Code**, and **OpenAI Codex** across both IDE and CLI workflows.

## Integration Matrix

| Capability | Google Antigravity | Claude Code | OpenAI Codex |
| :--- | :--- | :--- | :--- |
| **Project Skill** | `.agents/skills/relaycode/SKILL.md` | `.claude/skills/relaycode/SKILL.md` | `.agents/skills/relaycode/SKILL.md` |
| **Global Skill** | `~/.gemini/config/skills/relaycode/SKILL.md` | `~/.claude/skills/relaycode/SKILL.md` | `AGENTS.md` + `~/.agents/skills/` |
| **Project Hooks** | `.agents/hooks.json` | `.claude/settings.json` | `.codex/hooks.json` |
| **Global Hooks** | `~/.gemini/config/hooks.json` | `~/.claude/settings.json` | `~/.codex/config.toml` |
| **MCP Config** | `.agents/mcp_config.json` / `~/.gemini/config/mcp_config.json` | `.mcp.json` / `~/.claude.json` | `codex mcp add` / `[mcp_servers.relaycode]` |
| **Limit Detection** | `agy usage --json` + `PostInvocation` / `Stop` hooks | `StopFailure` (`rate_limit\|overloaded`) | `Stop` hook + `codex exec --json` + `relaycode watch codex` |
| **Headless Resume** | `agy -p "<prompt>" --output-format stream-json` | `claude -p ... --permission-mode dontAsk --output-format stream-json` | `codex exec --sandbox workspace-write --json -C <worktree> "<prompt>"` |

## Non-Destructive Config Merging

When you run `relaycode init` (or click **Connect** in the Control Center):

- Existing configuration files are **backed up** (`*.relaycode.bak.<timestamp>`) before writing.
- Only RelayCode-owned entries are added or updated; unrelated hooks and MCP servers are preserved.
- Running `relaycode disconnect` (or clicking **Disconnect**) removes only RelayCode entries cleanly.

## Manual MCP Registration Example

Most users can use `relaycode init --global` or the Control Center **Apps** tab. To register RelayCode manually in any stdio MCP client:

```json
{
  "mcpServers": {
    "relaycode": {
      "command": "relaycode",
      "args": ["mcp"]
    }
  }
}
```

## Available MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `relaycode_save_checkpoint` | Persist goal, completed/remaining steps, key files, verification command, and git fingerprint. |
| `relaycode_get_checkpoint` | Read the active `.relaycode/checkpoint.json` for the current workspace. |
| `relaycode_get_status` | Return daemon health, queued jobs, and checkpoint summary. |
| `relaycode_mark_complete` | Mark the active checkpoint completed after verification succeeds. |
