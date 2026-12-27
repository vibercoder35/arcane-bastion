import { ENEMIES } from './data/enemies';
import { OATHS } from './data/oaths';
import { SPELLS, SPELL_IDS, STARTER_SPELL, spellStatsFor } from './data/spells';
import { STAGES } from './data/stages';
import {
  ASCENSION_MAX,
  ascensionDamageBonus,
  ascensionShardBonus,
  ascensionWallBonus,
  sanitizeAscensionPerks,
} from './ascension';
import { recordDamage } from './damage-meter';
import { buildDefeatReview } from './defeat-review';
import { endlessBossArts, endlessMilestoneAt, runRules } from './endless';
import {
  BLINK_DISTANCE,
  BLINK_INTERVAL,
  DOUBLE_SHOT_SPREAD,
  FRENZY_BOOST_PER_STACK,
  FRENZY_THRESHOLD,
  LEECH_PER_STACK,
  WARDED_FRACTION_PER_STACK,
  ruleStacks,
  wallHealingFactor,
} from './data/rules';
import { HEIRLOOM_CARD_IDS, UTILITY_CARDS } from './data/workshop';
import { applyDraftCard, rollDraft } from './draft';
import {
  CDR_PER_QUICKENING,
  CRIT_BASE,
  CRIT_MULT_BASE,
  DAMAGE_PER_MASTERY,
  GREED_PER_LEVEL,
  META_CDR_CAP,
  THORNS_PER_LEVEL,
  TOTAL_CDR_CAP,
  WALL_BASE_HP,
  WALL_HP_PER_MASONRY,
  createDefaultMods,
  effectiveCooldown,
  shardPayout,
  threatDmgMult,
  threatHpMult,
  threatShardMult,
  xpForLevel,
} from './formulas';
import type {
  BoltProjectile,
  BossAbility,
  BossTier,
  DamageKind,
  DamageSource,
  DraftCard,
  Enemy,
  EnemyType,
  EquippedSpell,
  FirePool,
  FireballProjectile,
  GameState,
  Nova,
  OathId,
  RunResult,
  SaveData,
  Sentry,
  Sigil,
  SimEvent,
  SpawnOrder,
  SpellEvolutionId,
  SpellId,
  SpellStats,
  WaveTemplate,
} from './types';
import { THREAT_STEPS, WAVES_PER_STAGE, WORLD_WIDTH } from './types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function dist2(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

/** Boss phase thresholds: phase 2 at 66% health, phase 3 (enrage) at 33%. */
export const BOSS_PHASE2_AT = 0.66;
export const BOSS_PHASE3_AT = 0.33;

function statsFor(id: SpellId, level: number, evolution?: SpellEvolutionId): SpellStats {
  return spellStatsFor(id, level, evolution);
}

/* ------------------------------------------------------------------ */
/* Run setup                                                           */
/* ------------------------------------------------------------------ */

/** Choices made in the run-setup step (Oath, chosen second spell, Threat). */
export interface RunOptions {
  oath?: OathId | null;
  secondSpell?: SpellId | null;
  threat?: number;
  /** Endless Rift: stage 30, no Threat, and waves never stop. */
  endless?: boolean;
}

export function createRun(
  save: SaveData,
  stageIndex: number,
  worldHeight = 1280,
  options: RunOptions = {},
): GameState {
  const endless = options.endless === true;
  const safeStage = endless ? STAGES.length - 1 : clamp(Math.round(stageIndex), 0, STAGES.length - 1);
  const stage = STAGES[safeStage];
  const upgrades = save.upgrades;
  const threat = endless ? 0 : clamp(Math.round(options.threat ?? 0), 0, THREAT_STEPS);
  const oath: OathId | null =
    options.oath && OATHS[options.oath] ? options.oath : null;
  const oathDef = oath ? OATHS[oath] : null;

  const worldH = Math.max(960, worldHeight);
  const wallTop = worldH * 0.85;
  const ascension = clamp(Math.round(save.ascension ?? 0), 0, ASCENSION_MAX);
  const wallMaxHp =
    WALL_BASE_HP +
    WALL_HP_PER_MASONRY * upgrades.masonry +
    (oath === 'dawn' ? 25 : 0) +
    ascensionWallBonus(ascension);
  // Ascension perks: one choice at every fifth Ascension level.
  const perks = new Set(sanitizeAscensionPerks(save.ascensionPerks, ascension));
  const cdr = Math.min(
    TOTAL_CDR_CAP,
    Math.min(META_CDR_CAP, upgrades.quickening * CDR_PER_QUICKENING) +
      (oath === 'echoes' ? 0.08 : 0) +
      (perks.has('fleetFingers') ? 0.04 : 0),
  );
  const mods = createDefaultMods();
  mods.rerolls = upgrades.foresight + (perks.has('openingHand') ? 2 : 0);
  mods.thornsFrac = THORNS_PER_LEVEL * upgrades.thorns;
  // Ascension perk passives.
  if (perks.has('secondWind')) mods.secondWindFrac = 0.2;
  if (perks.has('titanBreaker')) mods.bossDamage += 0.12;
  if (perks.has('fieldMedic')) mods.waveHealFrac += 0.02;
  if (perks.has('scholar')) mods.xpMult += 0.1;
  if (perks.has('ironWall')) mods.wallDamageMult = 0.96;
  // Oath passives.
  if (oath === 'embers') mods.burnMult *= 1.25;
  if (oath === 'rime') mods.slowDurationMult *= 1.25;
  if (oath === 'storms') mods.chainBonusJumps += 1;

  const state: GameState = {
    phase: 'playing',
    time: 0,
    worldW: WORLD_WIDTH,
    worldH,
    wallTop,
    towerX: WORLD_WIDTH / 2,
    orbX: WORLD_WIDTH / 2,
    orbY: wallTop - 152,
    fieldTop: 0,
    bossFieldTop: 0,

    stageIndex: safeStage,
    endless,
    endlessRules: [],
    threat,
    oath,
    wallHp: wallMaxHp,
    wallMaxHp,
    wallRegen: perks.has('wallMender') ? 0.5 : 0,
    wallLost: false,
    wallDamageByEnemy: {},
    wallBreachesByEnemy: {},
    wallDamageByWave: [],
    wallCurseTime: 0,
    wallCurseDps: 0,
    wallCurseTick: 0,

    damageMult:
      (1 + upgrades.mastery * DAMAGE_PER_MASTERY) * (1 + ascensionDamageBonus(ascension)),
    cdr,
    critChance: CRIT_BASE + (perks.has('keenEye') ? 0.04 : 0),
    critMult: CRIT_MULT_BASE + (perks.has('keenEye') ? 0.1 : 0),
    attackSpeed: oath === 'wards' ? 1.1 : 1,
    mods,
    takenCards: [],
    pickedCards: [],

    spells: [],
    level: 1,
    xp: 0,
    xpToNext: xpForLevel(1),
    pendingDrafts: 0,
    draft: null,

    wave: 1,
    waveState: 'intermission',
    intermission: 1.2,
    waveElapsed: 0,
    wavesCleared: 0,
    spawnQueue: [],

    enemies: [],
    playerProjectiles: [],
    enemyProjectiles: [],
    novas: [],
    sigils: [],
    sentries: [],
    firePools: [],

    kills: 0,
    priorityId: null,
    damageBySource: {},
    shardMultiplier:
      (1 + GREED_PER_LEVEL * upgrades.greed) *
      stage.shardMult *
      threatShardMult(threat) *
      (1 + ascensionShardBonus(ascension)) *
      (perks.has('shardSense') ? 1.1 : 1),
    nextId: 1,
    result: null,
  };

  /** Adds a spell, or raises its level when it is already equipped. */
  const grantSpell = (id: SpellId): void => {
    const config = SPELLS[id];
    const existing = state.spells.find((s) => s.id === id);
    if (existing) {
      if (existing.level < config.levels.length) existing.level += 1;
      return;
    }
    if (state.spells.length >= 4) return;
    state.spells.push({
      id,
      level: 1,
      cooldown: 0,
      cooldownMax: effectiveCooldown(state, statsFor(id, 1).cooldown),
    });
  };

  const starterStats = statsFor(STARTER_SPELL, 1);
  state.spells.push({
    id: STARTER_SPELL,
    level: 1,
    cooldown: 0,
    cooldownMax: effectiveCooldown(state, starterStats.cooldown),
  });

  // Second Attunement: begin the run with one extra spell. With Focused
  // Attunement the player chooses it; otherwise it is drawn at random.
  if (upgrades.attunement > 0) {
    const candidates = SPELL_IDS.filter((id) => id !== STARTER_SPELL);
    // Focused Attunement unlocks the choice; without it the second spell is random.
    const chosen =
      upgrades.focus > 0 && options.secondSpell && candidates.includes(options.secondSpell)
        ? options.secondSpell
        : candidates[Math.floor(Math.random() * candidates.length)];
    if (chosen) grantSpell(chosen);
  }

  // Oath signature spell.
  if (oathDef) grantSpell(oathDef.spellId);

  // Ancestral Heirloom: one random starter boon.
  if (upgrades.heirloom > 0) {
    const cardId = HEIRLOOM_CARD_IDS[Math.floor(Math.random() * HEIRLOOM_CARD_IDS.length)];
    const card = UTILITY_CARDS.find((item) => item.id === cardId);
    if (card) applyDraftCard(state, card);
  }

  // Veteran's Start: open every run at level 2 with one draft waiting.
  if (upgrades.veteran > 0) {
    state.level = 2;
    state.xp = 0;
    state.xpToNext = xpForLevel(2);
    state.pendingDrafts = 1;
  }

  return state;
}

/**
 * Keeps the wall and tower anchored when the viewport changes size mid-run.
 * Field tops mark where the top HUD ends, so foes enter below the HUD band.
 */
export function updateWorldHeight(
  state: GameState,
  worldHeight: number,
  fieldTop = state.fieldTop ?? 0,
  bossFieldTop = state.bossFieldTop ?? fieldTop,
): void {
  const worldH = Math.max(960, worldHeight);
  if (Math.abs(worldH - state.worldH) >= 0.5) {
    state.worldH = worldH;
    state.wallTop = worldH * 0.85;
    state.orbY = state.wallTop - 152;
  }
  const cap = state.wallTop * 0.5;
  const top = clamp(fieldTop, 0, cap);
  state.fieldTop = top;
  state.bossFieldTop = clamp(bossFieldTop, top, cap);
}

/* ------------------------------------------------------------------ */
/* Wave flow                                                           */
/* ------------------------------------------------------------------ */

function waveTemplate(stageIndex: number, wave: number): WaveTemplate {
  const stage = STAGES[clamp(Math.round(stageIndex), 0, STAGES.length - 1)];
  const index = (Math.max(1, wave) - 1) % stage.waves.length;
  return stage.waves[index];
}

