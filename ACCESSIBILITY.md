# Accessibility Statement

We are committed to making **SKYHOP Arcade**—across its web interface, customizable gameplay settings, audio controls, and mobile PWA experience—accessible and enjoyable for as many players as possible.

---

## Conformance Standard & Status

- **Target Standard:** [WCAG 2.1 Level AA](https://www.w3.org/TR/WCAG21/) for application UI (menus, settings, auth, shop, wardrobe, leaderboards, profiles, and account pages), alongside practical game accessibility accommodations for the 2D arcade canvas.
- **Current Status:** **Partially conformant** with WCAG 2.1 Level AA. Dedicated accessibility controls (Reduced Motion, High Contrast, custom key bindings, and independent audio mixing) are built into the app, while specific UI and gameplay limitations are tracked under [Known Limitations](#known-limitations).

---

## Scope

| Surface | Location | Description |
| :--- | :--- | :--- |
| **Application Shell & Pages** | `apps/web/src/components/`, `apps/web/src/pages/` | Navigation, Main Menu, Mode Select, Shop, Wardrobe, Leaderboards, Missions, Achievements, Friends, Settings, Account, Info & Admin pages |
| **2D Arcade Gameplay Canvas** | `apps/web/src/pages/PlayPage.tsx`, `apps/web/src/engine/kaboomAdapter.ts` | Kaboom.js 60 TPS flight viewport, HUD strip, and Pause / Results overlays |
| **Audio Subsystem** | `apps/web/src/audio/audioManager.ts` | Procedural chiptune music, SFX, and scene ambience |
| **PWA & Mobile Shell** | `apps/web/index.html`, `apps/web/public/manifest.webmanifest` | Responsive layout, touch input, and offline practice support |

---

## Implemented Accessibility Measures

### Built-In Player Settings (`/settings`)
All accessibility preferences persist to the player's account (or browser storage in Guest mode):
- **Reduced Motion (`reducedMotion`):** Applies `.reduced-motion` to disable CSS animations/transitions and disables in-game decorative particles, weather FX, collision screen shake, and death flash without altering deterministic 60 TPS physics.
- **High Contrast Arcade Theme (`highContrast`):** Switches UI variables to pure black (`#000000`) backgrounds, white (`#ffffff`) text/borders (**21:1**), and bright yellow (`#ffee00`) accents (**16.48:1**).
- **Independent Sensory Controls:** Separate toggles for **Collision Screen Shake**, **Mobile Haptic Vibration**, and **Live FPS Counter**.
- **4-Channel Audio Mixer:** Individual 0–100% sliders (`<label htmlFor>`) for **Master Volume**, **Arcade Music**, **Sound Effects**, and **Scene Ambience**, plus a **Test Sound** button and in-game **BGM: ON/OFF** toggle.
- **Customizable Key Bindings & Multiple Input Modes:** Rebindable **Flap** (default `Space`; also supports `ArrowUp`, `W`, mouse click, and touch tap) and **Pause** (default `Escape`; also `P`). Includes **Zen** mode for relaxed unranked practice and an optional **3-2-1 Countdown** before flight.

### Semantic Structure, ARIA & Visual Contrast
- **Landmarks & Controls:** Declares `<html lang="en">` with `<header>`, `<nav aria-label="Main navigation">`, `<main>`, and `<footer>`; mobile drawer toggle exposes `aria-expanded` and `aria-label="Toggle navigation menu"`.
- **Live Feedback:** Toast notification stack uses `aria-live="polite"` with `role="status"` items and `aria-label="Dismiss notification"` buttons.
- **Widget Semantics:** Shop categories use `role="tablist"` (`aria-label="Cosmetic categories"`), Inventory dropdowns include `aria-label`, and `CosmeticPreviewStage` exposes descriptive `aria-label` text.
- **Default Contrast & Focus Rings:** Default dark cabinet palette provides strong text contrast (`#fef8e6` on `#121629`: **16.87:1**; `#fef8e6` on `#1c2340`: **14.51:1**; `#b8c2dc` on `#1c2340`: **8.64:1**; `#f5b935` on `#1c2340`: **8.71:1**; primary gold button: **10.13:1**), with visible `3px solid #f5b935` `:focus-visible` outlines on buttons, links, selects, and inputs.

---

## Known Limitations

We are aware of the following accessibility gaps and welcome contributions to address them:

1. **Mobile Pinch-to-Zoom Disabled (`apps/web/index.html`):** The viewport meta tag sets `maximum-scale=1.0, user-scalable=no`, which blocks browser pinch-zoom on mobile devices (WCAG 1.4.4).
2. **OS Reduced-Motion Preference Not Auto-Detected (`apps/web/src/store/AppContext.tsx`):** `reducedMotion` defaults to `false` and must currently be enabled manually in `/settings` rather than initializing from `prefers-reduced-motion: reduce`.
3. **Canvas Gameplay Barriers (`PlayPage.tsx`, `kaboomAdapter.ts`):** Real-time 60 TPS obstacle navigation on the HTML5 canvas is visually driven and does not provide screen-reader spatial narration, audio cues for obstacle gap height, or adjustable game-speed multipliers (Hardcore mode also disables pausing).
4. **Destructive Button Contrast (`apps/web/src/index.css`):** `.pixel-btn-red` (`#ffffff` on `#e84545`) measures **3.91:1**, below the 4.5:1 WCAG AA threshold for normal/small text.
5. **Focus Management & Labeling Gaps:**
   - `Layout.tsx` lacks a "Skip to main content" link and sets `focus-visible:outline-none` on the header brand link.
   - `PlayPage.tsx` Pause and Results overlays do not yet use `role="dialog"` / `aria-modal="true"`, trap `Tab` focus, or return focus on close.
   - `AccountPage` (`SettingsAccountPages.tsx`) form inputs rely on `placeholder` text without explicit `<label>` elements.
   - Key capture in `/settings` binds `Escape` instead of cancelling rebind capture.
6. **No Automated Accessibility Gate in CI:** Playwright E2E specs (`apps/web/e2e/full-journey.spec.ts`) do not yet run automated axe-core audits.

---

## Accessibility Guidelines for Contributors

When updating `apps/web/`:
- Use native `<button>`, `<a href>`, `<label htmlFor>`, and landmark elements; avoid clickable `<div>` controls.
- Maintain visible `:focus-visible` outlines and WCAG AA contrast (`>= 4.5:1` normal text, `>= 3:1` large text/UI boundaries) in both Default and High Contrast themes.
- Ensure any new visual animation, particle, or camera effect respects `activeSettings.reducedMotion` and `.reduced-motion`.
- Keep all menus, shop/wardrobe interactions, and settings operable via keyboard alone.

---

## Testing & Verification

Before merging UI changes:
1. **Keyboard pass:** Navigate menus, `/shop`, `/inventory`, `/settings`, and `/play` using only `Tab`, `Shift+Tab`, `Enter`, `Space`, and `Escape`.
2. **Accessibility modes:** Toggle **High Contrast** and **Reduced Motion** in `/settings` and verify readability and suppressed particle/shake effects during gameplay.
3. **Audio isolation:** Verify each mixer channel in `/settings` mutes cleanly at `0%` without breaking gameplay.
4. **Screen reader & zoom:** Check navigation, toasts, and form labels with VoiceOver, NVDA, or Orca and test desktop layout at **200% zoom**.

---

## Feedback & Reporting Accessibility Barriers

If you encounter an accessibility barrier in SKYHOP Arcade:
- **GitHub Issues:** Open an issue at [github.com/MossaJehad/kaboom-web-game/issues](https://github.com/MossaJehad/kaboom-web-game/issues) using the **Accessibility issue** template (`accessibility` label).
- **Direct Contact:** Email `moosa.jehad65@gmail.com`.

Please include the affected page or game mode, reproduction steps, active accessibility settings (High Contrast, Reduced Motion, custom keybinds), and your browser/OS/assistive technology.
