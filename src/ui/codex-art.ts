import { ENEMIES } from '../game/data/enemies';
import { STAGES } from '../game/data/stages';
import type { BossTier, Enemy, EnemyConfig, EnemyType, StageTheme } from '../game/types';
import { drawEnemy } from '../render/enemies';

/**
 * Static foe and boss portraits for the Archive (codex) cards.
 *
 * `paintCodexArt(root)` finds every `canvas[data-codex-art]` under `root` and
 * draws the matching enemy with the game's own procedural art. Attribute
 * values are `foe:<EnemyType>` or `boss:<stageIndex>:<mini|final>`.
 *
 * Framing: each enemy is drawn once on a scratch canvas, the solid pixels are
 * measured, and the portrait is then scaled to fill its card box with a small
 * padding. Bounds are cached per key, so re-renders do not measure again.
 * Unknown keys, hidden canvases, and environments without a 2D context are
 * ignored safely.
 */

/** Logical drawing box that matches the canvas width/height attributes. */
const LOGICAL_WIDTH = 144;
/** Square scratch canvas used to measure the real painted bounds. */
const MEASURE = 384;
const MEASURE_CENTER = MEASURE / 2;
/** Alpha cutoff that skips faint glows but keeps bodies, shadows, and embers. */
const ALPHA_CUTOFF = 64;
/** Fixed preview pose values so every portrait is deterministic. */
const PREVIEW_AGE = 1.4;
const PREVIEW_TIME = 0.7;
/** Empty border around the painted content, as a share of the card box. */
const PAD_FRACTION = 0.06;

interface BoundingBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

interface Portrait {
  enemy: Enemy;
  theme: StageTheme;
}

export type CodexArtKey =
  | { kind: 'foe'; id: EnemyType }
  | { kind: 'boss'; stageIndex: number; tier: BossTier };

/** Reads `foe:<id>` or `boss:<stageIndex>:<mini|final>`; null for unknown keys. */
export function parseCodexArtKey(key: string): CodexArtKey | null {
  const parts = key.split(':');
  if (parts[0] === 'foe' && parts.length === 2) {
    const id = parts[1];
    if (id === 'boss' || !Object.prototype.hasOwnProperty.call(ENEMIES, id)) return null;
    return { kind: 'foe', id: id as EnemyType };
  }
  if (parts[0] === 'boss' && parts.length === 3) {
    const tierKey = parts[2];
    if (tierKey !== 'mini' && tierKey !== 'final') return null;
    if (!/^\d+$/.test(parts[1])) return null;
    const stageIndex = Number(parts[1]);
    if (!STAGES[stageIndex]) return null;
    return { kind: 'boss', stageIndex, tier: tierKey };
  }
  return null;
}

const FALLBACK_BOX: BoundingBox = { cx: MEASURE_CENTER, cy: MEASURE_CENTER, w: 210, h: 210 };
const boxCache = new Map<string, BoundingBox>();
let scratch: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

/** Stable pseudo-random seed per enemy key, so idle poses differ but repeat. */
function seedForKey(key: string): number {
  let hash = 17;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) % 9973;
  return hash % 1000;
}

function makePreviewEnemy(
  cfg: EnemyConfig,
  name: string,
  radius: number,
  isBoss: boolean,
  bossTier: BossTier | null,
  seed: number,
): Enemy {
  const maxHp = 1000;
  const shield = cfg.shieldPct && cfg.shieldPct > 0 ? Math.round(maxHp * cfg.shieldPct) : 0;
  return {
    id: 1,
    type: cfg.id,
    name,
    x: 0,
    y: 0,
    radius,
    hp: maxHp,
    maxHp,
    speed: cfg.speed,
    damage: cfg.damage,
    attackInterval: cfg.attackInterval,
    attackTimer: cfg.attackInterval,
    xp: cfg.xp,
    shardValue: cfg.shardValue,
    ranged: cfg.ranged === true,
    stopFraction: cfg.stopFraction ?? 0.45,
    projectileSpeed: cfg.projectileSpeed ?? 250,
    isBoss,
    bossTier,
    inPosition: true,
    hitFlash: 0,
    slowTime: 0,
    slowFactor: 0,
    burnTime: 0,
    burnDps: 0,
    burnTick: 0,
    births: 0,
    age: PREVIEW_AGE,
    seed,
    wobble: 0,
    dead: false,
    damageReduction: cfg.damageReduction ?? null,
    suicide: cfg.suicide === true,
    support: cfg.support === true,
    blinkEvery: cfg.blinkEvery ?? 0,
    blinkDistance: cfg.blinkDistance ?? 0,
    blinkTimer: 0,
    ward: shield,
    wardMax: shield,
    wardTime: 0,
    abilities: null,
    abilityTimers: [],
    casting: null,
    enraged: false,
    phase: 1,
    phase2Abilities: [],
    phase3Abilities: [],
  };
}

