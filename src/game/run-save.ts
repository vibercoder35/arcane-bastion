import type { GameState } from './types';
import { STAGES } from './data/stages';

/**
 * Snapshot of the run in progress. It lives under its own storage key so the
 * meta save (and its JSON backups) stay small and simple.
 */
export const RUN_KEY = 'arcane-bastion-run-v1';
export const RUN_SAVE_VERSION = 1 as const;

export interface RunSnapshot {
  version: typeof RUN_SAVE_VERSION;
  savedAt: number;
  state: GameState;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/** Turns the live run into JSON text. Nova hit sets become number arrays. */
export function serializeRun(state: GameState, now = Date.now()): string {
  const snapshot: RunSnapshot = {
    version: RUN_SAVE_VERSION,
    savedAt: now,
    state: {
      ...state,
      novas: state.novas.map((nova) => ({ ...nova, hit: Array.from(nova.hit) as unknown as Set<number> })),
    },
  };
  return JSON.stringify(snapshot);
}

/**
 * Reads a run snapshot back. Returns null when the text is missing, damaged,
 * or from an unknown version, so a bad snapshot can never break the menu.
 */
export function deserializeRun(raw: string | null): RunSnapshot | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const data = parsed as Record<string, unknown>;
  if (data.version !== RUN_SAVE_VERSION) return null;
  const state = data.state as Record<string, unknown> | undefined;
  if (!state || typeof state !== 'object') return null;
  if (state.phase !== 'playing' && state.phase !== 'levelup') return null;
  if (typeof state.stageIndex !== 'number' || !Number.isFinite(state.stageIndex)) return null;
  if (state.stageIndex < 0 || state.stageIndex > STAGES.length - 1) return null;
  if (typeof state.wave !== 'number' || !Number.isFinite(state.wave)) return null;
  if (!Array.isArray(state.spells) || state.spells.length === 0) return null;
  if (!Array.isArray(state.enemies) || !Array.isArray(state.spawnQueue)) return null;
  if (!Array.isArray(state.playerProjectiles) || !Array.isArray(state.enemyProjectiles)) return null;
  if (!Array.isArray(state.novas) || !state.mods || typeof state.mods !== 'object') return null;
  if (typeof state.wallHp !== 'number' || typeof state.wallMaxHp !== 'number') return null;
  if (typeof state.worldH !== 'number' || typeof state.wallTop !== 'number') return null;
  if (state.phase === 'levelup' && !Array.isArray(state.draft)) return null;

  // Fields added after the first snapshots: fill safe defaults.
  if (!Array.isArray(state.sigils)) state.sigils = [];
  if (!Array.isArray(state.firePools)) state.firePools = [];
  if (!Array.isArray(state.pickedCards)) state.pickedCards = [];
  if (!Array.isArray(state.takenCards)) state.takenCards = [];
  if (!Array.isArray(state.sentries)) state.sentries = [];
  if (typeof state.threat !== 'number') state.threat = 0;
  if (typeof state.endless !== 'boolean') state.endless = false;
  if (typeof state.wallLost !== 'boolean') state.wallLost = false;
  if (!('oath' in state)) state.oath = null;
  if (!Array.isArray(state.endlessRules)) state.endlessRules = [];
  if (typeof state.wallCurseTime !== 'number') state.wallCurseTime = 0;
  if (typeof state.wallCurseDps !== 'number') state.wallCurseDps = 0;
  if (typeof state.wallCurseTick !== 'number') state.wallCurseTick = 0;
  if (typeof state.fieldTop !== 'number' || !Number.isFinite(state.fieldTop)) state.fieldTop = 0;
  if (typeof state.bossFieldTop !== 'number' || !Number.isFinite(state.bossFieldTop)) {
    state.bossFieldTop = state.fieldTop;
  }
  if (!state.damageBySource || typeof state.damageBySource !== 'object' || Array.isArray(state.damageBySource)) {
    state.damageBySource = {};
  }
  // Defeat review tracking (added after the first snapshots).
  if (!state.wallDamageByEnemy || typeof state.wallDamageByEnemy !== 'object' || Array.isArray(state.wallDamageByEnemy)) {
    state.wallDamageByEnemy = {};
  }
  if (!state.wallBreachesByEnemy || typeof state.wallBreachesByEnemy !== 'object' || Array.isArray(state.wallBreachesByEnemy)) {
    state.wallBreachesByEnemy = {};
  }
  if (!Array.isArray(state.wallDamageByWave)) {
    state.wallDamageByWave = [];
  } else {
    state.wallDamageByWave = (state.wallDamageByWave as unknown[]).map((value) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0,
    );
  }
  {
    const mods = state.mods as unknown as Record<string, unknown>;
    if (typeof mods.wallDamageMult !== 'number' || !Number.isFinite(mods.wallDamageMult)) mods.wallDamageMult = 1;
    if (typeof mods.secondWindFrac !== 'number' || !Number.isFinite(mods.secondWindFrac)) mods.secondWindFrac = 0;
    if (mods.secondWindUsed !== true) mods.secondWindUsed = false;
  }

