// Shared types for the simulation. Nothing in this file touches the DOM.

import type { DefeatReview } from './defeat-review';

export const WORLD_WIDTH = 720;
export const WAVES_PER_STAGE = 20;
/** Extra difficulty levels (I–V) available after a stage is cleared. */
export const THREAT_STEPS = 5;

export type SpellId =
  | 'arcaneBolt'
  | 'fireball'
  | 'frostNova'
  | 'chainLightning'
  | 'dawnAegis'
  | 'runicSigil'
  | 'voidLance'
  | 'runicSentry';
export type OathId = 'embers' | 'rime' | 'storms' | 'dawn' | 'echoes' | 'wards';
export type EnemyType =
  | 'imp'
  | 'golem'
  | 'archer'
  | 'knight'
  | 'bomber'
  | 'healer'
  | 'stalker'
  | 'brood'
  | 'wraith'
  | 'bulwark'
  | 'banneret'
  | 'matron'
  | 'boss';
export type BossTier = 'mini' | 'final';
export type BossAbilityKind =
  | 'summon'
  | 'slam'
  | 'volley'
  | 'ward'
  | 'enrage'
  | 'siphon'
  | 'curse'
  | 'portal';
/** Which level-5 evolution a spell uses: 'a' = first (levels[4]), 'b' = alternate. */
export type SpellEvolutionId = 'a' | 'b';
/** Permanent perks chosen at every fifth Ascension level. */
export type AscensionPerkId =
  | 'keenEye'
  | 'fleetFingers'
  | 'wallMender'
  | 'secondWind'
  | 'titanBreaker'
  | 'openingHand'
  | 'fieldMedic'
  | 'scholar'
  | 'ironWall'
  | 'shardSense';
/** Readability, motion, and battery preferences. */
export interface DisplaySettings {
  textSize: 'normal' | 'large' | 'xlarge';
  highContrast: boolean;
  reduceEffects: boolean;
  batterySaver: boolean;
  shapeCues: boolean;
}
/** Where damage came from, for the in-run damage meter. */
export type DamageSource = SpellId | 'thorns' | 'other';
/** Rules that change how a stage or a Threat level plays. */
export type StageRuleId = 'frenzy' | 'warded' | 'blinking' | 'doubleShot' | 'leeching' | 'drowned';
/** Cosmetic Bastion styles bought with shards (wall, banners, share card frame). */
export type BastionStyleId = 'standard' | 'moonlit' | 'emberforged' | 'gilded' | 'abyssal' | 'astral';
/** Ambient weather layer drawn behind the battlefield. */
export type StageWeather = 'none' | 'rain' | 'ash' | 'snow' | 'embers' | 'motes';
/** Background silhouette family for a stage. */
export type StageMotif = 'classic' | 'arches' | 'spires' | 'pillars' | 'crystals' | 'statues';
export type Phase = 'playing' | 'levelup' | 'victory' | 'defeat';
export type WaveState = 'intermission' | 'spawning' | 'clearing';
export type Rarity = 'common' | 'rare' | 'epic';
export type CardKind = 'newSpell' | 'spellUpgrade' | 'evolution' | 'wall' | 'utility';
export type CardIcon =
  | 'bolt'
  | 'fire'
  | 'frost'
  | 'lightning'
  | 'wall'
  | 'heart'
  | 'regen'
  | 'haste'
  | 'damage'
  | 'crit'
  | 'critDmg'
  | 'cooldown'
  | 'storm'
  | 'sword'
  | 'book'
  | 'reroll'
  | 'twin'
  | 'thorns'
  | 'shatter'
  | 'spread'
  | 'sun'
  | 'rune'
  | 'medal'
  | 'gift'
  | 'phone'
  | 'star'
  | 'lance'
  | 'sentry'
  | 'shield';

/* ------------------------------------------------------------------ */
/* Data-driven definitions                                             */
/* ------------------------------------------------------------------ */

