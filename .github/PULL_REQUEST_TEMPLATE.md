## Summary

Describe what this pull request changes and why.

Closes #(issue)

## Type of change

- [ ] Bug fix
- [ ] New feature
- [ ] Accessibility improvement
- [ ] Refactor / performance
- [ ] Documentation / community files
- [ ] Security / anti-cheat hardening

## Affected workspaces

- [ ] `packages/shared`
- [ ] `packages/game-core`
- [ ] `packages/database`
- [ ] `apps/api`
- [ ] `apps/web`
- [ ] `scripts/` / `docs/`

## Verification

- [ ] `pnpm typecheck`
- [ ] `pnpm lint`
- [ ] `pnpm test`
- [ ] `pnpm build`
- [ ] `pnpm test:e2e` (if user journeys or gameplay UI changed)

## Checklist

- [ ] Deterministic 60 TPS simulation parity preserved (`@skyhop/game-core` remains browser-free and replay-verifiable)
- [ ] Kaboom.js remains isolated inside `apps/web/src/engine/kaboomAdapter.ts`
- [ ] Any new assets are 100% original and documented per `docs/ASSET_LICENSING.md`
- [ ] UI changes checked for keyboard navigation, contrast (default & High Contrast), and Reduced Motion (`ACCESSIBILITY.md`)
- [ ] No secrets, `.env` values, or personal data included in the diff

## Screenshots / recordings (if UI changed)

Attach before/after screenshots or short clips if applicable.