function buildSpawnQueue(wave: number, stageIndex: number): SpawnOrder[] {
  const template = waveTemplate(stageIndex, wave);
  const orders: SpawnOrder[] = [];
  // Higher stages send denser ranks from the mid-game onward, never in wave 1-2.
  const lateRamp = clamp((wave - 3) / 6, 0, 1);
  const countMult = 1 + 0.07 * stageIndex * lateRamp;

  for (const group of template.groups) {
    const count = Math.round(group.count * countMult);
    let baseX = WORLD_WIDTH / 2;
    if (group.lane === 'cluster' || group.lane === 'random') {
      baseX = 150 + Math.random() * 420;
    }
    for (let i = 0; i < count; i++) {
      let x: number;
      switch (group.lane) {
        case 'center':
          x = count > 1 ? WORLD_WIDTH / 2 + (i - (count - 1) / 2) * 84 : WORLD_WIDTH / 2;
          break;
        case 'wide':
          x = 96 + Math.random() * (WORLD_WIDTH - 192);
          break;
        case 'cluster': {
          const side = i % 2 === 0 ? 1 : -1;
          const ring = Math.floor((i + 1) / 2);
          x = baseX + side * ring * 18 + (Math.random() - 0.5) * 24;
          break;
        }
        case 'random':
        default:
          x = baseX + (Math.random() - 0.5) * 200;
          break;
      }
      orders.push({
        at: group.delay + i * group.interval,
        type: group.type,
        x: clamp(x, 64, WORLD_WIDTH - 64),
        bossTier: group.bossTier,
      });
    }
  }

  // Campaign foes added after the first stages: Bulwarks (stage 9+), Dread
  // Bannerets (stage 15+), and Rift Matrons (stage 21+). They never join
  // the opening wave or the boss waves (5, 15 and 20).
  const stageDef = STAGES[clamp(Math.round(stageIndex), 0, STAGES.length - 1)];
  const slot = ((Math.max(1, wave) - 1) % stageDef.waves.length) + 1;
  if (slot !== 1 && slot !== 5 && slot !== 15 && slot !== 20) {
    const addExtra = (type: EnemyType, count: number, at: number, spread: number): void => {
      for (let i = 0; i < count; i++) {
        const offset =
          (i - (count - 1) / 2) * spread + (Math.random() - 0.5) * (count === 1 ? 160 : 30);
        orders.push({
          at: at + i * 0.8,
          type,
          x: clamp(WORLD_WIDTH / 2 + offset, 72, WORLD_WIDTH - 72),
        });
      }
    };
    if (stageIndex >= 8) {
      if (slot === 2 || slot === 6 || slot === 12 || slot === 16) addExtra('bulwark', 1, 1.4, 0);
      else if (slot === 8 || slot === 18) addExtra('bulwark', 2, 1.1, 150);
    }
    if (
      stageIndex >= 14 &&
      (slot === 3 || slot === 7 || slot === 9 || slot === 13 || slot === 17 || slot === 19)
    ) {
      addExtra('banneret', 1, 2.2, 0);
    }
    if (stageIndex >= 20 && (slot === 4 || slot === 8 || slot === 14 || slot === 18)) {
      addExtra('matron', 1, 2.6, 0);
    }
  }

  orders.sort((a, b) => a.at - b.at);
  return orders;
}

function beginWave(state: GameState, wave: number, events: SimEvent[]): void {
  state.spawnQueue = buildSpawnQueue(wave, state.stageIndex);
  state.waveElapsed = 0;
  state.intermission = 0;
  state.waveState = 'spawning';

  const template = waveTemplate(state.stageIndex, wave);
  let bossTier: BossTier | null = null;
  for (const group of template.groups) {
    if (group.type === 'boss' && group.bossTier) bossTier = group.bossTier;
  }
  const stage = STAGES[state.stageIndex];
  const subtitle =
    bossTier === 'mini'
      ? stage.miniBossName
      : bossTier === 'final'
        ? stage.bossName
        : template.subtitle ?? '';

  events.push({ type: 'waveStart', wave, boss: bossTier !== null, subtitle });
}

function updateWaveFlow(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.waveState === 'intermission') {
    state.intermission -= dt;
    if (state.intermission <= 0) beginWave(state, state.wave, events);
    return;
  }

  if (state.waveState === 'spawning') {
    state.waveElapsed += dt;
    while (state.spawnQueue.length > 0 && state.spawnQueue[0].at <= state.waveElapsed) {
      const order = state.spawnQueue.shift();
      if (order) spawnFromOrder(state, order, events);
    }
    if (state.spawnQueue.length === 0) state.waveState = 'clearing';
  }
}

/* ------------------------------------------------------------------ */
/* Enemies                                                             */
/* ------------------------------------------------------------------ */

function spawnFromOrder(state: GameState, order: SpawnOrder, events: SimEvent[]): void {
  const cfg = ENEMIES[order.type];
  const tier = order.bossTier ?? null;
  const radius = cfg.radius * (tier === 'mini' ? 0.84 : 1);
  let startY = -radius - (tier ? 34 : 18);
  if (state.fieldTop > 0) {
    // Step in below the top HUD so foes are never hidden behind it. Boss waves
    // keep the taller boss-bar band clear even before the bar appears.
    const bossBand =
      tier !== null ||
      getBoss(state) !== null ||
      state.spawnQueue.some((pending) => pending.bossTier != null);
    const top = bossBand ? Math.max(state.fieldTop, state.bossFieldTop) : state.fieldTop;
    startY = top + radius + (tier ? 12 : 6);
  }
  createEnemy(state, order.type, order.x, startY, tier, events);
}

function createEnemy(
  state: GameState,
  type: EnemyType,
  x: number,
  y: number,
  tier: BossTier | null,
  events: SimEvent[],
): Enemy {
  const cfg = ENEMIES[type];
  const stage = STAGES[state.stageIndex];
  const isBoss = cfg.isBoss === true;

  const tierHp = tier === 'mini' ? 0.42 : tier === 'final' ? 0.95 : 1;
  const tierDmg = tier === 'mini' ? 0.8 : 1;
  const tierRadius = tier === 'mini' ? 0.84 : 1;
  const tierXp = tier === 'mini' ? 0.6 : tier === 'final' ? 1.2 : 1;

  const w = state.wave - 1;
  const waveProgress = Math.min(1, w / (WAVES_PER_STAGE - 1));
  // Tuned for 20-wave stages: wave 20 is harder than the old wave 10, but not
  // exponentially so, because the extra waves only add a few levels and drafts.
  const waveHpMult = 1 + 0.14 * w + 0.002 * w * w;
  const waveDmgMult = 1 + 0.055 * w + 0.001 * w * w;
  // Stage scaling starts softer in wave 1 and reaches full strength by the last wave.
  const stageRampHp = 0.75 + 0.28 * waveProgress;
  const stageRampDmg = 0.82 + 0.2 * waveProgress;
  const stageHpScale = 1 + (stage.hpMult - 1) * stageRampHp;
  const stageDmgScale = 1 + (stage.dmgMult - 1) * stageRampDmg;
  const radius = cfg.radius * tierRadius;
  const maxHp = Math.max(
    1,
    Math.round(cfg.hp * stageHpScale * waveHpMult * tierHp * threatHpMult(state.threat)),
  );
  const damage = cfg.damage * stageDmgScale * waveDmgMult * tierDmg * threatDmgMult(state.threat);
  const speed = cfg.speed * (1 + 0.03 * state.stageIndex);

  const name = isBoss
    ? tier === 'mini'
      ? stage.miniBossName
      : stage.bossName
    : cfg.name;

  const enemy: Enemy = {
    id: state.nextId++,
    type,
    name,
    x: clamp(x, radius + 16, WORLD_WIDTH - radius - 16),
    y,
    radius,
    hp: maxHp,
    maxHp,
    speed,
    damage,
    attackInterval: cfg.attackInterval,
    attackTimer: cfg.attackInterval,
    xp: Math.max(1, Math.round(cfg.xp * tierXp)),
    shardValue: cfg.shardValue,
    ranged: cfg.ranged === true,
    stopFraction: cfg.stopFraction ?? 0.45,
    projectileSpeed: cfg.projectileSpeed ?? 250,
    isBoss,
    bossTier: tier,
    inPosition: false,
    hitFlash: 0,
    slowTime: 0,
    slowFactor: 0,
    burnTime: 0,
    burnDps: 0,
    burnTick: 0,
    births: 0,
    age: 0,
    seed: Math.random() * 1000,
    wobble: Math.random() * Math.PI * 2,
    dead: false,
    damageReduction: cfg.damageReduction ?? null,
    suicide: cfg.suicide === true,
    support: cfg.support === true,
    blinkEvery: cfg.blinkEvery ?? 0,
    blinkDistance: cfg.blinkDistance ?? 0,
    blinkTimer: cfg.blinkEvery ?? 0,
    ward: 0,
    wardMax: 0,
    wardTime: 0,
    abilities: isBoss
      ? (tier === 'mini' ? stage.bossKits.mini : stage.bossKits.final)
          .filter((ability) => ability.kind !== 'enrage')
          .map((ability) => ({ ...ability }))
          .concat(
            endlessBossArts(state.wavesCleared, state.endless).map((ability) => ({ ...ability })),
          )
      : null,
    abilityTimers: [],
    casting: null,
    enraged: false,
    phase: 1,
    phase2Abilities: isBoss
      ? stage.bossKits.phase2
          .filter((ability) => ability.kind !== 'enrage')
          .map((ability) => ({ ...ability }))
      : [],
    phase3Abilities: isBoss
      ? stage.bossKits.phase3
          .filter((ability) => ability.kind !== 'enrage')
          .map((ability) => ({ ...ability }))
      : [],
  };

  if (enemy.abilities) {
    enemy.abilityTimers = enemy.abilities.map((ability) => Math.max(1.4, ability.every * 0.6));
  }

  // Stage and Threat rules that apply when a foe arrives.
  const rules = runRules(state);
  if (!isBoss) {
    const wardStacks = ruleStacks(rules, state.threat, 'warded');
    if (wardStacks > 0) {
      enemy.wardMax = Math.round(maxHp * WARDED_FRACTION_PER_STACK * wardStacks);
      enemy.ward = enemy.wardMax;
      enemy.wardTime = 0;
    }
  }
  // Rift Bulwark: arrives behind a permanent rune shield that stacks with any rule ward.
  if (!isBoss && cfg.shieldPct && cfg.shieldPct > 0) {
    const shield = Math.round(maxHp * cfg.shieldPct);
    if (shield > 0) {
      enemy.wardMax += shield;
      enemy.ward += shield;
      enemy.wardTime = 0;
    }
  }
  const blinkStacks = ruleStacks(rules, state.threat, 'blinking');
  if (blinkStacks > 0) {
    const tier = Math.min(BLINK_INTERVAL.length, blinkStacks) - 1;
    const interval = BLINK_INTERVAL[tier];
    const distance = BLINK_DISTANCE[tier];
    if (enemy.blinkEvery > 0) {
      // Rift Stalkers blink sooner and further under Rift Step.
      enemy.blinkEvery = Math.min(enemy.blinkEvery, interval);
      enemy.blinkDistance = Math.max(enemy.blinkDistance, distance);
    } else if (!enemy.ranged && !enemy.support && !enemy.isBoss && !enemy.suicide) {
      enemy.blinkEvery = interval;
      enemy.blinkDistance = distance;
      enemy.blinkTimer = interval;
    }
  }

  state.enemies.push(enemy);
  events.push({
    type: 'spawn',
    x: enemy.x,
    y: enemy.y,
    enemyType: type,
    boss: isBoss,
    bossName: isBoss ? name : undefined,
    bossTier: isBoss ? tier : null,
  });
  return enemy;
}