export interface SpellStats {
  damage: number;
  cooldown: number;
  /** Arcane Bolt: number of bolts per cast. */
  projectiles?: number;
  /** Arcane Bolt / Fireball projectile speed. */
  speed?: number;
  /** Fireball blast radius, or Frost Nova maximum radius. */
  radius?: number;
  /** Fireball burn damage per second. */
  burnDps?: number;
  burnDuration?: number;
  /** Frost Nova / Void Lance / Runic Sigil: slow strength (0.4 = 40% slower) and duration. */
  slowAmount?: number;
  slowDuration?: number;
  /** Frost Nova ring expansion speed. */
  ringSpeed?: number;
  /** Chain Lightning additional targets and jump range. */
  bounces?: number;
  bounceRange?: number;
  /** Arcane Bolt evolution: extra foes a bolt passes through. */
  pierce?: number;
  /** Arcane Bolt alternate evolution: bounce damage fraction to a nearby foe. */
  ricochet?: number;
  /** Fireball evolution: burning pool left behind by the blast. */
  poolDps?: number;
  poolDuration?: number;
  poolRadius?: number;
  /** Frost Nova evolution: bonus damage against foes that are already slowed. */
  shatterBonus?: number;
  /** Chain Lightning evolution: extra damage per jump over the first hit. */
  escalate?: number;
  /** Runic Sentry: armed sentries allowed at once, their life, and shot gap. */
  maxSentries?: number;
  sentryLife?: number;
  fireInterval?: number;
  /** Dawn Aegis: Wall HP restored on cast, and per foe struck (evolution). */
  heal?: number;
  healPerHit?: number;
  /** Runic Sigil: armed sigils allowed at once, and how long each one waits. */
  maxArmed?: number;
  sigilLife?: number;
  /** Resonance evolution: extra blasts after the first, and the gap between them. */
  echoBlasts?: number;
  echoDelay?: number;
}

/** Second level-5 evolution: a full set of stats and its own name. */
export interface SpellEvolution {
  name: string;
  description: string;
  /** Complete level-5 stats used when this evolution is chosen. */
  stats: SpellStats;
}

export interface SpellConfig {
  id: SpellId;
  name: string;
  role: string;
  description: string;
  color: string;
  icon: CardIcon;
  /** Index 0 is level 1. Maximum level is levels.length. */
  levels: SpellStats[];
  /** Titles for reaching level 2, 3, 4 and 5. Level 5 is the first evolution. */
  upgradeNames: string[];
  /** Short descriptions matching upgradeNames. */
  upgradeDescriptions: string[];
  /** The second level-5 evolution the player can pick instead. */
  altEvolution: SpellEvolution;
}

export interface OathDef {
  id: OathId;
  name: string;
  tagline: string;
  description: string;
  /** Short line for the passive bonus. */
  passive: string;
  /** Signature spell granted at run start. */
  spellId: SpellId;
  color: string;
  icon: CardIcon;
  /** Utility card tags that appear more often in drafts for this oath. */
  favoredTags: string[];
}

export interface EnemyConfig {
  id: EnemyType;
  name: string;
  description: string;
  hp: number;
  speed: number;
  damage: number;
  attackInterval: number;
  radius: number;
  xp: number;
  shardValue: number;
  ranged?: boolean;
  /** Ranged and support enemies hold this fraction down the screen. */
  stopFraction?: number;
  projectileSpeed?: number;
  isBoss?: boolean;
  /** Fraction of damage ignored per damage kind (e.g. a silver shield vs bolts). */
  damageReduction?: Partial<Record<DamageKind, number>>;
  /** Bursts on the wall: lands one heavy hit, then dies. */
  suicide?: boolean;
  /** Stops in the back line and heals nearby allies instead of attacking. */
  support?: boolean;
  healRange?: number;
  /** Fraction of an ally's maximum health restored per pulse. */
  healPct?: number;
  healTargets?: number;
  /** Rift Stalker: jumps forward by blinkDistance every blinkEvery seconds. */
  blinkEvery?: number;
  blinkDistance?: number;
  /** Rift Brood: bursts into this many of `splitInto` when slain. */
  splitInto?: EnemyType;
  splitCount?: number;
  /** Rift Wraith: fraction of wall damage dealt that heals the attacker. */
  lifesteal?: number;
  /** Rift Bulwark: spawns with an absorbing shield of this fraction of max HP. */
  shieldPct?: number;
  /** Dread Banneret: pulses an absorbing ward onto nearby allies (support unit). */
  allyWardPct?: number;
  allyWardRange?: number;
  allyWardTargets?: number;
  /** Rift Matron: stops at stopFraction and births more foes. */
  birthEvery?: number;
  birthType?: EnemyType;
  birthCount?: number;
  /** Total foes one Matron can birth in its lifetime. */
  birthCap?: number;
}

