# SKYHOP — Complete Visual Rebuild Progress

**Date Completed:** 2026-12-02
**Art Direction Spec:** [docs/ART_DIRECTION.md](ART_DIRECTION.md)
**Status:** Complete & Verified (`67` Aseprite sources, `182` exported PNGs, `24` WAV audio files)

---

## Phase Checklist

- [x] **Phase 1: Repository, Engine & MCP Audit**
  - Inspected monorepo (`apps/web`, `apps/api`, `packages/shared`, `packages/game-core`, `packages/database`).
  - Audited all legacy procedurally generated assets in `apps/web/public/assets/` and `scripts/generate-assets.ts`.
  - Audited `kaboomAdapter.ts`, `CosmeticPreviewStage.tsx`, React pages, `catalog.ts`, `constants.ts`, `sw.js`, and `manifest.webmanifest`.
  - Verified Aseprite MCP tools (`create_canvas`, `draw_rows`, `apply_dither_gradient`, `draw_polygon`, `draw_ellipse_at`, `outline_cel`, `view_sprite`, `lint_sprite`, `export_spritesheet`, `export_layers`, `export_frame`, etc.).
- [x] **Phase 2: Art Direction & Documentation**
  - Authored `docs/ART_DIRECTION.md` (*Gilded Skyway — 16-Bit Storybook Arcade*).
  - Established unified `200 × 300` art-pixel grid (2× integer scale to `400 × 600` logical canvas), 4-frame bird flight animations (`22 × 18` art px → `176 × 36` sheet), non-stretching Cap + Shaft pillar architecture, and harmonized UI cabinet palette.
- [x] **Phase 3: All 15 Animated Bird Characters (`art/birds/` → `apps/web/public/assets/birds/`)**
  - [x] `classic-sparrow` (`classic-sparrow.png` `176×36`, `classic-sparrow-preview.png` `88×72`)
  - [x] `bluebird` (`bluebird.png`, `bluebird-preview.png`)
  - [x] `green-parrot` (`green-parrot.png`, `green-parrot-preview.png`)
  - [x] `pigeon` (`pigeon.png`, `pigeon-preview.png`)
  - [x] `duck` (`duck.png`, `duck-preview.png`)
  - [x] `penguin` (`penguin.png`, `penguin-preview.png`)
  - [x] `owl` (`owl.png`, `owl-preview.png`)
  - [x] `robot-bird` (`robot-bird.png`, `robot-bird-preview.png`)
  - [x] `skeleton-bird` (`skeleton-bird.png`, `skeleton-bird-preview.png`)
  - [x] `ninja-bird` (`ninja-bird.png`, `ninja-bird-preview.png`)
  - [x] `ghost-bird` (`ghost-bird.png`, `ghost-bird-preview.png`)
  - [x] `phoenix` (`phoenix.png`, `phoenix-preview.png`)
  - [x] `crystal-bird` (`crystal-bird.png`, `crystal-bird-preview.png`)
  - [x] `golden-bird` (`golden-bird.png`, `golden-bird-preview.png`)
  - [x] `cosmic-dragon` (`cosmic-dragon.png`, `cosmic-dragon-preview.png`)
- [x] **Phase 4: All 12 Playable Worlds & Scene Obstacles (`art/scenes/` → `apps/web/public/assets/scenes/`)**
  - [x] `sunny-meadow` (`-sky`, `-far`, `-mid`, `-ground`, `-obstacle`, `-preview`)
  - [x] `sunset-valley`
  - [x] `midnight-city`
  - [x] `desert-ruins`
  - [x] `rainy-forest`
  - [x] `snowy-mountains`
  - [x] `japanese-garden`
  - [x] `underwater-world`
  - [x] `haunted-cemetery`
  - [x] `cyberpunk-city`
  - [x] `outer-space`
  - [x] `volcanic-kingdom`
- [x] **Phase 5: Standalone Obstacle Skins & Ground Textures**
  - [x] Obstacles: `scene-default`, `jade-bamboo`, `ancient-marble`, `neon-conduit`, `royal-gold`
  - [x] Grounds: `scene-default`, `arcade-checker`, `cobblestone`, `magma-crust`