function spawnMinions(
  state: GameState,
  boss: Enemy,
  type: EnemyType,
  count: number,
  events: SimEvent[],
): void {
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const offset = side * (58 + Math.floor(i / 2) * 52);
    const x = clamp(boss.x + offset, 48, WORLD_WIDTH - 48);
    const y = Math.max(-40, boss.y - 12 - i * 8);
    createEnemy(state, type, x, y, null, events);
  }
}

/** Tide Acolyte pulse: heals up to three wounded allies in range. */
function healPulse(state: GameState, healer: Enemy, events: SimEvent[]): void {
  const cfg = ENEMIES[healer.type];
  const range = cfg.healRange ?? 200;
  const pct = cfg.healPct ?? 0.12;
  const maxTargets = cfg.healTargets ?? 3;
  const range2 = range * range;
  events.push({ type: 'healPulse', x: healer.x, y: healer.y, radius: range });
  const allies = state.enemies
    .filter(
      (e) =>
        !e.dead &&
        e.id !== healer.id &&
        e.hp < e.maxHp &&
        dist2(e.x, e.y, healer.x, healer.y) <= range2,
    )
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)
    .slice(0, maxTargets);
  for (const ally of allies) {
    healEnemy(ally, ally.maxHp * pct, events);
  }
}

/**
 * Dread Banneret pulse: raises the absorbing ward of up to a few nearby
 * non-boss allies to a share of their max HP. It never heals HP.
 */
function banneretPulse(state: GameState, banneret: Enemy, events: SimEvent[]): void {
  const cfg = ENEMIES[banneret.type];
  const range = cfg.allyWardRange ?? 300;
  const pct = cfg.allyWardPct ?? 0.18;
  const maxTargets = Math.max(1, Math.round(cfg.allyWardTargets ?? 4));
  const range2 = range * range;
  const allies = state.enemies
    .filter((e) => {
      if (e.dead || e.id === banneret.id || e.isBoss) return false;
      if (dist2(e.x, e.y, banneret.x, banneret.y) > range2) return false;
      const target = Math.round(e.maxHp * pct);
      return target > 0 && e.ward < target;
    })
    .sort(
      (a, b) =>
        a.ward - b.ward ||
        dist2(a.x, a.y, banneret.x, banneret.y) - dist2(b.x, b.y, banneret.x, banneret.y),
    )
    .slice(0, maxTargets);
  let granted = false;
  for (const ally of allies) {
    const target = Math.round(ally.maxHp * pct);
    if (target <= ally.ward) continue;
    ally.wardMax = Math.max(ally.wardMax, target);
    ally.ward = target;
    ally.wardTime = 0;
    granted = true;
  }
  if (granted) {
    events.push({ type: 'healPulse', x: banneret.x, y: banneret.y, radius: range });
  }
}

/** Restores enemy health and emits a floating heal number. Returns HP restored. */
function healEnemy(enemy: Enemy, amount: number, events: SimEvent[]): number {
  if (enemy.dead || amount <= 0) return 0;
  const healed = Math.min(enemy.maxHp - enemy.hp, amount);
  if (healed <= 0.5) return 0;
  enemy.hp += healed;
  events.push({
    type: 'heal',
    enemyId: enemy.id,
    x: enemy.x,
    y: enemy.y - enemy.radius,
    amount: Math.round(healed),
  });
  return healed;
}

/* ------------------------------------------------------------------ */
/* Boss abilities                                                      */
/* ------------------------------------------------------------------ */

function bossAbilityLabel(ability: BossAbility): string {
  if (ability.name) return ability.name;
  switch (ability.kind) {
    case 'slam':
      return 'Slam';
    case 'volley':
      return 'Volley';
    case 'ward':
      return 'Ward';
    case 'summon':
      return 'Summon';
    case 'siphon':
      return 'Siphon';
    case 'curse':
      return 'Curse';
    case 'portal':
      return 'Portal';
    default:
      return 'Enrage';
  }
}

function fireBossVolley(
  state: GameState,
  boss: Enemy,
  count: number,
  damage: number,
  events: SimEvent[],
): void {
  const originX = boss.x;
  const originY = boss.y - boss.radius * 0.15;
  const targetY = state.wallTop - 8;
  const speed = 300;
  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * 84;
    const targetX = clamp(state.towerX + spread + (Math.random() - 0.5) * 36, 34, WORLD_WIDTH - 34);
    const dx = targetX - originX;
    const dy = targetY - originY;
    const len = Math.hypot(dx, dy) || 1;
    state.enemyProjectiles.push({
      id: state.nextId++,
      x: originX,
      y: originY,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      damage,
      radius: 7,
      life: 7,
      seed: Math.random() * 1000,
      sourceType: 'boss',
    });
  }
  events.push({ type: 'enemyShot', x: originX, y: originY });
}

function resolveBossAbility(
  state: GameState,
  boss: Enemy,
  ability: BossAbility,
  events: SimEvent[],
): void {
  const power = ability.power ?? 1;
  switch (ability.kind) {
    case 'summon': {
      spawnMinions(state, boss, ability.type ?? 'imp', ability.count ?? 2, events);
      events.push({
        type: 'bossRelease',
        x: boss.x,
        y: boss.y,
        kind: 'summon',
        radius: boss.radius * 1.5,
      });
      break;
    }
    case 'slam': {
      const dmg = boss.damage * power * (boss.enraged ? 1.15 : 1);
      hitWall(state, boss.x, dmg, true, events, 'boss', boss);
      events.push({ type: 'bossRelease', x: boss.x, y: state.wallTop + 12, kind: 'slam', radius: 96 });
      break;
    }
    case 'volley': {
      fireBossVolley(state, boss, ability.count ?? 5, boss.damage * power, events);
      events.push({
        type: 'bossRelease',
        x: boss.x,
        y: boss.y,
        kind: 'volley',
        radius: boss.radius * 1.4,
      });
      break;
    }
    case 'ward': {
      boss.wardMax = Math.round(boss.maxHp * power);
      boss.ward = boss.wardMax;
      boss.wardTime = ability.duration ?? 5;
      events.push({
        type: 'bossRelease',
        x: boss.x,
        y: boss.y,
        kind: 'ward',
        radius: boss.radius * 2.2,
      });
      break;
    }
    case 'siphon': {
      const dmg = boss.damage * power * (boss.enraged ? 1.15 : 1);
      const dealt = hitWall(state, boss.x, dmg, true, events, 'boss', boss);
      if (dealt > 0 && !boss.dead) healEnemy(boss, dealt, events);
      events.push({
        type: 'bossRelease',
        x: boss.x,
        y: boss.y,
        kind: 'siphon',
        radius: boss.radius * 1.7,
      });
      break;
    }
    case 'curse': {
      const duration = Math.max(1, ability.duration ?? 4);
      const total = boss.damage * power * (boss.enraged ? 1.15 : 1);
      const dps = total / duration;
      if (state.wallCurseTime <= 0 || dps > state.wallCurseDps) state.wallCurseDps = dps;
      state.wallCurseTime = Math.max(state.wallCurseTime, duration);
      state.wallCurseTick = state.wallCurseTick > 0 ? Math.min(state.wallCurseTick, 0.5) : 0.5;
      events.push({
        type: 'bossRelease',
        x: boss.x,
        y: boss.y,
        kind: 'curse',
        radius: boss.radius * 1.7,
      });
      break;
    }
    case 'portal': {
      const count = Math.max(1, ability.count ?? 3);
      const type = ability.type ?? 'imp';
      const cx = clamp(state.towerX + (Math.random() - 0.5) * 320, 90, WORLD_WIDTH - 90);
      const cy = clamp(
        state.worldH * 0.38 + (Math.random() - 0.5) * 40,
        90,
        state.wallTop - 200,
      );
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * 36;
        createEnemy(state, type, cx + offset, cy + (Math.random() - 0.5) * 24, null, events);
      }
      events.push({ type: 'bossRelease', x: cx, y: cy, kind: 'portal', radius: 96 });
      break;
    }
    case 'enrage':
      break;
  }
}

function updateBossAbilities(
  state: GameState,
  boss: Enemy,
  dt: number,
  events: SimEvent[],
): void {
  const abilities = boss.abilities;
  if (!abilities || abilities.length === 0) return;

  // Phase 2 at 66% health: add the stage's phase-2 arts.
  if (boss.phase < 2 && boss.hp <= boss.maxHp * BOSS_PHASE2_AT) {
    boss.phase = 2;
    for (const ability of boss.phase2Abilities) {
      abilities.push(ability);
      boss.abilityTimers.push(Math.max(1.4, ability.every * 0.6));
    }
    events.push({ type: 'bossPhase', enemyId: boss.id, x: boss.x, y: boss.y, phase: 2, name: 'PHASE II' });
  }

  // Phase 3 at 33% health: add the phase-3 arts and enrage.
  if (boss.phase < 3 && boss.hp <= boss.maxHp * BOSS_PHASE3_AT) {
    boss.phase = 3;
    boss.enraged = true;
    boss.attackInterval *= 0.65;
    boss.speed *= 1.25;
    for (const ability of boss.phase3Abilities) {
      abilities.push(ability);
      boss.abilityTimers.push(Math.max(1.4, ability.every * 0.6));
    }
    events.push({ type: 'bossPhase', enemyId: boss.id, x: boss.x, y: boss.y, phase: 3, name: 'ENRAGED' });
    events.push({ type: 'enrage', enemyId: boss.id, x: boss.x, y: boss.y });
  }

  if (boss.casting) {
    boss.casting.remaining -= dt;
    if (boss.casting.remaining <= 0) {
      const ability = abilities[boss.casting.index];
      boss.casting = null;
      if (ability) resolveBossAbility(state, boss, ability, events);
    }
    return;
  }

  for (let i = 0; i < abilities.length; i++) {
    const ability = abilities[i];
    if (ability.kind === 'enrage') continue;
    boss.abilityTimers[i] -= dt;
    if (boss.abilityTimers[i] > 0) continue;
    boss.abilityTimers[i] = ability.every * (boss.enraged ? 0.82 : 1);
    const windup = ability.windup ?? 0;
    if (windup > 0) {
      boss.casting = { index: i, remaining: windup, total: windup, kind: ability.kind };
      events.push({
        type: 'bossCast',
        enemyId: boss.id,
        x: boss.x,
        y: boss.y,
        kind: ability.kind,
        name: bossAbilityLabel(ability),
        duration: windup,
      });
    } else {
      resolveBossAbility(state, boss, ability, events);
    }
    break;
  }
}

