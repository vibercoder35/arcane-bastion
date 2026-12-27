import type {
  BossAbility,
  BossKits,
  BossTier,
  EnemyType,
  LaneMode,
  StageConfig,
  StageMotif,
  StageRuleId,
  StageTheme,
  StageWeather,
  WaveGroup,
  WaveTemplate,
} from '../types';

/** Small builders keep the wave tables short and easy to tune. */
function g(
  type: EnemyType,
  count: number,
  interval: number,
  delay: number,
  lane: LaneMode,
  bossTier?: BossTier,
): WaveGroup {
  return bossTier
    ? { type, count, interval, delay, lane, bossTier }
    : { type, count, interval, delay, lane };
}

const imp = (count: number, interval: number, delay: number, lane: LaneMode = 'cluster') =>
  g('imp', count, interval, delay, lane);
const archer = (count: number, interval: number, delay: number) =>
  g('archer', count, interval, delay, 'wide');
const golem = (count: number, interval: number, delay: number, lane: LaneMode = 'wide') =>
  g('golem', count, interval, delay, lane);
const knight = (count: number, interval: number, delay: number, lane: LaneMode = 'wide') =>
  g('knight', count, interval, delay, lane);
const bomber = (count: number, interval: number, delay: number) =>
  g('bomber', count, interval, delay, 'random');
const healer = (count: number, interval: number, delay: number) =>
  g('healer', count, interval, delay, 'center');
const stalker = (count: number, interval: number, delay: number) =>
  g('stalker', count, interval, delay, 'random');
const boss = (delay: number, tier: BossTier) => g('boss', 1, 1.0, delay, 'center', tier);

function wave(subtitle: string, ...groups: WaveGroup[]): WaveTemplate {
  return { subtitle, groups };
}

function kit(
  mini: BossAbility[],
  final: BossAbility[],
  phase2: BossAbility[] = [],
  phase3: BossAbility[] = [],
): BossKits {
  return { mini, final, phase2, phase3 };
}

const ENRAGE: BossAbility = { kind: 'enrage', every: 0 };

/**
 * Thirty stages. Stages 1–5 are handcrafted; stages 6–30 use compact specs
 * with shared wave and boss-kit builders. Multipliers rise across the
 * campaign; the stages in STAGE_TUNING carry a small trim because their
 * rules stack hardest with Threat V.
 */
