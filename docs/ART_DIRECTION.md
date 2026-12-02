# SKYHOP — Art Direction & Visual Design Specification

**Direction Title:** *Gilded Skyway — 16-Bit Storybook Arcade*
**Authoring Tool:** Aseprite (via Aseprite MCP)
**Status:** Authoritative Specification for the Complete Visual Rebuild

---

## 1. Visual Identity & Creative Vision

SKYHOP is a tactile, replayable endless arcade flight game spanning 12 distinct worlds and 15 unlockable aviators. Rather than flat geometric placeholders or generic neon gradients, SKYHOP adopts a **16-bit storybook arcade** visual language inspired by golden-era SNES/GBA pixel craftsmanship:

- **Warm, inviting readability** balanced with punchy arcade contrast.
- **Hand-crafted pixel silhouettes** where every bird, pillar cap, cloud bank, pagoda roof, and trophy icon reads cleanly at a glance.
- **Unified pixel density** across the entire experience — zero mismatched pixel sizes ("mixels") and zero stretched/squashed sprites.
- **Cohesive framing** connecting the live Kaboom gameplay viewport, the Cosmetic Preview Studio, the Shop/Wardrobe cards, the Trophy Room, and the Arcade Cabinet UI chrome.

---

## 2. Unified Resolution & Texel Density

The game's deterministic physics engine runs in a logical `400 × 600` viewport (`GROUND_Y = 520`, `GROUND_HEIGHT = 80`, `OBSTACLE_WIDTH = 56`, bird inner hitbox `22 × 18` centered at `(110, y)`).

To guarantee crisp, authentic 16-bit pixel density with zero distortion:

- **Global Art Grid:** **`200 × 300` native art pixels** (`1 art pixel = 2 × 2 logical game pixels`).
- **Export Scale:** Gameplay sprites and tiles are authored in Aseprite at native art resolution and exported cleanly via integer nearest-neighbor scaling (`scale = 2` for gameplay textures, `scale = 4` for shop/card previews where noted).

| Asset Category | Aseprite Source Size | Frames | Export Size (Production PNG) | Rendering Notes |
| --- | --- | --- | --- | --- |
| Bird Spritesheet | `22 × 18` px | 4 (`fly`) | `176 × 36` (`44 × 36` / frame) | Core body fits `12 × 10` art px (`24 × 20` logical px), matching `22 × 18` hitbox with expressive tail/crest/wing overhang |
| Bird Preview | `22 × 18` px (Frame 2) | 1 | `88 × 72` (`scale = 4`) | Crisp shop, wardrobe, leaderboard & loading card sprite |
| Scene Sky / Far / Mid | `200 × 260` px (layers in `200 × 300` scene) | 1 | `400 × 520` (`scale = 2`) | `far` and `mid` tile seamlessly at `x = 0 ↔ x = 199` |
| Scene Ground / Custom Ground | `200 × 40` px | 1 | `400 × 80` (`scale = 2`) | Seamlessly horizontal tiling at `x = 0 ↔ x = 199` |
| Scene & Custom Obstacles | `28 × 128` px | 1 | `56 × 256` (`scale = 2`) | Rows `0..13` (`0..27` @2x) = ornate architectural cap; rows `14..127` (`28..255` @2x) = tileable shaft rendered without vertical stretch |
| Scene Preview | `200 × 120` px | 1 | `200 × 120` | Cropped horizon composition featuring sky, far, mid, obstacle, and ground |
| Effect Preview Cards | `48 × 24` px | 1 | `96 × 48` (`scale = 2`) | Hand-drawn illustrated VFX cards for Shop & Wardrobe |
| In-Game Particle Atlas | `16 × 16` px / tile | multi | `16 × 16` / `32 × 32` | Pixel-art sprites for feathers, frost shards, embers, stars, puffs, sonic rings, sparks, petals, snowflakes, bubbles |
| Profile Avatars | `32 × 32` px | 1 | `64 × 64` (`scale = 2`) | True 32×32 character portraits (not scaled gameplay sprites) |
| Profile Frames | `32 × 32` px | 1 | `64 × 64` (`scale = 2`) | Transparent interior window so frames cleanly wrap any avatar |
| App Icons | `32 × 32` px | 1 | `64`, `192`, `512` px | Crisp SkyHop gilded sky-crest emblem |
| UI Icons / Medals / Badges | `16 × 16`, `24 × 24`, `128 × 32` px | 1 | `scale = 2` / `scale = 3` | Achievement icons (18), mode badges (4), flight medals (4), HUD icons, SKYHOP title crest |

