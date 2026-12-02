import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const ART_DIR = path.join(ROOT, "art");
const ASSETS_DIR = path.join(ROOT, "apps/web/public/assets");

const BIRDS = [
  "classic-sparrow",
  "bluebird",
  "green-parrot",
  "pigeon",
  "duck",
  "penguin",
  "owl",
  "robot-bird",
  "skeleton-bird",
  "ninja-bird",
  "ghost-bird",
  "phoenix",
  "crystal-bird",
  "golden-bird",
  "cosmic-dragon",
];

const SCENES = [
  "sunny-meadow",
  "sunset-valley",
  "midnight-city",
  "desert-ruins",
  "rainy-forest",
  "snowy-mountains",
  "japanese-garden",
  "underwater-world",
  "haunted-cemetery",
  "cyberpunk-city",
  "outer-space",
  "volcanic-kingdom",
];

const OBSTACLES: Array<{ slug: string; w: number; h: number }> = [
  { slug: "scene-default", w: 56, h: 128 },
  { slug: "jade-bamboo", w: 56, h: 256 },
  { slug: "ancient-marble", w: 56, h: 256 },
  { slug: "neon-conduit", w: 56, h: 256 },
  { slug: "royal-gold", w: 56, h: 256 },
];

const GROUNDS: Array<{ slug: string; w: number; h: number }> = [
  { slug: "scene-default", w: 200, h: 80 },
  { slug: "arcade-checker", w: 400, h: 80 },
  { slug: "cobblestone", w: 400, h: 80 },
  { slug: "magma-crust", w: 400, h: 80 },
];

const EFFECT_CARDS = [
  "trail-classic",
  "trail-feathers",
  "trail-frost",
  "trail-embers",
  "trail-rainbow",
  "trail-starlight",
  "flap-classic",
  "flap-sonic-ring",
  "flap-star-burst",
  "flap-lightning",
  "gameover-classic",
  "gameover-pixel-shatter",
  "gameover-ghost-ascend",
  "gameover-supernova",
];

const PARTICLES = [
  "puff",
  "feather",
  "frost",
  "ember",
  "star",
  "bolt",
  "ghost",
  "sakura",
  "bubble",
  "rainbow",
];

const AVATARS = [
  "avatar-sparrow-pilot",
  "avatar-cyber-bot",
  "avatar-ninja-crest",
  "avatar-phoenix-crown",
  "avatar-cosmic-dragon",
  "avatar-ace-goggles",
];

const FRAMES = [
  "frame-classic-brass",
  "frame-silver-wing",
  "frame-neon-circuit",
  "frame-royal-gold",
  "frame-cosmic-void",
];

const ACHIEVEMENT_ICONS = [
  "wing",
  "star",
  "medal",
  "trophy",
  "crown",
  "flame",
  "leaf",
  "gamepad",
  "pillar",
  "calendar",
  "bolt",
  "bag",
  "bird",
  "map",
  "globe",
  "coin",
  "level",
  "friends",
];

const MODE_BADGES = ["classic", "hardcore", "zen", "daily_challenge"];
const MEDALS = ["bronze", "silver", "gold", "platinum"];
const HUD_ICONS = ["coin", "sound-on", "sound-off", "pause", "play", "crown"];

const AUDIO_FILES = [
  "flap.wav",
  "score.wav",
  "hit.wav",
  "die.wav",
  "coin.wav",
  "purchase.wav",
  "achievement.wav",
  "levelup.wav",
  "click.wav",
  "countdown.wav",
  "go.wav",
  "bgm-arcade.wav",
  "ambient-meadow.wav",
  "ambient-valley.wav",
  "ambient-city.wav",
  "ambient-desert.wav",
  "ambient-rain.wav",
  "ambient-snow.wav",
  "ambient-garden.wav",
  "ambient-underwater.wav",
  "ambient-haunted.wav",
  "ambient-cyberpunk.wav",
  "ambient-space.wav",
  "ambient-volcanic.wav",
];

interface PngInfo {
  width: number;
  height: number;
  nonZeroBytes: boolean;
}

function inspectPng(filePath: string): PngInfo {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buf.length < 33 || !buf.subarray(0, 8).equals(sig)) {
    throw new Error("Invalid PNG header");
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const idatChunks: Buffer[] = [];
  let off = 8;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString("ascii");
    if (type === "IDAT") {
      idatChunks.push(buf.subarray(off + 8, off + 8 + len));
    }
    off += 12 + len;
    if (type === "IEND") break;
  }
  const inflated = zlib.inflateSync(Buffer.concat(idatChunks));
  let nonZeroBytes = false;
  for (let i = 0; i < inflated.length; i++) {
    if (inflated[i] !== 0) {
      nonZeroBytes = true;
      break;
    }
  }
  return { width, height, nonZeroBytes };
}