const CORE_STAGES: StageConfig[] = [
  {
    id: 'ashen-gate',
    name: 'The Ashen Gate',
    numeral: 'I',
    tagline: 'Where the first oath was sworn.',
    description: 'A quiet frontier. The rift is still testing your walls.',
    threatLabel: 'Tier I',
    hpMult: 1,
    dmgMult: 1,
    shardMult: 1,
    miniBossName: 'Cinder Warden',
    bossName: 'The Ashen Colossus',
    rules: [],
    weather: 'embers',
    motif: 'classic',
    waves: [
      // 1 — first contact
      wave('First Contact', imp(8, 0.46, 0.5)),
      // 2 — swarm and a first archer
      wave('Rising Tide', imp(6, 0.4, 0.4), imp(6, 0.36, 2.8), archer(1, 1.0, 3.6)),
      // 3 — golem appears
      wave('Stone and Shadow', imp(8, 0.32, 0.3), archer(2, 1.0, 2.1), golem(1, 1.0, 3.6, 'random')),
      // 4 — pressure from two sides
      wave('Two Fronts', golem(2, 2.2, 0.4), imp(10, 0.28, 1.3), archer(2, 0.9, 3.4)),
      // 5 — mini-boss
      wave('The Warden Awakens', archer(3, 1.1, 0.4), boss(1.6, 'mini'), imp(6, 0.3, 3.4)),
      // 6 — the swarm returns
      wave(
        'The Swarm Returns',
        imp(10, 0.24, 0.3),
        imp(10, 0.22, 2.6),
        archer(3, 0.8, 3.0),
        golem(2, 2.0, 4.2),
      ),
      // 7 — armored column
      wave('Iron Column', golem(5, 1.6, 0.3), archer(5, 0.8, 1.0), imp(8, 0.25, 2.4)),
      // 8 — rain of arrows
      wave('Rain of Arrows', archer(6, 0.7, 0.4), imp(16, 0.2, 1.4), golem(3, 1.8, 3.2)),
      // 9 — the last trial
      wave('The Last Trial', golem(6, 1.4, 0.3), archer(6, 0.65, 2.0), imp(14, 0.22, 3.2)),
      // 10 — elite wave, no boss
      wave('Second Wind', golem(4, 1.7, 0.4), imp(14, 0.24, 1.6), archer(4, 0.85, 3.0)),
      // 11 — steady pressure
      wave('Dusk Sentries', imp(12, 0.25, 0.4), golem(3, 1.8, 1.6), archer(4, 0.8, 3.2)),
      // 12 — the swarm returns again
      wave('The Long Watch', imp(12, 0.22, 0.3), imp(10, 0.2, 2.4), archer(4, 0.75, 2.8)),
      // 13 — stone and arrows
      wave('Hammer and Anvil', golem(4, 1.6, 0.3), archer(5, 0.75, 1.4), imp(12, 0.22, 2.6)),
      // 14 — the line bends
      wave('Breaking the Line', golem(6, 1.5, 0.3), archer(5, 0.7, 2.0), imp(14, 0.21, 3.0)),
      // 15 — second mini-boss
      wave('The Warden Returns', archer(4, 1.0, 0.4), boss(1.6, 'mini'), golem(3, 1.9, 3.2), imp(8, 0.28, 4.0)),
      // 16 — iron and ash
      wave('Iron and Ash', golem(6, 1.45, 0.3), imp(16, 0.2, 1.6), archer(5, 0.7, 3.2)),
      // 17 — arrows darken the sky
      wave('Arrowfall', archer(7, 0.65, 0.4), imp(14, 0.2, 1.2), golem(4, 1.7, 3.0)),
      // 18 — the stone march
      wave('Stone March', golem(7, 1.4, 0.3), archer(6, 0.65, 1.8), imp(14, 0.2, 3.2)),
      // 19 — the last trial before the boss
      wave('Before the Throne', golem(6, 1.4, 0.3), archer(6, 0.65, 1.6), imp(16, 0.2, 2.8)),
      // 20 — stage boss
      wave(
        'The Colossus Wakes',
        archer(4, 0.9, 0.4),
        boss(1.8, 'final'),
        golem(4, 1.9, 4.0),
        imp(12, 0.24, 6.0),
      ),
    ],
    bossKits: kit(
      [
        { kind: 'summon', type: 'imp', count: 2, every: 8, name: 'Call the Swarm' },
        { kind: 'slam', every: 12, windup: 1.1, power: 0.25, name: 'Cinder Slam' },
      ],
      [
        { kind: 'summon', type: 'imp', count: 2, every: 8, name: 'Call the Swarm' },
        { kind: 'slam', every: 11, windup: 1.1, power: 0.3, name: 'Ashen Slam' },
        ENRAGE,
      ],
      [{ kind: 'curse', every: 15, windup: 0.9, power: 0.45, duration: 4, name: 'Ashen Curse' }],
      [{ kind: 'slam', every: 9, windup: 1, power: 0.34, name: 'Cinder Cataclysm' }],
    ),
    theme: {
      skyTop: '#070b1f',
      skyMid: '#121b45',
      skyBottom: '#2d294f',
      haze: '#6573c4',
      accent: '#6ee7e0',
      accentSoft: '#c5f9f4',
      moon: '#f4e7c8',
      moonGlow: '#8a9be8',
      orb: '#6ee7e0',
      orbInner: '#e8fffd',
      mountainFar: '#1a2352',
      mountainNear: '#0b1030',
      mist: '#2a3d74',
      wallLight: '#6a6e9e',
      wallMid: '#3a3d6a',
      wallDark: '#1c1d3d',
    },
  },
  {
    id: 'moonlit-ramparts',
    name: 'Moonlit Ramparts',
    numeral: 'II',
    tagline: 'The old stones remember silver.',
    description: 'Frost clings to the battlements. Shielded knights now march under the moon.',
    threatLabel: 'Tier II',
    hpMult: 1.3,
    dmgMult: 1.18,
    shardMult: 1.45,
    miniBossName: 'Pale Sentinel',
    bossName: 'The Moonsworn Regent',
    rules: [],
    weather: 'snow',
    motif: 'arches',
    waves: [
      wave('Silver Dusk', imp(8, 0.44, 0.5)),
      wave('Oathbound', archer(2, 1.0, 0.4), knight(1, 1.0, 2.0, 'random'), imp(6, 0.38, 2.6)),
      wave('Shield Wall', knight(2, 2.2, 0.4), imp(10, 0.3, 1.6), archer(2, 1.0, 3.2)),
      wave(
        'Cold Procession',
        golem(2, 2.0, 0.4),
        knight(2, 1.8, 1.4, 'random'),
        imp(8, 0.28, 2.8),
        archer(2, 0.9, 3.6),
      ),
      wave(
        'The Sentinel Rises',
        archer(3, 1.1, 0.4),
        boss(1.6, 'mini'),
        knight(2, 1.6, 3.2),
        imp(6, 0.3, 3.8),
      ),
      wave(
        'Moonlit Charge',
        imp(14, 0.24, 0.3),
        knight(2, 1.8, 2.2),
        archer(3, 0.8, 3.0),
        imp(8, 0.22, 4.6),
      ),
      wave(
        'The Silver Line',
        knight(4, 1.5, 0.3),
        archer(5, 0.8, 1.2),
        golem(3, 1.9, 2.8),
        imp(8, 0.25, 4.0),
      ),
      wave(
        'Lances and Arrows',
        archer(6, 0.7, 0.4),
        knight(3, 1.6, 1.4),
        imp(14, 0.2, 2.6),
        golem(2, 1.8, 4.2),
      ),
      wave(
        'Gathering Storm',
        knight(4, 1.5, 0.3),
        archer(6, 0.65, 1.8),
        imp(12, 0.22, 3.0),
        golem(2, 1.8, 3.8),
      ),
      wave(
        'Silver Vanguard',
        knight(4, 1.6, 0.3),
        archer(5, 0.8, 1.4),
        imp(12, 0.24, 2.8),
        golem(2, 1.9, 4.2),
      ),
      wave('Rampart Patrol', imp(14, 0.22, 0.3), knight(3, 1.6, 1.6), archer(5, 0.75, 3.0)),
      wave(
        'Cold Iron',
        golem(4, 1.7, 0.3),
        knight(4, 1.5, 1.6),
        archer(4, 0.75, 3.0),
        imp(10, 0.24, 3.6),
      ),
      wave(
        'The Silver Tide',
        imp(16, 0.2, 0.3),
        imp(10, 0.2, 2.4),
        knight(3, 1.5, 3.4),
        archer(4, 0.72, 3.8),
      ),
      wave(
        'Moonlit Spears',
        archer(6, 0.68, 0.4),
        knight(4, 1.5, 1.6),
        golem(3, 1.75, 3.2),
        imp(10, 0.22, 4.0),
      ),
      wave(
        'The Sentinel Returns',
        archer(4, 1.0, 0.4),
        boss(1.6, 'mini'),
        knight(3, 1.6, 3.0),
        golem(2, 1.8, 3.8),
        imp(8, 0.28, 4.4),
      ),
      wave(
        'Shields Up',
        knight(5, 1.45, 0.3),
        archer(6, 0.68, 1.4),
        imp(12, 0.21, 2.8),
        golem(3, 1.75, 4.2),
      ),
      wave(
        'Lances of the Moon',
        knight(5, 1.4, 0.3),
        golem(4, 1.65, 1.6),
        archer(6, 0.65, 3.0),
        imp(12, 0.2, 4.0),
      ),
      wave(
        'The Long Night',
        archer(7, 0.62, 0.4),
        imp(16, 0.19, 1.2),
        knight(4, 1.45, 3.0),
        golem(3, 1.7, 4.2),
      ),
      wave(
        'Ramparts Under Siege',
        knight(6, 1.35, 0.3),
        golem(5, 1.6, 1.4),
        archer(6, 0.62, 2.8),
        imp(14, 0.2, 4.0),
      ),
      wave(
        'The Regent Descends',
        archer(4, 0.9, 0.4),
        boss(1.8, 'final'),
        knight(4, 1.85, 4.0),
        golem(2, 1.9, 5.2),
        imp(12, 0.24, 6.4),
      ),
    ],
    bossKits: kit(
      [
        { kind: 'ward', every: 12, windup: 0.8, power: 0.07, duration: 5, name: 'Silver Ward' },
        { kind: 'summon', type: 'archer', count: 2, every: 10, name: 'Call Archers' },
      ],
      [
        { kind: 'ward', every: 13, windup: 0.8, power: 0.07, duration: 5, name: 'Moon Ward' },
        { kind: 'volley', every: 9, windup: 0.9, count: 4, power: 0.14, name: 'Silver Volley' },
        { kind: 'summon', type: 'knight', count: 1, every: 15, name: "Knight's Oath" },
      ],
      [{ kind: 'portal', every: 16, windup: 1.1, count: 2, type: 'archer', name: 'Silver Gate' }],
      [{ kind: 'volley', every: 8.5, windup: 0.85, count: 5, power: 0.11, name: "Regent's Wrath" }],
    ),
    theme: {
      skyTop: '#081226',
      skyMid: '#172b57',
      skyBottom: '#3c3a7a',
      haze: '#93a9ea',
      accent: '#b9a7ff',
      accentSoft: '#e5deff',
      moon: '#f6f1ff',
      moonGlow: '#9daeff',
      orb: '#b9a7ff',
      orbInner: '#f6f1ff',
      mountainFar: '#233264',
      mountainNear: '#0d1734',
      mist: '#3a4b8a',
      wallLight: '#737aae',
      wallMid: '#3f4678',
      wallDark: '#1d2247',
    },
  },
  {
    id: 'emberfall-reach',
    name: 'Emberfall Reach',
    numeral: 'III',
    tagline: 'The sky burned once. It still smolders.',
    description: 'Ash falls like snow. Cinder Husks sprint for the wall and burst on impact.',
    threatLabel: 'Tier III',
    hpMult: 2.05,
    dmgMult: 1.65,
    shardMult: 1.95,
    miniBossName: 'Magma Warden',
    bossName: 'Emberfall Archon',
    rules: [],
    weather: 'ash',
    motif: 'spires',
    waves: [
      wave('Cinders on the Wind', imp(8, 0.44, 0.5)),
      wave('Ember Runners', bomber(2, 1.4, 0.4), imp(8, 0.36, 1.4), archer(1, 1.0, 3.2)),
      wave(
        'Smouldering Line',
        golem(1, 1.0, 0.4, 'random'),
        imp(10, 0.3, 1.4),
        bomber(3, 1.3, 2.8),
        archer(2, 1.0, 3.6),
      ),
      wave(
        'Firestorm',
        bomber(4, 1.1, 0.4),
        archer(3, 0.9, 1.2),
        imp(10, 0.26, 2.2),
        golem(2, 2.0, 3.8),
      ),
      wave(
        'The Warden Ignites',
        archer(3, 1.1, 0.4),
        boss(1.6, 'mini'),
        bomber(3, 1.3, 3.2),
        imp(6, 0.3, 4.0),
      ),
      wave(
        'Ashfall',
        imp(14, 0.24, 0.3),
        bomber(4, 1.1, 2.0),
        archer(3, 0.8, 2.8),
        golem(2, 1.9, 4.0),
      ),
      wave(
        'Molten Column',
        golem(4, 1.5, 0.3),
        bomber(4, 1.0, 1.6),
        archer(4, 0.8, 2.6),
        imp(8, 0.25, 3.8),
      ),
      wave(
        'Ember Rain',
        archer(6, 0.7, 0.4),
        bomber(5, 1.0, 1.4),
        imp(14, 0.2, 2.4),
        golem(3, 1.8, 3.8),
      ),
      wave(
        'Heart of the Furnace',
        golem(5, 1.4, 0.3),
        bomber(6, 1.0, 1.8),
        archer(5, 0.65, 2.6),
        imp(12, 0.22, 3.6),
      ),
      wave(
        'Cinder Vanguard',
        golem(4, 1.6, 0.3),
        bomber(4, 1.05, 1.4),
        archer(5, 0.78, 2.6),
        imp(12, 0.24, 3.4),
      ),
      wave('Burning Skies', archer(6, 0.72, 0.4), bomber(5, 1.0, 1.6), imp(12, 0.22, 2.8)),
      wave('Molten Fist', golem(5, 1.5, 0.3), imp(14, 0.21, 1.4), bomber(5, 1.0, 3.0)),
      wave(
        'Ash and Iron',
        golem(5, 1.5, 0.3),
        bomber(5, 0.95, 1.4),
        archer(6, 0.7, 2.6),
        imp(12, 0.21, 3.6),
      ),
      wave(
        'Furnace Gate',
        bomber(6, 0.95, 0.4),
        golem(5, 1.5, 1.6),
        archer(5, 0.7, 3.0),
        imp(12, 0.2, 3.8),
      ),
      wave(
        'The Warden Rekindles',
        archer(4, 1.0, 0.4),
        boss(1.6, 'mini'),
        bomber(4, 1.15, 3.0),
        golem(3, 1.8, 3.8),
        imp(8, 0.28, 4.4),
      ),
      wave(
        'Pyre',
        golem(5, 1.45, 0.3),
        bomber(6, 0.95, 1.4),
        imp(14, 0.2, 2.6),
        archer(5, 0.68, 3.8),
      ),
      wave(
        'Ember Storm',
        archer(7, 0.64, 0.4),
        bomber(6, 0.92, 1.4),
        imp(14, 0.19, 2.6),
        golem(4, 1.6, 4.0),
      ),
      wave(
        'The Burning Line',
        golem(6, 1.4, 0.3),
        bomber(6, 0.9, 1.4),
        archer(6, 0.64, 2.8),
        imp(14, 0.19, 3.8),
      ),
      wave(
        'Furnace Unleashed',
        golem(6, 1.35, 0.3),
        archer(7, 0.62, 1.6),
        bomber(6, 0.9, 2.8),
        imp(14, 0.19, 3.8),
      ),
      wave(
        'The Archon Descends',
        archer(4, 0.9, 0.4),
        boss(1.8, 'final'),
        bomber(5, 1.1, 4.0),
        golem(4, 1.85, 5.2),
        imp(12, 0.24, 6.6),
      ),
    ],
    bossKits: kit(
      [
        { kind: 'slam', every: 10, windup: 1.0, power: 0.3, name: 'Magma Slam' },
        { kind: 'summon', type: 'bomber', count: 1, every: 11, name: 'Ember Runners' },
      ],
      [
        { kind: 'slam', every: 10.5, windup: 1.0, power: 0.3, name: 'Magma Slam' },
        { kind: 'volley', every: 10.5, windup: 0.9, count: 5, power: 0.09, name: 'Ember Rain' },
        { kind: 'summon', type: 'bomber', count: 1, every: 13, name: 'Ember Runners' },
        ENRAGE,
      ],
      [{ kind: 'curse', every: 14, windup: 0.95, power: 0.5, duration: 4, name: 'Ember Curse' }],
      [{ kind: 'slam', every: 9.5, windup: 1, power: 0.36, name: 'Furnace Fall' }],
    ),
    theme: {
      skyTop: '#170a1f',
      skyMid: '#3c172e',
      skyBottom: '#6c2e32',
      haze: '#e17658',
      accent: '#ffb25c',
      accentSoft: '#ffe2b5',
      moon: '#ffd9a8',
      moonGlow: '#ff8a5b',
      orb: '#ffb35c',
      orbInner: '#fff6dc',
      mountainFar: '#401d35',
      mountainNear: '#1c0d20',
      mist: '#7a3a40',
      wallLight: '#8c6a7a',
      wallMid: '#513748',
      wallDark: '#2a1b2e',
    },
  },
  {
    id: 'glass-abyss',
    name: 'The Glass Abyss',
    numeral: 'IV',
    tagline: 'Something beneath the waves is looking up.',
    description: 'A drowned sky hangs over black water. Tide Acolytes mend the host from behind.',
    threatLabel: 'Tier IV',
    hpMult: 2.8,
    dmgMult: 2.05,
    shardMult: 2.55,
    miniBossName: 'Abyssal Herald',
    bossName: 'Leviathan of the Glass',
    rules: [],
    weather: 'rain',
    motif: 'pillars',
    waves: [
      wave('Tide Sneaks In', imp(8, 0.44, 0.5), archer(1, 1.0, 3.0)),
      wave('The First Mender', healer(1, 1.0, 2.2), imp(8, 0.38, 1.2), golem(1, 1.0, 3.8, 'random')),
      wave(
        'Drowned Host',
        golem(2, 2.0, 0.4),
        healer(1, 1.0, 1.6),
        imp(10, 0.3, 2.2),
        archer(2, 0.9, 3.2),
      ),
      wave(
        'Salt and Sorcery',
        knight(2, 1.9, 0.4),
        healer(2, 1.6, 1.4),
        imp(10, 0.28, 2.2),
        archer(2, 0.9, 3.6),
      ),
      wave(
        'The Herald Rises',
        archer(3, 1.1, 0.4),
        boss(1.6, 'mini'),
        healer(1, 1.0, 3.4),
        imp(8, 0.3, 3.8),
      ),
      wave(
        'Undertow',
        imp(12, 0.24, 0.3),
        healer(1, 1.5, 1.8),
        golem(2, 1.7, 2.6),
        archer(3, 0.8, 3.6),
      ),
      wave(
        'The Coral Guard',
        knight(3, 1.5, 0.3),
        healer(1, 1.5, 1.4),
        golem(2, 1.7, 2.6),
        imp(9, 0.25, 4.0),
      ),
      wave(
        'Mist and Malice',
        archer(5, 0.7, 0.4),
        healer(2, 1.5, 1.2),
        knight(2, 1.5, 2.2),
        imp(12, 0.22, 3.2),
      ),
      wave(
        "Leviathan's Wake",
        golem(4, 1.5, 0.3),
        healer(2, 1.5, 1.4),
        knight(3, 1.4, 2.2),
        archer(6, 0.65, 3.0),
        imp(12, 0.22, 4.0),
      ),
      wave(
        'The Drowned Vanguard',
        golem(4, 1.65, 0.3),
        healer(1, 1.5, 1.4),
        knight(3, 1.6, 2.2),
        archer(4, 0.78, 3.4),
        imp(10, 0.24, 4.0),
      ),
      wave(
        'Brine and Bone',
        knight(4, 1.55, 0.3),
        healer(1, 1.5, 1.4),
        archer(5, 0.74, 2.4),
        imp(12, 0.22, 3.4),
      ),
      wave(
        'Tidecallers',
        healer(2, 1.5, 0.4),
        golem(4, 1.6, 1.4),
        imp(12, 0.22, 2.8),
        archer(5, 0.72, 3.8),
      ),
      wave(
        'Coral Phalanx',
        knight(4, 1.5, 0.3),
        golem(4, 1.6, 1.4),
        healer(2, 1.5, 2.6),
        archer(5, 0.7, 3.4),
        imp(10, 0.21, 4.2),
      ),
      wave(
        'The Rising Deep',
        golem(5, 1.55, 0.3),
        healer(2, 1.45, 1.4),
        knight(4, 1.5, 2.4),
        imp(14, 0.2, 3.6),
        archer(4, 0.7, 4.4),
      ),
      wave(
        'The Herald Returns',
        archer(4, 1.0, 0.4),
        boss(1.6, 'mini'),
        healer(2, 1.45, 2.8),
        knight(3, 1.6, 3.4),
        golem(2, 1.8, 4.2),
        imp(8, 0.28, 4.8),
      ),
      wave(
        'Undertow Rising',
        imp(16, 0.19, 0.3),
        healer(2, 1.45, 1.4),
        knight(4, 1.45, 2.4),
        golem(3, 1.6, 3.6),
      ),
      wave(
        'Drowned Chorus',
        healer(2, 1.4, 0.4),
        golem(5, 1.5, 1.2),
        archer(6, 0.68, 2.4),
        knight(3, 1.5, 3.6),
        imp(12, 0.2, 4.2),
      ),
      wave(
        'The Black Tide',
        knight(5, 1.4, 0.3),
        golem(5, 1.5, 1.4),
        healer(2, 1.4, 2.6),
        archer(6, 0.66, 3.2),
        imp(12, 0.2, 4.2),
      ),
      wave(
        'Abyssal Onslaught',
        golem(6, 1.4, 0.3),
        healer(2, 1.4, 1.4),
        knight(5, 1.4, 2.2),
        archer(6, 0.64, 3.2),
        imp(12, 0.19, 4.2),
      ),
      wave(
        'The Leviathan Rises',
        archer(4, 0.9, 0.4),
        boss(1.8, 'final'),
        healer(2, 1.6, 3.4),
        knight(3, 1.8, 4.2),
        golem(3, 1.85, 5.2),
        imp(12, 0.24, 6.4),
      ),
    ],
    bossKits: kit(
      [
        { kind: 'summon', type: 'healer', count: 1, every: 13, name: 'Tide Mender' },
        { kind: 'slam', every: 11, windup: 1.1, power: 0.3, name: 'Crushing Tide' },
      ],
      [
        { kind: 'ward', every: 14, windup: 0.8, power: 0.07, duration: 5, name: 'Tidal Barrier' },
        { kind: 'slam', every: 11.5, windup: 1.1, power: 0.3, name: 'Crushing Tide' },
        { kind: 'volley', every: 11.5, windup: 0.9, count: 4, power: 0.09, name: 'Brine Volley' },
        { kind: 'summon', type: 'healer', count: 1, every: 15, name: 'Tide Mender' },
      ],
      [{ kind: 'portal', every: 15.5, windup: 1.1, count: 2, type: 'knight', name: 'Drowned Gate' }],
      [{ kind: 'siphon', every: 12, windup: 1.05, power: 0.3, name: 'Abyssal Draught' }],
    ),
    theme: {
      skyTop: '#04141f',
      skyMid: '#0a3040',
      skyBottom: '#134b58',
      haze: '#4fc8c2',
      accent: '#76f0d6',
      accentSoft: '#c9fff4',
      moon: '#cffff5',
      moonGlow: '#58d4cb',
      orb: '#76f0d6',
      orbInner: '#f2fffb',
      mountainFar: '#113f4c',
      mountainNear: '#071d29',
      mist: '#1d5a68',
      wallLight: '#5e8890',
      wallMid: '#31535f',
      wallDark: '#152e39',
    },
  },
  {
    id: 'pale-star',
    name: 'Throne of the Pale Star',
    numeral: 'V',
    tagline: 'At the edge of night, one star remains.',
    description: 'The rift opens wide. Rift Stalkers slip through the dark to reach the wall.',
    threatLabel: 'Tier V',
    hpMult: 3.75,
    dmgMult: 2.5,
    shardMult: 3.3,
    miniBossName: 'Hollow Seraph',
    bossName: 'The Pale Star Sovereign',
    rules: [],
    weather: 'motes',
    motif: 'crystals',
    waves: [
      wave('The Pale Threshold', imp(8, 0.44, 0.5), stalker(1, 1.0, 3.4)),
      wave('Star Stalkers', stalker(2, 1.6, 0.4), archer(2, 0.95, 1.6), imp(8, 0.36, 2.2)),
      wave(
        'The Unblinking',
        knight(2, 2.0, 0.4),
        healer(1, 1.0, 1.6),
        stalker(2, 1.5, 2.2),
        imp(10, 0.3, 3.0),
      ),
      wave(
        'Celestial Siege',
        golem(2, 2.0, 0.4),
        bomber(3, 1.2, 1.2),
        stalker(3, 1.4, 2.2),
        archer(3, 0.9, 3.2),
      ),
      wave(
        'The Seraph Descends',
        archer(4, 1.0, 0.4),
        boss(1.6, 'mini'),
        stalker(2, 1.5, 3.2),
        healer(1, 1.0, 3.8),
      ),
      wave(
        'The Host Descends',
        imp(12, 0.24, 0.3),
        knight(2, 1.6, 1.8),
        healer(1, 1.5, 2.6),
        stalker(2, 1.5, 3.4),
        archer(3, 0.8, 4.2),
      ),
      wave(
        'Choir of Night',
        healer(1, 1.5, 0.4),
        golem(2, 1.7, 1.2),
        archer(4, 0.75, 2.0),
        stalker(3, 1.4, 3.0),
        imp(9, 0.24, 4.0),
      ),
      wave(
        'Radiant Rain',
        archer(6, 0.65, 0.4),
        bomber(3, 1.1, 1.4),
        knight(3, 1.5, 2.2),
        stalker(3, 1.4, 3.2),
        imp(10, 0.22, 4.2),
      ),
      wave(
        'The Last Trial',
        golem(4, 1.4, 0.3),
        healer(2, 1.5, 1.2),
        stalker(4, 1.3, 2.0),
        archer(5, 0.7, 2.8),
        imp(12, 0.22, 3.8),
      ),
      wave(
        'Starfall Vanguard',
        golem(4, 1.6, 0.3),
        healer(1, 1.4, 1.2),
        stalker(3, 1.3, 2.0),
        archer(5, 0.74, 2.8),
        imp(10, 0.23, 3.6),
      ),
      wave(
        'Nightfall Host',
        imp(14, 0.2, 0.3),
        knight(3, 1.5, 1.6),
        stalker(3, 1.3, 2.6),
        healer(1, 1.4, 3.4),
      ),
      wave(
        'The Silent Choir',
        healer(2, 1.4, 0.4),
        archer(5, 0.7, 1.4),
        bomber(4, 1.05, 2.4),
        stalker(3, 1.3, 3.4),
        imp(10, 0.21, 4.0),
      ),
      wave(
        'Radiant Spears',
        archer(6, 0.66, 0.4),
        knight(4, 1.45, 1.4),
        bomber(4, 1.0, 2.6),
        healer(1, 1.4, 3.6),
        imp(12, 0.2, 4.2),
      ),
      wave(
        'Pale Procession',
        golem(5, 1.5, 0.3),
        healer(2, 1.4, 1.2),
        bomber(4, 1.0, 2.2),
        stalker(4, 1.25, 3.0),
        archer(5, 0.68, 4.0),
      ),
      wave(
        'The Seraph Returns',
        archer(4, 1.0, 0.4),
        boss(1.6, 'mini'),
        stalker(3, 1.35, 2.8),
        healer(2, 1.4, 3.6),
        bomber(3, 1.1, 4.0),
        imp(8, 0.28, 4.8),
      ),
      wave(
        'Siege of Stars',
        knight(5, 1.4, 0.3),
        golem(4, 1.55, 1.4),
        archer(6, 0.65, 2.6),
        stalker(4, 1.25, 3.6),
        healer(2, 1.4, 4.4),
      ),
      wave(
        'The Pale Host',
        imp(16, 0.18, 0.3),
        imp(10, 0.18, 2.2),
        knight(4, 1.4, 3.2),
        healer(2, 1.38, 4.0),
        stalker(4, 1.25, 4.6),
      ),
      wave(
        'Dusk Ascendant',
        archer(7, 0.62, 0.4),
        bomber(5, 0.95, 1.4),
        golem(5, 1.45, 2.6),
        healer(2, 1.38, 3.6),
        stalker(4, 1.22, 4.4),
      ),
      wave(
        'The Last Horizon',
        golem(6, 1.38, 0.3),
        healer(2, 1.38, 1.2),
        stalker(5, 1.2, 2.2),
        archer(7, 0.62, 3.0),
        imp(14, 0.19, 4.2),
        knight(4, 1.4, 4.8),
      ),
      wave(
        'The Sovereign Descends',
        archer(4, 0.9, 0.4),
        boss(1.8, 'final'),
        stalker(4, 1.35, 3.6),
        healer(2, 1.5, 4.2),
        golem(3, 1.85, 5.0),
        knight(3, 1.8, 4.8),
        imp(12, 0.24, 6.2),
      ),
    ],
    bossKits: kit(
      [
        { kind: 'volley', every: 9, windup: 0.9, count: 4, power: 0.1, name: 'Star Volley' },
        { kind: 'ward', every: 13, windup: 0.8, power: 0.06, duration: 4.5, name: 'Halo Ward' },
        { kind: 'summon', type: 'stalker', count: 1, every: 12, name: 'Rift Step' },
      ],
      [
        { kind: 'slam', every: 11.5, windup: 1.0, power: 0.32, name: 'Starfall Slam' },
        { kind: 'volley', every: 10.5, windup: 0.9, count: 4, power: 0.09, name: 'Radiant Volley' },
        { kind: 'ward', every: 14, windup: 0.8, power: 0.07, duration: 5, name: 'Sovereign Ward' },
        { kind: 'summon', type: 'stalker', count: 1, every: 13, name: 'Rift Step' },
        ENRAGE,
      ],
      [{ kind: 'curse', every: 13.5, windup: 0.9, power: 0.55, duration: 4, name: 'Pale Curse' }],
      [{ kind: 'portal', every: 13, windup: 1, count: 3, type: 'stalker', name: 'Star Gate' }],
    ),
    theme: {
      skyTop: '#100a26',
      skyMid: '#2a1852',
      skyBottom: '#4e2d6b',
      haze: '#b48bf2',
      accent: '#f6d58b',
      accentSoft: '#fff1cc',
      moon: '#fff6e0',
      moonGlow: '#d8b5ff',
      orb: '#f6d58b',
      orbInner: '#fffdf4',
      mountainFar: '#35215b',
      mountainNear: '#160d2e',
      mist: '#5a438c',
      wallLight: '#7b6eaa',
      wallMid: '#443a70',
      wallDark: '#211a42',
    },
  },
];

