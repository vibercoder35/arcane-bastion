import { SPELLS, SPELL_IDS } from './data/spells';
import type { CardIcon, DamageSource, GameState, SpellId } from './types';

export const EMPTY_DAMAGE: Partial<Record<DamageSource, number>> = {};

const METER_ORDER: DamageSource[] = [...SPELL_IDS, 'thorns', 'other'];

export interface MeterRow {
  source: DamageSource;
  /** Display name, e.g. "Chain Lightning", "Runic Thorns", "Other". */
  label: string;
  /** Accent color for bars and legends. */
  color: string;
  icon: CardIcon;
  /** Total damage credited to this source this run. */
  total: number;
  /** Average damage per second over the run's elapsed time (never below 1s). */
  dps: number;
  /** Fraction of all recorded damage (0–1). */
  share: number;
}

/** Returns a fresh, empty per-source damage record. */
export function emptyDamage(): Partial<Record<DamageSource, number>> {
  return {};
}

/** Adds damage to one source on the run state (ignores zero or negative amounts). */
export function recordDamage(state: GameState, source: DamageSource, amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  if (!state.damageBySource || typeof state.damageBySource !== 'object') state.damageBySource = {};
  state.damageBySource[source] = (state.damageBySource[source] ?? 0) + amount;
}

/** Total recorded damage across all sources. */
export function totalDamage(state: GameState): number {
  let sum = 0;
  const map = state.damageBySource;
  if (!map) return 0;
  for (const key of Object.keys(map) as DamageSource[]) {
    const value = map[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) sum += value;
  }
  return sum;
}

/** Total damage credited to one source. */
export function sourceDamage(state: GameState, source: DamageSource): number {
  const value = state.damageBySource?.[source];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Share (0–1) of all recorded damage for one source. */
export function sourceShare(state: GameState, source: DamageSource): number {
  const total = totalDamage(state);
  return total > 0 ? sourceDamage(state, source) / total : 0;
}

export function damageSourceLabel(source: DamageSource): string {
  if (source === 'thorns') return 'Runic Thorns';
  if (source === 'other') return 'Other';
  return SPELLS[source as SpellId]?.name ?? 'Other';
}

export function damageSourceColor(source: DamageSource): string {
  if (source === 'thorns') return '#ff8a8a';
  if (source === 'other') return '#c9d6f7';
  return SPELLS[source as SpellId]?.color ?? '#c9d6f7';
}

export function damageSourceIcon(source: DamageSource): CardIcon {
  if (source === 'thorns') return 'thorns';
  if (source === 'other') return 'star';
  return SPELLS[source as SpellId]?.icon ?? 'star';
}

/** Damage rows sorted from highest total to lowest; sources with zero damage are left out. */
export function meterRows(state: GameState): MeterRow[] {
  const map = state.damageBySource ?? {};
  const total = totalDamage(state);
  const elapsed = Math.max(1, Number.isFinite(state.time) ? state.time : 0);
  const keys = (Object.keys(map) as DamageSource[]).filter((key) => sourceDamage(state, key) > 0);
  const order = (source: DamageSource): number => {
    const idx = METER_ORDER.indexOf(source);
    return idx < 0 ? METER_ORDER.length : idx;
  };
  keys.sort((a, b) => sourceDamage(state, b) - sourceDamage(state, a) || order(a) - order(b));
  return keys.map((source) => {
    const dmg = sourceDamage(state, source);
    return {
      source,
      label: damageSourceLabel(source),
      color: damageSourceColor(source),
      icon: damageSourceIcon(source),
      total: dmg,
      dps: dmg / elapsed,
      share: total > 0 ? dmg / total : 0,
    };
  });
}
