import type { EquippedSpell, SpellConfig, SpellEvolutionId, SpellId, SpellStats } from '../types';

/**
 * Every spell lives here. Add a new entry to SPELLS (and the SpellId union)
 * and the draft, HUD, and simulator pick it up automatically.
 *
 * Levels are ordered from 1 to 5. Upgrade titles/descriptions describe the
 * step from the previous level to the matching index (0 => level 2).
 * Level 5 is an evolution: it adds a new effect, not only bigger numbers.
 * Each spell also has a second level-5 evolution (altEvolution). The player
 * picks one of the two when the spell reaches level 5.
 */
export const SPELLS: Record<SpellId, SpellConfig> = {
  arcaneBolt: {
    id: 'arcaneBolt',
    name: 'Arcane Bolt',
    role: 'Single target',
    description: 'Fires swift homing bolts at the nearest foe.',
    color: '#6ee7e0',
    icon: 'bolt',
    levels: [
      { damage: 18, cooldown: 0.85, projectiles: 1, speed: 940 },
      { damage: 23, cooldown: 0.78, projectiles: 1, speed: 980 },
      { damage: 25, cooldown: 0.72, projectiles: 2, speed: 1010 },
      { damage: 34, cooldown: 0.66, projectiles: 2, speed: 1060 },
      { damage: 43, cooldown: 0.58, projectiles: 3, speed: 1120, pierce: 1 },
    ],
    upgradeNames: ['Honed Focus', 'Twin Bolts', 'Piercing Focus', 'Arcane Volley'],
    upgradeDescriptions: [
      '+28% damage and faster recharge.',
      '+1 multishot bolt and faster recharge.',
      '+36% damage and faster recharge.',
      '+1 bolt. Bolts now pierce through to one more foe behind the target.',
    ],
    altEvolution: {
      name: 'Seeker Storm',
      description: 'Two bolts. Each bolt bounces to a nearby foe for 70% damage.',
      stats: { damage: 50, cooldown: 0.6, projectiles: 2, speed: 1120, ricochet: 0.7 },
    },
  },
  fireball: {
    id: 'fireball',
    name: 'Fireball',
    role: 'Area damage',
    description:
      'Lobs a slow cinder that bursts on impact, scorching everything nearby and setting foes alight.',
    color: '#ff9d52',
    icon: 'fire',
    levels: [
      { damage: 32, cooldown: 2.6, radius: 112, burnDps: 8, burnDuration: 3, speed: 400 },
      { damage: 42, cooldown: 2.4, radius: 120, burnDps: 10, burnDuration: 3.5, speed: 420 },
      { damage: 46, cooldown: 2.25, radius: 160, burnDps: 13, burnDuration: 3.5, speed: 430 },
      { damage: 64, cooldown: 2.05, radius: 172, burnDps: 19, burnDuration: 4, speed: 450 },
      {
        damage: 84,
        cooldown: 1.85,
        radius: 198,
        burnDps: 26,
        burnDuration: 4.5,
        speed: 480,
        poolDps: 16,
        poolDuration: 3,
        poolRadius: 96,
      },
    ],
    upgradeNames: ['Kindled Core', 'Wider Blast', 'Raging Embers', 'Cataclysm'],
    upgradeDescriptions: [
      '+31% damage and stronger burn.',
      '+33% blast radius.',
      '+39% damage and stronger burn.',
      '+31% damage and stronger burn. The blast leaves a burning pool for 3s.',
    ],
    altEvolution: {
      name: 'Solar Flare',
      description: '+29% damage, a huge blast, and a long, hot burn. No burning pool.',
      stats: { damage: 108, cooldown: 1.9, radius: 225, burnDps: 34, burnDuration: 5, speed: 500 },
    },
  },
  frostNova: {
    id: 'frostNova',
    name: 'Frost Nova',
    role: 'Crowd control',
    description:
      'Releases a freezing ring from the wall that chills every foe it touches and slows their advance.',
    color: '#bfe9ff',
    icon: 'frost',
    levels: [
      { damage: 12, cooldown: 7.5, radius: 1240, slowAmount: 0.4, slowDuration: 3, ringSpeed: 1500 },
      { damage: 15, cooldown: 7.0, radius: 1240, slowAmount: 0.4, slowDuration: 4.5, ringSpeed: 1550 },
      { damage: 22, cooldown: 6.6, radius: 1400, slowAmount: 0.42, slowDuration: 4.5, ringSpeed: 1600 },
      { damage: 28, cooldown: 6.1, radius: 1460, slowAmount: 0.5, slowDuration: 4.8, ringSpeed: 1680 },
      {
        damage: 38,
        cooldown: 5.4,
        radius: 1560,
        slowAmount: 0.5,
        slowDuration: 5.2,
        ringSpeed: 1800,
        shatterBonus: 0.75,
      },
    ],
    upgradeNames: ['Deep Chill', 'Rimed Reach', 'Numbing Cold', 'Absolute Winter'],
    upgradeDescriptions: [
      '+25% damage and +1.5s slow duration.',
      '+13% radius and +47% damage.',
      'Slow becomes 10% stronger and damage rises 27%.',
      '+35% damage, wider reach, longer chill. Foes that are already slowed take +75% damage.',
    ],
    altEvolution: {
      name: 'Permafrost Prison',
      description: 'The ring reaches further. Foes are slowed 65% for 6s.',
      stats: { damage: 46, cooldown: 5.2, radius: 1600, slowAmount: 0.65, slowDuration: 6, ringSpeed: 1850 },
    },
  },
  chainLightning: {
    id: 'chainLightning',
    name: 'Chain Lightning',
    role: 'Multi-target',
    description: 'Calls down lightning that leaps between nearby foes.',
    color: '#b79bff',
    icon: 'lightning',
    levels: [
      { damage: 20, cooldown: 2.2, bounces: 2, bounceRange: 225 },
      { damage: 22, cooldown: 2.1, bounces: 4, bounceRange: 225 },
      { damage: 31, cooldown: 1.95, bounces: 4, bounceRange: 245 },
      { damage: 34, cooldown: 1.8, bounces: 6, bounceRange: 245 },
      { damage: 50, cooldown: 1.55, bounces: 8, bounceRange: 290, escalate: 0.3 },
    ],
    upgradeNames: ['Forked Arc', 'Overcharge', 'Storm Chain', 'Tempest Crown'],
    upgradeDescriptions: [
      '+2 bounces.',
      '+40% damage and faster recharge.',
      '+2 bounces and +9% arc reach.',
      '+47% damage and +2 bounces. Each jump deals +30% more than the first jump.',
    ],
    altEvolution: {
      name: 'Stormcaller',
      description: 'Leaps to 12 foes with a wider arc. Jumps deal equal damage.',
      stats: { damage: 44, cooldown: 1.45, bounces: 12, bounceRange: 330 },
    },
  },
  dawnAegis: {
    id: 'dawnAegis',
    name: 'Dawn Aegis',
    role: 'Support',
    description: 'Mends the wall and sends a pulse of dawnfire across nearby foes.',
    color: '#ffd98a',
    icon: 'sun',
    levels: [
      { damage: 14, cooldown: 6.5, radius: 640, ringSpeed: 1500, heal: 6 },
      { damage: 20, cooldown: 6.2, radius: 660, ringSpeed: 1540, heal: 8 },
      { damage: 26, cooldown: 5.8, radius: 700, ringSpeed: 1600, heal: 10 },
      { damage: 34, cooldown: 5.4, radius: 740, ringSpeed: 1680, heal: 13 },
      {
        damage: 44,
        cooldown: 5.0,
        radius: 780,
        ringSpeed: 1760,
        heal: 16,
        healPerHit: 2,
      },
    ],
    upgradeNames: ['Warm Light', 'Wider Dawn', 'Blazing Mercy', 'Sunward Oath'],
    upgradeDescriptions: [
      '+43% pulse damage and the wall heal rises to 8.',
      '+30% pulse damage, +6% reach, and the wall heal rises to 10.',
      '+31% pulse damage and the wall heal rises to 13.',
      '+29% pulse damage and the wall heal rises to 16. Each foe the pulse strikes restores 2 more Wall HP.',
    ],
    altEvolution: {
      name: 'Radiant Bulwark',
      description: 'Restores 26 Wall HP on cast and sends a wider pulse of dawnfire.',
      stats: { damage: 58, cooldown: 4.8, radius: 860, ringSpeed: 1800, heal: 26 },
    },
  },
  runicSigil: {
    id: 'runicSigil',
    name: 'Runic Sigil',
    role: 'Traps',
    description:
      'Inscribes a snare rune under the lead foe. It arms, then bursts when a foe is inside its circle and snares every foe it hits.',
    color: '#7df0c4',
    icon: 'rune',
    levels: [
      { damage: 76, cooldown: 4.2, radius: 118, maxArmed: 2, sigilLife: 14, slowAmount: 0.3, slowDuration: 2 },
      { damage: 94, cooldown: 4.0, radius: 126, maxArmed: 2, sigilLife: 15, slowAmount: 0.3, slowDuration: 2.2 },
      { damage: 114, cooldown: 3.8, radius: 134, maxArmed: 3, sigilLife: 16, slowAmount: 0.32, slowDuration: 2.4 },
      { damage: 142, cooldown: 3.6, radius: 144, maxArmed: 3, sigilLife: 17, slowAmount: 0.34, slowDuration: 2.6 },
      {
        damage: 168,
        cooldown: 3.4,
        radius: 152,
        maxArmed: 4,
        sigilLife: 18,
        slowAmount: 0.36,
        slowDuration: 2.8,
        echoBlasts: 1,
        echoDelay: 0.8,
      },
    ],
    upgradeNames: ['Sharp Inscription', 'Third Mark', 'Deep Engraving', 'Resonance'],
    upgradeDescriptions: [
      '+24% blast damage, a wider rune, and a longer snare.',
      '+21% blast damage. You can keep 3 sigils armed at once, and the snare lasts longer.',
      '+25% blast damage, +7% blast radius, and a stronger snare.',
      '+18% blast damage and 4 armed sigils. Each rune blasts a second time 0.8s later.',
    ],
    altEvolution: {
      name: 'Greater Rune',
      description: 'A much larger blast, a stronger snare, and 5 armed sigils. It blasts only once.',
      stats: {
        damage: 280,
        cooldown: 3.2,
        radius: 205,
        maxArmed: 5,
        sigilLife: 22,
        slowAmount: 0.42,
        slowDuration: 3.2,
      },
    },
  },
  voidLance: {
    id: 'voidLance',
    name: 'Void Lance',
    role: 'Line pierce',
    description:
      'Calls down a pillar of void light that pierces every foe in a column.',
    color: '#c76bff',
    icon: 'lance',
    levels: [
      { damage: 34, cooldown: 3.2, radius: 50 },
      { damage: 44, cooldown: 3.05, radius: 54 },
      { damage: 62, cooldown: 2.85, radius: 58 },
      { damage: 84, cooldown: 2.65, radius: 62 },
      { damage: 112, cooldown: 2.4, radius: 70, slowAmount: 0.4, slowDuration: 2.5 },
    ],
    upgradeNames: ['Focused Void', 'Widening Rift', 'Deepening Dark', 'Event Horizon'],
    upgradeDescriptions: [
      '+29% damage and faster recharge.',
      '+41% damage and a wider beam.',
      '+35% damage and a wider beam.',
      '+33% damage, a wider beam, and struck foes are slowed by 40% for 2.5s.',
    ],
    altEvolution: {
      name: 'Rift Split',
      description: 'A far wider lance that hits much harder. It does not slow.',
      stats: { damage: 150, cooldown: 2.1, radius: 92 },
    },
  },
  runicSentry: {
    id: 'runicSentry',
    name: 'Runic Sentry',
    role: 'Summon',
    description: 'Sets a rune sentry for 8 seconds that fires bolts at nearby foes.',
    color: '#7cc4ff',
    icon: 'sentry',
    levels: [
      { damage: 11, cooldown: 9.0, maxSentries: 1, sentryLife: 8, fireInterval: 0.55, projectiles: 1, speed: 900 },
      { damage: 14, cooldown: 8.6, maxSentries: 1, sentryLife: 9, fireInterval: 0.52, projectiles: 1, speed: 920 },
      { damage: 17, cooldown: 8.2, maxSentries: 2, sentryLife: 10, fireInterval: 0.48, projectiles: 1, speed: 950 },
      { damage: 22, cooldown: 7.7, maxSentries: 2, sentryLife: 11, fireInterval: 0.44, projectiles: 1, speed: 980 },
      { damage: 28, cooldown: 7.2, maxSentries: 2, sentryLife: 12, fireInterval: 0.42, projectiles: 2, speed: 1020 },
    ],
    upgradeNames: ['Quick Runes', 'Twin Wardens', 'Keen Bolts', 'Guardian Choir'],
    upgradeDescriptions: [
      '+27% bolt damage and the sentry lasts 9s.',
      'You can keep 2 sentries active. Sentries last 10s and fire faster.',
      '+29% bolt damage and faster fire.',
      '+27% bolt damage and a 12s duration. Each sentry fires 2 bolts per shot.',
    ],
    altEvolution: {
      name: 'Eternal Watch',
      description: 'You can keep 3 sentries active. They last 16s and fire faster.',
      stats: { damage: 30, cooldown: 6.4, maxSentries: 3, sentryLife: 16, fireInterval: 0.36, projectiles: 1, speed: 1060 },
    },
  },
};