export interface BossAbility {
  kind: BossAbilityKind;
  /** Seconds between uses. Not used by enrage. */
  every: number;
  /** Seconds of visible warning before the effect lands. */
  windup?: number;
  /**
   * Slam: damage multiplier of the boss hit.
   * Volley: damage multiplier per shot.
   * Ward: absorbed damage as a fraction of the boss's maximum health.
   * Siphon: damage multiplier of the wall hit; the boss heals for the damage dealt.
   */
  power?: number;
  /** Summon: number of minions. Volley: number of shots. */
  count?: number;
  /** Summon: the enemy type that arrives. */
  type?: EnemyType;
  /** Ward: seconds the shield lasts before it fades. */
  duration?: number;
  /** Short label shown on the field during the wind-up. */
  name?: string;
}

export interface BossKits {
  mini: BossAbility[];
  final: BossAbility[];
  /** Abilities added when the boss drops to 66% health (phase 2). */
  phase2: BossAbility[];
  /** Abilities added when the boss drops to 33% health (phase 3). */
  phase3: BossAbility[];
}

export type LaneMode = 'random' | 'cluster' | 'center' | 'wide';

export interface WaveGroup {
  type: EnemyType;
  count: number;
  /** Seconds between spawns in this group. */
  interval: number;
  /** Seconds after the wave starts before this group begins. */
  delay: number;
  lane: LaneMode;
  bossTier?: BossTier;
}

export interface WaveTemplate {
  /** Short banner line for this wave. Boss waves use the boss name instead. */
  subtitle?: string;
  groups: WaveGroup[];
}

export interface StageTheme {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  haze: string;
  accent: string;
  accentSoft: string;
  moon: string;
  moonGlow: string;
  orb: string;
  orbInner: string;
  mountainFar: string;
  mountainNear: string;
  mist: string;
  wallLight: string;
  wallMid: string;
  wallDark: string;
  /** Banner colors applied by the equipped Bastion style, if any. */
  bannerTop?: string;
  bannerBottom?: string;
  bannerTrim?: string;
}

export interface StageConfig {
  id: string;
  name: string;
  numeral: string;
  tagline: string;
  description: string;
  /** Stage rank label, e.g. "Tier I". */
  threatLabel: string;
  hpMult: number;
  dmgMult: number;
  shardMult: number;
  miniBossName: string;
  bossName: string;
  /** Special rules that change how this stage plays (empty for early stages). */
  rules: StageRuleId[];
  /** Weather layer and silhouette family, for visual variety. */
  weather: StageWeather;
  motif: StageMotif;
  /** Twenty waves unique to this stage. Waves 5 and 15 hold the mini-boss, wave 20 the boss. */
  waves: WaveTemplate[];
  bossKits: BossKits;
  theme: StageTheme;
}

export interface MetaUpgradeLevels {
  masonry: number;
  mastery: number;
  quickening: number;
  greed: number;
  attunement: number;
  focus: number;
  heirloom: number;
  veteran: number;
  foresight: number;
  thorns: number;
}

export type MetaUpgradeId = keyof MetaUpgradeLevels;

export interface WorkshopDef {
  id: MetaUpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  icon: CardIcon;
  /** Another upgrade that must be owned first. */
  requires?: MetaUpgradeId;
  /** Short value readout, e.g. "+40 max wall HP". */
  valueText: (level: number) => string;
}

