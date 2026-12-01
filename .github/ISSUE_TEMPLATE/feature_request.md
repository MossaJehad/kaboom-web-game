---
name: Feature request
about: Propose a new feature, cosmetic idea, game improvement, or developer enhancement
title: "[Feature]: "
labels:
  - enhancement
assignees:
  - MossaJehad
---

## Problem or motivation

What player need, developer pain point, or gameplay gap does this address?

## Proposed solution

Describe the feature and which workspaces (`apps/web`, `apps/api`, `packages/game-core`, `packages/shared`, `packages/database`) it touches.

## Fair-play & architecture notes

- Does this affect 60 TPS deterministic simulation or replay verification (`docs/ANTI_CHEAT.md`)?
- If cosmetic, does it preserve identical hitboxes and coin-only progression?
- If introducing assets, can they be generated originally via `scripts/generate-assets.ts` (`docs/ASSET_LICENSING.md`)?

## Alternatives considered

Note any simpler or alternative approaches you considered.