function fireArrow(state: GameState, enemy: Enemy, events: SimEvent[], shots = 1): void {
  const originX = enemy.x;
  const originY = enemy.y + enemy.radius * 0.2;
  const targetY = state.wallTop - 8;
  const speed = enemy.projectileSpeed;
  const total = Math.max(1, Math.round(shots));

  for (let i = 0; i < total; i++) {
    // Twin Volley: extra shots spread across the wall instead of one wild shot.
    const spread = (i - (total - 1) / 2) * DOUBLE_SHOT_SPREAD;
    const jitter = total > 1 ? (Math.random() - 0.5) * 28 : (Math.random() - 0.5) * 260;
    const targetX = state.towerX + spread + jitter;
    const dx = targetX - originX;
    const dy = targetY - originY;
    const len = Math.hypot(dx, dy) || 1;

    state.enemyProjectiles.push({
      id: state.nextId++,
      x: originX,
      y: originY,
      vx: (dx / len) * speed,
      vy: (dy / len) * speed,
      damage: enemy.damage,
      radius: 7,
      life: 6,
      seed: Math.random() * 1000,
      sourceType: enemy.type,
    });
    events.push({ type: 'enemyShot', x: originX, y: originY });
  }
}

function updateEnemies(state: GameState, dt: number, events: SimEvent[]): void {
  const rules = runRules(state);
  const frenzyStacks = ruleStacks(rules, state.threat, 'frenzy');
  const leechStacks = ruleStacks(rules, state.threat, 'leeching');
  const volleyStacks = ruleStacks(rules, state.threat, 'doubleShot');
  for (const enemy of state.enemies) {
    if (enemy.dead) continue;

    enemy.age += dt;
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt);

    // Burn damage ticks twice per second, without crits or hit flash.
    if (enemy.burnTime > 0) {
      enemy.burnTime -= dt;
      enemy.burnTick -= dt;
      let guard = 0;
      while (enemy.burnTick <= 0 && guard++ < 4 && !enemy.dead) {
        enemy.burnTick += 0.5;
        applyDamage(
          state,
          enemy,
          enemy.burnDps * 0.5,
          'burn',
          false,
          events,
          enemy.x + (Math.random() - 0.5) * enemy.radius,
          enemy.y - enemy.radius * 0.15,
          false,
          enemy.burnSource ?? 'fireball',
        );
      }
      if (enemy.burnTime <= 0) {
        enemy.burnTime = 0;
        enemy.burnDps = 0;
        enemy.burnSource = undefined;
      }
    }
    if (enemy.dead) continue;

    // Slow fades out when its timer expires.
    if (enemy.slowTime > 0) {
      enemy.slowTime -= dt;
      if (enemy.slowTime <= 0) {
        enemy.slowTime = 0;
        enemy.slowFactor = 0;
      }
    }
    if (enemy.wardTime > 0) {
      enemy.wardTime -= dt;
      if (enemy.wardTime <= 0) {
        enemy.wardTime = 0;
        enemy.ward = 0;
      }
    }

    // Frenzy: wounded foes move and strike faster.
    const frenzied = frenzyStacks > 0 && enemy.hp <= enemy.maxHp * FRENZY_THRESHOLD;
    const boost = frenzied ? 1 + FRENZY_BOOST_PER_STACK * frenzyStacks : 1;
    const speed = enemy.speed * (1 - enemy.slowFactor) * boost;
    const attackRate = boost;

    // Bosses act through their stage kit. They hold still during a wind-up.
    if (enemy.isBoss) {
      updateBossAbilities(state, enemy, dt, events);
      if (enemy.casting) continue;
    }

    if (enemy.ranged) {
      const stopY = state.worldH * enemy.stopFraction;
      if (enemy.y < stopY) {
        enemy.y = Math.min(stopY, enemy.y + speed * dt);
        if (enemy.y >= stopY - 0.001) {
          enemy.y = stopY;
          if (!enemy.inPosition) {
            enemy.inPosition = true;
            enemy.attackTimer = 0.55;
          }
        }
      } else {
        enemy.y = stopY;
        if (!enemy.inPosition) {
          enemy.inPosition = true;
          enemy.attackTimer = 0.55;
        }
        enemy.wobble += dt * 1.6;
        enemy.attackTimer -= dt * attackRate;
        if (enemy.attackTimer <= 0) {
          fireArrow(state, enemy, events, 1 + volleyStacks);
          enemy.attackTimer = enemy.attackInterval;
        }
      }
    } else if (enemy.support) {
      // Support: walks to its station, then pulses. The pulse timer runs during
      // the walk too, so it can act right away. Healers restore HP; Dread
      // Bannerets wrap nearby allies in absorbing wards.
      const cfg = ENEMIES[enemy.type];
      const stopY = state.worldH * enemy.stopFraction;
      if (enemy.y < stopY) {
        enemy.y = Math.min(stopY, enemy.y + speed * dt);
        if (enemy.y >= stopY - 0.001) {
          enemy.y = stopY;
          enemy.inPosition = true;
        }
      } else {
        enemy.y = stopY;
        enemy.inPosition = true;
      }
      enemy.wobble += dt * 1.6;
      enemy.attackTimer -= dt * attackRate;
      if (enemy.attackTimer <= 0) {
        if (cfg.allyWardPct && cfg.allyWardRange) {
          banneretPulse(state, enemy, events);
        } else {
          healPulse(state, enemy, events);
        }
        enemy.attackTimer = enemy.attackInterval;
      }
    } else if (ENEMIES[enemy.type].birthEvery && ENEMIES[enemy.type].birthType) {
      // Rift Matron: walks to a back-line spot, stops, and births imps until
      // slain or its birth cap is reached. It never attacks the wall.
      const cfg = ENEMIES[enemy.type];
      const stopY = state.worldH * enemy.stopFraction;
      if (enemy.y < stopY) {
        enemy.y = Math.min(stopY, enemy.y + speed * dt);
        if (enemy.y >= stopY - 0.001) {
          enemy.y = stopY;
          enemy.inPosition = true;
        }
      } else {
        enemy.y = stopY;
        enemy.inPosition = true;
      }
      enemy.wobble += dt * 1.4;
      if (enemy.inPosition) {
        enemy.attackTimer -= dt * attackRate;
        if (enemy.attackTimer <= 0) {
          const cap = cfg.birthCap ?? 0;
          const living = state.enemies.reduce((count, other) => count + (other.dead ? 0 : 1), 0);
          if (enemy.births < cap && living < 36 && cfg.birthType) {
            const count = Math.min(cfg.birthCount ?? 1, cap - enemy.births);
            for (let i = 0; i < count; i++) {
              const side = i % 2 === 0 ? -1 : 1;
              const lane = Math.floor(i / 2);
              const bx = clamp(
                enemy.x + side * (enemy.radius * 0.95 + lane * 30) + (Math.random() - 0.5) * 14,
                40,
                WORLD_WIDTH - 40,
              );
              const by = clamp(
                enemy.y + 10 + lane * 14 + (Math.random() - 0.5) * 8,
                24,
                state.wallTop - 60,
              );
              createEnemy(state, cfg.birthType, bx, by, null, events);
              enemy.births += 1;
            }
            events.push({ type: 'healPulse', x: enemy.x, y: enemy.y, radius: enemy.radius * 1.9 });
          }
          enemy.attackTimer = cfg.birthEvery ?? enemy.attackInterval;
        }
      }
    } else {
      // Rift Stalker: short blinks that ignore slows.
      if (enemy.blinkEvery > 0) {
        enemy.blinkTimer -= dt;
        if (enemy.blinkTimer <= 0) {
          enemy.blinkTimer += enemy.blinkEvery;
          const limitY = state.wallTop - enemy.radius * (enemy.isBoss ? 0.26 : 0.36);
          const jumpY = Math.min(limitY, enemy.y + enemy.blinkDistance);
          if (jumpY - enemy.y > 30) {
            const fromY = enemy.y;
            enemy.y = jumpY;
            events.push({
              type: 'blink',
              x: enemy.x,
              y: fromY,
              tx: enemy.x,
              ty: jumpY,
              enemyType: enemy.type,
            });
          }
        }
      }

      const targetY = state.wallTop - enemy.radius * (enemy.isBoss ? 0.26 : 0.36);
      if (enemy.y < targetY) {
        enemy.y = Math.min(targetY, enemy.y + speed * dt);
        if (enemy.y >= targetY - 0.001 && !enemy.inPosition) {
          enemy.y = targetY;
          enemy.inPosition = true;
          enemy.attackTimer = 0.45;
        }
      } else {
        enemy.y = targetY;
        if (!enemy.inPosition) {
          enemy.inPosition = true;
          enemy.attackTimer = 0.45;
        }
        enemy.attackTimer -= dt * attackRate;
        if (enemy.attackTimer <= 0) {
          const dealt = hitWall(
            state,
            enemy.x,
            enemy.damage,
            enemy.isBoss || enemy.type === 'golem',
            events,
            enemy.type,
            enemy,
          );
          enemy.attackTimer = enemy.attackInterval;
          if (enemy.suicide) {
            killEnemy(state, enemy, events);
            continue;
          }
          // Runic Thorns: melee attackers pay for every wall hit.
          if (state.mods.thornsFrac > 0 && !enemy.dead) {
            applyDamage(
              state,
              enemy,
              enemy.maxHp * state.mods.thornsFrac,
              'arcane',
              false,
              events,
              undefined,
              undefined,
              true,
              'thorns',
            );
          }
          // Rift Wraith and the Leeching rule: wall hits mend the attacker.
          const lifesteal = ENEMIES[enemy.type].lifesteal ?? 0;
          if (dealt > 0 && !enemy.dead) {
            const heal = dealt * (lifesteal + LEECH_PER_STACK * leechStacks);
            if (heal > 0) healEnemy(enemy, heal, events);
          }
        }
      }
    }
  }
}