/** One finished Endless Rift run, kept in the local best list. */
export interface EndlessBestEntry {
  wave: number;
  oath: OathId | null;
  /** Epoch milliseconds when the run ended. */
  date: number;
}

/** One finished run kept in the local history list. */
/** One damage row saved for a past run's share card and detail sheet. */
export interface RunCardDamage {
  name: string;
  color: string;
  damage: number;
  /** Fraction of the run's total damage, 0..1. */
  share: number;
}

/** One build spell saved for a past run's share card and detail sheet. */
export interface RunCardSpell {
  name: string;
  level: number;
  color: string;
}

/**
 * Snapshot of the run summary card, stored with each history entry so a past
 * run can be reopened and shared again after its summary closes.
 */
export interface RunCardSnapshot {
  outcome: 'victory' | 'defeat';
  endless: boolean;
  title: string;
  stageLabel: string;
  threatLabel: string;
  oathName: string | null;
  oathColor: string;
  stats: Array<{ label: string; value: string }>;
  badges: string[];
  damage: RunCardDamage[];
  totalDamage: number;
  dps: number;
  shardsGained: number;
  spells: RunCardSpell[];
  footer: string;
}

export interface RunHistoryEntry {
  date: number;
  stageIndex: number;
  endless: boolean;
  oath: OathId | null;
  threat: number;
  outcome: 'victory' | 'defeat';
  waveReached: number;
  wavesCleared: number;
  kills: number;
  level: number;
  duration: number;
  shards: number;
  flawless: boolean;
  spells: SpellId[];
  /** Summary card snapshot (older saves have none and use the basic fields). */
  card?: RunCardSnapshot;
}

/** Reference entries the player has already met. */
export interface CodexSeen {
  foeIds: EnemyType[];
  /** Boss keys from codex.ts, e.g. "ashen-gate:final". */
  bossKeys: string[];
  ruleIds: StageRuleId[];
  spellIds: SpellId[];
}

/** Per-stage records kept between runs. */
export interface StageRecord {
  /** Highest threat level cleared (0 = base stage, -1 = not cleared yet). */
  threatCleared: number;
  /** True once the stage was cleared without losing any Wall HP. */
  flawless: boolean;
  /** Fastest victory time in seconds, or null. */
  bestTime: number | null;
}

export interface SaveData {
  version: 2;
  shards: number;
  /** Highest stage index available to play (0-based). */
  unlockedStage: number;
  selectedStage: number;
  /** Threat level chosen for the selected stage (0–5). */
  selectedThreat: number;
  upgrades: MetaUpgradeLevels;
  /** Best wave cleared per stage. */
  bestWave: number[];
  /** Records per stage (threat cleared, flawless, best time). */
  records: StageRecord[];
  totalRuns: number;
  victories: number;
  lifetimeShards: number;
  /** Most waves cleared in one Endless Rift run. */
  endlessBest: number;
  /** Local Endless Rift best list, sorted by wave (high first), at most 5. */
  endlessBests: EndlessBestEntry[];
  /** Permanent shard sink unlocked after the Workshop is full (0–25). */
  ascension: number;
  /** Ascension perks picked at every fifth Ascension level. */
  ascensionPerks: AscensionPerkId[];
  /** Recent finished runs, newest first. */
  history: RunHistoryEntry[];
  /** Readability, motion, and battery settings. */
  display: DisplaySettings;
  /** Foes, bosses, rules and spells met so far (reference screen). */
  codex: CodexSeen;
  muted: boolean;
  /** Background music on or off (separate from sound effects). */
  music: boolean;
  /** Vibration on supported phones. */
  vibration: boolean;
  /** Cosmetic Bastion styles owned, and the one currently equipped. */
  ownedStyles: BastionStyleId[];
  bastionStyle: BastionStyleId;
}

/* ------------------------------------------------------------------ */
/* Draft cards                                                         */
/* ------------------------------------------------------------------ */

