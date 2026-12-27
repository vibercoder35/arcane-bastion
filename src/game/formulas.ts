import type { RunMods } from './types';

/** Shared balance formulas used by both the simulator and the UI. */

export const TOTAL_CDR_CAP = 0.65;
export const META_CDR_CAP = 0.5;
export const MIN_COOLDOWN = 0.16;

export const WALL_BASE_HP = 100;
export const WALL_HP_PER_MASONRY = 20;
export const DAMAGE_PER_MASTERY = 0.1;
export const CDR_PER_QUICKENING = 0.05;
export const GREED_PER_LEVEL = 0.05;
export const THORNS_PER_LEVEL = 0.03;
export const CRIT_BASE = 0.05;
export const CRIT_MULT_BASE = 1.75;

/** Extra difficulty steps (Threat I–V) for cleared stages. */
export const THREAT_HP_PER_STEP = 0.16;
export const THREAT_DMG_PER_STEP = 0.11;
export const THREAT_SHARD_PER_STEP = 0.5;

/** XP needed to go from `level` to `level + 1`. */
export function xpForLevel(level: number): number {
  return Math.round(20 * Math.pow(1.27, level - 1) + 4 * (level - 1));
}

/** Final spell recharge time after cooldown reduction and attack speed. */
export function effectiveCooldown(
  state: { cdr: number; attackSpeed: number },
  baseCooldown: number,
): number {
  const reduced = baseCooldown * (1 - Math.min(TOTAL_CDR_CAP, state.cdr));
  return Math.max(MIN_COOLDOWN, reduced / state.attackSpeed);
}

/** Shard payout from kills, cleared waves, and an optional victory bonus. */
export function shardPayout(
  kills: number,
  wavesCleared: number,
  victory: boolean,
  multiplier: number,
): { base: number; gained: number } {
  const base = Math.round(kills * 2 + wavesCleared * 8 + (victory ? 30 : 0));
  return { base, gained: Math.max(0, Math.round(base * multiplier)) };
}

/** Workshop stat bonuses. They stay linear in level. */
export function masonryWallBonus(level: number): number {
  return WALL_HP_PER_MASONRY * level;
}

export function masteryDamageBonus(level: number): number {
  return DAMAGE_PER_MASTERY * level;
}

export function greedShardBonus(level: number): number {
  return GREED_PER_LEVEL * level;
}

/** Enemy multipliers for an extra Threat level (0 = standard). */
export function threatHpMult(threat: number): number {
  return 1 + THREAT_HP_PER_STEP * Math.max(0, threat);
}

export function threatDmgMult(threat: number): number {
  return 1 + THREAT_DMG_PER_STEP * Math.max(0, threat);
}

export function threatShardMult(threat: number): number {
  return 1 + THREAT_SHARD_PER_STEP * Math.max(0, threat);
}

/** A fresh set of run modifiers with every rule-changing boon turned off. */
export function createDefaultMods(): RunMods {
  return {
    frostVsBurning: 0,
    fireVsSlowed: 0,
    vulnVsSlowed: 0,
    lightningVsSlowed: 0,
    lightningBounceOnSlowed: 0,
    burnMult: 1,
    burnSpreadRadius: 0,
    burnSpreadFrac: 0,
    boltRicochet: 0,
    executeThreshold: 0,
    executeBonus: 0,
    bossDamage: 0,
    waveHealFrac: 0,
    xpMult: 1,
    rerolls: 0,
    thornsFrac: 0,
    slowDurationMult: 1,
    chainBonusJumps: 0,
    wallDamageMult: 1,
    secondWindFrac: 0,
    secondWindUsed: false,
  };
}
