# RelayCode Checkpoint Schema (`.relaycode/checkpoint.json`)

Each repository stores its latest structured task checkpoint at `.relaycode/checkpoint.json`.

## Schema

```json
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
```

## Field Reference

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `version` | `"1.0"` | Yes | Schema version identifier. |
| `id` | `string` | Yes | Unique checkpoint identifier. |
| `agent` | `"antigravity" \| "claude-code" \| "codex"` | Optional | Agent that created/updated the checkpoint. |
| `repoPath` | `string` | Yes | Absolute path to repository root. |
| `goal` | `string` | Yes | Clear description of the task objective. |
| `completed_steps` | `string[]` | Yes | Finished and verified steps. |
| `remaining_steps` | `string[]` | Yes | Remaining ordered steps to execute on resume. |
| `key_files` | `string[]` | Yes | Relevant file paths in the repository. |
| `verification_command` | `string` | Optional | Command run automatically after headless resume completes. |
| `active_branch` | `string` | Optional | Active git branch when checkpoint was saved. |
| `session_id` | `string` | Optional | Native agent session/conversation ID if available. |
| `notes` | `string` | Optional | Extra context, constraints, or decisions. |
| `status` | `"active" \| "paused" \| "completed" \| "failed"` | Yes | Lifecycle state of the checkpoint. |
| `created_at` | ISO-8601 string | Yes | Creation timestamp (UTC). |
| `updated_at` | ISO-8601 string | Yes | Last update timestamp (UTC). |
| `git_fingerprint` | object | Optional | Captured git HEAD, status, and file hashes for safety checks. |