export function validateAllAssets(): { ok: boolean; errors: string[]; asepriteCount: number; pngCount: number; audioCount: number } {
  const errors: string[] = [];
  let asepriteCount = 0;
  let pngCount = 0;
  let audioCount = 0;

  const checkAseprite = (rel: string) => {
    const abs = path.join(ART_DIR, rel);
    if (!fs.existsSync(abs) || fs.statSync(abs).size < 64) {
      errors.push(`Missing or empty Aseprite source: art/${rel}`);
    } else {
      asepriteCount++;
    }
  };

  const checkPng = (rel: string, expectedW: number, expectedH: number) => {
    const abs = path.join(ASSETS_DIR, rel);
    if (!fs.existsSync(abs)) {
      errors.push(`Missing exported PNG: apps/web/public/assets/${rel}`);
      return;
    }
    try {
      const info = inspectPng(abs);
      if (info.width !== expectedW || info.height !== expectedH) {
        errors.push(
          `Dimension mismatch for ${rel}: expected ${expectedW}x${expectedH}, got ${info.width}x${info.height}`
        );
      }
      if (!info.nonZeroBytes) {
        errors.push(`Empty/transparent PNG detected: ${rel}`);
      }
      pngCount++;
    } catch (err) {
      errors.push(`Corrupted PNG ${rel}: ${(err as Error).message}`);
    }
  };

  // 1. Birds
  for (const b of BIRDS) {
    checkAseprite(`birds/${b}.aseprite`);
    checkPng(`birds/${b}.png`, 176, 36);
    checkPng(`birds/${b}-preview.png`, 88, 72);
  }

  // 2. Scenes
  for (const s of SCENES) {
    checkAseprite(`scenes/${s}.aseprite`);
    checkAseprite(`scenes/${s}-obstacle.aseprite`);
    checkPng(`scenes/${s}-sky.png`, 400, 520);
    checkPng(`scenes/${s}-far.png`, 400, 520);
    checkPng(`scenes/${s}-mid.png`, 400, 520);
    checkPng(`scenes/${s}-ground.png`, 400, 80);
    checkPng(`scenes/${s}-obstacle.png`, 56, 256);
    checkPng(`scenes/${s}-preview.png`, 200, 120);
  }

  // 3. Standalone Obstacles & Grounds
  for (const o of OBSTACLES) {
    checkAseprite(`obstacles/${o.slug}.aseprite`);
    checkPng(`obstacles/${o.slug}.png`, o.w, o.h);
  }
  for (const g of GROUNDS) {
    checkAseprite(`grounds/${g.slug}.aseprite`);
    checkPng(`grounds/${g.slug}.png`, g.w, g.h);
  }

  // 4. Effects & Particles
  checkAseprite("effects/effect-cards.aseprite");
  checkAseprite("effects/particles.aseprite");
  for (const e of EFFECT_CARDS) checkPng(`effects/${e}.png`, 96, 48);
  for (const p of PARTICLES) checkPng(`effects/particles/${p}.png`, 24, 24);

  // 5. Avatars & Frames
  for (const a of AVATARS) {
    checkAseprite(`avatars/${a}.aseprite`);
    checkPng(`avatars/${a}.png`, 64, 64);
  }
  for (const f of FRAMES) {
    checkAseprite(`frames/${f}.aseprite`);
    checkPng(`frames/${f}.png`, 64, 64);
  }

  // 6. Icons & UI Art Suite
  checkAseprite("icons/app-icon.aseprite");
  checkPng("icons/favicon.png", 64, 64);
  checkPng("icons/icon-192.png", 192, 192);
  checkPng("icons/icon-512.png", 512, 512);

  checkAseprite("ui/logo.aseprite");
  checkPng("ui/skyhop-logo.png", 256, 64);

  checkAseprite("ui/medals.aseprite");
  for (const m of MEDALS) checkPng(`ui/medal-${m}.png`, 48, 48);

  checkAseprite("ui/mode-badges.aseprite");
  for (const m of MODE_BADGES) checkPng(`ui/mode-${m}.png`, 48, 48);

  checkAseprite("ui/hud-icons.aseprite");
  for (const h of HUD_ICONS) checkPng(`ui/icon-${h}.png`, 32, 32);

  checkAseprite("ui/achievement-icons.aseprite");
  for (const a of ACHIEVEMENT_ICONS) checkPng(`ui/ach-${a}.png`, 32, 32);

  // 7. Audio
  for (const wav of AUDIO_FILES) {
    const abs = path.join(ASSETS_DIR, "audio", wav);
    if (!fs.existsSync(abs) || fs.statSync(abs).size < 44) {
      errors.push(`Missing or empty WAV audio: audio/${wav}`);
    } else {
      audioCount++;
    }
  }

  return { ok: errors.length === 0, errors, asepriteCount, pngCount, audioCount };
}

const isDirect = process.argv[1]?.endsWith("validate-assets.ts");
if (isDirect) {
  const res = validateAllAssets();
  console.log(
    `SKYHOP Asset Validation: ${res.asepriteCount} .aseprite sources, ${res.pngCount} PNG assets, ${res.audioCount} WAV audio files.`
  );
  if (!res.ok) {
    console.error(`Found ${res.errors.length} asset error(s):`);
    for (const err of res.errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log("All Aseprite-authored visual assets and synthesized audio assets validated cleanly!");
}