export type CardEffect =
  | { type: 'learnSpell'; spellId: SpellId }
  | { type: 'upgradeSpell'; spellId: SpellId; evolution?: SpellEvolutionId }
  | { type: 'restoreWall'; fraction: number }
  | { type: 'maxWall'; amount: number; heal: number }
  | { type: 'maxWallFrac'; fraction: number }
  | { type: 'loseWall'; amount: number }
  | { type: 'regen'; amount: number }
  | { type: 'attackSpeed'; multiplier: number }
  | { type: 'damageMult'; multiplier: number }
  | { type: 'critChance'; amount: number }
  | { type: 'critMult'; amount: number }
  | { type: 'cdr'; amount: number }
  | { type: 'frostVsBurning'; amount: number }
  | { type: 'fireVsSlowed'; amount: number }
  | { type: 'vulnVsSlowed'; amount: number }
  | { type: 'lightningVsSlowed'; amount: number }
  | { type: 'lightningBounceOnSlowed'; amount: number }
  | { type: 'burnMult'; multiplier: number }
  | { type: 'burnSpread'; radius: number; fraction: number }
  | { type: 'boltRicochet'; fraction: number }
  | { type: 'execute'; threshold: number; bonus: number }
  | { type: 'bossDamage'; amount: number }
  | { type: 'wallHealOnClear'; fraction: number }
  | { type: 'xpMult'; multiplier: number }
  | { type: 'reroll'; amount: number };

export interface DraftCard {
  id: string;
  kind: CardKind;
  rarity: Rarity;
  /** Short category label, e.g. "New Spell", "Evolution" or "Arcane Boon". */
  tag: string;
  title: string;
  description: string;
  icon: CardIcon;
  weight: number;
  effects: CardEffect[];
  /** Small footer readout, e.g. "Fireball · Lv 2 → 3". */
  levelText?: string;
  /** A boon that changes a rule can be claimed only once per run. */
  unique?: boolean;
  /** Level 5 spell evolution: a new effect, not only bigger numbers. */
  evolution?: boolean;
}

/* ------------------------------------------------------------------ */
/* Simulation state                                                    */
/* ------------------------------------------------------------------ */

/** Rule-changing bonuses collected during a run. */
export interface RunMods {
  /** Extra Frost Nova damage against burning enemies. */
  frostVsBurning: number;
  /** Extra Fireball blast damage against slowed enemies. */
  fireVsSlowed: number;
  /** Extra damage from every spell against slowed enemies. */
  vulnVsSlowed: number;
  /** Extra Chain Lightning damage against slowed enemies. */
  lightningVsSlowed: number;
  /** Extra Chain Lightning jumps when the first target is slowed. */
  lightningBounceOnSlowed: number;
  /** Multiplier on Fireball burn damage. */
  burnMult: number;
  /** Radius of the burst when a burning enemy dies. 0 = off. */
  burnSpreadRadius: number;
  /** Fraction of the dead enemy's burn damage passed to neighbours. */
  burnSpreadFrac: number;
  /** Fraction of Arcane Bolt damage repeated on one nearby foe. 0 = off. */
  boltRicochet: number;
  /** Extra damage against enemies at or below executeThreshold of their health. */
  executeThreshold: number;
  executeBonus: number;
  /** Extra damage against bosses and mini-bosses. */
  bossDamage: number;
  /** Fraction of maximum wall health restored when a wave is cleared. */
  waveHealFrac: number;
  /** Multiplier on experience from kills. */
  xpMult: number;
  /** Draft rerolls left in this run. */
  rerolls: number;
  /** Fraction of a melee attacker's maximum health dealt back on a wall hit. */
  thornsFrac: number;
  /** Multiplier on how long player slows last (Oath of Rime). */
  slowDurationMult: number;
  /** Extra Chain Lightning jumps on every cast (Oath of Storms). */
  chainBonusJumps: number;
  /** Multiplier on wall damage from foes (Iron Wall perk). */
  wallDamageMult: number;
  /** Second Wind perk: fraction of max wall HP restored once at low health (0 = off). */
  secondWindFrac: number;
  /** True once Second Wind has triggered this run. */
  secondWindUsed: boolean;
}

