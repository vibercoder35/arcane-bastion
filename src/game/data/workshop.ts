import type { DraftCard, MetaUpgradeId, WorkshopDef } from '../types';
import {
  CDR_PER_QUICKENING,
  DAMAGE_PER_MASTERY,
  GREED_PER_LEVEL,
  THORNS_PER_LEVEL,
  WALL_HP_PER_MASONRY,
} from '../formulas';

/** Permanent Workshop upgrades. Cost = round(baseCost * 1.12^level). */
export const WORKSHOP_UPGRADES: WorkshopDef[] = [
  {
    id: 'masonry',
    name: 'Reinforced Masonry',
    description: '+20 max Wall HP for every level.',
    baseCost: 40,
    maxLevel: 50,
    icon: 'wall',
    valueText: (level) => `+${WALL_HP_PER_MASONRY * level} max wall HP`,
  },
  {
    id: 'mastery',
    name: 'Arcane Mastery',
    description: '+10% base spell damage for every level.',
    baseCost: 55,
    maxLevel: 50,
    icon: 'damage',
    valueText: (level) => `+${Math.round(DAMAGE_PER_MASTERY * 100 * level)}% spell damage`,
  },
  {
    id: 'quickening',
    name: 'Quickened Casting',
    description: '+5% cooldown reduction per level. Caps at 50%.',
    baseCost: 180,
    maxLevel: 10,
    icon: 'cooldown',
    valueText: (level) => `+${Math.round(CDR_PER_QUICKENING * 100 * level)}% cooldown reduction`,
  },
  {
    id: 'greed',
    name: 'Shard Greed',
    description: `+${Math.round(GREED_PER_LEVEL * 100)}% Arcane Shards earned from every run.`,
    baseCost: 55,
    maxLevel: 50,
    icon: 'storm',
    valueText: (level) => `+${Math.round(GREED_PER_LEVEL * 100 * level)}% Arcane Shards`,
  },
  {
    id: 'attunement',
    name: 'Second Attunement',
    description: 'Begin every run with a second, random level 1 spell.',
    baseCost: 140,
    maxLevel: 1,
    icon: 'twin',
    valueText: (level) => (level < 1 ? 'One starting spell' : 'Start with 2 spells'),
  },
  {
    id: 'focus',
    name: 'Focused Attunement',
    description:
      'Choose your second starting spell instead of drawing it at random. Requires Second Attunement.',
    baseCost: 120,
    maxLevel: 1,
    icon: 'crit',
    requires: 'attunement',
    valueText: (level) => (level < 1 ? 'Random second spell' : 'You choose the second spell'),
  },
  {
    id: 'heirloom',
    name: 'Ancestral Heirloom',
    description:
      'Begin every run with one random starter boon: +25 max Wall HP, +12% spell damage, or +1 reroll.',
    baseCost: 150,
    maxLevel: 1,
    icon: 'gift',
    valueText: (level) => (level < 1 ? 'No starter boon' : '1 starter boon'),
  },
  {
    id: 'veteran',
    name: "Veteran's Start",
    description: 'Every run begins at level 2 with an extra draft before wave 1.',
    baseCost: 180,
    maxLevel: 1,
    icon: 'star',
    valueText: (level) => (level < 1 ? 'Start at level 1' : 'Start at level 2 + draft'),
  },
  {
    id: 'foresight',
    name: 'Foresight',
    description: 'Gain +1 draft reroll at the start of every run. A reroll redraws all three cards.',
    baseCost: 60,
    maxLevel: 3,
    icon: 'reroll',
    valueText: (level) => `+${level} reroll${level === 1 ? '' : 's'} per run`,
  },
  {
    id: 'thorns',
    name: 'Runic Thorns',
    description:
      'Melee attackers take 3% of their maximum health as damage when they hit the wall. +3% per level.',
    baseCost: 75,
    maxLevel: 3,
    icon: 'thorns',
    valueText: (level) => `+${Math.round(THORNS_PER_LEVEL * 100 * level)}% damage reflected`,
  },
];

export const WORKSHOP_BY_ID: Record<MetaUpgradeId, WorkshopDef> = Object.fromEntries(
  WORKSHOP_UPGRADES.map((def) => [def.id, def]),
) as Record<MetaUpgradeId, WorkshopDef>;

/** Each new level costs 12% more than the last. */
export const UPGRADE_COST_GROWTH = 1.12;

/** Cards that Ancestral Heirloom can grant at the start of a run. */
export const HEIRLOOM_CARD_IDS = ['boon-foundations', 'boon-focused-casting', 'boon-second-thoughts'];

