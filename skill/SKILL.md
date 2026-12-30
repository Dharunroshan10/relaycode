---
name: relaycode
description: Save structured task checkpoints before large edits or interruptions and resume seamlessly after AI coding agent rate limits or quota resets via RelayCode.
---

# RelayCode Checkpointing & Resume Skill

Use RelayCode's local MCP tools to keep a clean, resumable checkpoint of your current engineering task so that if a 5-hour quota or rate limit interrupts the session, the RelayCode daemon can safely resume your work in an isolated git worktree once credits refill.

## When to Save a Checkpoint

Call the MCP tool `relaycode_save_checkpoint` proactively:
- After completing each major milestone or passing a test suite.
- Before starting a large multi-file refactor or risky migration.
- Right after breaking a task into ordered implementation steps.
- Whenever the user asks you to pause or prepare for handoff.

## Required Checkpoint Fields

Always include accurate, concrete values (no placeholders):
- `goal`: Concise statement of the overall task.
- `completed_steps`: Array of finished steps verified in the repo.
- `remaining_steps`: Array of ordered next steps not yet done.
- `key_files`: Relative paths to the main files created, edited, or relevant to remaining work.
- `verification_command`: Exact shell command to verify the task passes (e.g. `npm test`, `pnpm test`, `pytest`).
- `active_branch`: Current git branch name.
- `notes`: Concise technical context, pitfalls discovered, or design decisions needed to continue cleanly.

See `references/checkpoint-schema.md` for the exact JSON schema and example payload.

## When Resuming a RelayCode Session

If your prompt indicates that this session was resumed by RelayCode (inside an isolated `relaycode/<job-id>` git worktree):
1. Read `.relaycode/checkpoint.json` first (or call `relaycode_get_checkpoint`).
2. Run `git status` and inspect recent diffs to confirm the exact workspace state matches the checkpoint.
3. Do NOT repeat completed steps unless verification shows they are broken.
4. Execute `remaining_steps` carefully, saving updated checkpoints if the work spans multiple milestones.
5. Run the checkpoint's `verification_command` and fix any failures within scope.
6. Once verified, call `relaycode_mark_complete` with a short summary of changes and verification output.