function hitWall(
  state: GameState,
  x: number,
  rawDamage: number,
  heavy: boolean,
  events: SimEvent[],
  source: EnemyType | null = null,
  enemy: Enemy | null = null,
): number {
  if (state.wallHp <= 0) return 0;
  const wallMult =
    typeof state.mods.wallDamageMult === 'number' && Number.isFinite(state.mods.wallDamageMult)
      ? state.mods.wallDamageMult
      : 1;
  const amount = Math.max(1, Math.round(rawDamage * wallMult));
  const before = state.wallHp;
  state.wallHp = Math.max(0, state.wallHp - amount);
  state.wallLost = true;
  // Capture the damage actually dealt before Second Wind can heal the wall,
  // so lifesteal and siphon effects only see the damage the wall took.
  const dealt = before - state.wallHp;
  // Defeat review: credit the source, count a breach, and record the wave loss.
  if (source && dealt > 0) {
    if (!state.wallDamageByEnemy) state.wallDamageByEnemy = {};
    if (!state.wallBreachesByEnemy) state.wallBreachesByEnemy = {};
    state.wallDamageByEnemy[source] = (state.wallDamageByEnemy[source] ?? 0) + dealt;
    // A melee foe counts once, when it first lands a hit. Shots, boss arts, and
    // curse ticks have no melee instance and count on every landing hit.
    if (!enemy || !enemy.reachedWall) {
      state.wallBreachesByEnemy[source] = (state.wallBreachesByEnemy[source] ?? 0) + 1;
      if (enemy) enemy.reachedWall = true;
    }
    const waveIndex = Math.max(0, Math.round(state.wave) - 1);
    if (!Array.isArray(state.wallDamageByWave)) state.wallDamageByWave = [];
    while (state.wallDamageByWave.length <= waveIndex) state.wallDamageByWave.push(0);
    state.wallDamageByWave[waveIndex] += dealt;
  }
  events.push({
    type: 'wallHit',
    x: clamp(x, 28, WORLD_WIDTH - 28),
    y: state.wallTop + 12,
    amount,
    heavy,
  });
  trySecondWind(state, events);
  return dealt;
}

/** Second Wind (Ascension perk): once per run, a wall at 35% HP or less restores a share of its max HP. */
function trySecondWind(state: GameState, events: SimEvent[]): void {
  const frac = state.mods.secondWindFrac ?? 0;
  if (frac <= 0 || state.mods.secondWindUsed) return;
  if (state.wallHp <= 0 || state.wallHp > state.wallMaxHp * 0.35) return;
  state.mods.secondWindUsed = true;
  const before = state.wallHp;
  state.wallHp = Math.min(state.wallMaxHp, state.wallHp + state.wallMaxHp * frac);
  const restored = Math.round(state.wallHp - before);
  if (restored > 0) {
    events.push({ type: 'healWall', x: state.towerX, y: state.wallTop - 18, amount: restored });
  }
}

/* ------------------------------------------------------------------ */
/* Targeting + spells                                                  */
/* ------------------------------------------------------------------ */

function aliveEnemies(state: GameState): Enemy[] {
  return state.enemies.filter((e) => !e.dead);
}

function priorityTarget(state: GameState): Enemy | null {
  if (state.priorityId === null) return null;
  const found = state.enemies.find((e) => e.id === state.priorityId && !e.dead);
  return found ?? null;
}

function nearestAliveTo(state: GameState, x: number, y: number, excludeId = -1): Enemy | null {
  let best: Enemy | null = null;
  let bestDist = Infinity;
  for (const enemy of state.enemies) {
    if (enemy.dead || enemy.id === excludeId) continue;
    const d = dist2(enemy.x, enemy.y, x, y);
    if (d < bestDist) {
      bestDist = d;
      best = enemy;
    }
  }
  return best;
}

function pickArcanePrimary(state: GameState, alive: Enemy[]): Enemy {
  const priority = priorityTarget(state);
  if (priority) return priority;
  let best = alive[0];
  for (const enemy of alive) {
    if (
      enemy.y > best.y + 1 ||
      (Math.abs(enemy.y - best.y) <= 1 &&
        Math.abs(enemy.x - state.orbX) < Math.abs(best.x - state.orbX))
    ) {
      best = enemy;
    }
  }
  return best;
}

