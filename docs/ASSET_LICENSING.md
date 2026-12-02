# Asset Licensing & Originality

All game artwork, audio, and branding in SKYHOP are 100% original and locally authored/stored — no proprietary Flappy Bird graphics, stock packs, or third-party illustrations are used.

- **Aseprite Source Artwork (`art/**/*.aseprite`) & Exported Production Sprites (`apps/web/public/assets/**/*.png`)**: Handcrafted 16-bit pixel art created from scratch in Aseprite following the *Gilded Skyway* specification (`docs/ART_DIRECTION.md`). Includes 15 4-frame animated flyers, 12 layered parallax worlds & bespoke pillars, 5 standalone obstacle skins, 4 ground textures, 14 effect preview cards, 10 in-game particle sprites, 6 portrait avatars, 5 profile frames, app icons, and a full UI emblem/medal/trophy suite. Licensed under the project license (MIT).
- **Audio & Chiptune Music (`apps/web/public/assets/audio/*.wav`)**: Programmatically synthesized original PCM WAV waveforms created by `scripts/generate-audio.ts`. No third-party copyrighted audio samples.
- **Pixel Typography**: Bundled locally via `@fontsource/press-start-2p`, `@fontsource/silkscreen`, and `@fontsource/vt323` (SIL Open Font License 1.1).
- **Game Engine & Libraries**: Kaboom.js 3000.1.17 (MIT), React (MIT), Fastify (MIT), Prisma (Apache-2.0), Tailwind CSS (MIT).
