## Summary

<!-- Briefly describe what this PR changes and why. -->

## Linked Issue

<!-- Fixes #123 -->

## Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm run build` passes
- [ ] `npm test` passes (new tests added for behavioral changes)
- [ ] Worktree tests verify `main` is never mutated (dirty working tree and `HEAD` untouched)
- [ ] No fake/mock data added to runtime code
- [ ] No unrelated user config files overwritten (backups + non-destructive merges preserved)
- [ ] No secrets, tokens, or personal data committed
- [ ] Docs updated if CLI flags, config schema, or platform integration changed