export interface EquippedSpell {
  id: SpellId;
  level: number;
  cooldown: number;
  cooldownMax: number;
  /** Level-5 evolution choice. Missing or 'a' = first evolution, 'b' = alternate. */
  evolution?: SpellEvolutionId;
}

export interface BossCast {
  index: number;
  remaining: number;
  total: number;
  kind: BossAbilityKind;
}

export interface Enemy {
  id: number;
  type: EnemyType;
  name: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackInterval: number;
  attackTimer: number;
  xp: number;
  shardValue: number;
  ranged: boolean;
  stopFraction: number;
  projectileSpeed: number;
  isBoss: boolean;
  bossTier: BossTier | null;
  /** True once the enemy has reached its firing or melee position. */
  inPosition: boolean;
  /** True once this enemy has landed its first hit on the wall (for the defeat review). */
  reachedWall?: boolean;
  hitFlash: number;
  slowTime: number;
  slowFactor: number;
  burnTime: number;
  burnDps: number;
  burnTick: number;
  /** Where active burn damage came from (for the damage meter). */
  burnSource?: DamageSource;
  /** Number of foes this Rift Matron has birthed so far. */
  births: number;
  age: number;
  seed: number;
  wobble: number;
  dead: boolean;
  damageReduction: Partial<Record<DamageKind, number>> | null;
  suicide: boolean;
  support: boolean;
  blinkEvery: number;
  blinkDistance: number;
  blinkTimer: number;
  /** Absorbing shield left on a boss, granted by a ward ability. */
  ward: number;
  wardMax: number;
  wardTime: number;
  abilities: BossAbility[] | null;
  abilityTimers: number[];
  casting: BossCast | null;
  enraged: boolean;
  /** Boss phase: 1 (above 66% health), 2 (66–33%), 3 (below 33%). */
  phase: number;
  /** Abilities added at 66% and 33% health. */
  phase2Abilities: BossAbility[];
  phase3Abilities: BossAbility[];
}

export interface BoltProjectile {
  kind: 'bolt';
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: number;
  speed: number;
  damage: number;
  life: number;
  seed: number;
  /** Ricochet: damage fraction for one bounce. 0 = no bounce. */
  ricochet: number;
  /** Arcane Volley evolution: extra foes the bolt passes through. */
  pierce: number;
  /** Spell that fired the bolt (arcane bolt or runic sentry), for the damage meter. */
  source?: DamageSource;
}

export interface FireballProjectile {
  kind: 'fireball';
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  targetId: number;
  speed: number;
  damage: number;
  radius: number;
  burnDps: number;
  burnDuration: number;
  life: number;
  seed: number;
  /** Cataclysm evolution: burning pool left behind (0 = off). */
  poolDps: number;
  poolDuration: number;
  poolRadius: number;
}

export type PlayerProjectile = BoltProjectile | FireballProjectile;

export interface EnemyProjectile {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  life: number;
  seed: number;
  /** Enemy source that fired this shot (for the defeat review). */
  sourceType?: EnemyType;
}

export interface Nova {
  id: number;
  kind: 'frost' | 'dawn';
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  speed: number;
  damage: number;
  slowAmount: number;
  slowDuration: number;
  /** Absolute Winter evolution: bonus damage against already-slowed foes. */
  shatterBonus: number;
  /** Dawn Aegis evolution: Wall HP restored per foe struck. */
  healOnHit: number;
  hit: Set<number>;
}

/** Runic Sigil rune on the field. */
export interface Sigil {
  id: number;
  x: number;
  y: number;
  radius: number;
  damage: number;
  age: number;
  life: number;
  armTime: number;
  /** Snare applied to every foe caught in the blast. */
  slowAmount: number;
  slowDuration: number;
  /** Resonance evolution: extra blasts still to come, and the gap between blasts. */
  echoBlasts: number;
  echoDelay: number;
  /** Seconds left until the next echo blast (only runs after the first blast). */
  echoTimer: number;
  /** True after the first blast; the rune then waits for any echo, or ends at life 0. */
  triggered: boolean;
}