function pickFireballTarget(state: GameState, alive: Enemy[]): Enemy {
  const priority = priorityTarget(state);
  if (priority) return priority;
  let best = alive[0];
  let bestScore = -Infinity;
  const clusterRadius2 = 155 * 155;
  for (const candidate of alive) {
    let neighbors = 0;
    for (const other of alive) {
      if (dist2(candidate.x, candidate.y, other.x, other.y) <= clusterRadius2) neighbors++;
    }
    const score = neighbors * 10000 + candidate.y * 2;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}

function castSpell(
  state: GameState,
  equipped: EquippedSpell,
  events: SimEvent[],
): void {
  const alive = aliveEnemies(state);
  if (alive.length === 0) return;
  const stats = statsFor(equipped.id, equipped.level, equipped.evolution);

  switch (equipped.id) {
    case 'arcaneBolt': {
      const count = Math.max(1, stats.projectiles ?? 1);
      const primary = pickArcanePrimary(state, alive);
      const targets: Enemy[] = [primary];
      if (count > 1) {
        const others = alive
          .filter((e) => e.id !== primary.id)
          .sort(
            (a, b) =>
              b.y - a.y ||
              Math.abs(a.x - primary.x) - Math.abs(b.x - primary.x),
          );
        let index = 0;
        while (targets.length < count) {
          targets.push(others[index % Math.max(1, others.length)] ?? primary);
          index++;
        }
      }

      const damage = stats.damage * state.damageMult;
      const speed = stats.speed ?? 940;
      targets.forEach((target, index) => {
        const offset = (index - (targets.length - 1) / 2) * 15;
        const bolt: BoltProjectile = {
          kind: 'bolt',
          id: state.nextId++,
          x: state.orbX + offset,
          y: state.orbY - 4,
          tx: target.x,
          ty: target.y,
          targetId: target.id,
          speed,
          damage,
          life: 3.2,
          seed: Math.random() * 1000,
          ricochet: Math.max(state.mods.boltRicochet, stats.ricochet ?? 0),
          pierce: stats.pierce ?? 0,
          source: 'arcaneBolt',
        };
        state.playerProjectiles.push(bolt);
      });
      events.push({ type: 'cast', spell: 'arcaneBolt', bolts: count });
      break;
    }

    case 'fireball': {
      const target = pickFireballTarget(state, alive);
      const fireball: FireballProjectile = {
        kind: 'fireball',
        id: state.nextId++,
        x: state.orbX,
        y: state.orbY - 6,
        tx: target.x,
        ty: target.y,
        targetId: target.id,
        speed: stats.speed ?? 400,
        damage: stats.damage * state.damageMult,
        radius: stats.radius ?? 112,
        burnDps: (stats.burnDps ?? 8) * state.damageMult * state.mods.burnMult,
        burnDuration: stats.burnDuration ?? 3,
        life: 5.5,
        seed: Math.random() * 1000,
        poolDps: (stats.poolDps ?? 0) * state.damageMult * state.mods.burnMult,
        poolDuration: stats.poolDuration ?? 0,
        poolRadius: stats.poolRadius ?? 0,
      };
      state.playerProjectiles.push(fireball);
      events.push({ type: 'cast', spell: 'fireball' });
      break;
    }

    case 'frostNova': {
      const scale = state.worldH / 1280;
      const nova: Nova = {
        id: state.nextId++,
        kind: 'frost',
        x: state.towerX,
        y: state.wallTop - 24,
        radius: 0,
        maxRadius: (stats.radius ?? 1240) * scale,
        speed: (stats.ringSpeed ?? 1500) * scale,
        damage: stats.damage * state.damageMult,
        slowAmount: stats.slowAmount ?? 0.4,
        slowDuration: (stats.slowDuration ?? 3) * state.mods.slowDurationMult,
        shatterBonus: stats.shatterBonus ?? 0,
        healOnHit: 0,
        hit: new Set<number>(),
      };
      state.novas.push(nova);
      events.push({ type: 'cast', spell: 'frostNova' });
      break;
    }

    case 'dawnAegis': {
      const scale = state.worldH / 1280;
      // Restore Wall HP at once, then send out a pulse of dawnfire.
      const heal = stats.heal ?? 0;
      if (heal > 0 && state.wallHp > 0) {
        const before = state.wallHp;
        const factor = wallHealingFactor(runRules(state), state.threat);
        state.wallHp = Math.min(state.wallMaxHp, state.wallHp + heal * factor);
        const restored = Math.round(state.wallHp - before);
        if (restored > 0) {
          events.push({
            type: 'healWall',
            x: state.towerX,
            y: state.wallTop - 18,
            amount: restored,
          });
        }
      }
      const nova: Nova = {
        id: state.nextId++,
        kind: 'dawn',
        x: state.towerX,
        y: state.wallTop - 24,
        radius: 0,
        maxRadius: (stats.radius ?? 640) * scale,
        speed: (stats.ringSpeed ?? 1500) * scale,
        damage: stats.damage * state.damageMult,
        slowAmount: 0,
        slowDuration: 0,
        shatterBonus: 0,
        healOnHit: stats.healPerHit ?? 0,
        hit: new Set<number>(),
      };
      state.novas.push(nova);
      events.push({ type: 'cast', spell: 'dawnAegis' });
      break;
    }

    case 'runicSigil': {
      const maxArmed = Math.max(1, stats.maxArmed ?? 2);
      // Make room first: the oldest waiting rune fades when the limit is reached.
      while (state.sigils.filter((s) => !s.triggered).length >= maxArmed) {
        const oldest = state.sigils.find((s) => !s.triggered);
        if (!oldest) break;
        oldest.triggered = true;
        oldest.life = 0;
        oldest.echoBlasts = 0;
      }
      // Inscribe in the lead foe's path with no scatter. A tapped priority
      // target gets the rune instead, so the player can aim it.
      const lead = pickArcanePrimary(state, alive);
      const sx = clamp(lead.x, 48, WORLD_WIDTH - 48);
      const sy = clamp(lead.y + 52, 44, state.wallTop - 30);
      const sigil: Sigil = {
        id: state.nextId++,
        x: sx,
        y: sy,
        radius: stats.radius ?? 118,
        damage: stats.damage * state.damageMult,
        age: 0,
        life: stats.sigilLife ?? 14,
        armTime: 0.3,
        slowAmount: stats.slowAmount ?? 0,
        slowDuration: (stats.slowDuration ?? 0) * state.mods.slowDurationMult,
        echoBlasts: Math.max(0, Math.floor(stats.echoBlasts ?? 0)),
        echoDelay: stats.echoDelay ?? 0.8,
        echoTimer: 0,
        triggered: false,
      };
      state.sigils.push(sigil);
      events.push({ type: 'sigilPlaced', x: sigil.x, y: sigil.y, radius: sigil.radius });
      events.push({ type: 'cast', spell: 'runicSigil' });
      break;
    }

    case 'chainLightning': {
      const priority = priorityTarget(state);
      let current =
        priority ?? alive[Math.floor(Math.random() * alive.length)];
      const hit = new Set<number>([current.id]);
      const chain: Enemy[] = [current];
      let bounces = (stats.bounces ?? 2) + state.mods.chainBonusJumps;
      // Superconductor: extra jumps when the chain starts on a slowed foe.
      if (state.mods.lightningBounceOnSlowed > 0 && current.slowTime > 0) {
        bounces += state.mods.lightningBounceOnSlowed;
      }
      const range = stats.bounceRange ?? 225;
      const range2 = range * range;

      for (let b = 0; b < bounces; b++) {
        let next: Enemy | null = null;
        let bestDist = range2;
        for (const candidate of alive) {
          if (hit.has(candidate.id)) continue;
          const d = dist2(candidate.x, candidate.y, current.x, current.y);
          if (d <= bestDist) {
            bestDist = d;
            next = candidate;
          }
        }
        if (!next) break;
        chain.push(next);
        hit.add(next.id);
        current = next;
      }

      const points = [
        { x: state.orbX, y: state.orbY - 6 },
        ...chain.map((e) => ({ x: e.x, y: e.y - e.radius * 0.25 })),
      ];
      events.push({ type: 'lightning', points });
      const damage = stats.damage * state.damageMult;
      const escalate = stats.escalate ?? 0;
      for (let i = 0; i < chain.length; i++) {
        const enemy = chain[i];
        if (enemy.dead) continue;
        // Tempest Crown: every jump hits harder than the first one.
        applyDamage(
          state,
          enemy,
          damage * (1 + escalate * i),
          'lightning',
          true,
          events,
          undefined,
          undefined,
          true,
          'chainLightning',
        );
      }
      events.push({ type: 'cast', spell: 'chainLightning' });
      break;
    }

    case 'voidLance': {
      const priority = priorityTarget(state);
      let anchor = priority ?? alive[0];
      if (!priority) {
        for (const enemy of alive) {
          if (enemy.y > anchor.y) anchor = enemy;
        }
      }
      const halfWidth = stats.radius ?? 50;
      const targets = alive
        .filter((e) => Math.abs(e.x - anchor.x) <= halfWidth + e.radius * 0.5)
        .sort((a, b) => b.y - a.y);
      events.push({
        type: 'lance',
        x: anchor.x,
        topY: 0,
        bottomY: state.wallTop,
        width: halfWidth,
      });
      const damage = stats.damage * state.damageMult;
      for (const enemy of targets) {
        if (enemy.dead) continue;
        applyDamage(
          state,
          enemy,
          damage,
          'void',
          true,
          events,
          undefined,
          undefined,
          true,
          'voidLance',
        );
        if (!enemy.dead && stats.slowAmount && stats.slowDuration) {
          applySlow(enemy, stats.slowAmount, stats.slowDuration * state.mods.slowDurationMult);
        }
      }
      events.push({ type: 'cast', spell: 'voidLance' });
      break;
    }

    case 'runicSentry': {
      const maxSentries = Math.max(1, stats.maxSentries ?? 1);
      while (state.sentries.length >= maxSentries) {
        state.sentries.shift();
      }
      const side = state.sentries.length % 2 === 0 ? 1 : -1;
      const sx = clamp(state.towerX + side * (105 + Math.random() * 70), 76, WORLD_WIDTH - 76);
      const sy = state.wallTop - 8;
      const life = stats.sentryLife ?? 8;
      const sentry: Sentry = {
        id: state.nextId++,
        x: sx,
        y: sy,
        radius: 20,
        time: life,
        maxTime: life,
        fireTimer: 0.35,
        fireInterval: stats.fireInterval ?? 0.55,
        damage: stats.damage * state.damageMult,
        bolts: Math.max(1, stats.projectiles ?? 1),
        speed: stats.speed ?? 900,
        seed: Math.random() * 1000,
      };
      state.sentries.push(sentry);
      events.push({ type: 'sentryPlaced', x: sx, y: sy, radius: sentry.radius });
      events.push({ type: 'cast', spell: 'runicSentry' });
      break;
    }
  }
}

function updateSpells(state: GameState, dt: number, events: SimEvent[]): void {
  if (!state.enemies.some((e) => !e.dead)) return;

  for (const equipped of state.spells) {
    const stats = statsFor(equipped.id, equipped.level, equipped.evolution);
    const cap = effectiveCooldown(state, stats.cooldown);
    equipped.cooldownMax = cap;
    if (equipped.cooldown > 0) equipped.cooldown = Math.max(0, equipped.cooldown - dt);
    if (equipped.cooldown > 0) continue;
    if (!state.enemies.some((e) => !e.dead)) continue;

    castSpell(state, equipped, events);
    equipped.cooldown = effectiveCooldown(state, stats.cooldown);
    equipped.cooldownMax = equipped.cooldown;
  }
}

/** Runic Sentries: fire bolts while foes are on the field; wait out wave breaks. */
function updateSentries(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.sentries.length === 0) return;
  if (!state.enemies.some((e) => !e.dead)) return;
  for (const sentry of state.sentries) {
    sentry.time -= dt;
    if (sentry.time <= 0) continue;
    sentry.fireTimer -= dt;
    let guard = 0;
    while (sentry.fireTimer <= 0 && guard++ < 3) {
      const remaining = aliveEnemies(state);
      if (remaining.length === 0) {
        sentry.fireTimer = 0;
        break;
      }
      const priority = priorityTarget(state);
      const ordered = priority
        ? [priority, ...remaining.filter((e) => e.id !== priority.id)]
        : remaining
            .slice()
            .sort(
              (a, b) =>
                b.y - a.y || Math.abs(a.x - state.orbX) - Math.abs(b.x - state.orbX),
            );
      for (let i = 0; i < sentry.bolts; i++) {
        const target = ordered[i % ordered.length];
        const offset = (i - (sentry.bolts - 1) / 2) * 14;
        state.playerProjectiles.push({
          kind: 'bolt',
          id: state.nextId++,
          x: sentry.x + offset,
          y: sentry.y - 24,
          tx: target.x,
          ty: target.y,
          targetId: target.id,
          speed: sentry.speed,
          damage: sentry.damage,
          life: 2.6,
          seed: Math.random() * 1000,
          ricochet: 0,
          pierce: 0,
          source: 'runicSentry',
        });
      }
      events.push({ type: 'sentryFire', x: sentry.x, y: sentry.y - 14, targetId: ordered[0].id });
      sentry.fireTimer += sentry.fireInterval;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Damage, status effects, and deaths                                  */
/* ------------------------------------------------------------------ */

function applySlow(enemy: Enemy, amount: number, duration: number): void {
  if (amount <= 0 || duration <= 0) return;
  if (enemy.slowTime <= 0 || amount >= enemy.slowFactor) {
    enemy.slowFactor = amount;
    enemy.slowTime = Math.max(enemy.slowTime, duration);
  } else {
    // Keep the stronger slow but let a weaker hit extend its duration.
    enemy.slowTime = Math.max(enemy.slowTime, duration);
  }
}

function applyBurn(
  enemy: Enemy,
  dps: number,
  duration: number,
  source: DamageSource = 'fireball',
): void {
  if (dps <= 0 || duration <= 0) return;
  if (enemy.burnTime <= 0 || dps > enemy.burnDps) {
    enemy.burnDps = dps;
    enemy.burnSource = source;
    enemy.burnTick = Math.min(enemy.burnTime > 0 ? enemy.burnTick : 0.35, 0.35);
  } else if (!enemy.burnSource) {
    enemy.burnSource = source;
  }
  enemy.burnTime = Math.max(enemy.burnTime, duration);
}

function gainXp(state: GameState, amount: number): void {
  state.xp += amount * state.mods.xpMult;
  let guard = 0;
  while (state.xp >= state.xpToNext && guard++ < 20) {
    state.xp -= state.xpToNext;
    state.level += 1;
    state.pendingDrafts += 1;
    state.xpToNext = xpForLevel(state.level);
  }
}

function killEnemy(state: GameState, enemy: Enemy, events: SimEvent[]): void {
  if (enemy.dead) return;
  enemy.dead = true;
  enemy.hp = 0;
  enemy.ward = 0;
  enemy.wardTime = 0;
  enemy.casting = null;
  state.kills += 1;
  gainXp(state, enemy.xp);
  events.push({
    type: 'kill',
    x: enemy.x,
    y: enemy.y,
    enemyType: enemy.type,
    isBoss: enemy.isBoss,
    bossTier: enemy.bossTier,
    radius: enemy.radius,
  });

  // Cinder Wake: a burning foe bursts and sets its neighbours alight.
  const mods = state.mods;
  if (enemy.burnTime > 0 && mods.burnSpreadRadius > 0 && enemy.burnDps > 0) {
    const radius = mods.burnSpreadRadius;
    const reach2 = radius * radius;
    events.push({ type: 'burnSpread', x: enemy.x, y: enemy.y, radius });
    for (const other of state.enemies) {
      if (other.dead) continue;
      if (dist2(other.x, other.y, enemy.x, enemy.y) > reach2) continue;
      applyBurn(other, enemy.burnDps * mods.burnSpreadFrac, 3, enemy.burnSource ?? 'fireball');
    }
  }

  // Rift Brood: bursts into smaller foes when slain.
  const cfg = ENEMIES[enemy.type];
  const splitCount = cfg.splitInto ? cfg.splitCount ?? 0 : 0;
  if (cfg.splitInto && splitCount > 0) {
    for (let i = 0; i < splitCount; i++) {
      const offset = (i - (splitCount - 1) / 2) * 34;
      createEnemy(state, cfg.splitInto, enemy.x + offset, Math.max(0, enemy.y - 10), null, events);
    }
  }
}

function applyDamage(
  state: GameState,
  enemy: Enemy,
  baseAmount: number,
  kind: DamageKind,
  canCrit: boolean,
  events: SimEvent[],
  x?: number,
  y?: number,
  flash = true,
  source: DamageSource = 'other',
): void {
  if (enemy.dead) return;
  let amount = baseAmount;
  let crit = false;
  if (canCrit && Math.random() < state.critChance) {
    crit = true;
    amount *= state.critMult;
  }

  const mods = state.mods;
  const reduction = enemy.damageReduction?.[kind];
  if (reduction) amount *= 1 - reduction;
  if (kind === 'frost' && mods.frostVsBurning > 0 && enemy.burnTime > 0) {
    amount *= 1 + mods.frostVsBurning;
  }
  if (kind === 'explosion' && mods.fireVsSlowed > 0 && enemy.slowTime > 0) {
    amount *= 1 + mods.fireVsSlowed;
  }
  if (kind === 'lightning' && mods.lightningVsSlowed > 0 && enemy.slowTime > 0) {
    amount *= 1 + mods.lightningVsSlowed;
  }
  if (mods.vulnVsSlowed > 0 && enemy.slowTime > 0) {
    amount *= 1 + mods.vulnVsSlowed;
  }
  if (enemy.isBoss && mods.bossDamage > 0) {
    amount *= 1 + mods.bossDamage;
  }
  if (mods.executeThreshold > 0 && enemy.hp <= enemy.maxHp * mods.executeThreshold) {
    amount *= 1 + mods.executeBonus;
  }

  let final = Math.max(1, Math.round(amount));
  const px = x ?? enemy.x + (Math.random() - 0.5) * enemy.radius * 0.6;
  const py = y ?? enemy.y - enemy.radius * 0.55;

  // A ward soaks damage before health does.
  let credited = 0;
  if (enemy.ward > 0) {
    const absorbed = Math.round(Math.min(enemy.ward, final));
    if (absorbed > 0) {
      enemy.ward -= absorbed;
      final -= absorbed;
      credited += absorbed;
      events.push({ type: 'wardHit', enemyId: enemy.id, x: px, y: py, amount: absorbed });
    }
    if (enemy.ward <= 0.001) {
      enemy.ward = 0;
      enemy.wardTime = 0;
      events.push({ type: 'wardBreak', x: enemy.x, y: enemy.y });
    }
    if (final <= 0) {
      // Only the ward took damage; credit the absorbed part to the source.
      recordDamage(state, source, credited);
      if (flash) enemy.hitFlash = 0.04;
      return;
    }
  }

  // Credit only damage that actually lands: overkill on a dying foe is not counted.
  credited += Math.min(Math.max(0, enemy.hp), final);
  recordDamage(state, source, credited);
  enemy.hp -= final;
  if (flash) enemy.hitFlash = 0.06;

  events.push({
    type: 'damage',
    x: px,
    y: py,
    amount: final,
    crit,
    kind,
    enemyId: enemy.id,
  });

  if (enemy.hp <= 0) killEnemy(state, enemy, events);
}

function explodeFireball(
  state: GameState,
  x: number,
  y: number,
  projectile: FireballProjectile,
  events: SimEvent[],
): void {
  events.push({ type: 'explosion', x, y, radius: projectile.radius });
  // Cataclysm: the blast leaves a burning pool behind.
  if (projectile.poolDps > 0 && projectile.poolDuration > 0) {
    const pool: FirePool = {
      id: state.nextId++,
      x,
      y,
      radius: projectile.poolRadius,
      dps: projectile.poolDps,
      time: projectile.poolDuration,
      maxTime: projectile.poolDuration,
      tick: 0.25,
    };
    state.firePools.push(pool);
  }
  const reach = projectile.radius + 12;
  for (const enemy of state.enemies) {
    if (enemy.dead) continue;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const limit = reach + enemy.radius * 0.55;
    if (dx * dx + dy * dy > limit * limit) continue;
    applyDamage(
      state,
      enemy,
      projectile.damage,
      'explosion',
      true,
      events,
      undefined,
      undefined,
      true,
      'fireball',
    );
    if (!enemy.dead) applyBurn(enemy, projectile.burnDps, projectile.burnDuration, 'fireball');
  }
}

/* ------------------------------------------------------------------ */
/* Projectiles and nova rings                                          */
/* ------------------------------------------------------------------ */

function updatePlayerProjectiles(state: GameState, dt: number, events: SimEvent[]): void {
  for (const projectile of state.playerProjectiles) {
    if (projectile.life <= 0) continue;
    projectile.life -= dt;

    if (projectile.kind === 'bolt') {
      const target =
        state.enemies.find((e) => e.id === projectile.targetId && !e.dead) ?? null;
      // Never pick a new target mid-flight. A live target is tracked; if it
      // dies, the bolt keeps its last aim point and fades there. Ricochet and
      // pierce still pick a new foe when a bolt lands a hit.
      if (target) {
        projectile.tx = target.x;
        projectile.ty = target.y;
      }

      const dx = projectile.tx - projectile.x;
      const dy = projectile.ty - projectile.y;
      const dist = Math.hypot(dx, dy);
      const stepLen = projectile.speed * dt;

      if (target && dist <= stepLen + target.radius * 0.75) {
        const hitId = target.id;
        const boltSource: DamageSource = projectile.source ?? 'arcaneBolt';
        applyDamage(
          state,
          target,
          projectile.damage,
          'arcane',
          true,
          events,
          undefined,
          undefined,
          true,
          boltSource,
        );
        // Ricochet: one weaker bounce to another nearby foe.
        if (projectile.ricochet > 0) {
          const next = nearestAliveTo(state, projectile.x, projectile.y, hitId);
          if (next) {
            state.playerProjectiles.push({
              kind: 'bolt',
              id: state.nextId++,
              x: projectile.x,
              y: projectile.y,
              tx: next.x,
              ty: next.y,
              targetId: next.id,
              speed: projectile.speed,
              damage: projectile.damage * projectile.ricochet,
              life: 1.8,
              seed: Math.random() * 1000,
              ricochet: 0,
              pierce: 0,
              source: boltSource,
            });
          }
        }
        // Arcane Volley: the bolt passes through to one more foe behind.
        if (projectile.pierce > 0) {
          const ahead = nearestAliveTo(state, target.x, target.y, hitId);
          if (ahead) {
            projectile.pierce -= 1;
            projectile.x = target.x;
            projectile.y = target.y;
            projectile.targetId = ahead.id;
            projectile.tx = ahead.x;
            projectile.ty = ahead.y;
            projectile.life = Math.max(projectile.life, 1.4);
            continue;
          }
        }
        projectile.life = 0;
        continue;
      }
      if (!target && dist <= stepLen + 4) {
        projectile.life = 0;
        continue;
      }
      if (dist > 0.001) {
        const move = Math.min(stepLen, dist);
        projectile.x += (dx / dist) * move;
        projectile.y += (dy / dist) * move;
      }
      if (projectile.life <= 0) projectile.life = 0;
    } else {
      const target =
        state.enemies.find((e) => e.id === projectile.targetId && !e.dead) ?? null;
      if (target) {
        projectile.tx = target.x;
        projectile.ty = target.y;
      }

      const dx = projectile.tx - projectile.x;
      const dy = projectile.ty - projectile.y;
      const dist = Math.hypot(dx, dy);
      const stepLen = projectile.speed * dt;
      const impactPad = target ? Math.min(20, target.radius * 0.4) : 4;

      if (dist <= stepLen + impactPad || projectile.life <= 0) {
        const explodeX = dist <= stepLen + impactPad ? projectile.tx : projectile.x;
        const explodeY = dist <= stepLen + impactPad ? projectile.ty : projectile.y;
        projectile.life = 0;
        explodeFireball(state, explodeX, explodeY, projectile, events);
        continue;
      }
      if (dist > 0.001) {
        projectile.x += (dx / dist) * Math.min(stepLen, dist);
        projectile.y += (dy / dist) * Math.min(stepLen, dist);
      }
    }
  }
}

function updateEnemyProjectiles(state: GameState, dt: number, events: SimEvent[]): void {
  for (const projectile of state.enemyProjectiles) {
    if (projectile.life <= 0) continue;
    projectile.life -= dt;
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;

    if (projectile.y >= state.wallTop - 6) {
      projectile.life = 0;
      hitWall(state, projectile.x, projectile.damage, false, events, projectile.sourceType ?? null);
    } else if (
      projectile.x < -40 ||
      projectile.x > WORLD_WIDTH + 40 ||
      projectile.y > state.worldH + 30
    ) {
      projectile.life = 0;
    }
  }
}

function updateNovas(state: GameState, dt: number, events: SimEvent[]): void {
  const healFactor = wallHealingFactor(runRules(state), state.threat);
  for (const nova of state.novas) {
    if (nova.radius < 0) continue;
    nova.radius += nova.speed * dt;
    let bonusHeal = 0;

    for (const enemy of state.enemies) {
      if (enemy.dead || nova.hit.has(enemy.id)) continue;
      const dx = enemy.x - nova.x;
      const dy = enemy.y - nova.y;
      const reach = nova.radius + enemy.radius * 0.55;
      if (dx * dx + dy * dy > reach * reach) continue;

      nova.hit.add(enemy.id);
      if (nova.kind === 'dawn') {
        // Dawn Aegis pulse: holy damage, no slow.
        applyDamage(
          state,
          enemy,
          nova.damage,
          'holy',
          true,
          events,
          undefined,
          undefined,
          true,
          'dawnAegis',
        );
        events.push({ type: 'novaHit', x: enemy.x, y: enemy.y, kind: 'dawn' });
        if (nova.healOnHit > 0 && state.wallHp > 0) {
          const before = state.wallHp;
          state.wallHp = Math.min(state.wallMaxHp, state.wallHp + nova.healOnHit * healFactor);
          bonusHeal += state.wallHp - before;
        }
      } else {
        // Absolute Winter: already-slowed foes take extra damage and shatter.
        const wasSlowed = enemy.slowTime > 0;
        const shatter = wasSlowed && nova.shatterBonus > 0;
        applyDamage(
          state,
          enemy,
          nova.damage * (shatter ? 1 + nova.shatterBonus : 1),
          'frost',
          true,
          events,
          undefined,
          undefined,
          true,
          'frostNova',
        );
        if (!enemy.dead) applySlow(enemy, nova.slowAmount, nova.slowDuration);
        events.push({ type: 'novaHit', x: enemy.x, y: enemy.y, kind: 'frost', shatter });
      }
    }

    if (bonusHeal > 0.5) {
      events.push({
        type: 'healWall',
        x: state.towerX,
        y: state.wallTop - 18,
        amount: Math.round(bonusHeal),
      });
    }
    if (nova.radius >= nova.maxRadius) nova.radius = -1;
  }
}

/* ------------------------------------------------------------------ */
/* Runic Sigils and burning pools                                      */
/* ------------------------------------------------------------------ */

/** True when a foe stands inside the rune's trigger circle. */
function foeInSigil(sigil: Sigil, enemy: Enemy): boolean {
  const dx = enemy.x - sigil.x;
  const dy = enemy.y - sigil.y;
  const limit = sigil.radius + enemy.radius * 0.5;
  return dx * dx + dy * dy <= limit * limit;
}

/** One blast: damage and snare every foe inside the circle. */
function blastSigil(state: GameState, sigil: Sigil, events: SimEvent[]): void {
  events.push({ type: 'sigilBlast', x: sigil.x, y: sigil.y, radius: sigil.radius });
  const reach = sigil.radius + 12;
  for (const enemy of state.enemies) {
    if (enemy.dead) continue;
    const dx = enemy.x - sigil.x;
    const dy = enemy.y - sigil.y;
    const limit = reach + enemy.radius * 0.5;
    if (dx * dx + dy * dy > limit * limit) continue;
    applyDamage(
      state,
      enemy,
      sigil.damage,
      'arcane',
      true,
      events,
      undefined,
      undefined,
      true,
      'runicSigil',
    );
    if (!enemy.dead && (sigil.slowAmount ?? 0) > 0 && (sigil.slowDuration ?? 0) > 0) {
      applySlow(enemy, sigil.slowAmount, sigil.slowDuration);
    }
  }
}

/** Starts the wait for the next echo blast, or ends the rune when none are left. */
function armNextSigilEcho(sigil: Sigil): void {
  const echoes = Math.max(0, Math.floor(sigil.echoBlasts ?? 0));
  if (echoes > 0) {
    sigil.echoBlasts = echoes - 1;
    sigil.echoTimer = Math.max(0.2, sigil.echoDelay || 0.8);
    sigil.life = sigil.echoTimer;
  } else {
    sigil.life = 0;
  }
}

function detonateSigil(state: GameState, sigil: Sigil, events: SimEvent[]): void {
  if (sigil.triggered) return;
  sigil.triggered = true;
  blastSigil(state, sigil, events);
  // Resonance: the rune stays on the field and blasts again after a short beat.
  armNextSigilEcho(sigil);
}

function updateSigils(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.sigils.length === 0) return;
  for (const sigil of state.sigils) {
    if (sigil.triggered) {
      // Echo blast (Resonance): count down, then blast again.
      if (sigil.life <= 0) continue;
      sigil.echoTimer = (sigil.echoTimer ?? 0) - dt;
      sigil.life = Math.max(0, sigil.echoTimer);
      if (sigil.echoTimer <= 0) {
        blastSigil(state, sigil, events);
        armNextSigilEcho(sigil);
      }
      continue;
    }
    sigil.age += dt;
    sigil.life -= dt;
    if (sigil.life <= 0) {
      sigil.triggered = true;
      continue;
    }
    if (sigil.age < sigil.armTime) continue;
    let inRune = false;
    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      if (foeInSigil(sigil, enemy)) {
        inRune = true;
        break;
      }
    }
    if (inRune) detonateSigil(state, sigil, events);
  }
}

function updateFirePools(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.firePools.length === 0) return;
  for (const pool of state.firePools) {
    pool.time -= dt;
    pool.tick -= dt;
    let guard = 0;
    while (pool.tick <= 0 && guard++ < 3) {
      pool.tick += 0.4;
      for (const enemy of state.enemies) {
        if (enemy.dead) continue;
        const dx = enemy.x - pool.x;
        const dy = enemy.y - pool.y;
        const limit = pool.radius + enemy.radius * 0.45;
        if (dx * dx + dy * dy > limit * limit) continue;
        applyDamage(
          state,
          enemy,
          pool.dps * 0.4,
          'burn',
          false,
          events,
          undefined,
          undefined,
          false,
          'fireball',
        );
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Cleanup and end-of-step resolution                                  */
/* ------------------------------------------------------------------ */

function cleanup(state: GameState): void {
  state.enemies = state.enemies.filter((e) => !e.dead);
  state.playerProjectiles = state.playerProjectiles.filter((p) => p.life > 0);
  state.enemyProjectiles = state.enemyProjectiles.filter((p) => p.life > 0);
  state.novas = state.novas.filter((n) => n.radius >= 0 && n.radius < n.maxRadius);
  state.sigils = state.sigils.filter((s) => s.life > 0);
  state.sentries = state.sentries.filter((s) => s.time > 0);
  state.firePools = state.firePools.filter((p) => p.time > 0);

  if (state.priorityId !== null) {
    const stillHere = state.enemies.some((e) => e.id === state.priorityId);
    if (!stillHere) state.priorityId = null;
  }
}

function finishRun(
  state: GameState,
  outcome: 'victory' | 'defeat',
  events: SimEvent[],
): void {
  if (state.phase === 'victory' || state.phase === 'defeat') return;
  state.phase = outcome;
  state.draft = null;
  state.pendingDrafts = 0;

  // Endless Rift pays more for every wave cleared past the stage's waves.
  const endlessBonus = state.endless
    ? 1 + 0.2 * Math.max(0, state.wavesCleared - WAVES_PER_STAGE)
    : 1;
  const payout = shardPayout(
    state.kills,
    state.wavesCleared,
    outcome === 'victory',
    state.shardMultiplier * endlessBonus,
  );
  const result: RunResult = {
    outcome,
    endless: state.endless,
    stageIndex: state.stageIndex,
    threat: state.threat,
    waveReached: state.endless ? state.wave : clamp(state.wave, 1, WAVES_PER_STAGE),
    wavesCleared: state.wavesCleared,
    kills: state.kills,
    level: state.level,
    duration: state.time,
    baseShards: payout.base,
    shardsGained: payout.gained,
    flawless: !state.wallLost,
    oath: state.oath,
    wallReview: outcome === 'defeat' ? buildDefeatReview(state) : null,
  };
  state.result = result;
  events.push({ type: 'runEnd', outcome, result });
}

function resolveEndOfStep(state: GameState, events: SimEvent[]): void {
  if (state.wallHp <= 0) {
    finishRun(state, 'defeat', events);
    return;
  }

  if (state.pendingDrafts > 0 && state.phase === 'playing') {
    state.phase = 'levelup';
    state.draft = rollDraft(state);
    events.push({ type: 'levelUp', level: state.level });
    return;
  }

  if (state.waveState === 'clearing' && state.enemies.length === 0) {
    const cleared = state.wave;
    state.wavesCleared = cleared;
    events.push({ type: 'waveClear', wave: cleared });
    // Rejuvenation: clearing a wave patches the wall.
    if (state.mods.waveHealFrac > 0 && state.wallHp > 0) {
      const factor = wallHealingFactor(runRules(state), state.threat);
      state.wallHp = Math.min(
        state.wallMaxHp,
        state.wallHp + state.wallMaxHp * state.mods.waveHealFrac * factor,
      );
    }
    if (!state.endless && cleared >= WAVES_PER_STAGE) {
      finishRun(state, 'victory', events);
    } else {
      // Endless Rift milestones: every five cleared waves brings one change.
      if (state.endless) {
        const milestone = endlessMilestoneAt(cleared);
        if (milestone) {
          if (milestone.kind === 'rule' && milestone.rule) state.endlessRules.push(milestone.rule);
          if (milestone.kind === 'boon') state.pendingDrafts += 1;
          events.push({
            type: 'endlessMilestone',
            wave: milestone.wave,
            kind: milestone.kind,
            title: milestone.title,
            detail: milestone.detail,
            ...(milestone.rule ? { rule: milestone.rule } : {}),
          });
        }
      }
      state.wave = cleared + 1;
      state.waveState = 'intermission';
      state.intermission = 2.2;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Public API used by the app layer                                    */
/* ------------------------------------------------------------------ */

/** Advances the simulation by at most 0.05 seconds. */
export function stepGame(state: GameState, dt: number, events: SimEvent[]): void {
  if (state.phase !== 'playing') return;
  const step = Math.min(Math.max(dt, 0), 0.05);
  if (step <= 0) return;

  state.time += step;
  if (state.wallRegen > 0 && state.wallHp > 0) {
    state.wallHp = Math.min(state.wallMaxHp, state.wallHp + state.wallRegen * step);
  }

  // Wall curse (boss art): steady damage every half second for its duration.
  if (state.wallCurseTime > 0 && state.wallHp > 0) {
    state.wallCurseTime = Math.max(0, state.wallCurseTime - step);
    state.wallCurseTick -= step;
    let curseGuard = 0;
    while (state.wallCurseTick <= 0 && state.wallHp > 0 && curseGuard++ < 3) {
      state.wallCurseTick += 0.5;
      hitWall(state, state.towerX, state.wallCurseDps * 0.5, false, events, 'boss');
    }
    if (state.wallCurseTime <= 0) {
      state.wallCurseTime = 0;
      state.wallCurseDps = 0;
      state.wallCurseTick = 0;
    }
  }

  updateWaveFlow(state, step, events);
  updateEnemies(state, step, events);
  updateSpells(state, step, events);
  updateSentries(state, step, events);
  updatePlayerProjectiles(state, step, events);
  updateEnemyProjectiles(state, step, events);
  updateNovas(state, step, events);
  updateSigils(state, step, events);
  updateFirePools(state, step, events);
  cleanup(state);
  resolveEndOfStep(state, events);
}

/** Ends the current run as a defeat (used by "Abandon run"). */
export function forfeitRun(state: GameState): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.phase === 'victory' || state.phase === 'defeat') return events;
  finishRun(state, 'defeat', events);
  return events;
}

/** Applies the chosen card. Keeps the draft open if more level-ups are pending. */
export function pickDraft(state: GameState, index: number): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.phase !== 'levelup' || !state.draft) return events;
  const card: DraftCard | undefined = state.draft[index];
  if (!card) return events;

  applyDraftCard(state, card);
  state.pendingDrafts = Math.max(0, state.pendingDrafts - 1);
  events.push({ type: 'draftPick', card });
  for (const effect of card.effects) {
    if (effect.type === 'learnSpell') {
      events.push({ type: 'spellLearned', spellId: effect.spellId });
    }
  }

  if (state.pendingDrafts > 0) {
    state.draft = rollDraft(state);
  } else {
    state.draft = null;
    state.phase = 'playing';
  }
  return events;
}

/** Redraws the open draft if the player has a reroll left. */
export function rerollDraft(state: GameState): boolean {
  if (state.phase !== 'levelup' || !state.draft) return false;
  if (state.mods.rerolls <= 0) return false;
  state.mods.rerolls -= 1;
  state.draft = rollDraft(state);
  return true;
}

/**
 * Tap handling. Tapping an enemy marks it as the priority target; tapping a
 * marked enemy or empty ground clears the mark. Returns true when it changed.
 */
export function selectPriorityTarget(
  state: GameState,
  worldX: number,
  worldY: number,
): boolean {
  if (state.phase === 'victory' || state.phase === 'defeat') return false;
  let best: Enemy | null = null;
  let bestDist = Infinity;
  for (const enemy of state.enemies) {
    if (enemy.dead) continue;
    const dx = enemy.x - worldX;
    const dy = enemy.y - worldY;
    const reach = enemy.radius + 38;
    const d = dx * dx + dy * dy;
    if (d <= reach * reach && d < bestDist) {
      bestDist = d;
      best = enemy;
    }
  }
  if (!best) {
    if (state.priorityId === null) return false;
    state.priorityId = null;
    return true;
  }
  if (state.priorityId === best.id) {
    state.priorityId = null;
  } else {
    state.priorityId = best.id;
  }
  return true;
}

/** Returns the living boss for the top boss health bar, if one is present. */
export function getBoss(state: GameState): Enemy | null {
  for (const enemy of state.enemies) {
    if (enemy.isBoss && !enemy.dead) return enemy;
  }
  return null;
}

/** Exposed for HUD tooltips and tests. */
export function getSpellStats(id: SpellId, level: number, evolution?: SpellEvolutionId): SpellStats {
  return statsFor(id, level, evolution);
}
