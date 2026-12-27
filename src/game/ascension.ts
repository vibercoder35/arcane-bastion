import type { AscensionPerkId, CardIcon, MetaUpgradeLevels } from './types';
import { WORKSHOP_UPGRADES } from './data/workshop';

/**
 * Ascension: the second permanent track. It opens once every Workshop
 * upgrade is at maximum level, so shards keep a use after Stage 30.
 * Every level adds a small permanent bonus to wall health, damage, and shards.
 */
export const ASCENSION_MAX = 25;
export const ASCENSION_BASE_COST = 300;
export const ASCENSION_COST_GROWTH = 1.14;
export const ASCENSION_WALL_PER_LEVEL = 10;
export const ASCENSION_DAMAGE_PER_LEVEL = 0.04;
export const ASCENSION_SHARDS_PER_LEVEL = 0.05;

function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 0;
  return Math.min(ASCENSION_MAX, Math.max(0, Math.round(level)));
}

/** Cost of the next Ascension level. Each level costs 14% more than the last. */
export function ascensionCost(level: number): number {
  const safe = Math.min(ASCENSION_MAX - 1, Math.max(0, Math.round(level) || 0));
  return Math.round(ASCENSION_BASE_COST * Math.pow(ASCENSION_COST_GROWTH, safe));
}

/** True when every Workshop upgrade owns its maximum level. */
export function workshopComplete(upgrades: MetaUpgradeLevels): boolean {
  return WORKSHOP_UPGRADES.every((def) => upgrades[def.id] >= def.maxLevel);
}

/** Ascension levels can be bought only after the Workshop is full. */
export function ascensionUnlocked(upgrades: MetaUpgradeLevels): boolean {
  return workshopComplete(upgrades);
}

export function ascensionWallBonus(level: number): number {
  return ASCENSION_WALL_PER_LEVEL * clampLevel(level);
}

export function ascensionDamageBonus(level: number): number {
  return ASCENSION_DAMAGE_PER_LEVEL * clampLevel(level);
}

export function ascensionShardBonus(level: number): number {
  return ASCENSION_SHARDS_PER_LEVEL * clampLevel(level);
}

/** One-line readout of the current Ascension bonuses. */
export function ascensionValueText(level: number): string {
  const safe = clampLevel(level);
  return `+${ascensionWallBonus(safe)} max wall HP · +${Math.round(ascensionDamageBonus(safe) * 100)}% damage · +${Math.round(ascensionShardBonus(safe) * 100)}% shards`;
}

/* ------------------------------------------------------------------ */
/* Ascension perks: one choice at every fifth Ascension level          */
/* ------------------------------------------------------------------ */

export const ASCENSION_PERK_EVERY = 5;

export interface AscensionPerkDef {
  id: AscensionPerkId;
  name: string;
  description: string;
  icon: CardIcon;
}

export const ASCENSION_PERKS: AscensionPerkDef[] = [
  {
    id: 'keenEye',
    name: 'Keen Eye',
    description: '+4% critical strike chance and +10% critical strike damage.',
    icon: 'crit',
  },
  {
    id: 'fleetFingers',
    name: 'Fleet Fingers',
    description: '+4% cooldown reduction for every spell.',
    icon: 'cooldown',
  },
  {
    id: 'wallMender',
    name: 'Wall Mender',
    description: 'The wall regenerates +0.5 HP per second.',
    icon: 'regen',
  },
  {
    id: 'secondWind',
    name: 'Second Wind',
    description: 'Once per run, at 35% wall HP or less, the wall restores 20% of its maximum HP.',
    icon: 'heart',
  },
  {
    id: 'titanBreaker',
    name: 'Titan Breaker',
    description: 'Spells deal +12% damage to bosses and mini-bosses.',
    icon: 'sword',
  },
  {
    id: 'openingHand',
    name: 'Opening Hand',
    description: 'Begin every run with +2 draft rerolls.',
    icon: 'reroll',
  },
  {
    id: 'fieldMedic',
    name: 'Field Medic',
    description: 'Clearing a wave restores 2% of maximum Wall HP.',
    icon: 'shield',
  },
  {
    id: 'scholar',
    name: 'Rune Scholar',
    description: '+10% experience from kills.',
    icon: 'book',
  },
  {
    id: 'ironWall',
    name: 'Iron Wall',
    description: 'Foes deal 4% less damage to the wall.',
    icon: 'wall',
  },
  {
    id: 'shardSense',
    name: 'Shard Sense',
    description: '+10% Arcane Shards earned from every run.',
    icon: 'storm',
  },
];

export const ASCENSION_PERK_BY_ID: Record<AscensionPerkId, AscensionPerkDef> = Object.fromEntries(
  ASCENSION_PERKS.map((perk) => [perk.id, perk]),
) as Record<AscensionPerkId, AscensionPerkDef>;

export function isAscensionPerkId(value: unknown): value is AscensionPerkId {
  return typeof value === 'string' && value in ASCENSION_PERK_BY_ID;
}

/** Total perk choices earned at an Ascension level (one every five levels). */
export function ascensionPerkSlots(level: number): number {
  return Math.floor(clampLevel(level) / ASCENSION_PERK_EVERY);
}

/** Drops unknown and duplicate perks, and keeps at most the earned number of choices. */
export function sanitizeAscensionPerks(raw: unknown, level: number): AscensionPerkId[] {
  const max = ascensionPerkSlots(level);
  if (!Array.isArray(raw) || max <= 0) return [];
  const out: AscensionPerkId[] = [];
  for (const item of raw) {
    if (!isAscensionPerkId(item) || out.includes(item)) continue;
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/** Perk choices still owed to the player at this Ascension level. */
export function pendingAscensionPerks(level: number, owned: readonly AscensionPerkId[]): number {
  const valid = new Set<AscensionPerkId>();
  for (const id of owned) if (isAscensionPerkId(id)) valid.add(id);
  return Math.max(0, ascensionPerkSlots(level) - valid.size);
}

/** Up to `count` different unowned perks to offer, or none when no choice is pending. */
export function ascensionPerkOffers(
  level: number,
  owned: readonly AscensionPerkId[],
  count = 3,
  rng: () => number = Math.random,
): AscensionPerkDef[] {
  if (pendingAscensionPerks(level, owned) <= 0) return [];
  const have = new Set<AscensionPerkId>(owned);
  const pool = ASCENSION_PERKS.filter((perk) => !have.has(perk.id));
  const picks: AscensionPerkDef[] = [];
  while (picks.length < count && pool.length > 0) {
    const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)));
    const picked = pool.splice(idx, 1)[0];
    if (picked) picks.push(picked);
  }
  return picks;
}