/** Runic Sentry: a short-lived rune post on the wall that fires bolts. */
export interface Sentry {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** Seconds left before the sentry fades. */
  time: number;
  maxTime: number;
  /** Seconds until the next shot. */
  fireTimer: number;
  fireInterval: number;
  damage: number;
  /** Bolts fired per shot. */
  bolts: number;
  speed: number;
  seed: number;
}

/** Burning ground left by a Cataclysm fireball. */
export interface FirePool {
  id: number;
  x: number;
  y: number;
  radius: number;
  dps: number;
  time: number;
  maxTime: number;
  tick: number;
}

/** One card the player claimed this run (stackable cards count up). */
export interface PickedCard {
  id: string;
  title: string;
  tag: string;
  icon: CardIcon;
  count: number;
  evolution: boolean;
}

export interface SpawnOrder {
  at: number;
  type: EnemyType;
  x: number;
  bossTier?: BossTier;
}

export interface RunResult {
  outcome: 'victory' | 'defeat';
  /** True for an Endless Rift run, which only ends in defeat. */
  endless: boolean;
  stageIndex: number;
  threat: number;
  waveReached: number;
  wavesCleared: number;
  kills: number;
  level: number;
  duration: number;
  baseShards: number;
  shardsGained: number;
  /** True when the wall never lost HP during the run. */
  flawless: boolean;
  oath: OathId | null;
  /** Why the wall fell (defeat only, for the defeat summary). */
  wallReview?: DefeatReview | null;
}

export interface GameState {
  phase: Phase;
  time: number;
  worldW: number;
  worldH: number;
  wallTop: number;
  towerX: number;
  orbX: number;
  orbY: number;
  /** World y where the visible field starts below the top HUD (0 = sims, off-screen spawns). */
  fieldTop: number;
  /** Field top while the boss bar is shown or a boss is still to enter the wave. */
  bossFieldTop: number;

  stageIndex: number;
  /** True for an Endless Rift run: waves keep coming after wave 20. */
  endless: boolean;
  /** Rules added by Endless Rift milestones (stacks with the stage rules). */
  endlessRules: StageRuleId[];
  /** Extra difficulty level (0–5) for this run. */
  threat: number;
  /** Oath chosen at run start, or null. */
  oath: OathId | null;
  wallHp: number;
  wallMaxHp: number;
  wallRegen: number;
  /** True once any attack reduced Wall HP this run. Blocks the flawless medal. */
  wallLost: boolean;
  /** Wall HP lost to each enemy source this run (for the defeat review). */
  wallDamageByEnemy: Partial<Record<EnemyType, number>>;
  /** Count of wall breaches by source: each melee foe once, each shot or curse tick once. */
  wallBreachesByEnemy: Partial<Record<EnemyType, number>>;
  /** Wall HP lost in each wave (index 0 = wave 1), for the defeat review. */
  wallDamageByWave: number[];
  /** Wall curse (boss art): seconds left, damage per second, and tick timer. */
  wallCurseTime: number;
  wallCurseDps: number;
  wallCurseTick: number;

  /** Total base spell damage multiplier from meta + draft boons. */
  damageMult: number;
  /** Cooldown reduction (0–0.65), meta + draft boons. */
  cdr: number;
  critChance: number;
  critMult: number;
  /** Global attack speed multiplier (1 = base). */
  attackSpeed: number;
  /** Rule-changing boons and Workshop effects for this run. */
  mods: RunMods;
  /** Ids of one-time boons already claimed this run. */
  takenCards: string[];
  /** Every card claimed this run, with stack counts. */
  pickedCards: PickedCard[];

  spells: EquippedSpell[];
  level: number;
  xp: number;
  xpToNext: number;
  pendingDrafts: number;
  draft: DraftCard[] | null;