---

## 3. Lighting, Outlines & Color System

### Lighting Rule
- **Primary Light Source:** Upper-Left (~10:30 o'clock).
- Highlights sit on top-left surfaces (bird crowns, upper wing curves, left pillar bevels, cloud tops, ground lip highlights).
- Cast shadows and ambient occlusion sit on bottom-right surfaces and directly under overhangs (beneath obstacle caps, beneath chins/wings, beneath turf lips).
- **No pillow shading.** Shading follows 3D volume, not distance from contour.

### Hue-Shifted Color Ramps
- Every material uses a **3–4 step hue-shifted ramp**: highlights shift warmer/yellower, midtones carry local saturation, shadows shift cooler toward plum, navy, or deep teal.
- **Master Foreground Ink:** `#1B1426` (deep twilight plum-indigo). Never pure `#000000`.
- **UI Cabinet Palette (harmonized with artwork):**
  - Cabinet Deep Ink: `#120E1D`
  - Cabinet Slate Base: `#1B162C`
  - Cabinet Panel Surface: `#26213E`
  - Cabinet Highlight Bevel: `#473F6E`
  - Parchment Cream Text: `#FFF6DF`
  - Soft Lavender Muted Text: `#B8B3D1`
  - Gilded Arcade Gold: `#F7BD3B` (shadow `#B66E14`, highlight `#FFF09C`)
  - Meadow Emerald Accent: `#43C968` (shadow `#1E7E43`)
  - Skyway Cerulean Accent: `#46B5F6` (shadow `#1F6CA8`)
  - Crimson Alert Accent: `#E64855` (shadow `#911F32`)

### Atmospheric Depth & Readability Hierarchy
1. **Sky Layer:** Lowest contrast, soft Bayer-dithered sky bands, gentle celestial anchors. No dark outlines.
2. **Far Parallax (`0.12–0.16×` scroll):** Desaturated atmospheric silhouette tinted toward the horizon hue. No dark outlines.
3. **Mid Parallax (`0.32–0.44×` scroll):** Moderate contrast, architectural & botanical storytelling details, colored internal edges only (no `#1B1426` ink).
4. **Obstacles & Ground (`1.0×` scroll):** High structural contrast, full `#1B1426` outer ink, crisp rim highlight on top-left edge, shadowed underside under every cap lip. Immediately distinguishable as solid hazards.
5. **Player Bird & Active VFX:** Highest saturation and crisp `#1B1426` 1px outline, high-contrast eye glint, and bright rim highlights so the player stays unmistakably readable on both sunlit meadows and midnight/space worlds.

---

## 4. Character Design & Animation Standard (15 Birds)

Every bird is authored in `art/birds/<slug>.aseprite` (`22 × 18`, 4 frames, `90 ms` each, tag `fly`) using structured layers:
- `tail_back` (tail feathers, headband ribbons, fire plumes)
- `body` (torso, belly, head, crest, beak, eye)
- `wing` (animated wing silhouette with feather/metal/crystal highlights)

**4-Frame Pose-to-Pose Flight Cycle:**
1. **Frame 1 — Upstroke Peak:** Wings swept high above the shoulder (`y - 3`), torso shifted down `1 px` (follow-through), tail lifted slightly.
2. **Frame 2 — Neutral Glide (Preview Frame):** Wings horizontal/poised at mid-body, balanced silhouette, clear focal eye & crest.
3. **Frame 3 — Power Downstroke:** Wings thrust strongly downward (`y + 3`), torso elevated `1 px` (lift impulse), tail tilted down, crest/scarf/flames streaming back.
4. **Frame 4 — Recovery Tuck:** Wings sweeping back up past mid-low (`y + 1`), compact energetic recovery flowing smoothly back into Frame 1.

**Silhouette Differentiation:** Every single one of the 15 flyers has a unique head/crest, beak/snout, tail, wing geometry, and material palette — zero simple recolors:
- `classic-sparrow`: Warm chestnut plumage, cream belly, tufted crown, jaunty short tail, amber beak.
- `bluebird`: Sleek aerodynamic cerulean body, swept crest, apricot breast, forked swallow-tail.
- `green-parrot`: Tall emerald macaw, crimson/gold crest, curved ivory hooked beak, long scarlet-gold tail.
- `pigeon`: Plump city-dove silhouette, slate-grey wings with twin bars, shimmering teal-violet neck band, coral beak & white cere.
- `duck`: Mallard profile with glossy emerald head, crisp white neck ring, chestnut breast, flat golden bill, blue speculum wing patch.
- `penguin`: Round tuxedo body, rosy cheek, golden crown accent, dangling orange feet, sleek navy flipper wings.
- `owl`: Broad round silhouette, prominent horned ear tufts, huge amber eyes, speckled buff breast, scalloped silent wings.
- `robot-bird`: Chamfered riveted steel chassis, glowing cyan antenna & visor, exhaust jet flame tail, articulated thruster wing.
- `skeleton-bird`: Crisp ivory skull, emerald soul-flame eye socket, exposed ribcage gaps, articulated phalange bone wing, vertebra tail.
- `ninja-bird`: Midnight shinobi cowl, fluttering crimson headband tails, fierce shadowed eyes, steel kunai beak, shuriken wing emblem.
- `ghost-bird`: Translucent seafoam/cyan ectoplasm body with tattered wispy tail trails and glowing spectral eyes.
- `phoenix`: Crimson-orange solar body, flickering golden flame crown, long sweeping molten tail plumes, glowing fire wings.
- `crystal-bird`: Sharp faceted diamond prism geometry, refracting sapphire/ice/amethyst crystal planes, shard crest & tail.
- `golden-bird`: Polished solid-gold champion plumage, specular glints, jeweled 3-point royal crown with ruby center, ornate tail plume.
- `cosmic-dragon`: Serpentine horned celestial drake, star-speckled indigo scales, glowing nebula magenta bat-wings, ivory fang, starry forked tail.

---

## 5. Obstacle Architecture & Non-Stretching Rendering

All 12 scene pillars + 4 standalone obstacle skins share an exact structural template (`28 × 128` art px → `56 × 256` @2x):
- **Rows `0..13` (`28 × 14` art px, `56 × 28` logical px):** Full-width (`x: 0..27`) ornate architectural cap with `#1B1426` outline, top-left highlight bevel, thematic motif trim, and cast shadow lip along row 13.
- **Rows `14..127` (`24 × 114` art px centered at `x: 2..25`, `48` logical px wide shaft):** Seamlessly vertically repeating architectural shaft with 2px inset from cap edges, crisp top-left highlight strip, thematic brickwork/fluting/nodes/conduits/magma veins, and right-side core shadow.

In `kaboomAdapter.ts`, pillars are rendered using **Cap + Tiled/Clipped Shaft** drawing (via UV quads):
- The cap ALWAYS renders at exact `56 × 28` logical pixels facing the gap (flipped vertically for the top obstacle).
- The shaft extends cleanly from the cap to the ceiling (`y = 0`) or ground (`y = 520`) without ever stretching or distorting a single pixel!

---

## 6. Asset Directory Structure

```text
art/                          # Editable Aseprite source files (.aseprite)
├── birds/                    # 15 animated 4-frame bird sprites
├── scenes/                   # 12 layered world files + 12 scene obstacle files
├── obstacles/                # 5 standalone obstacle skin files
├── grounds/                  # 4 standalone ground texture files
├── effects/                  # 14 effect preview cards + in-game particle sprites
├── avatars/                  # 6 32x32 portrait avatars
├── frames/                   # 5 32x32 avatar frames
├── icons/                    # App emblem icon source
└── ui/                       # Logo, medals, mode badges, 18 achievement icons, HUD icons

apps/web/public/assets/       # Exported production PNGs + preserved WAV audio
├── audio/                    # Original chiptune WAV SFX, BGM, and scene ambients
├── avatars/                  # 6 exported 64x64 avatars
├── birds/                    # 15 sheets (176x36, 4 frames) + 15 previews (88x72)
├── effects/                  # 14 effect previews (96x48) + particles/ sprites
├── frames/                   # 5 exported 64x64 frames
├── grounds/                  # 4 exported grounds (400x80)
├── icons/                    # favicon.png, icon-192.png, icon-512.png
├── obstacles/                # 5 exported obstacles (56x256)
├── scenes/                   # 12 × 6 exported scene PNGs (sky/far/mid/ground/obstacle/preview)
└── ui/                       # Logo, medals, mode badges, achievement icons, HUD badges
```

---

## 7. Quality Assurance Gate

Every major asset undergoes:
1. Authoring in Aseprite MCP using structured layers and hue-shifted palettes.
2. Inspection via `view_sprite` (zoomed with pixel grid) and `lint_sprite` / `get_color_stats`.
3. Iterative refinement whenever silhouette, shading, contrast, or tiling falls short.
4. Full in-game live browser visual QA across menus, gameplay states, shop, wardrobe, achievements, and multiple bird/world combinations via Playwright screenshots.
