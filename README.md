# Arcane Bastion

**An idle wall-defense roguelike for the browser.** Twenty waves. One wall. An oath that outlasts the night.

[Play the latest preview build](https://arcane-bastion-1xzkfr-preview.freebuff.site) (hosted on Freebuff Sites) — no install and no account needed.

Arcane Bastion is a mobile-first roguelike that runs fully in the browser and installs as an offline app. You hold one bastion wall against the arcane rift. Your spells cast on their own. You pick an Oath before each run, choose a card at every level-up, and tap foes to mark them as priority targets. Every run earns Arcane Shards for permanent upgrades, so even a lost run moves you forward.

The game has no runtime dependencies, no backend, and no external art, audio, or fonts. Every visual, sound, icon, and share image is generated in code. Progress stays on your device.

| Main menu | Gameplay |
| --- | --- |
| ![Arcane Bastion main menu](docs/screenshot.jpg) | ![Wave 2 on Stage 1: The Ashen Gate](docs/gameplay.jpg) |

## Highlights

- **30 stages, 20 waves each.** Every stage has a mini-boss at waves 5 and 15 and a stage boss at wave 20. Each stage has its own theme, boss names, and boss abilities. Many stages add a weather layer (rain, ash, snow, embers, or motes).
- **6 Oaths.** Three are offered at the start of each run: Embers, Rime, Storms, Dawn, Echoes, and Wards. Each Oath grants its signature spell, a passive bonus, and makes matching boons appear more often in drafts.
- **8 spells, 4 slots, 2 evolutions each.** Arcane Bolt, Fireball, Frost Nova, Chain Lightning, Dawn Aegis, Runic Sigil, Void Lance, and Runic Sentry. Spells level up from 1 to 5. At level 5 you pick one of two evolutions that changes how the spell plays.
- **A draft on every level-up.** Each level-up pauses the run and offers three cards: new spells, spell upgrades, evolutions, wall boons, and utility boons. A reroll redraws all three cards.
- **12 foe types and 60 boss entries.** Swarm Imps, Stone Golems, Shadow Archers, Moonward Knights, Cinder Husks, Tide Acolytes, Rift Stalkers, Rift Broods, Rift Wraiths, Rift Bulwarks, Dread Bannerets, and Rift Matrons. Bosses change tactics at 66% and 33% health.
- **Stage rules and Threat I–V.** Six rule modifiers (Frenzy, Rift Ward, Rift Step, Twin Volley, Leeching, Drowned) change how a stage plays. Clear a stage to unlock Threat levels. Each Threat step adds one more rule and raises enemy health, enemy damage, and Shard payouts.
- **Endless Rift.** Clear Stage 30 to unlock it. Waves never stop. Every five cleared waves adds a rule, a new boss art, or a choice of boon. The game keeps a local top-five best list.
- **Workshop and Ascension.** Ten permanent upgrades bought with Arcane Shards. When every upgrade is at maximum level, Ascension opens: 25 levels of permanent bonuses and a choice of one perk (ten in total) every fifth level.
- **Six cosmetic bastion styles.** New wall stone, banners, and share-card frame. Looks never change the fight.
- **Archive and Records.** The Archive tracks every foe, boss, rule, and spell you have met; foes and bosses show portraits drawn on Canvas. Records keeps career totals, win rates by Oath and spell, and your last 20 runs.
- **Share cards.** Share a finished run as a 1080×1350 summary image, drawn on the fly. Runs and career stats can also be shared as short text.
- **Helpful extras.** A defeat review shows which foes hurt the wall, the worst wave, and one tip for next time. A damage meter shows damage and DPS by source. Tapping an equipped spell opens a live stat sheet.
- **Comfort settings.** Text size, high contrast, reduced effects, a battery saver with a 30 fps cap, and shape cues for enemy shots and boss warnings. Keys `1` `2` `3` pick cards in drafts and `R` rerolls.
- **Installable and offline.** Add the game to a home screen and play without a network. A new build waits for your tap on **Reload**; the game never reloads itself during a run.

## How to play

1. **Pick your battlefield.** Choose an unlocked stage. After you clear a stage, you can raise its Threat level for tougher foes and more Shards. Press **Begin Run**, or **Continue Run** to resume a saved run.
2. **Swear an Oath.** Choose one of three offered Oaths. You start with Arcane Bolt, the Oath's signature spell, and the Oath's passive. The Workshop upgrades Second Attunement and Focused Attunement add a second starting spell.
3. **Let the spells cast, and aim them.** Spells fire on their own. Tap any enemy to mark it as your priority target; tap it again to clear the mark. Mark dangerous foes first: Tide Acolytes heal, Dread Bannerets shield, and Rift Matrons birth Swarm Imps.
4. **Draft on every level-up.** Kills give experience. Each level-up pauses the game and offers three cards. Pick one, or reroll the offer.
5. **Hold the wall for 20 waves.** Foes that reach the wall deal damage. If Wall HP reaches 0, the run ends. Clear wave 20 to win the stage, unlock the next stage, and earn extra Shards.
6. **Grow stronger between runs.** Spend Shards in the Workshop, then take on Threat levels, Ascension, and the Endless Rift.

A few tips:

- A level-5 spell offers two evolutions. Read both: each changes the spell's role, not only its numbers.
- Bosses stop and a ring closes under them before an attack lands. Keep wall healing ready.
- Every loss shows a defeat review with the top sources of wall damage and a tip for the next run.

## Tech stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript 7 (`strict`), no runtime dependencies |
| UI | DOM and CSS, one app controller in `src/ui/app.ts`, inline SVG icons |
| Battlefield | HTML Canvas 2D, a 720-unit-wide world scaled to the viewport |
| Build | Vite 8 |
| PWA and offline | vite-plugin-pwa 2 (Workbox service worker and web app manifest) |
| Audio | Web Audio API; all sound effects and music are synthesized at runtime |
| Art and assets | No external files: enemies, bosses, scenes, and archive portraits are drawn in code; PWA icons come from a zero-dependency Node script |
| Saves | `localStorage`, versioned and sanitized on load, with JSON export and import |
| Checks and balance | `scripts/checks.ts` assertion suite and two headless simulators that run the real game engine |
| Hosting | Static `dist/` output; optional static-asset worker for Freebuff Sites (`deploy.json`, `worker/index.js`) |

- The game logic in `src/game/` is plain TypeScript and never touches the DOM. The same engine runs in the browser, in the check script, and in both simulators.
- The app uses no UI framework and no runtime packages. `package.json` lists only three dev dependencies: TypeScript, Vite, and vite-plugin-pwa.
- Updates use `registerType: 'prompt'`. When a new build is ready, the menu shows a banner and the HUD shows a **Reload** button. The app saves the active run before it reloads, so an update never wipes a run in progress.
- The game is designed mobile-first for portrait screens and has no horizontal overflow down to 320 px wide.

## Project structure

```text
index.html             HTML entry: PWA meta tags, favicon, app mount
package.json           Scripts and dev dependencies
package-lock.json      Locked dependency versions
tsconfig.json          TypeScript compiler options
vite.config.ts         Vite and PWA manifest/Workbox config
deploy.json            Freebuff Sites deploy manifest
sites.json             Freebuff Sites site id and preview URL
README.md              This file
docs/                  README screenshots (main menu, gameplay)
public/                Favicon and PWA icons
src/
  main.ts              Entry point, service worker registration, update/reload flow
  styles.css           All UI styles: layout, themes, comfort modes, breakpoints
  game/                Pure simulation (no DOM, no browser APIs)
    engine.ts          Run simulation: waves, spawning, spells, enemies, bosses
    draft.ts           Level-up card pool, rolls, rerolls, evolution hints
    formulas.ts        Shared balance formulas (HP, damage, cooldowns, XP, Shards)
    save.ts            Permanent save schema, sanitizing, migration, import/export
    run-save.ts        In-progress run snapshot (serialize and restore)
    ascension.ts       Ascension levels, perks, costs
    endless.ts         Endless Rift milestones, rules, boss arts, bests
    goals.ts           "Next goal" hint shown on the menu
    history.ts         Run history, career stats, share text
    codex.ts           Archive tracking and counts
    damage-meter.ts    Damage and DPS by source
    defeat-review.ts   Defeat summary and tips
    spell-info.ts      Stat-sheet rows for each spell
    audio.ts           Web Audio synthesizer for sound effects and music
    types.ts           Shared types and constants
    data/              Balance tables and content
      stages.ts        All 30 stages: waves, bosses, boss kits, themes
      spells.ts        8 spells, 5 levels each, two level-5 evolutions each
      enemies.ts       12 foe archetypes and boss base stats
      oaths.ts         6 run-start Oaths
      rules.ts         6 stage rules and the Threat rule list
      workshop.ts      10 Workshop upgrades, utility boons, Heirloom cards
      bastion-styles.ts  6 cosmetic wall and banner styles
  render/              Canvas 2D battlefield drawing
    renderer.ts        Battlefield rendering: projectiles, particles, effects
    enemies.ts         Procedural enemy and boss drawing
    scene.ts           Background, wall, weather, and stage motifs
    draw.ts            Small shared drawing helpers
  ui/
    app.ts             Screens, HUD, modals, input, run loop, settings
    codex-art.ts       Archive portrait painter
    icons.ts           Inline SVG icon set
    share-card.ts      1080×1350 Canvas share image renderer
scripts/
  checks.ts            Assertion suite
  balance-sim.ts       Seeded win-rate simulator
  progression-sim.ts   Seeded Stage 1 to Stage 30 career simulator
  sim-lib.ts           Simulator helpers: seeded RNG, presets, auto-draft
  generate-icons.mjs   Zero-dependency PWA icon generator
worker/index.js        Static asset worker (forwards requests to env.ASSETS)
```

## Getting started

Requirements: Node.js 20.19+ or 22.12+ (required by Vite 8 and vite-plugin-pwa 2) and npm.

```bash
npm ci            # install from the lockfile
npm run dev       # start the dev server at http://localhost:3000
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server on port 3000 |
| `npm run build` | Typecheck and build the production PWA into `dist/` |
| `npm run preview` | Serve the built `dist/` folder on port 4173 |
| `npm run typecheck` | Run the TypeScript compiler with no emit |
| `npm run test` | Run the assertion suite in Node |
| `npm run sim` | Run the balance simulator: win rates by stage, Threat, and build preset |
| `npm run sim:progress` | Run the progression simulator: fresh saves from Stage 1 to Stage 30 |
| `npm run check` | Run typecheck, checks, and both simulators |
| `npm run icons` | Regenerate the PWA icons in `public/icons/` |

The check and simulator scripts are bundled with Rolldown (shipped with Vite) and run directly in Node. They import the real game engine, so balance numbers and regression checks stay in sync with the browser build.

## Saves, offline use, and updates

- Saves live in `localStorage` on the device. There is no server and no account, and the game sends nothing to a third party.
- `arcane-bastion-save-v1` holds permanent progress: Shards, Workshop and Ascension levels, records, history, Archive, settings, and styles. Its schema is version 2, and saves from the older 10-wave format are migrated on load.
- `arcane-bastion-run-v1` holds a snapshot of the run in progress. The game saves it between waves and when the app goes to the background, then restores it with **Continue Run**. Invalid or outdated snapshots fall back safely instead of breaking the menu.
- Settings → Save/Load exports the save as JSON and imports a backup on the same or another device.
- The service worker precaches the app shell. After the first load, the game works offline and can be installed with **Install app** (or **Add to Home Screen** on iOS). The web app manifest also adds a **Begin run** app shortcut (`/?action=run`).
- A new build never reloads an open run by itself. The app checks for updates while it is open, shows **New version ready — Reload**, and saves the run before the reload starts.

## Checks and balance simulators

- **Checks (`npm run test`)** run 149 assertions against the engine, draft logic, save loading and migrations, run snapshots, the Archive, share cards, and UI templates.
- **Balance simulator (`npm run sim`)** plays preset builds with seeded randomness through the real engine and prints win rates, average wave reached, and average run time for each stage, Threat, and preset. Restrict the table with `SIM_STAGES=0,1` (0-based stage numbers) or `SIM_THREAT=5`.
- **Progression simulator (`npm run sim:progress`)** plays fresh careers from Stage 1 to Stage 30 with the real Workshop costs and a fixed spending policy, then reports attempts, upgrade levels, and Shards per stage. Set the number of careers with `PROGRESS_CAREERS=10`.

## Deployment

`npm run build` writes a self-contained static site to `dist/`: `index.html`, hashed JS and CSS, `sw.js`, `manifest.webmanifest`, and icons. Deploy `dist/` to any static host that serves `index.html` as the fallback for unknown paths. Asset paths and the manifest scope assume the site root.

This repository also includes a manifest for Freebuff Sites:

- `deploy.json` sets `worker/index.js` as the entry point, `dist` as the assets directory, and `spa: true`.
- `worker/index.js` only forwards each request to `env.ASSETS.fetch(request)`.

A preview build is published on Freebuff Sites, at the link at the top of this file and in the repository homepage.

## License

No license file has been added yet.