- [x] **Phase 6: Effects, Particle Sprites, Avatars, Frames, Icons & UI Art**
  - [x] 14 Effect preview cards (`trail-*`, `flap-*`, `gameover-*`) + 10 in-game pixel particle sprites (`apps/web/public/assets/effects/particles/`)
  - [x] 6 Profile avatars (`64 × 64` exported from `art/avatars/`)
  - [x] 5 Profile frames (`64 × 64` exported from `art/frames/`)
  - [x] App icon (`favicon.png` `64×64`, `icon-192.png`, `icon-512.png` from `art/icons/app-icon.aseprite`)
  - [x] UI suite (`skyhop-logo.png`, 4 flight medals, 4 mode emblems, 18 achievement icons, 6 HUD control/coin/crown icons from `art/ui/`)
- [x] **Phase 7: Engine & UI Integration**
  - [x] Upgraded `apps/web/src/engine/kaboomAdapter.ts` for 4-frame bird animations, non-stretching cap+shaft obstacles via `k.quad`, pixel-art VFX/weather sprites, and outlined score/`+1` typography.
  - [x] Upgraded `apps/web/src/components/CosmeticPreviewStage.tsx` for 4-frame birds, cap+shaft pillars, and pixel particle trails.
  - [x] Updated `packages/shared/src/catalog.ts` & `constants.ts` bird asset dimensions/frame counts (`176×36`, `frameCount: 4`, preview `88×72`) without altering physics constants or collision hitboxes.
  - [x] Integrated UI artwork and harmonized `#1b162c` cabinet tokens across `index.css`, `index.html`, `ErrorBoundary.tsx`, `Layout.tsx`, `MainMenuPage.tsx`, `PlayPage.tsx`, `ModeSelectPage.tsx`, `AchievementsPage.tsx`, `ShopPage.tsx`, `InventoryPage.tsx`, `manifest.webmanifest`, and `sw.js`.
- [x] **Phase 8: Authoritative Asset Pipeline & Cleanup**
  - [x] Retired procedural `PixelCanvas` visual drawing from `scripts/generate-assets.ts`; extracted audio synthesis to `scripts/generate-audio.ts` and added `scripts/validate-assets.ts`.
  - [x] Updated `package.json` scripts (`assets:validate`, `audio:generate`, `assets:generate`) and `docs/ASSET_LICENSING.md`.
- [x] **Phase 9: Live Visual QA, Iteration & Regression Verification**
  - [x] Launched live API + Web dev servers against seeded PostgreSQL and captured Playwright screenshots across Main Menu (desktop & mobile), Mode Select, Preview Studio (`sunny-meadow`, `haunted-cemetery`, `outer-space`, `volcanic-kingdom`, `snowy-mountains`, `japanese-garden`, `underwater-world`), Shop (tabs: Bird Skins, Scenes, Obstacles, Grounds, Trails, Flap FX, Game-Over FX, Avatars, Frames), Wardrobe/Inventory, Achievements, Leaderboards (empty & populated), Missions, Profile, How to Play, and live Kaboom gameplay (`READY`, active mid-flight, scored `+1` & trails, `PAUSED`, `GAME_OVER`, `RESULTS`, mobile viewport).
  - [x] Visually inspected every screenshot with zero console errors, zero page errors, and zero failed `/assets/` requests; verified `OBSTACLE_SKIN` and avatar+frame UI alignment fixes.
  - [x] Re-ran `pnpm assets:validate`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `@skyhop/game-core` & `@skyhop/web` unit tests, and Playwright E2E (`pnpm --filter @skyhop/web test:e2e`).

---

## Discoveries & Notes

- Original `kaboomAdapter.ts` stretched obstacle sprites vertically to match arbitrary heights, distorting the pillar caps. Resolved cleanly via non-stretching Cap + Tiled Shaft UV quad rendering (`TEX_H = 256`, `TILE_START_Y = 64`, `TILE_H = 192`).
- Original `kaboomAdapter.ts` rendered trail, flap, game-over, and weather particles as plain rectangles. Replaced with 10 Aseprite-crafted pixel particle sprites (`24×24`) while preserving object pooling and `reducedMotion` support.
- Original `AchievementsPage.tsx` used 3-letter fallback codes (`WNG`, `STR`, etc.); replaced with 18 handcrafted Aseprite achievement icons.
- Physics constants (`BIRD_HITBOX_HALF_W = 11`, `BIRD_HITBOX_HALF_H = 9`, `OBSTACLE_WIDTH = 56`, `WORLD_WIDTH = 400`, `WORLD_HEIGHT = 600`, `GROUND_Y = 520`) remain strictly untouched so deterministic replay verification (`packages/game-core`) stays 100% compatible.