  wave: number;
  waveState: WaveState;
  intermission: number;
  waveElapsed: number;
  wavesCleared: number;
  spawnQueue: SpawnOrder[];

  enemies: Enemy[];
  playerProjectiles: PlayerProjectile[];
  enemyProjectiles: EnemyProjectile[];
  novas: Nova[];
  sigils: Sigil[];
  sentries: Sentry[];
  firePools: FirePool[];

  kills: number;
  priorityId: number | null;
  /** Total damage dealt per source this run (for the damage meter). */
  damageBySource: Partial<Record<DamageSource, number>>;
  shardMultiplier: number;
  nextId: number;
  result: RunResult | null;
}

/* ------------------------------------------------------------------ */
/* Events emitted by the simulation (used by renderer + audio)         */
/* ------------------------------------------------------------------ */

export type DamageKind =
  | 'arcane'
  | 'explosion'
  | 'burn'
  | 'frost'
  | 'lightning'
  | 'holy'
  | 'void';

export type SimEvent =
  | { type: 'cast'; spell: SpellId; bolts?: number }
  | {
      type: 'damage';
      x: number;
      y: number;
      amount: number;
      crit: boolean;
      kind: DamageKind;
      enemyId: number;
    }
  | {
      type: 'kill';
      x: number;
      y: number;
      enemyType: EnemyType;
      isBoss: boolean;
      bossTier: BossTier | null;
      radius: number;
    }
  | { type: 'explosion'; x: number; y: number; radius: number }
  | { type: 'novaHit'; x: number; y: number; kind?: 'frost' | 'dawn'; shatter?: boolean }
  | { type: 'lightning'; points: Array<{ x: number; y: number }> }
  | { type: 'enemyShot'; x: number; y: number }
  | { type: 'wallHit'; x: number; y: number; amount: number; heavy: boolean }
  | {
      type: 'spawn';
      x: number;
      y: number;
      enemyType: EnemyType;
      boss: boolean;
      bossName?: string;
      bossTier?: BossTier | null;
    }
  | { type: 'waveStart'; wave: number; boss: boolean; subtitle?: string }
  | { type: 'waveClear'; wave: number }
  | { type: 'levelUp'; level: number }
  | { type: 'draftPick'; card: DraftCard }
  | { type: 'runEnd'; outcome: 'victory' | 'defeat'; result: RunResult }
  | { type: 'spellLearned'; spellId: SpellId }
  | {
      type: 'bossCast';
      enemyId: number;
      x: number;
      y: number;
      kind: BossAbilityKind;
      name: string;
      duration: number;
    }
  | { type: 'bossRelease'; x: number; y: number; kind: BossAbilityKind; radius?: number }
  | { type: 'enrage'; enemyId: number; x: number; y: number }
  | { type: 'bossPhase'; enemyId: number; x: number; y: number; phase: 2 | 3; name: string }
  | {
      type: 'endlessMilestone';
      wave: number;
      kind: 'rule' | 'bossArt' | 'boon';
      title: string;
      detail: string;
      rule?: StageRuleId;
    }
  | { type: 'wardHit'; enemyId: number; x: number; y: number; amount: number }
  | { type: 'wardBreak'; x: number; y: number }
  | { type: 'healPulse'; x: number; y: number; radius: number }
  | { type: 'heal'; enemyId: number; x: number; y: number; amount: number }
  | { type: 'healWall'; x: number; y: number; amount: number }
  | { type: 'blink'; x: number; y: number; tx: number; ty: number; enemyType: EnemyType }
  | { type: 'burnSpread'; x: number; y: number; radius: number }
  | { type: 'sigilPlaced'; x: number; y: number; radius: number }
  | { type: 'sigilBlast'; x: number; y: number; radius: number }
  | { type: 'lance'; x: number; topY: number; bottomY: number; width: number }
  | { type: 'sentryPlaced'; x: number; y: number; radius: number }
  | { type: 'sentryFire'; x: number; y: number; targetId: number };