  const s = state as unknown as GameState;
  // Runic Sigil fields added with the snare-rune rework: waiting sigils from older
  // snapshots get safe defaults and drop legacy fields. Spent sigils are dropped,
  // but a triggered Resonance rune that still waits for its echo is kept.
  s.sigils = s.sigils
    .filter((sigil) => sigil.life > 0 && (sigil.triggered !== true || positiveNumber(sigil.echoTimer, 0) > 0))
    .map((sigil) => ({
      id: sigil.id,
      x: sigil.x,
      y: sigil.y,
      radius: sigil.radius,
      damage: sigil.damage,
      age: sigil.age,
      life: sigil.life,
      armTime: sigil.armTime,
      slowAmount: positiveNumber(sigil.slowAmount, 0.3),
      slowDuration: positiveNumber(sigil.slowDuration, 2),
      echoBlasts: Math.floor(positiveNumber(sigil.echoBlasts, 0)),
      echoDelay: positiveNumber(sigil.echoDelay, 0.8),
      echoTimer: positiveNumber(sigil.echoTimer, 0),
      triggered: sigil.triggered === true,
    }));
  s.novas = s.novas.map((nova) => ({
    ...nova,
    kind: nova.kind === 'dawn' ? 'dawn' : 'frost',
    shatterBonus: typeof nova.shatterBonus === 'number' ? nova.shatterBonus : 0,
    healOnHit: typeof nova.healOnHit === 'number' ? nova.healOnHit : 0,
    hit: new Set<number>(
      Array.isArray(nova.hit)
        ? (nova.hit as unknown as number[])
        : nova.hit instanceof Object
          ? Object.values(nova.hit as unknown as Record<string, number>)
          : [],
    ),
  }));
  for (const projectile of s.playerProjectiles) {
    if (projectile.kind === 'bolt' && typeof projectile.pierce !== 'number') projectile.pierce = 0;
    if (projectile.kind === 'bolt' && !projectile.source) projectile.source = 'arcaneBolt';
    if (projectile.kind === 'fireball') {
      if (typeof projectile.poolDps !== 'number') projectile.poolDps = 0;
      if (typeof projectile.poolDuration !== 'number') projectile.poolDuration = 0;
      if (typeof projectile.poolRadius !== 'number') projectile.poolRadius = 0;
    }
  }
  for (const spell of s.spells) {
    if (spell.level >= 5 && !spell.evolution) spell.evolution = 'a';
  }
  for (const enemy of s.enemies) {
    if (typeof enemy.phase !== 'number') enemy.phase = enemy.enraged ? 3 : 1;
    if (!Array.isArray(enemy.phase2Abilities)) enemy.phase2Abilities = [];
    if (!Array.isArray(enemy.phase3Abilities)) enemy.phase3Abilities = [];
    if (typeof enemy.births !== 'number' || !Number.isFinite(enemy.births)) enemy.births = 0;
    if (enemy.burnSource === undefined && typeof enemy.burnDps === 'number' && enemy.burnDps > 0) {
      enemy.burnSource = 'fireball';
    }
    if (enemy.burnSource !== undefined && typeof enemy.burnSource !== 'string') delete enemy.burnSource;
  }

  return { version: RUN_SAVE_VERSION, savedAt: Number(data.savedAt) || Date.now(), state: s };
}

/** Writes the run to storage. Never throws. */
export function saveRunToStorage(state: GameState, storage: StorageLike | null = defaultStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(RUN_KEY, serializeRun(state));
    return true;
  } catch {
    return false;
  }
}

/** Loads the saved run. Invalid or missing snapshots return null. */
export function loadRunFromStorage(storage: StorageLike | null = defaultStorage()): RunSnapshot | null {
  if (!storage) return null;
  try {
    return deserializeRun(storage.getItem(RUN_KEY));
  } catch {
    return null;
  }
}

/** Removes the saved run (after a run ends or is replaced). */
export function clearRunFromStorage(storage: StorageLike | null = defaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(RUN_KEY);
  } catch {
    // Ignore storage errors.
  }
}
