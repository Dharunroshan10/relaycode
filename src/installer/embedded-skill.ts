import fs from 'node:fs';

export const EMBEDDED_SKILL_MD = `---
name: relaycode
description: Save structured task checkpoints before large edits or interruptions and resume seamlessly after AI coding agent rate limits or quota resets via RelayCode.
---

# RelayCode Checkpointing & Resume Skill

Use RelayCode's local MCP tools to keep a clean, resumable checkpoint of your current engineering task so that if a 5-hour quota or rate limit interrupts the session, the RelayCode daemon can safely resume your work in an isolated git worktree once credits refill.

## When to Save a Checkpoint

Call the MCP tool \`relaycode_save_checkpoint\` proactively:
- After completing each major milestone or passing a test suite.
- Before starting a large multi-file refactor or risky migration.
- Right after breaking a task into ordered implementation steps.
- Whenever the user asks you to pause or prepare for handoff.

## Required Checkpoint Fields

Always include accurate, concrete values (no placeholders):
- \`goal\`: Concise statement of the overall task.
- \`completed_steps\`: Array of finished steps verified in the repo.
- \`remaining_steps\`: Array of ordered next steps not yet done.
- \`key_files\`: Relative paths to the main files created, edited, or relevant to remaining work.
- \`verification_command\`: Exact shell command to verify the task passes (e.g. \`npm test\`, \`pnpm test\`, \`pytest\`).
- \`active_branch\`: Current git branch name.
- \`notes\`: Concise technical context, pitfalls discovered, or design decisions needed to continue cleanly.

See \`references/checkpoint-schema.md\` for the exact JSON schema and example payload.

## When Resuming a RelayCode Session

If your prompt indicates that this session was resumed by RelayCode (inside an isolated \`relaycode/<job-id>\` git worktree):
1. Read \`.relaycode/checkpoint.json\` first (or call \`relaycode_get_checkpoint\`).
2. Run \`git status\` and inspect recent diffs to confirm the exact workspace state matches the checkpoint.
3. Do NOT repeat completed steps unless verification shows they are broken.
4. Execute \`remaining_steps\` carefully, saving updated checkpoints if the work spans multiple milestones.
5. Run the checkpoint's \`verification_command\` and fix any failures within scope.
6. Once verified, call \`relaycode_mark_complete\` with a short summary of changes and verification output.
`;

export const EMBEDDED_CHECKPOINT_SCHEMA_MD = `# RelayCode Checkpoint Schema (\`.relaycode/checkpoint.json\`)

Each repository stores its latest structured task checkpoint at \`.relaycode/checkpoint.json\`.

## Schema

\`\`\`json
{
  "version": "1.0",
  "id": "ckpt_20261229T124500Z_ab12cd34",
  "agent": "claude-code",
  "repoPath": "/abs/path/to/repo",
  "goal": "Implement JWT refresh token rotation with unit tests",
  "completed_steps": [
    "Added refresh token store table and migration",
    "Implemented rotation helper in src/auth/refresh.ts"
  ],
  "remaining_steps": [
    "Wire rotation endpoint into src/routes/auth.ts",
    "Add unit tests for expired and reused refresh tokens",
    "Run npm test and fix any failures"
  ],
  "key_files": [
    "src/auth/refresh.ts",
    "src/routes/auth.ts",
    "tests/auth.test.ts"
  ],
  "verification_command": "npm test",
  "active_branch": "feat/jwt-refresh",
  "session_id": "optional-agent-session-id",
  "notes": "Reject reused tokens by revoking the whole token family.",
  "status": "active",
  "created_at": "2026-12-29T12:45:00.000Z",
  "updated_at": "2026-12-29T12:52:10.000Z"
}
\`\`\`

## Field Reference

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| \`version\` | \`"1.0"\` | Yes | Schema version identifier. |
| \`id\` | \`string\` | Yes | Unique checkpoint identifier. |
| \`agent\` | \`"antigravity" \\| "claude-code" \\| "codex"\` | Optional | Agent that created/updated the checkpoint. |
| \`repoPath\` | \`string\` | Yes | Absolute path to repository root. |
| \`goal\` | \`string\` | Yes | Clear description of the task objective. |
| \`completed_steps\` | \`string[]\` | Yes | Finished and verified steps. |
| \`remaining_steps\` | \`string[]\` | Yes | Remaining ordered steps to execute on resume. |
| \`key_files\` | \`string[]\` | Yes | Relevant file paths in the repository. |
| \`verification_command\` | \`string\` | Optional | Command run automatically after headless resume completes. |
| \`active_branch\` | \`string\` | Optional | Active git branch when checkpoint was saved. |
| \`session_id\` | \`string\` | Optional | Native agent session/conversation ID if available. |
| \`notes\` | \`string\` | Optional | Extra context, constraints, or decisions. |
| \`status\` | \`"active" \\| "paused" \\| "completed" \\| "failed"\` | Yes | Lifecycle state of the checkpoint. |
| \`created_at\` | ISO-8601 string | Yes | Creation timestamp (UTC). |
| \`updated_at\` | ISO-8601 string | Yes | Last update timestamp (UTC). |
| \`git_fingerprint\` | object | Optional | Captured git HEAD, status, and file hashes for safety checks. |
`;

export function readSkillAssetOrFile(sourceSkillDir: string, relativePosixPath: string): string | null {
  const diskPath = `${sourceSkillDir}/${relativePosixPath}`;
  if (fs.existsSync(diskPath)) {
    return fs.readFileSync(diskPath, 'utf8');
  }
  if (relativePosixPath === 'SKILL.md') return EMBEDDED_SKILL_MD;
  if (relativePosixPath === 'references/checkpoint-schema.md') return EMBEDDED_CHECKPOINT_SCHEMA_MD;
  return null;
}