export function workshopCost(baseCost: number, level: number): number {
  return Math.round(baseCost * Math.pow(UPGRADE_COST_GROWTH, level));
}

/** Levels of one upgrade that the given shard balance buys now, with their total cost. */
export function maxAffordableLevels(
  baseCost: number,
  level: number,
  maxLevel: number,
  shards: number,
): { levels: number; cost: number } {
  let next = Math.max(0, Math.min(level, maxLevel));
  let cost = 0;
  while (next < maxLevel) {
    const step = workshopCost(baseCost, next);
    if (cost + step > shards) break;
    cost += step;
    next += 1;
  }
  return { levels: next - Math.max(0, Math.min(level, maxLevel)), cost };
}

/**
 * In-run utility cards. Spell cards (new spells + spell upgrades) are built
 * from spells.ts by the draft roller. Cards marked `unique` are claimed once
 * per run; the others stack.
 */
export const UTILITY_CARDS: DraftCard[] = [
  /* ---------------------------- Wall boons --------------------------- */
  {
    id: 'boon-mend',
    kind: 'wall',
    rarity: 'common',
    tag: 'Wall Boon',
    title: 'Mend the Bastion',
    description: 'Restore 25% of maximum Wall HP.',
    icon: 'heart',
    weight: 12,
    effects: [{ type: 'restoreWall', fraction: 0.25 }],
  },
  {
    id: 'boon-foundations',
    kind: 'wall',
    rarity: 'common',
    tag: 'Wall Boon',
    title: 'Deepen the Foundations',
    description: '+25 max Wall HP and restore 25 Wall HP.',
    icon: 'wall',
    weight: 9,
    effects: [{ type: 'maxWall', amount: 25, heal: 25 }],
  },
  {
    id: 'boon-runic-masonry',
    kind: 'wall',
    rarity: 'rare',
    tag: 'Wall Boon',
    title: 'Runic Masonry',
    description: 'The wall regenerates +1.5 HP per second.',
    icon: 'regen',
    weight: 8,
    effects: [{ type: 'regen', amount: 1.5 }],
  },
  {
    id: 'boon-rejuvenation',
    kind: 'wall',
    rarity: 'rare',
    tag: 'Wall Boon',
    title: 'Rejuvenation',
    description: 'Clearing a wave restores 5% of maximum Wall HP.',
    icon: 'regen',
    weight: 7,
    unique: true,
    effects: [{ type: 'wallHealOnClear', fraction: 0.05 }],
  },

  /* --------------------------- Arcane boons -------------------------- */
  {
    id: 'boon-battle-cadence',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Boon',
    title: 'Battle Cadence',
    description: '+15% global attack speed. Every spell recharges faster.',
    icon: 'haste',
    weight: 10,
    effects: [{ type: 'attackSpeed', multiplier: 1.15 }],
  },
  {
    id: 'boon-focused-casting',
    kind: 'utility',
    rarity: 'common',
    tag: 'Arcane Boon',
    title: 'Focused Casting',
    description: '+12% base spell damage.',
    icon: 'damage',
    weight: 10,
    effects: [{ type: 'damageMult', multiplier: 1.12 }],
  },
  {
    id: 'boon-keen-eye',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Boon',
    title: 'Keen Eye',
    description: '+10% critical strike chance.',
    icon: 'crit',
    weight: 9,
    effects: [{ type: 'critChance', amount: 0.1 }],
  },
  {
    id: 'boon-savage-precision',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Boon',
    title: 'Savage Precision',
    description: '+35% critical strike damage.',
    icon: 'critDmg',
    weight: 7,
    effects: [{ type: 'critMult', amount: 0.35 }],
  },
  {
    id: 'boon-arcane-flow',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Boon',
    title: 'Arcane Flow',
    description: '+8% cooldown reduction.',
    icon: 'cooldown',
    weight: 8,
    effects: [{ type: 'cdr', amount: 0.08 }],
  },
  {
    id: 'boon-overcharge',
    kind: 'utility',
    rarity: 'epic',
    tag: 'Arcane Boon',
    title: 'Overcharged Sigils',
    description: '+5% critical strike chance and +25% critical strike damage.',
    icon: 'storm',
    weight: 4,
    effects: [
      { type: 'critChance', amount: 0.05 },
      { type: 'critMult', amount: 0.25 },
    ],
  },
  {
    id: 'boon-scholar',
    kind: 'utility',
    rarity: 'common',
    tag: 'Arcane Boon',
    title: "Scholar's Insight",
    description: '+15% experience from kills. More level-ups mean more boons.',
    icon: 'book',
    weight: 8,
    effects: [{ type: 'xpMult', multiplier: 1.15 }],
  },
  {
    id: 'boon-second-thoughts',
    kind: 'utility',
    rarity: 'common',
    tag: 'Arcane Boon',
    title: 'Second Thoughts',
    description: 'Gain 1 draft reroll.',
    icon: 'reroll',
    weight: 7,
    effects: [{ type: 'reroll', amount: 1 }],
  },
  {
    id: 'boon-ricochet',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Art',
    title: 'Ricochet',
    description: 'Arcane Bolts bounce to a nearby foe for 50% damage.',
    icon: 'bolt',
    weight: 7,
    unique: true,
    effects: [{ type: 'boltRicochet', fraction: 0.5 }],
  },
  {
    id: 'boon-executioner',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Art',
    title: 'Executioner',
    description: 'Spells deal +40% damage to enemies below 30% health.',
    icon: 'crit',
    weight: 6,
    unique: true,
    effects: [{ type: 'execute', threshold: 0.3, bonus: 0.4 }],
  },
  {
    id: 'boon-giant-slayer',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Arcane Art',
    title: 'Giant Slayer',
    description: 'Spells deal +25% damage to bosses and mini-bosses.',
    icon: 'sword',
    weight: 7,
    unique: true,
    effects: [{ type: 'bossDamage', amount: 0.25 }],
  },

  /* ------------------------- Elemental arts -------------------------- */
  {
    id: 'boon-steam-burst',
    kind: 'utility',
    rarity: 'epic',
    tag: 'Frost & Flame',
    title: 'Steam Burst',
    description: 'Frost Nova deals +80% damage to enemies that are already burning.',
    icon: 'shatter',
    weight: 5,
    unique: true,
    effects: [{ type: 'frostVsBurning', amount: 0.8 }],
  },
  {
    id: 'boon-kindling',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Frost & Flame',
    title: 'Kindling',
    description: 'Fireball blasts deal +35% damage to slowed enemies.',
    icon: 'fire',
    weight: 7,
    unique: true,
    effects: [{ type: 'fireVsSlowed', amount: 0.35 }],
  },
  {
    id: 'boon-permafrost',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Frost',
    title: 'Permafrost',
    description: 'Slowed enemies take +20% damage from every spell.',
    icon: 'frost',
    weight: 6,
    unique: true,
    effects: [{ type: 'vulnVsSlowed', amount: 0.2 }],
  },
  {
    id: 'boon-superconductor',
    kind: 'utility',
    rarity: 'epic',
    tag: 'Storm & Frost',
    title: 'Superconductor',
    description:
      'Chain Lightning deals +50% damage to slowed enemies and gains +2 jumps when its first target is slowed.',
    icon: 'lightning',
    weight: 5,
    unique: true,
    effects: [
      { type: 'lightningVsSlowed', amount: 0.5 },
      { type: 'lightningBounceOnSlowed', amount: 2 },
    ],
  },
  {
    id: 'boon-cinder-wake',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Flame',
    title: 'Cinder Wake',
    description: 'Burning enemies that die burst and set nearby foes alight.',
    icon: 'spread',
    weight: 7,
    unique: true,
    effects: [{ type: 'burnSpread', radius: 170, fraction: 1 }],
  },
  {
    id: 'boon-ignition',
    kind: 'utility',
    rarity: 'common',
    tag: 'Flame',
    title: 'Ignition',
    description: 'Fireball burn damage +50%.',
    icon: 'fire',
    weight: 9,
    effects: [{ type: 'burnMult', multiplier: 1.5 }],
  },

  /* ------------------------------ Pacts ------------------------------ */
  {
    id: 'boon-glass-cannon',
    kind: 'utility',
    rarity: 'epic',
    tag: 'Pact',
    title: 'Glass Cannon',
    description: 'Wall maximum health is 25% lower. All spell damage +40%.',
    icon: 'damage',
    weight: 4,
    unique: true,
    effects: [
      { type: 'maxWallFrac', fraction: -0.25 },
      { type: 'damageMult', multiplier: 1.4 },
    ],
  },
  {
    id: 'boon-blood-pact',
    kind: 'utility',
    rarity: 'rare',
    tag: 'Pact',
    title: 'Blood Pact',
    description: 'Lose 15 Wall HP now. Gain +20% spell damage.',
    icon: 'heart',
    weight: 5,
    effects: [
      { type: 'loseWall', amount: 15 },
      { type: 'damageMult', multiplier: 1.2 },
    ],
  },
];
