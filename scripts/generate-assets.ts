import { generateAllAudio } from "./generate-audio.js";
import { validateAllAssets } from "./validate-assets.js";

/**
 * SKYHOP Authoritative Asset Pipeline
 *
 * All visual artwork (birds, 12 layered worlds, obstacles, grounds, effect cards,
 * in-game particles, portrait avatars, profile frames, icons, and UI emblems)
 * is hand-authored in Aseprite (`art/*.aseprite`) according to `docs/ART_DIRECTION.md`
 * and exported directly into `apps/web/public/assets/`.
 *
 * The legacy procedural PixelCanvas visual generator has been permanently retired so
 * running `pnpm assets:generate` can NEVER overwrite Aseprite-authored visual art.
 * This entrypoint synthesizes the original chiptune WAV audio assets and validates
 * every Aseprite source and exported production PNG.
 */
console.log("SKYHOP Asset Pipeline: synthesizing audio & validating Aseprite-authored artwork...");
generateAllAudio();
const result = validateAllAssets();
console.log(
  `Validated ${result.asepriteCount} .aseprite source files, ${result.pngCount} exported PNGs, and ${result.audioCount} WAV audio files.`
);
if (!result.ok) {
  console.error(`Asset validation failed with ${result.errors.length} issue(s):`);
  for (const err of result.errors) console.error(`  - ${err}`);
  process.exit(1);
}
console.log("SKYHOP asset pipeline completed cleanly.");
