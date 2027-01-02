# Contributing to RelayCode

Thanks for your interest in improving RelayCode! Contributions of all sizes—bug reports, documentation fixes, adapter improvements, and new features—are welcome.

## Development Setup

### Prerequisites

- **Node.js** `>= 22.13.0` (tested on Node 22.13+ and Node 24)
- **Git** installed on `PATH`

### Clone & Verify

```bash
git clone https://github.com/Dharunroshan10/relaycode.git
cd relaycode
npm ci
npm run typecheck
npm run build
npm test
```

All tests run inside isolated temporary directories (`RELAYCODE_HOME` and temp git repos) and never modify your real `~/.gemini`, `~/.claude`, `~/.codex`, or `~/.relaycode` directories.

*(Note: there is currently no separate `lint` script in `package.json`; strict TypeScript checks run via `npm run typecheck`.)*

## Strict Engineering Guidelines

Before submitting a PR, please check [AGENTS.md](AGENTS.md) for the full architecture spec. The key invariants are:

1. **Zero fake or demo data in runtime code.** All statuses, quotas, git checks, and CLI probes must reflect real local state.
2. **Non-destructive config merging.** Any change to IDE/CLI config files (`.agents/`, `.claude/`, `.codex/`, `~/.gemini/config/`, `.mcp.json`, `~/.codex/config.toml`) must back up existing files and merge only RelayCode-owned entries.
3. **Fast non-blocking hooks.** Hook relays (`src/hook-event.ts`) must finish under 150ms and exit `0` so editors and CLIs never stall.
4. **No fragile GUI automation.** Interactive IDE and CLI sessions hand off via shared `SKILL.md` + local stdio MCP server; recovery runs headlessly through official CLIs (`agy`, `claude`, `codex`).
5. **Cross-platform CI.** Ensure tests pass on both Linux and Windows (watch out for CRLF/LF line endings and path separators).
6. **Zero native addons.** Rely on Node.js built-in `node:sqlite` and native `fetch`.

## Pull Request Workflow

1. Fork the repository and create a branch from `main`:
   ```bash
   git checkout -b feat/short-description
   ```
2. Keep commits focused and descriptive (Conventional Commits encouraged: `feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. Add or update unit/integration tests under `tests/` for behavioral changes.
4. Run the full verification suite:
   ```bash
   npm run typecheck && npm run build && npm test
   ```
5. Open a Pull Request and complete the PR checklist.

## Reporting Bugs & Requesting Features

- Use the [Bug Report](https://github.com/Dharunroshan10/relaycode/issues/new?template=bug_report.yml) template for crashes, hook mismatches, or resume errors.
- Use the [Feature Request](https://github.com/Dharunroshan10/relaycode/issues/new?template=feature_request.yml) template for new adapters, channels, or workflow ideas.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