/* ------------------------------------------------------------------ */
/* Later stages (6–30)                                                 */
/* ------------------------------------------------------------------ */

type Roster = Exclude<EnemyType, 'boss'>;

const ROMAN_TABLE: Array<[number, string]> = [
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
];

function romanNumeral(value: number): string {
  let rest = Math.max(1, Math.round(value));
  let out = '';
  for (const [amount, symbol] of ROMAN_TABLE) {
    while (rest >= amount) {
      out += symbol;
      rest -= amount;
    }
  }
  return out;
}

function hslToHex(hue: number, satPercent: number, lightPercent: number): string {
  const h = ((hue % 360) + 360) % 360;
  const s = Math.min(100, Math.max(0, satPercent)) / 100;
  const l = Math.min(100, Math.max(0, lightPercent)) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const channel = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** Builds a full stage palette from a sky hue and an accent hue. */
function makeTheme(skyHue: number, accentHue: number): StageTheme {
  const accent = hslToHex(accentHue, 68, 64);
  return {
    skyTop: hslToHex(skyHue, 52, 8),
    skyMid: hslToHex(skyHue + 14, 46, 17),
    skyBottom: hslToHex(skyHue + 32, 38, 27),
    haze: hslToHex(accentHue - 24, 42, 56),
    accent,
    accentSoft: hslToHex(accentHue, 85, 84),
    moon: hslToHex(skyHue + 42, 48, 89),
    moonGlow: hslToHex(accentHue, 52, 68),
    orb: accent,
    orbInner: hslToHex(accentHue, 90, 95),
    mountainFar: hslToHex(skyHue + 16, 42, 22),
    mountainNear: hslToHex(skyHue, 46, 10),
    mist: hslToHex(skyHue + 18, 40, 32),
    wallLight: hslToHex(skyHue + 18, 20, 50),
    wallMid: hslToHex(skyHue + 22, 27, 33),
    wallDark: hslToHex(skyHue + 26, 34, 17),
  };
}

const WAVE_TITLES = [
  'First Contact',
  'Rising Tide',
  'Closing Ranks',
  'Cold Procession',
  'Shield Wall',
  'The Vanguard',
  'Iron Column',
  'Ember Rain',
  'Rain of Arrows',
  'The Long Night',
  'Broken Line',
  'Silent Advance',
  'Two Fronts',
  'The Swarm Returns',
  'Stone and Shadow',
  'Gathered Storm',
  'No Quarter',
  'The Last Trial',
  'From the Deep',
  'Hallowed Ground',
  'Rift Surge',
  'Ashen Sky',
  'The Turning',
  'Hold the Gate',
  'Cinder Wind',
  'The Reckoning',
  'Final Stand',
  'Before the Throne',
];

const SLAM_NAMES = ['Crushing Slam', 'Rift Slam', 'Iron Slam', 'Starlight Slam', 'Abyssal Slam'];
const VOLLEY_NAMES = ['Arcane Volley', 'Brine Volley', 'Storm Volley', 'Cinder Volley', 'Radiant Volley'];
const WARD_NAMES = ['Rift Ward', 'Prism Ward', 'Dusk Ward', 'Halo Ward', 'Aegis Ward'];

function summonName(type: Roster): string {
  switch (type) {
    case 'imp':
      return 'Call the Swarm';
    case 'archer':
      return 'Call Archers';
    case 'golem':
      return 'Stone Call';
    case 'knight':
      return "Knight's Oath";
    case 'bomber':
      return 'Ember Runners';
    case 'healer':
      return 'Tide Menders';
    case 'stalker':
      return 'Rift Step';
    case 'brood':
      return 'Brood Call';
    default:
      return 'Wraith Call';
  }
}

function rosterLane(type: Roster, fallback: LaneMode): LaneMode {
  if (type === 'healer') return 'center';
  if (type === 'archer' || type === 'golem' || type === 'knight') return 'wide';
  if (type === 'stalker' || type === 'bomber') return 'random';
  return fallback;
}

interface LaterStageSpec {
  id: string;
  name: string;
  tagline: string;
  description: string;
  /** Hue of the sky, ridges and stone, in degrees. */
  skyHue: number;
  /** Hue of the rune glow, orb and highlights, in degrees. */
  accentHue: number;
  miniBoss: string;
  boss: string;
  swarm: Roster;
  line: Roster;
  heavy: Roster;
  flavor: Roster;
  extra: Roster;
  sixth?: Roster;
  rules: StageRuleId[];
  weather: StageWeather;
  motif: StageMotif;
  /** 0–3 are shared patterns; 4–8 are the five milestone boss kits. */
  kit: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
}

const LATER_STAGE_SPECS: LaterStageSpec[] = [
  {
    id: 'sunken-causeway',
    name: 'The Sunken Causeway',
    tagline: 'The tide keeps what it takes.',
    description: 'Flooded stones and drowned archers bar the road to the inner keep.',
    skyHue: 205,
    accentHue: 170,
    miniBoss: 'Brine Warden',
    boss: 'The Drowned Admiral',
    swarm: 'imp',
    line: 'archer',
    heavy: 'knight',
    flavor: 'golem',
    extra: 'stalker',
    sixth: 'stalker',
    rules: ['leeching'],
    weather: 'rain',
    motif: 'pillars',
    kit: 0,
  },
  {
    id: 'gilded-vault',
    name: 'The Gilded Vault',
    tagline: 'Every coin here is earned in blood.',
    description: 'Gold-plated golems guard a hoard no mortal was meant to touch.',
    skyHue: 228,
    accentHue: 44,
    miniBoss: 'Vault Sentinel',
    boss: 'The Gilded Tyrant',
    swarm: 'imp',
    line: 'golem',
    heavy: 'knight',
    flavor: 'bomber',
    extra: 'archer',
    rules: ['warded'],
    weather: 'motes',
    motif: 'arches',
    kit: 1,
  },
  {
    id: 'howling-fen',
    name: 'The Howling Fen',
    tagline: 'The marsh remembers every step.',
    description: 'Rift Stalkers and Rift Broods slip through the reeds while archers loose from the fog.',
    skyHue: 150,
    accentHue: 96,
    miniBoss: 'Fen Stalker',
    boss: 'The Mire Matriarch',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'golem',
    flavor: 'brood',
    extra: 'wraith',
    rules: ['blinking'],
    weather: 'motes',
    motif: 'statues',
    kit: 2,
  },
  {
    id: 'cinder-foundry',
    name: 'The Cinder Foundry',
    tagline: 'The furnaces never cool.',
    description: 'Cinder Husks roll off the line beside iron-bound knights.',
    skyHue: 14,
    accentHue: 28,
    miniBoss: 'Forge Warden',
    boss: 'The Iron Crucible',
    swarm: 'bomber',
    line: 'knight',
    heavy: 'golem',
    flavor: 'archer',
    extra: 'imp',
    rules: ['frenzy'],
    weather: 'embers',
    motif: 'spires',
    kit: 0,
  },
  {
    id: 'chapel-of-tides',
    name: 'The Chapel of Tides',
    tagline: 'Their hymn mends every wound.',
    description: 'Tide Acolytes sing behind a shield of knights and archers.',
    skyHue: 232,
    accentHue: 190,
    miniBoss: 'Tide Chaplain',
    boss: 'The Drowned Choir',
    swarm: 'imp',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['drowned', 'warded'],
    weather: 'rain',
    motif: 'arches',
    kit: 4,
  },
  {
    id: 'obsidian-steps',
    name: 'The Obsidian Steps',
    tagline: 'Each stair is cut from night.',
    description: 'Moonward Knights hold the black stairs against all light.',
    skyHue: 262,
    accentHue: 20,
    miniBoss: 'Obsidian Knight',
    boss: 'The Ebon Regent',
    swarm: 'imp',
    line: 'knight',
    heavy: 'golem',
    flavor: 'archer',
    extra: 'wraith',
    rules: ['doubleShot'],
    weather: 'none',
    motif: 'pillars',
    kit: 2,
  },
  {
    id: 'frostbound-keep',
    name: 'The Frostbound Keep',
    tagline: 'Winter keeps its prisoners well.',
    description: 'Frost-bitten stalkers blink past the walls while archers watch from the towers.',
    skyHue: 212,
    accentHue: 200,
    miniBoss: 'Rime Warden',
    boss: 'The Winter Castellan',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'golem',
    flavor: 'brood',
    extra: 'knight',
    rules: ['blinking'],
    weather: 'snow',
    motif: 'spires',
    kit: 3,
  },
  {
    id: 'vitreous-wilds',
    name: 'The Vitreous Wilds',
    tagline: 'The glass grows faster than the vines.',
    description: 'Shard-born swarms and Rift Broods rush the wall in glittering waves.',
    skyHue: 166,
    accentHue: 122,
    miniBoss: 'Shard Beast',
    boss: 'The Prismatic Maw',
    swarm: 'bomber',
    line: 'archer',
    heavy: 'brood',
    flavor: 'stalker',
    extra: 'imp',
    rules: ['frenzy'],
    weather: 'motes',
    motif: 'crystals',
    kit: 0,
  },
  {
    id: 'sanctum-of-echoes',
    name: 'The Sanctum of Echoes',
    tagline: 'Prayers repeat here. So do screams.',
    description: 'Echo priests mend the line while stalkers answer every call.',
    skyHue: 276,
    accentHue: 300,
    miniBoss: 'Echo Priest',
    boss: 'The Voiceless Choir',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['drowned'],
    weather: 'motes',
    motif: 'arches',
    kit: 1,
  },
  {
    id: 'broken-spire',
    name: 'The Broken Spire',
    tagline: 'The tower fell. Its keeper did not.',
    description: 'Stone golems and archers hold the ruins of a fallen academy.',
    skyHue: 220,
    accentHue: 46,
    miniBoss: 'Spire Warden',
    boss: 'The Fallen Archmage',
    swarm: 'imp',
    line: 'archer',
    heavy: 'golem',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['doubleShot', 'blinking'],
    weather: 'ash',
    motif: 'spires',
    kit: 5,
  },
  {
    id: 'verdant-rift',
    name: 'The Verdant Rift',
    tagline: 'Something green is eating the world.',
    description: 'Cinder Husks and Rift Broods pour out of a wound in the woods.',
    skyHue: 140,
    accentHue: 82,
    miniBoss: 'Thorn Beast',
    boss: 'The Verdant Colossus',
    swarm: 'bomber',
    line: 'archer',
    heavy: 'golem',
    flavor: 'brood',
    extra: 'imp',
    rules: ['leeching'],
    weather: 'none',
    motif: 'statues',
    kit: 3,
  },
  {
    id: 'halls-of-cinders',
    name: 'The Halls of Cinders',
    tagline: 'Ash on the floor. Fire in the rafters.',
    description: 'Knights and healers guard halls that have burned for a hundred years.',
    skyHue: 350,
    accentHue: 24,
    miniBoss: 'Cinder Castellan',
    boss: 'The Pyre Sovereign',
    swarm: 'imp',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['frenzy'],
    weather: 'embers',
    motif: 'arches',
    kit: 0,
  },
  {
    id: 'umbral-stair',
    name: 'The Umbral Stair',
    tagline: 'Down is the only way forward.',
    description: 'Stalkers and golems crowd a stair that descends into the dark.',
    skyHue: 250,
    accentHue: 276,
    miniBoss: 'Umbral Warden',
    boss: 'The Stairkeeper',
    swarm: 'stalker',
    line: 'golem',
    heavy: 'knight',
    flavor: 'brood',
    extra: 'archer',
    rules: ['warded'],
    weather: 'none',
    motif: 'pillars',
    kit: 1,
  },
  {
    id: 'mirrorlake',
    name: 'Mirrorlake',
    tagline: 'Your reflection arrives a moment late.',
    description: "Silver water doubles every arrow and every healer's prayer.",
    skyHue: 196,
    accentHue: 176,
    miniBoss: 'Mirror Sentinel',
    boss: 'The Glass Reflection',
    swarm: 'imp',
    line: 'archer',
    heavy: 'golem',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['blinking'],
    weather: 'rain',
    motif: 'crystals',
    kit: 2,
  },
  {
    id: 'shattered-crown',
    name: 'The Shattered Crown',
    tagline: 'The kingdom broke with its king.',
    description: 'Knights, golems, and Rift Wraiths answer a crown that lies in pieces.',
    skyHue: 230,
    accentHue: 48,
    miniBoss: 'Crown Guard',
    boss: 'The Broken King',
    swarm: 'imp',
    line: 'golem',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['leeching', 'frenzy'],
    weather: 'ash',
    motif: 'statues',
    kit: 6,
  },
  {
    id: 'stormward-cliffs',
    name: 'The Stormward Cliffs',
    tagline: 'Lightning holds the high road.',
    description: 'Archers and stalkers strike between the thunderclaps.',
    skyHue: 208,
    accentHue: 56,
    miniBoss: 'Storm Herald',
    boss: 'The Thunder Marquis',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'knight',
    flavor: 'bomber',
    extra: 'imp',
    rules: ['doubleShot'],
    weather: 'rain',
    motif: 'spires',
    kit: 0,
  },
  {
    id: 'gilded-abyss',
    name: 'The Gilded Abyss',
    tagline: 'Gold sinks too.',
    description: 'Golems and healers protect a treasury at the bottom of the sea.',
    skyHue: 214,
    accentHue: 38,
    miniBoss: 'Gilded Warden',
    boss: 'The Abyssal Treasurer',
    swarm: 'imp',
    line: 'archer',
    heavy: 'golem',
    flavor: 'healer',
    extra: 'wraith',
    rules: ['warded'],
    weather: 'motes',
    motif: 'pillars',
    kit: 1,
  },
  {
    id: 'ember-wastes',
    name: 'The Ember Wastes',
    tagline: 'The horizon is on fire.',
    description: 'Cinder Husks and Rift Wraiths cross a desert of ash beside armored knights.',
    skyHue: 20,
    accentHue: 36,
    miniBoss: 'Ash Reaver',
    boss: 'The Ember Tyrant',
    swarm: 'bomber',
    line: 'knight',
    heavy: 'golem',
    flavor: 'wraith',
    extra: 'brood',
    rules: ['frenzy'],
    weather: 'ash',
    motif: 'statues',
    kit: 2,
  },
  {
    id: 'cathedral-of-glass',
    name: 'The Cathedral of Glass',
    tagline: 'Every window shows your defeat.',
    description: 'Healers chant beneath a roof of shattered mirrors while golems keep the doors.',
    skyHue: 202,
    accentHue: 282,
    miniBoss: 'Glass Bishop',
    boss: 'The Prism Sovereign',
    swarm: 'imp',
    line: 'archer',
    heavy: 'golem',
    flavor: 'healer',
    extra: 'stalker',
    rules: ['drowned'],
    weather: 'motes',
    motif: 'crystals',
    kit: 3,
  },
  {
    id: 'hollow-gate',
    name: 'The Hollow Gate',
    tagline: 'It opens only inward.',
    description: 'Stalkers, knights and Rift Wraiths pour through a gate that has no other side, with Broods close behind.',
    skyHue: 190,
    accentHue: 112,
    miniBoss: 'Hollow Warden',
    boss: 'The Gatekeeper',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'knight',
    flavor: 'wraith',
    extra: 'healer',
    sixth: 'brood',
    rules: ['blinking', 'warded'],
    weather: 'none',
    motif: 'arches',
    kit: 7,
  },
  {
    id: 'eclipse-bastion',
    name: 'The Eclipse Bastion',
    tagline: 'The sun has not risen in years.',
    description: 'Golems and healers hold a fortress that blots out the sky.',
    skyHue: 266,
    accentHue: 50,
    miniBoss: 'Eclipse Sentinel',
    boss: 'The Shadowed Regent',
    swarm: 'imp',
    line: 'archer',
    heavy: 'golem',
    flavor: 'healer',
    extra: 'wraith',
    sixth: 'bomber',
    rules: ['drowned'],
    weather: 'snow',
    motif: 'pillars',
    kit: 1,
  },
  {
    id: 'riven-sea',
    name: 'The Riven Sea',
    tagline: 'The water itself is at war.',
    description: 'Rift Wraiths and Cinder Husks ride a tide of broken waves.',
    skyHue: 210,
    accentHue: 14,
    miniBoss: 'Tide Reaver',
    boss: 'The Sundered Tide',
    swarm: 'bomber',
    line: 'archer',
    heavy: 'golem',
    flavor: 'wraith',
    extra: 'knight',
    rules: ['doubleShot'],
    weather: 'rain',
    motif: 'spires',
    kit: 2,
  },
  {
    id: 'ashen-zenith',
    name: 'The Ashen Zenith',
    tagline: 'At the top of the world, nothing breathes.',
    description: 'Elite knights, healers, Broods and husks hold the final road to the summit.',
    skyHue: 356,
    accentHue: 40,
    miniBoss: 'Zenith Reaver',
    boss: 'The Ashen Emperor',
    swarm: 'bomber',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'golem',
    sixth: 'brood',
    rules: ['frenzy'],
    weather: 'ash',
    motif: 'statues',
    kit: 3,
  },
  {
    id: 'throne-of-echoes',
    name: 'The Throne of Echoes',
    tagline: 'Every king who failed still sits here.',
    description: "All of the rift's champions return to defend an empty throne.",
    skyHue: 272,
    accentHue: 186,
    miniBoss: 'Echo Sovereign',
    boss: 'The Remembered King',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    sixth: 'brood',
    rules: ['leeching'],
    weather: 'motes',
    motif: 'arches',
    kit: 0,
  },
  {
    id: 'last-firmament',
    name: 'The Last Firmament',
    tagline: 'At the edge of night, the last star answers.',
    description: 'The rift sends everything it has: knights, healers, Rift Wraiths and Broods. Hold the wall, and end the long night.',
    skyHue: 242,
    accentHue: 48,
    miniBoss: 'Firmament Herald',
    boss: 'The Firmament Sovereign',
    swarm: 'stalker',
    line: 'archer',
    heavy: 'knight',
    flavor: 'healer',
    extra: 'wraith',
    sixth: 'brood',
    rules: ['warded', 'doubleShot'],
    weather: 'motes',
    motif: 'crystals',
    kit: 8,
  },
];

function summon(type: Roster, count: number, every: number): BossAbility {
  const heavy = type === 'healer' || type === 'golem' || type === 'knight';
  return { kind: 'summon', type, count: heavy ? 1 : count, every, name: summonName(type) };
}

function slam(every: number, windup: number, power: number, name: string): BossAbility {
  return { kind: 'slam', every, windup, power, name };
}

function volley(every: number, count: number, power: number, name: string): BossAbility {
  return { kind: 'volley', every, windup: 0.9, count, power, name };
}

function ward(every: number, power: number, duration: number, name: string): BossAbility {
  return { kind: 'ward', every, windup: 0.8, power, duration, name };
}

function siphon(every: number, windup: number, power: number, name: string): BossAbility {
  return { kind: 'siphon', every, windup, power, name };
}

const CURSE_NAMES = ['Rift Curse', 'Dusk Curse', 'Ash Curse', 'Tide Curse', 'Star Curse', 'Grave Curse'];
const PORTAL_NAMES = ['Rift Portal', 'Dusk Gate', 'Ember Gate', 'Tide Gate', 'Star Gate', 'Grave Gate'];
const PHASE3_SLAM_NAMES = ['Ruin Slam', 'Final Slam', 'Deep Slam', 'Crown Breaker', 'Riftbreaker', 'Firmament Fall'];
const PHASE3_VOLLEY_NAMES = ['Ruin Volley', 'Final Volley', 'Deep Volley', 'Crown Volley', 'Rift Volley', 'Firmament Volley'];
const PHASE3_SIPHON_NAMES = ['Ruin Siphon', 'Final Siphon', 'Deep Siphon', 'Crown Drain', 'Rift Siphon', 'Last Light Drain'];

/**
 * Phase 2 and phase 3 arts for a later stage. Phase 2 alternates between a
 * wall curse and a portal summon from stage to stage; phase 3 adds a heavier
 * slam, volley, or siphon.
 */
function buildPhaseArts(
  spec: LaterStageSpec,
  seed: number,
): { phase2: BossAbility[]; phase3: BossAbility[] } {
  const nameIndex = seed % 6;
  const portalType: Roster = spec.flavor === 'healer' ? spec.extra : spec.flavor;
  const phase2: BossAbility[] =
    seed % 2 === 0
      ? [
          {
            kind: 'curse',
            every: 15,
            windup: 0.95,
            power: 0.5,
            duration: 4,
            name: CURSE_NAMES[nameIndex],
          },
        ]
      : [
          {
            kind: 'portal',
            every: 16,
            windup: 1.1,
            count: seed % 5 === 0 ? 3 : 2,
            type: portalType,
            name: PORTAL_NAMES[nameIndex],
          },
        ];
  const phase3: BossAbility[] =
    seed % 3 === 0
      ? [slam(9.5, 1, 0.36, PHASE3_SLAM_NAMES[nameIndex])]
      : seed % 3 === 1
        ? [volley(8.5, 5, 0.12, PHASE3_VOLLEY_NAMES[nameIndex])]
        : [siphon(11.5, 1, 0.34, PHASE3_SIPHON_NAMES[nameIndex])];
  return { phase2, phase3 };
}

function buildKit(spec: LaterStageSpec, seed: number): BossKits {
  const slamName = SLAM_NAMES[seed % SLAM_NAMES.length];
  const volleyName = VOLLEY_NAMES[seed % VOLLEY_NAMES.length];
  const wardName = WARD_NAMES[seed % WARD_NAMES.length];
  switch (spec.kit) {
    case 0:
      return kit(
        [summon(spec.flavor, 2, 8.5), slam(11, 1.05, 0.27, slamName)],
        [
          summon(spec.flavor, 2, 7.5),
          slam(10.5, 1.05, 0.32, slamName),
          volley(11.5, 4, 0.1, volleyName),
          ENRAGE,
        ],
      );
    case 1:
      return kit(
        [ward(12, 0.07, 5, wardName), summon(spec.line, 2, 10)],
        [ward(13, 0.07, 5, wardName), volley(9.5, 4, 0.11, volleyName), summon(spec.flavor, 1, 14)],
      );
    case 2:
      return kit(
        [slam(10.5, 1, 0.28, slamName), summon(spec.flavor, 1, 11)],
        [
          slam(10.5, 1, 0.3, slamName),
          volley(10.5, 5, 0.09, volleyName),
          summon(spec.flavor, 1, 13),
          ENRAGE,
        ],
      );
    case 3:
    default:
      return kit(
        [
          volley(9.5, 4, 0.09, volleyName),
          ward(13, 0.06, 4.5, wardName),
          summon(spec.swarm, 1, 12),
        ],
        [
          slam(11.5, 1, 0.3, slamName),
          volley(10.5, 4, 0.09, volleyName),
          ward(14, 0.07, 5, wardName),
          summon(spec.swarm, 1, 13),
          ENRAGE,
        ],
      );
    // Milestone kits: each one is unique to a late stage.
    case 4:
      // Stage 10 — The Drowned Choir: healers, wards, and a life-draining hymn.
      return kit(
        [ward(14, 0.06, 4.5, 'Chapel Ward'), summon('healer', 1, 12)],
        [
          ward(15, 0.06, 5, 'Drowned Aegis'),
          volley(10.5, 4, 0.09, 'Hymn of Spears'),
          siphon(12.5, 1.05, 0.32, 'Soul Tide'),
          summon('healer', 1, 14),
          ENRAGE,
        ],
      );
    case 5:
      // Stage 15 — The Fallen Archmage: volleys, a mana siphon, and falling stone.
      return kit(
        [
          volley(10, 4, 0.1, 'Arcane Volley'),
          ward(13, 0.06, 4.5, 'Spire Ward'),
          summon('wraith', 1, 13),
        ],
        [
          volley(9, 5, 0.1, 'Archmage Volley'),
          siphon(11, 1, 0.34, 'Mana Siphon'),
          ward(14, 0.07, 5, 'Broken Ward'),
          slam(12, 1.1, 0.3, 'Falling Spire'),
          summon('wraith', 1, 12),
          ENRAGE,
        ],
      );
    case 6:
      // Stage 20 — The Broken King: a heavy melee ruler who guards and drains.
      return kit(
        [
          slam(10.5, 1.05, 0.3, 'Crown Slam'),
          ward(12.5, 0.06, 5, 'Crown Ward'),
          summon('wraith', 1, 12),
        ],
        [
          slam(10, 1.05, 0.33, 'Broken Crown Slam'),
          siphon(11, 1, 0.34, 'Crown Siphon'),
          volley(11.5, 4, 0.1, 'Crown Volley'),
          ward(13.5, 0.07, 5, 'Royal Aegis'),
          summon('knight', 1, 14),
          ENRAGE,
        ],
      );
    case 7:
      // Stage 25 — The Gatekeeper: stalker packs, broods, and void fire.
      return kit(
        [
          summon('stalker', 2, 10),
          volley(9.5, 4, 0.1, 'Gate Volley'),
          slam(11, 1.05, 0.28, 'Threshold Slam'),
        ],
        [
          summon('stalker', 2, 9.5),
          summon('brood', 1, 12),
          siphon(11, 1, 0.34, 'Gate Siphon'),
          volley(10, 5, 0.09, 'Hollow Volley'),
          slam(11.5, 1.05, 0.3, 'Gatecrash'),
          ENRAGE,
        ],
      );
    case 8:
      // Stage 30 — The Firmament Sovereign: every art, faster and stronger.
      return kit(
        [
          volley(9.5, 5, 0.1, 'Starfall Volley'),
          ward(12.5, 0.07, 5, 'Firmament Ward'),
          slam(11, 1.05, 0.3, 'Firmament Slam'),
          summon('wraith', 1, 12),
        ],
        [
          slam(10.5, 1.05, 0.32, 'Sovereign Slam'),
          volley(10, 5, 0.1, 'Firmament Volley'),
          siphon(10.5, 1, 0.36, 'Last Light Siphon'),
          ward(13.5, 0.08, 5.5, 'Sovereign Ward'),
          summon('wraith', 1, 12.5),
          ENRAGE,
        ],
      );
  }
}

function buildWaves(spec: LaterStageSpec, density: number, seed: number): WaveTemplate[] {
  const n = (count: number) => Math.max(1, Math.round(count * density));
  const gap = (interval: number) => Math.max(0.16, interval * (1 - 0.08 * (density - 1)));
  const unit = (
    type: Roster,
    count: number,
    interval: number,
    delay: number,
    lane: LaneMode = 'cluster',
  ) => g(type, n(count), gap(interval), delay, rosterLane(type, lane));
  const sixth = (count: number, interval: number, delay: number): WaveGroup[] =>
    spec.sixth ? [unit(spec.sixth, count, interval, delay, 'random')] : [];
  const wt = (waveNumber: number) => WAVE_TITLES[(seed * 7 + waveNumber * 3) % WAVE_TITLES.length];

  // Regular waves pick one of three orders. Boss waves (5, 15 and 20) stay fixed.
  const variant = seed % 3;

  const wave1 = wave(wt(1), unit(spec.swarm, 8, 0.44, 0.5), unit(spec.flavor, 1, 1, 3.4));

  const wave2 = [
    wave(wt(2), unit(spec.line, 2, 1, 0.4), unit(spec.flavor, 2, 1.5, 1.8), unit(spec.swarm, 6, 0.38, 2.6)),
    wave(wt(2), unit(spec.flavor, 2, 1.5, 0.4), unit(spec.swarm, 6, 0.38, 1.4), unit(spec.line, 2, 1, 2.6)),
    wave(wt(2), unit(spec.swarm, 6, 0.38, 0.4), unit(spec.line, 2, 1, 1.4), unit(spec.flavor, 2, 1.5, 2.4)),
  ][variant];

  const wave3 = [
    wave(wt(3), unit(spec.heavy, 2, 2.1, 0.4), unit(spec.swarm, 10, 0.3, 1.5), unit(spec.extra, 3, 1.1, 3.2)),
    wave(wt(3), unit(spec.line, 3, 1, 0.4), unit(spec.swarm, 10, 0.3, 1.4), unit(spec.heavy, 2, 2.1, 2.8)),
    wave(wt(3), unit(spec.swarm, 10, 0.3, 0.4), unit(spec.heavy, 2, 2.1, 1.8), unit(spec.extra, 3, 1.1, 3.4)),
  ][variant];

  const wave4 = [
    wave(
      wt(4),
      unit(spec.flavor, 3, 1.2, 0.4),
      unit(spec.line, 3, 0.9, 1.2),
      unit(spec.swarm, 8, 0.28, 2.6),
      unit(spec.heavy, 2, 1.9, 3.8),
      ...sixth(2, 1.6, 4.4),
    ),
    wave(
      wt(4),
      unit(spec.line, 3, 0.9, 0.4),
      unit(spec.swarm, 8, 0.28, 1.2),
      unit(spec.flavor, 3, 1.2, 2.6),
      unit(spec.heavy, 2, 1.9, 3.8),
      ...sixth(2, 1.6, 4.4),
    ),
    wave(
      wt(4),
      unit(spec.flavor, 3, 1.2, 0.4),
      unit(spec.heavy, 2, 1.9, 1.2),
      unit(spec.line, 3, 0.9, 2.2),
      unit(spec.swarm, 8, 0.28, 3.2),
      ...sixth(2, 1.6, 4.8),
    ),
  ][variant];

  const wave5 = wave(
    wt(5),
    unit(spec.line, 3, 1.1, 0.4),
    boss(1.6, 'mini'),
    unit(spec.flavor, 2, 1.6, 3.2),
    unit(spec.swarm, 6, 0.3, 3.8),
  );

  const wave6 = [
    wave(
      wt(6),
      unit(spec.swarm, 12, 0.24, 0.3),
      unit(spec.flavor, 3, 1.5, 2),
      unit(spec.line, 3, 0.8, 3),
      unit(spec.heavy, 2, 1.9, 4.2),
      ...sixth(3, 1.4, 4.8),
    ),
    wave(
      wt(6),
      unit(spec.swarm, 12, 0.24, 0.3),
      unit(spec.flavor, 3, 1.5, 1.8),
      unit(spec.heavy, 3, 1.9, 3.2),
      unit(spec.line, 3, 0.8, 4.4),
      ...sixth(3, 1.4, 5.2),
    ),
    wave(
      wt(6),
      unit(spec.line, 4, 0.8, 0.3),
      unit(spec.swarm, 12, 0.24, 1.6),
      unit(spec.flavor, 3, 1.5, 2.8),
      unit(spec.heavy, 2, 1.9, 4.2),
      ...sixth(3, 1.4, 4.8),
    ),
  ][variant];

  const wave7 = [
    wave(wt(7), unit(spec.heavy, 4, 1.5, 0.3), unit(spec.line, 5, 0.8, 1.2), unit(spec.swarm, 8, 0.25, 2.8), unit(spec.extra, 3, 1.2, 4)),
    wave(wt(7), unit(spec.line, 5, 0.8, 0.3), unit(spec.heavy, 4, 1.5, 1.4), unit(spec.extra, 3, 1.2, 2.8), unit(spec.swarm, 8, 0.25, 3.6)),
    wave(wt(7), unit(spec.heavy, 3, 1.5, 0.3), unit(spec.swarm, 10, 0.24, 1.4), unit(spec.line, 5, 0.8, 2.4), unit(spec.extra, 3, 1.2, 4)),
  ][variant];

  const wave8 = [
    wave(
      wt(8),
      unit(spec.line, 6, 0.7, 0.4),
      unit(spec.swarm, 14, 0.2, 1.6),
      unit(spec.heavy, 3, 1.7, 3.2),
      unit(spec.flavor, 2, 1.6, 4.2),
      ...sixth(4, 1.2, 4.8),
    ),
    wave(
      wt(8),
      unit(spec.swarm, 14, 0.2, 0.3),
      unit(spec.line, 6, 0.7, 1.2),
      unit(spec.flavor, 3, 1.5, 2.6),
      unit(spec.heavy, 3, 1.7, 3.8),
      ...sixth(4, 1.2, 5),
    ),
    wave(
      wt(8),
      unit(spec.heavy, 3, 1.7, 0.3),
      unit(spec.swarm, 14, 0.2, 1.2),
      unit(spec.extra, 4, 1.1, 2.8),
      unit(spec.line, 6, 0.7, 3.8),
      ...sixth(4, 1.2, 5),
    ),
  ][variant];

  const wave9 = [
    wave(
      wt(9),
      unit(spec.heavy, 5, 1.4, 0.3),
      unit(spec.line, 6, 0.65, 1.8),
      unit(spec.swarm, 12, 0.22, 3),
      unit(spec.flavor, 2, 1.6, 3.8),
      unit(spec.extra, 3, 1.2, 4.6),
    ),
    wave(
      wt(9),
      unit(spec.heavy, 5, 1.4, 0.3),
      unit(spec.swarm, 12, 0.22, 1.4),
      unit(spec.line, 6, 0.65, 2.6),
      unit(spec.extra, 3, 1.2, 3.8),
      unit(spec.flavor, 2, 1.6, 4.8),
    ),
    wave(
      wt(9),
      unit(spec.line, 6, 0.65, 0.3),
      unit(spec.heavy, 5, 1.4, 1.6),
      unit(spec.extra, 4, 1.1, 2.8),
      unit(spec.swarm, 12, 0.22, 3.8),
      unit(spec.flavor, 2, 1.6, 4.8),
    ),
  ][variant];

  // Second half of the stage (waves 10–19), then the final boss at wave 20.
  const wave10 = [
    wave(
      wt(10),
      unit(spec.heavy, 4, 1.7, 0.3),
      unit(spec.line, 6, 0.75, 1.6),
      unit(spec.flavor, 3, 1.4, 3.0),
      unit(spec.swarm, 10, 0.22, 4.0),
      ...sixth(3, 1.3, 4.6),
    ),
    wave(
      wt(10),
      unit(spec.line, 6, 0.75, 0.3),
      unit(spec.swarm, 12, 0.22, 1.4),
      unit(spec.heavy, 4, 1.7, 2.8),
      unit(spec.extra, 3, 1.1, 4.0),
      ...sixth(3, 1.3, 4.8),
    ),
    wave(
      wt(10),
      unit(spec.flavor, 3, 1.4, 0.3),
      unit(spec.heavy, 4, 1.7, 1.4),
      unit(spec.extra, 4, 1.1, 2.8),
      unit(spec.swarm, 10, 0.22, 3.8),
      ...sixth(3, 1.3, 4.8),
    ),
  ][variant];

  const wave11 = [
    wave(
      wt(11),
      unit(spec.swarm, 14, 0.22, 0.3),
      unit(spec.flavor, 3, 1.4, 1.8),
      unit(spec.line, 4, 0.75, 2.8),
      unit(spec.heavy, 3, 1.8, 4.0),
      ...sixth(3, 1.3, 4.8),
    ),
    wave(
      wt(11),
      unit(spec.line, 5, 0.75, 0.3),
      unit(spec.swarm, 14, 0.22, 1.4),
      unit(spec.heavy, 3, 1.8, 3.0),
      unit(spec.flavor, 3, 1.4, 4.2),
      ...sixth(3, 1.3, 4.8),
    ),
    wave(
      wt(11),
      unit(spec.flavor, 4, 1.4, 0.3),
      unit(spec.swarm, 12, 0.22, 1.6),
      unit(spec.line, 4, 0.75, 2.8),
      unit(spec.heavy, 3, 1.8, 4.0),
      ...sixth(3, 1.3, 4.8),
    ),
  ][variant];

  const wave12 = [
    wave(
      wt(12),
      unit(spec.heavy, 5, 1.4, 0.3),
      unit(spec.line, 6, 0.74, 1.2),
      unit(spec.swarm, 10, 0.23, 2.6),
      unit(spec.extra, 4, 1.1, 3.8),
      ...sixth(2, 1.4, 4.6),
    ),
    wave(
      wt(12),
      unit(spec.line, 6, 0.74, 0.3),
      unit(spec.heavy, 5, 1.4, 1.4),
      unit(spec.extra, 4, 1.1, 2.8),
      unit(spec.swarm, 10, 0.23, 3.6),
      ...sixth(2, 1.4, 4.6),
    ),
    wave(
      wt(12),
      unit(spec.heavy, 4, 1.4, 0.3),
      unit(spec.swarm, 12, 0.22, 1.4),
      unit(spec.line, 6, 0.74, 2.4),
      unit(spec.extra, 4, 1.1, 3.8),
      ...sixth(2, 1.4, 4.6),
    ),
  ][variant];

  const wave13 = [
    wave(
      wt(13),
      unit(spec.line, 7, 0.66, 0.4),
      unit(spec.swarm, 14, 0.2, 1.4),
      unit(spec.heavy, 4, 1.6, 3.0),
      unit(spec.flavor, 3, 1.45, 4.0),
      ...sixth(4, 1.15, 4.8),
    ),
    wave(
      wt(13),
      unit(spec.swarm, 16, 0.19, 0.3),
      unit(spec.line, 7, 0.66, 1.2),
      unit(spec.flavor, 3, 1.45, 2.6),
      unit(spec.heavy, 4, 1.6, 3.6),
      ...sixth(4, 1.15, 4.8),
    ),
    wave(
      wt(13),
      unit(spec.heavy, 4, 1.6, 0.3),
      unit(spec.swarm, 14, 0.2, 1.2),
      unit(spec.extra, 5, 1.05, 2.6),
      unit(spec.line, 7, 0.66, 3.6),
      ...sixth(4, 1.15, 4.8),
    ),
  ][variant];

  const wave14 = [
    wave(
      wt(14),
      unit(spec.heavy, 6, 1.35, 0.3),
      unit(spec.line, 7, 0.64, 1.6),
      unit(spec.swarm, 12, 0.21, 2.8),
      unit(spec.flavor, 3, 1.45, 3.8),
      unit(spec.extra, 4, 1.1, 4.6),
      ...sixth(3, 1.2, 5.0),
    ),
    wave(
      wt(14),
      unit(spec.heavy, 6, 1.35, 0.3),
      unit(spec.swarm, 14, 0.2, 1.4),
      unit(spec.line, 7, 0.64, 2.4),
      unit(spec.extra, 4, 1.1, 3.6),
      unit(spec.flavor, 3, 1.45, 4.6),
      ...sixth(3, 1.2, 5.0),
    ),
    wave(
      wt(14),
      unit(spec.line, 7, 0.64, 0.3),
      unit(spec.heavy, 6, 1.35, 1.6),
      unit(spec.extra, 5, 1.05, 2.8),
      unit(spec.swarm, 12, 0.21, 3.8),
      unit(spec.flavor, 3, 1.45, 4.8),
      ...sixth(3, 1.2, 5.0),
    ),
  ][variant];

  const wave15 = wave(
    wt(15),
    unit(spec.line, 5, 0.9, 0.4),
    boss(1.6, 'mini'),
    unit(spec.heavy, 3, 1.7, 3.0),
    unit(spec.flavor, 3, 1.4, 3.6),
    unit(spec.swarm, 8, 0.26, 4.2),
    ...sixth(2, 1.5, 4.8),
  );

  const wave16 = [
    wave(
      wt(16),
      unit(spec.heavy, 6, 1.35, 0.3),
      unit(spec.swarm, 14, 0.19, 1.2),
      unit(spec.line, 7, 0.64, 2.4),
      unit(spec.flavor, 3, 1.4, 3.6),
      ...sixth(3, 1.15, 4.6),
    ),
    wave(
      wt(16),
      unit(spec.line, 7, 0.64, 0.3),
      unit(spec.heavy, 6, 1.35, 1.4),
      unit(spec.swarm, 14, 0.19, 2.6),
      unit(spec.extra, 4, 1.05, 3.8),
      ...sixth(3, 1.15, 4.8),
    ),
    wave(
      wt(16),
      unit(spec.swarm, 16, 0.18, 0.3),
      unit(spec.line, 7, 0.64, 1.4),
      unit(spec.heavy, 6, 1.35, 2.8),
      unit(spec.flavor, 3, 1.4, 4.0),
      ...sixth(3, 1.15, 4.8),
    ),
  ][variant];

  const wave17 = [
    wave(
      wt(17),
      unit(spec.line, 8, 0.62, 0.4),
      unit(spec.extra, 5, 1.0, 1.6),
      unit(spec.heavy, 5, 1.4, 2.8),
      unit(spec.swarm, 14, 0.19, 3.8),
      ...sixth(4, 1.1, 4.6),
    ),
    wave(
      wt(17),
      unit(spec.extra, 5, 1.0, 0.4),
      unit(spec.line, 8, 0.62, 1.6),
      unit(spec.swarm, 14, 0.19, 2.8),
      unit(spec.heavy, 5, 1.4, 4.0),
      ...sixth(4, 1.1, 4.6),
    ),
    wave(
      wt(17),
      unit(spec.line, 8, 0.62, 0.4),
      unit(spec.heavy, 5, 1.4, 1.4),
      unit(spec.extra, 5, 1.0, 2.8),
      unit(spec.flavor, 3, 1.4, 3.8),
      unit(spec.swarm, 12, 0.2, 4.4),
      ...sixth(4, 1.1, 4.8),
    ),
  ][variant];

  const wave18 = [
    wave(
      wt(18),
      unit(spec.swarm, 18, 0.18, 0.3),
      unit(spec.heavy, 6, 1.35, 1.6),
      unit(spec.line, 7, 0.62, 2.8),
      unit(spec.flavor, 4, 1.35, 4.0),
      ...sixth(4, 1.1, 4.8),
    ),
    wave(
      wt(18),
      unit(spec.heavy, 6, 1.35, 0.3),
      unit(spec.swarm, 16, 0.18, 1.4),
      unit(spec.line, 7, 0.62, 2.8),
      unit(spec.extra, 4, 1.0, 4.0),
      ...sixth(4, 1.1, 4.8),
    ),
    wave(
      wt(18),
      unit(spec.line, 8, 0.62, 0.3),
      unit(spec.heavy, 6, 1.35, 1.4),
      unit(spec.swarm, 16, 0.18, 2.8),
      unit(spec.flavor, 4, 1.35, 4.0),
      ...sixth(4, 1.1, 4.8),
    ),
  ][variant];

  const wave19 = [
    wave(
      wt(19),
      unit(spec.heavy, 6, 1.3, 0.3),
      unit(spec.line, 7, 0.6, 1.6),
      unit(spec.extra, 4, 1.0, 2.8),
      unit(spec.swarm, 13, 0.18, 3.8),
      unit(spec.flavor, 3, 1.35, 4.6),
      ...sixth(3, 1.1, 5.0),
    ),
    wave(
      wt(19),
      unit(spec.swarm, 14, 0.17, 0.3),
      unit(spec.heavy, 6, 1.3, 1.4),
      unit(spec.line, 7, 0.6, 2.8),
      unit(spec.extra, 4, 1.0, 4.0),
      unit(spec.flavor, 3, 1.35, 4.8),
      ...sixth(3, 1.1, 5.0),
    ),
    wave(
      wt(19),
      unit(spec.line, 7, 0.6, 0.3),
      unit(spec.heavy, 6, 1.3, 1.4),
      unit(spec.swarm, 14, 0.17, 2.8),
      unit(spec.extra, 4, 1.0, 4.0),
      unit(spec.flavor, 3, 1.35, 4.8),
      ...sixth(3, 1.1, 5.0),
    ),
  ][variant];

  const wave20 = wave(
    wt(20),
    unit(spec.line, 5, 0.85, 0.4),
    boss(1.8, 'final'),
    unit(spec.heavy, 4, 1.8, 4),
    unit(spec.flavor, 3, 1.5, 4.8),
    unit(spec.swarm, 12, 0.24, 6.0),
    ...sixth(4, 1.3, 6.8),
  );

  return [
    wave1,
    wave2,
    wave3,
    wave4,
    wave5,
    wave6,
    wave7,
    wave8,
    wave9,
    wave10,
    wave11,
    wave12,
    wave13,
    wave14,
    wave15,
    wave16,
    wave17,
    wave18,
    wave19,
    wave20,
  ];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Small per-stage multiplier trims. These stages carry rules that stack with
 * the Threat V rule set; without a trim their Threat V runs are near
 * impossible even with a full Workshop (see the balance sim Threat V rows).
 * The trim can put a stage slightly below the previous stage's base
 * multiplier; its stacked rules still keep it a step up in play.
 */
const STAGE_TUNING: Record<string, { hp?: number; dmg?: number }> = {
  'chapel-of-tides': { hp: 0.84, dmg: 0.86 },
  'broken-spire': { hp: 0.82, dmg: 0.84 },
  'shattered-crown': { hp: 0.9, dmg: 0.92 },
  'gilded-abyss': { hp: 0.88, dmg: 0.9 },
  'hollow-gate': { hp: 0.8, dmg: 0.82 },
  'ashen-zenith': { hp: 0.88, dmg: 0.9 },
  'last-firmament': { hp: 0.76, dmg: 0.78 },
};

function buildLaterStages(): StageConfig[] {
  return LATER_STAGE_SPECS.map((spec, i) => {
    const index = 5 + i; // zero-based stage index: stage 6 = 5
    const step = index - 4; // 1..25
    const numeral = romanNumeral(index + 1);
    const density = 1 + (index - 5) * 0.007;
    const tuning = STAGE_TUNING[spec.id] ?? {};
    return {
      id: spec.id,
      name: spec.name,
      numeral,
      tagline: spec.tagline,
      description: spec.description,
      threatLabel: `Tier ${numeral}`,
      hpMult: round2(4.2 * Math.pow(step, 0.15) * (tuning.hp ?? 1)),
      dmgMult: round2(2.8 * Math.pow(step, 0.11) * (tuning.dmg ?? 1)),
      shardMult: round2(3.3 * Math.pow(1.022, step)),
      miniBossName: spec.miniBoss,
      bossName: spec.boss,
      rules: [...spec.rules],
      weather: spec.weather,
      motif: spec.motif,
      waves: buildWaves(spec, density, index + 1),
      bossKits: {
        ...buildKit(spec, index + 1),
        ...buildPhaseArts(spec, index + 1),
      },
      theme: makeTheme(spec.skyHue, spec.accentHue),
    };
  });
}

export const STAGES: StageConfig[] = [...CORE_STAGES, ...buildLaterStages()];
