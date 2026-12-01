---
name: Bug report
about: Report a reproducible bug in the game canvas, web UI, API, database, or PWA
title: "[Bug]: "
labels:
  - bug
assignees:
  - MossaJehad
---

> For security vulnerabilities, anti-cheat exploits, or exposed credentials, follow [SECURITY.md](https://github.com/MossaJehad/kaboom-web-game/blob/main/SECURITY.md) instead of opening a public issue.

## Summary

A clear and concise description of the bug.

## Affected area

- [ ] Gameplay canvas / Kaboom.js (`apps/web/src/engine/`)
- [ ] Web UI / menus / shop / leaderboards (`apps/web`)
- [ ] Backend API / replay verification / auth (`apps/api`)
- [ ] Simulation core (`packages/game-core`)
- [ ] Database / Prisma migrations (`packages/database`)
- [ ] PWA / offline mode / deployment

## Steps to reproduce

1. Go to `...`
2. Play mode / action `...`
3. Observe `...`

## Expected vs. actual behavior

- **Expected:** What should happen.
- **Actual:** What happened instead.

## Environment

- **Browser & OS:** (e.g., Chrome 131 on Linux, Safari on iOS 18)
- **Game mode & auth state:** (Classic / Hardcore / Zen / Daily Challenge; Signed-in or Guest)
- **Local setup (if self-hosted):** Node, pnpm, PostgreSQL / Docker versions

## Logs or screenshots

Attach screenshots or sanitized console/API error output (never include cookies, passwords, or `.env` values).