/** Turns an art key into draw data. */
function resolvePortrait(key: string): Portrait | null {
  const parsed = parseCodexArtKey(key);
  if (!parsed) return null;
  if (parsed.kind === 'foe') {
    const cfg = ENEMIES[parsed.id];
    return {
      enemy: makePreviewEnemy(cfg, cfg.name, cfg.radius, false, null, seedForKey(key)),
      theme: STAGES[0].theme,
    };
  }
  const stage = STAGES[parsed.stageIndex];
  const cfg = ENEMIES.boss;
  const radius = cfg.radius * (parsed.tier === 'mini' ? 0.84 : 1);
  const name = parsed.tier === 'mini' ? stage.miniBossName : stage.bossName;
  return {
    enemy: makePreviewEnemy(cfg, name, radius, true, parsed.tier, seedForKey(key)),
    theme: stage.theme,
  };
}

/** Draws the enemy in scratch-canvas coordinates (origin at the center). */
function drawPortrait(ctx: CanvasRenderingContext2D, portrait: Portrait): void {
  ctx.save();
  ctx.translate(MEASURE_CENTER, MEASURE_CENTER);
  drawEnemy(ctx, portrait.enemy, { time: PREVIEW_TIME, theme: portrait.theme, shapeCues: false });
  ctx.restore();
}

function getScratchContext(doc: Document): CanvasRenderingContext2D | null {
  if (!scratch || scratch.ownerDocument !== doc) {
    scratch = doc.createElement('canvas');
    scratch.width = MEASURE;
    scratch.height = MEASURE;
    scratchCtx = scratch.getContext('2d', { willReadFrequently: true });
  }
  return scratchCtx;
}

/** Paints the enemy on the scratch canvas and returns its solid-pixel bounds. */
function measurePortrait(doc: Document, key: string, portrait: Portrait): BoundingBox {
  const cached = boxCache.get(key);
  if (cached) return cached;
  const ctx = getScratchContext(doc);
  if (!ctx) return FALLBACK_BOX;

  let box = FALLBACK_BOX;
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, MEASURE, MEASURE);
    drawPortrait(ctx, portrait);
    const data = ctx.getImageData(0, 0, MEASURE, MEASURE).data;
    let minX = MEASURE;
    let minY = MEASURE;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < MEASURE; y++) {
      let index = (y * MEASURE) * 4 + 3;
      for (let x = 0; x < MEASURE; x++, index += 4) {
        if (data[index] < ALPHA_CUTOFF) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX >= minX && maxY >= minY) {
      box = {
        cx: (minX + maxX + 1) / 2,
        cy: (minY + maxY + 1) / 2,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
      };
    }
  } catch {
    // Keep the fallback box if measuring is blocked (for example, a tainted canvas).
  }
  boxCache.set(key, box);
  return box;
}

/** Reads the displayed size of the canvas; 0 when it is hidden or not laid out. */
function cssSize(canvas: HTMLCanvasElement): { w: number; h: number } {
  const rect = canvas.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0 ? { w: rect.width, h: rect.height } : { w: 0, h: 0 };
}

function paintOne(canvas: HTMLCanvasElement, key: string): void {
  const portrait = resolvePortrait(key);
  if (!portrait) return;
  const doc = canvas.ownerDocument;
  if (!doc) return;
  const view = doc.defaultView;
  const size = cssSize(canvas);
  if (size.w <= 0 || size.h <= 0) return; // Hidden or not laid out yet.
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = Math.min(3, Math.max(1, view?.devicePixelRatio || 1));
  const bw = Math.max(1, Math.round(size.w * dpr));
  const bh = Math.max(1, Math.round(size.h * dpr));
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;

  const box = measurePortrait(doc, key, portrait);
  const logicalW = LOGICAL_WIDTH;
  const logicalH = LOGICAL_WIDTH * (size.h / size.w);
  const padX = logicalW * PAD_FRACTION;
  const padY = logicalH * PAD_FRACTION;
  const scale = Math.min((logicalW - padX * 2) / box.w, (logicalH - padY * 2) / box.h);
  const fit = Number.isFinite(scale) && scale > 0 ? scale : 1;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, bw, bh);
  ctx.setTransform(bw / logicalW, 0, 0, bh / logicalH, 0, 0);
  // Scratch point `box.cx, box.cy` lands in the middle of the card box.
  ctx.translate(logicalW / 2 - box.cx * fit, logicalH / 2 - box.cy * fit);
  ctx.scale(fit, fit);
  drawPortrait(ctx, portrait);
}

export function paintCodexArt(root: ParentNode): void {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const canvases = root.querySelectorAll<HTMLCanvasElement>('canvas[data-codex-art]');
  canvases.forEach((canvas) => {
    const key = canvas.getAttribute('data-codex-art');
    if (!key) return;
    try {
      paintOne(canvas, key);
    } catch {
      // One bad portrait must never break the Archive screen.
    }
  });
}