export const SPELL_IDS: SpellId[] = [
  'arcaneBolt',
  'fireball',
  'frostNova',
  'chainLightning',
  'dawnAegis',
  'runicSigil',
  'voidLance',
  'runicSentry',
];

export const MAX_EQUIPPED_SPELLS = 4;
export const STARTER_SPELL: SpellId = 'arcaneBolt';
/** Highest spell level. Level 5 is the evolution step. */
export const MAX_SPELL_LEVEL = 5;

/** Final stats for a spell at a level, including the chosen level-5 evolution. */
export function spellStatsFor(
  id: SpellId,
  level: number,
  evolution?: SpellEvolutionId,
): SpellStats {
  const config = SPELLS[id];
  if (level >= MAX_SPELL_LEVEL) {
    return evolution === 'b' ? config.altEvolution.stats : config.levels[MAX_SPELL_LEVEL - 1];
  }
  const safe = Math.min(Math.max(Math.round(level), 1), MAX_SPELL_LEVEL);
  return config.levels[safe - 1];
}

/** Name of the level-5 evolution in use: the alternate for 'b', the first otherwise. */
export function spellEvolutionName(id: SpellId, evolution?: SpellEvolutionId): string {
  const config = SPELLS[id];
  return evolution === 'b' ? config.altEvolution.name : config.upgradeNames[3];
}

/** True once a spell is at its maximum level (level 5, evolved). */
export function isSpellEvolved(equipped: Pick<EquippedSpell, 'level'>): boolean {
  return equipped.level >= MAX_SPELL_LEVEL;
}
