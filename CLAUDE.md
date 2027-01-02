# CLAUDE.md

See [AGENTS.md](AGENTS.md) for the complete RelayCode architecture specification, platform integration matrix, and engineering rules.

## Quick Commands

```bash
npm run typecheck   # TypeScript strict check (tsc --noEmit)
npm run build       # Compile src/ -> dist/
npm test            # Run full Vitest suite (isolated temp dirs)
```

## Key Conventions

- **Runtime:** Node.js `>= 22.13.0` (built-in `node:sqlite`), TypeScript strict mode, ESM (`"type": "module"`).
- **Zero native addons:** Use built-in Node APIs and native `fetch()`.
- **Validation:** Validate all config, IPC, and checkpoint payloads with Zod (`src/types/checkpoint.ts`).
- **Non-destructive config merging:** Always back up and merge only RelayCode-owned entries when modifying `.agents/`, `.claude/`, `.codex/`, `.mcp.json`, or `~/.gemini/config/`.
- **Zero fake data in runtime code:** Mocks belong strictly inside `tests/`.
- **Cross-platform safety:** Keep line-ending handling and paths portable across Windows and Linux CI.
