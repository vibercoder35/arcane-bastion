/**
 * Unit checks for Arcane Bastion. Runs in Node through rolldown (npm test).
 * Each check uses assert; the first failure stops the script with a non-zero
 * exit code.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  BOSS_PHASE2_AT,
  BOSS_PHASE3_AT,
  createRun,
  getSpellStats,
  stepGame,
  pickDraft,
  rerollDraft,
  forfeitRun,
  updateWorldHeight,
  type RunOptions,
} from '../src/game/engine';
import {
  defaultDisplay,
  defaultSave,
  importSaveFromJson,
  exportSave,
  isEndlessUnlocked,
  maxSelectableThreat,
  sanitizeDisplay,
  threatRoman,
  UPGRADE_IDS,
} from '../src/game/save';
import {
  HISTORY_LIMIT,
  addHistoryEntry,
  historyEntryFromRun,
  sanitizeHistory,
  careerStats,
  historyEntryTitle,
  historyShareText,
  careerShareText,
  shareOrCopyText,
  sanitizeCardSnapshot,
} from '../src/game/history';
import {
  damageSourceLabel,
  emptyDamage,
  meterRows,
  recordDamage,
  sourceDamage,
  sourceShare,
  totalDamage,
} from '../src/game/damage-meter';
import { spellInfoFor } from '../src/game/spell-info';
import { parseCodexArtKey } from '../src/ui/codex-art';
import { affordableUpgrade, nextGoal } from '../src/game/goals';
import { STAGES } from '../src/game/data/stages';
import {
  MAX_SPELL_LEVEL,
  SPELLS,
  SPELL_IDS,
  isSpellEvolved,
  spellEvolutionName,
  spellStatsFor,
} from '../src/game/data/spells';
import { OATH_IDS, OATHS, rollOaths, isOathId } from '../src/game/data/oaths';
import { ENEMIES, ENEMY_IDS } from '../src/game/data/enemies';
import {
  STAGE_RULES,
  STAGE_RULE_IDS,
  THREAT_RULES,
  threatRulesFor,
  ruleStacks,
  activeRules,
  wallHealingFactor,
  FRENZY_THRESHOLD,
  FRENZY_BOOST_PER_STACK,
  WARDED_FRACTION_PER_STACK,
  BLINK_INTERVAL,
  BLINK_DISTANCE,
  DROWNED_HEAL_CUT_PER_STACK,
  LEECH_PER_STACK,
  MIN_WALL_HEAL_FACTOR,
} from '../src/game/data/rules';
import {
  WORKSHOP_UPGRADES,
  WORKSHOP_BY_ID,
  UPGRADE_COST_GROWTH,
  workshopCost,
  maxAffordableLevels,
  HEIRLOOM_CARD_IDS,
  UTILITY_CARDS,
} from '../src/game/data/workshop';
import { buildDefeatReview } from '../src/game/defeat-review';
import { applyDraftCard, buildDraftPool, draftEvolutionHint, rollDraft as rollDraftFor } from '../src/game/draft';
import {
  xpForLevel,
  effectiveCooldown,
  CRIT_BASE,
  CRIT_MULT_BASE,
  threatHpMult,
  threatDmgMult,
  threatShardMult,
  shardPayout,
  TOTAL_CDR_CAP,
  GREED_PER_LEVEL,
  THREAT_HP_PER_STEP,
  THREAT_DMG_PER_STEP,
  THREAT_SHARD_PER_STEP,
  WALL_BASE_HP,
} from '../src/game/formulas';
import {
  ASCENSION_BASE_COST,
  ASCENSION_MAX,
  ASCENSION_PERK_BY_ID,
  ASCENSION_PERK_EVERY,
  ASCENSION_PERKS,
  ascensionCost,
  ascensionPerkOffers,
  ascensionPerkSlots,
  isAscensionPerkId,
  pendingAscensionPerks,
  sanitizeAscensionPerks,
  ascensionDamageBonus,
  ascensionShardBonus,
  ascensionUnlocked,
  ascensionValueText,
  ascensionWallBonus,
  workshopComplete,
} from '../src/game/ascension';
import {
  BASTION_STYLES,
  BASTION_STYLE_IDS,
  DEFAULT_BASTION_STYLE,
  bastionStyleDef,
  isBastionStyleId,
  styledTheme,
} from '../src/game/data/bastion-styles';
import { MUSIC_BAR_SECONDS, MUSIC_VOLUME, musicBarPlan } from '../src/game/audio';
import {
  ENDLESS_BEST_LIMIT,
  ENDLESS_MILESTONE_EVERY,
  addEndlessBest,
  endlessBossArts,
  endlessMilestoneAt,
  runRules,
} from '../src/game/endless';
import {
  ALL_BOSS_KEYS,
  CODEX_RULE_IDS,
  CODEX_SPELL_IDS,
  FOE_IDS,
  bossKey,
  codexCounts,
  emptyCodex,
  recordBoss,
  recordFoe,
  recordRule,
  recordSpell,
  sanitizeCodex,
} from '../src/game/codex';
import {
  RUN_KEY,
  serializeRun,
  deserializeRun,
  saveRunToStorage,
  loadRunFromStorage,
  clearRunFromStorage,
  type StorageLike,
} from '../src/game/run-save';
import type {
  AscensionPerkId,
  DraftCard,
  EndlessBestEntry,
  Enemy,
  EnemyType,
  GameState,
  OathId,
  PickedCard,
  RunCardSnapshot,
  RunHistoryEntry,
  RunResult,
  SaveData,
  SimEvent,
  SpellId,
  StageConfig,
  StageRecord,
  StageRuleId,
} from '../src/game/types';
import { THREAT_STEPS, WAVES_PER_STAGE } from '../src/game/types';
import { MAX_EQUIPPED_SPELLS } from '../src/game/data/spells';

/* ------------------------------------------------------------------ */
/* Tiny test helpers                                                   */
/* ------------------------------------------------------------------ */

let passed = 0;
const failures: string[] = [];
const asyncChecks: Array<{ name: string; fn: () => Promise<void> }> = [];

function test(name: string, fn: () => void): void {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push(name);
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}

/** Queues a check that needs await (runs after all sync checks, before the report). */
function testAsync(name: string, fn: () => Promise<void>): void {
  asyncChecks.push({ name, fn });
}

function section(title: string): void {
  console.log(`\n— ${title}`);
}

/** Runs a callback with Math.random replaced by a fixed sequence. */
function withRandom<T>(values: number[], fn: () => T): T {
  const original = Math.random;
  let index = 0;
  Math.random = () => {
    const value = values[Math.min(index, values.length - 1)] ?? 0.5;
    index += 1;
    return value;
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

function makeSave(patch: (save: SaveData) => void = () => {}): SaveData {
  const save = defaultSave();
  patch(save);
  return save;
}

function makeRun(options: RunOptions = {}, patch?: (save: SaveData) => void): GameState {
  return createRun(makeSave(patch), 0, 1280, options);
}

/* ------------------------------------------------------------------ */
/* Shared combat fixtures                                              */
/* ------------------------------------------------------------------ */

// One real wave-1 enemy is spawned and cloned as the base for synthetic foes.
const templateState = createRun(defaultSave(), 0, 1280, {});
{
  const events: SimEvent[] = [];
  for (let i = 0; i < 600 && templateState.enemies.length === 0; i++) {
    stepGame(templateState, 0.05, events);
  }
}
const templateEnemy = templateState.enemies[0];
assert.ok(templateEnemy, 'wave 1 should spawn an enemy');

/** A run pinned to a quiet arena: no wave flow, no spawns, fixed crits off. */
function combatState(spell: SpellId, level: number, oath: OathId | null = null): GameState {
  const state = createRun(defaultSave(), 0, 1280, { oath });
  state.enemies = [];
  state.spawnQueue = [];
  state.waveState = 'spawning';
  state.waveElapsed = 0;
  state.intermission = 0;
  state.critChance = 0;
  state.spells = [{ id: spell, level, cooldown: 0, cooldownMax: 1 }];
  return state;
}

/** Adds a motionless enemy with a large health pool so it survives the test. */
function addEnemy(state: GameState, x: number, y: number, hp = 500): Enemy {
  const enemy = structuredClone(templateEnemy);
  enemy.id = state.nextId++;
  enemy.x = x;
  enemy.y = y;
  enemy.hp = hp;
  enemy.maxHp = hp;
  enemy.speed = 0;
  enemy.attackTimer = 999;
  enemy.dead = false;
  enemy.slowTime = 0;
  enemy.slowFactor = 0;
  enemy.burnTime = 0;
  enemy.burnDps = 0;
  enemy.ward = 0;
  state.enemies.push(enemy);
  return enemy;
}

function stepCollect(state: GameState, steps: number, dt = 0.05): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < steps; i++) {
    const events: SimEvent[] = [];
    stepGame(state, dt, events);
    for (const event of events) all.push(event);
  }
  return all;
}

function utilityCard(id: string): DraftCard {
  const card = UTILITY_CARDS.find((item) => item.id === id);
  assert.ok(card, `missing utility card ${id}`);
  return card;
}

/**
 * Adds a synthetic enemy of any type for controlled tests. The foe starts
 * still (speed 0) unless the test changes its speed.
 */
function makeEnemy(state: GameState, type: EnemyType, x: number, y: number, hp = 500): Enemy {
  const cfg = ENEMIES[type];
  const enemy = structuredClone(templateEnemy);
  enemy.id = state.nextId++;
  enemy.type = type;
  enemy.name = cfg.name;
  enemy.x = x;
  enemy.y = y;
  enemy.radius = cfg.radius;
  enemy.hp = hp;
  enemy.maxHp = hp;
  enemy.speed = 0;
  enemy.damage = cfg.damage;
  enemy.attackInterval = cfg.attackInterval;
  enemy.attackTimer = cfg.attackInterval;
  enemy.xp = cfg.xp;
  enemy.shardValue = cfg.shardValue;
  enemy.ranged = cfg.ranged === true;
  enemy.stopFraction = cfg.stopFraction ?? 0.45;
  enemy.projectileSpeed = cfg.projectileSpeed ?? 250;
  enemy.isBoss = cfg.isBoss === true;
  enemy.bossTier = null;
  enemy.inPosition = false;
  enemy.hitFlash = 0;
  enemy.slowTime = 0;
  enemy.slowFactor = 0;
  enemy.burnTime = 0;
  enemy.burnDps = 0;
  enemy.burnTick = 0;
  enemy.age = 0;
  enemy.dead = false;
  enemy.damageReduction = cfg.damageReduction ?? null;
  enemy.suicide = cfg.suicide === true;
  enemy.support = cfg.support === true;
  enemy.blinkEvery = cfg.blinkEvery ?? 0;
  enemy.blinkDistance = cfg.blinkDistance ?? 0;
  enemy.blinkTimer = cfg.blinkEvery ?? 0;
  enemy.ward = 0;
  enemy.wardMax = 0;
  enemy.wardTime = 0;
  enemy.abilities = null;
  enemy.abilityTimers = [];
  enemy.casting = null;
  enemy.enraged = false;
  state.enemies.push(enemy);
  return enemy;
}

/** A run on a chosen stage with no wave flow and no spells, for rule tests. */
function ruleState(stageIndex: number, threat = 0): GameState {
  const state = createRun(defaultSave(), stageIndex, 1280, { threat });
  state.enemies = [];
  state.spawnQueue = [];
  state.waveState = 'spawning';
  state.waveElapsed = 0;
  state.intermission = 0;
  state.critChance = 0;
  state.spells = [];
  return state;
}

/** First later stage that carries a given rule. */
function findStage(rule: StageRuleId): number {
  const index = STAGES.findIndex((stage, i) => i >= 5 && stage.rules.includes(rule));
  assert.ok(index >= 0, `no later stage has rule ${rule}`);
  return index;
}

/** Truthy when `value` is a finite number close to `target`. */
function near(value: number, target: number, tolerance = 0.01): boolean {
  return Number.isFinite(value) && Math.abs(value - target) <= tolerance;
}

/* ------------------------------------------------------------------ */
/* 1. Save data, migration, and Threat helpers                         */
/* ------------------------------------------------------------------ */

section('Save data and Threat helpers');

test('default save has 10 upgrades, records, and vibration on', () => {
  const save = defaultSave();
  assert.equal(UPGRADE_IDS.length, 10);
  assert.equal(Object.keys(save.upgrades).length, 10);
  for (const id of UPGRADE_IDS) {
    assert.equal(save.upgrades[id], 0, `upgrade ${id} should start at 0`);
    assert.ok(WORKSHOP_BY_ID[id], `workshop def ${id} should exist`);
  }
  assert.equal(save.records.length, STAGES.length);
  assert.deepEqual(save.records[0], { threatCleared: -1, flawless: false, bestTime: null });
  assert.equal(save.selectedThreat, 0);
  assert.equal(save.vibration, true);
  assert.equal(save.muted, false);
  assert.equal(save.ascension, 0);
  assert.deepEqual(save.endlessBests, []);
  assert.deepEqual(save.codex, emptyCodex());
});

test('old save JSON is migrated without losing progress', () => {
  const oldSave = {
    version: 1,
    shards: 50,
    unlockedStage: 1,
    selectedStage: 1,
    upgrades: { masonry: 2, mastery: 1, quickening: 0, greed: 0, attunement: 0, foresight: 0, thorns: 0 },
    bestWave: [10, 3, 0, 0, 0],
    totalRuns: 5,
    victories: 1,
    lifetimeShards: 400,
    muted: true,
  };
  const save = importSaveFromJson(JSON.stringify(oldSave));
  assert.equal(save.shards, 50);
  assert.equal(save.unlockedStage, 1);
  assert.equal(save.upgrades.masonry, 2);
  assert.equal(save.upgrades.focus, 0);
  assert.equal(save.upgrades.heirloom, 0);
  assert.equal(save.upgrades.veteran, 0);
  assert.equal(save.records.length, STAGES.length);
  // A stage already cleared before Threat levels exists counts as Threat 0 cleared.
  assert.deepEqual(save.records[0], { threatCleared: 0, flawless: false, bestTime: null });
  assert.deepEqual(save.records[1], { threatCleared: -1, flawless: false, bestTime: null });
  // Old clears were 10/10; they stay cleared with 20 waves. Partial progress stays.
  assert.equal(save.version, 2);
  assert.equal(save.bestWave[0], WAVES_PER_STAGE);
  assert.equal(save.bestWave[1], 3);
  assert.equal(save.selectedThreat, 0);
  assert.equal(save.muted, true);
  assert.equal(save.vibration, true);
});

test('import rejects bad input with readable errors', () => {
  assert.throws(() => importSaveFromJson('not json'), /not valid JSON/);
  assert.throws(() => importSaveFromJson('[]'), /JSON object/);
  assert.throws(
    () => importSaveFromJson(JSON.stringify({ version: 3, shards: 0, upgrades: {} })),
    /Unsupported save version/,
  );
  assert.throws(
    () => importSaveFromJson(JSON.stringify({ version: 1, shards: 'lots', upgrades: {} })),
    /shard balance/,
  );
  assert.throws(
    () => importSaveFromJson(JSON.stringify({ version: 1, shards: 5, upgrades: { masonry: -1 } })),
    /invalid "masonry"/,
  );
  assert.throws(
    () => importSaveFromJson(JSON.stringify({ version: 1, shards: 5, upgrades: {}, unlockedStage: 'x' })),
    /unlocked stage/,
  );
});

test('import clamps out-of-range values and sanitizes records', () => {
  const save = importSaveFromJson(
    JSON.stringify({
      version: 1,
      shards: 123.9,
      unlockedStage: 99,
      selectedStage: 99,
      selectedThreat: 5,
      upgrades: { masonry: 999, focus: 7, heirloom: 2, veteran: 0 },
      bestWave: [10, 0, 0, 0, 0],
      records: [{ threatCleared: 99, flawless: 'yes', bestTime: -3 }],
      totalRuns: -2,
    }),
  );
  assert.equal(save.shards, 123);
  assert.equal(save.unlockedStage, STAGES.length - 1);
  assert.equal(save.selectedStage, STAGES.length - 1);
  assert.equal(save.upgrades.masonry, WORKSHOP_BY_ID.masonry.maxLevel);
  assert.equal(save.upgrades.mastery, 0);
  assert.equal(save.upgrades.focus, 1);
  assert.equal(save.upgrades.heirloom, 1);
  assert.equal(save.records[0].threatCleared, THREAT_STEPS);
  assert.equal(save.records[0].flawless, false);
  assert.equal(save.records[0].bestTime, null);
  assert.equal(save.records[1].threatCleared, -1);
  assert.equal(save.totalRuns, 0);
  // Stage 5 has no records, so Threat is forced back to standard.
  assert.equal(save.selectedThreat, 0);
});

test('selected Threat is clamped to the unlocked maximum', () => {
  const raw = {
    version: 1,
    shards: 0,
    unlockedStage: 0,
    selectedStage: 0,
    selectedThreat: 5,
    upgrades: {},
    bestWave: [10, 0, 0, 0, 0],
    records: [{ threatCleared: 2, flawless: true, bestTime: 95.5 }],
  };
  const save = importSaveFromJson(JSON.stringify(raw));
  assert.equal(save.records[0].threatCleared, 2);
  assert.equal(save.records[0].flawless, true);
  assert.equal(save.records[0].bestTime, 95.5);
  assert.equal(save.selectedThreat, 3);
});

test('maxSelectableThreat unlocks one step per cleared Threat', () => {
  const save = defaultSave();
  assert.equal(maxSelectableThreat(save, 0), 0);
  save.bestWave[0] = WAVES_PER_STAGE - 1;
  assert.equal(maxSelectableThreat(save, 0), 0);
  save.bestWave[0] = WAVES_PER_STAGE;
  assert.equal(maxSelectableThreat(save, 0), 1);
  save.records[0].threatCleared = 0;
  assert.equal(maxSelectableThreat(save, 0), 1);
  save.records[0].threatCleared = 1;
  assert.equal(maxSelectableThreat(save, 0), 2);
  save.records[0].threatCleared = 4;
  assert.equal(maxSelectableThreat(save, 0), 5);
  save.records[0].threatCleared = 5;
  assert.equal(maxSelectableThreat(save, 0), 5);
  assert.equal(maxSelectableThreat(save, 1), 0);
});

test('threatRoman maps 0 to 0 and 1–5 to I–V with clamping', () => {
  assert.equal(threatRoman(0), '0');
  assert.equal(threatRoman(1), 'I');
  assert.equal(threatRoman(2), 'II');
  assert.equal(threatRoman(3), 'III');
  assert.equal(threatRoman(4), 'IV');
  assert.equal(threatRoman(5), 'V');
  assert.equal(threatRoman(-3), '0');
  assert.equal(threatRoman(99), 'V');
});

test('export/import round-trips a full save', () => {
  const save = defaultSave();
  save.shards = 777;
  save.upgrades.focus = 1;
  save.records[0] = { threatCleared: 3, flawless: true, bestTime: 154.25 };
  const back = importSaveFromJson(exportSave(save));
  assert.deepEqual(back, save);
});

/* ------------------------------------------------------------------ */
/* 2. Workshop: costs, requirements, and rule-changing upgrades        */
/* ------------------------------------------------------------------ */

section('Workshop economy');

test('Workshop cost growth is 1.12 with linear step costs', () => {
  assert.equal(UPGRADE_COST_GROWTH, 1.12);
  assert.equal(workshopCost(30, 0), 30);
  assert.equal(workshopCost(30, 1), 34);
  assert.equal(workshopCost(30, 5), Math.round(30 * Math.pow(1.12, 5)));
  assert.equal(workshopCost(150, 0), 150);
  // Every step stays within a readable 12% band around the base cost.
  for (let level = 0; level < 25; level++) {
    const now = workshopCost(40, level);
    const next = workshopCost(40, level + 1);
    assert.ok(next > now, 'cost must rise with level');
    assert.ok(next / now <= 1.13, 'cost growth must not exceed 13%');
    assert.ok(next / now >= 1.11, 'cost growth must stay near 12%');
  }
});

test('all 10 Workshop upgrades are defined and requirements are valid', () => {
  assert.equal(WORKSHOP_UPGRADES.length, UPGRADE_IDS.length);
  const ids = WORKSHOP_UPGRADES.map((def) => def.id);
  for (const id of UPGRADE_IDS) {
    assert.ok(ids.includes(id), `upgrade ${id} should be listed`);
  }
  assert.equal(WORKSHOP_BY_ID.focus.requires, 'attunement');
  for (const def of WORKSHOP_UPGRADES) {
    if (def.requires) {
      assert.ok(WORKSHOP_BY_ID[def.requires], `requirement ${def.requires} must exist`);
      assert.ok(def.maxLevel >= 1);
    }
    for (let level = 0; level <= def.maxLevel; level++) {
      const cost = workshopCost(def.baseCost, level);
      assert.ok(Number.isFinite(cost) && cost > 0);
      assert.ok(typeof def.valueText(level) === 'string' && def.valueText(level).length > 0);
    }
  }
  assert.equal(WORKSHOP_BY_ID.attunement.maxLevel, 1);
  assert.equal(WORKSHOP_BY_ID.focus.maxLevel, 1);
  assert.equal(WORKSHOP_BY_ID.heirloom.maxLevel, 1);
  assert.equal(WORKSHOP_BY_ID.veteran.maxLevel, 1);
});

test('Heirloom card ids exist and are starter boons', () => {
  assert.equal(HEIRLOOM_CARD_IDS.length, 3);
  for (const id of HEIRLOOM_CARD_IDS) {
    assert.ok(UTILITY_CARDS.some((card) => card.id === id), `missing card ${id}`);
  }
  assert.deepEqual(HEIRLOOM_CARD_IDS, ['boon-foundations', 'boon-focused-casting', 'boon-second-thoughts']);
});

/* ------------------------------------------------------------------ */
/* 3. Threat scaling in combat                                         */
/* ------------------------------------------------------------------ */

section('Threat scaling');

test('threat multiplier formulas', () => {
  // Step sizes come from the live formulas so tuning does not break the check.
  assert.ok(THREAT_HP_PER_STEP > 0 && THREAT_DMG_PER_STEP > 0 && THREAT_SHARD_PER_STEP > 0);
  assert.ok(Math.abs(threatHpMult(3) - (1 + THREAT_HP_PER_STEP * 3)) < 1e-9);
  assert.ok(Math.abs(threatDmgMult(3) - (1 + THREAT_DMG_PER_STEP * 3)) < 1e-9);
  assert.ok(Math.abs(threatShardMult(3) - (1 + THREAT_SHARD_PER_STEP * 3)) < 1e-9);
  assert.equal(threatHpMult(0), 1);
  assert.equal(threatDmgMult(0), 1);
  assert.equal(threatShardMult(0), 1);
  assert.ok(Math.abs(threatHpMult(5) - (1 + THREAT_HP_PER_STEP * 5)) < 1e-9);
  assert.ok(Math.abs(threatDmgMult(5) - (1 + THREAT_DMG_PER_STEP * 5)) < 1e-9);
  assert.ok(Math.abs(threatShardMult(5) - (1 + THREAT_SHARD_PER_STEP * 5)) < 1e-9);
  assert.ok(threatHpMult(5) >= threatHpMult(3));
  assert.ok(threatDmgMult(5) >= threatDmgMult(3));
  assert.ok(threatShardMult(5) >= threatShardMult(3));
});

function firstEnemyFor(threat: number, stageIndex = 0): Enemy {
  const state = createRun(defaultSave(), stageIndex, 1280, { threat });
  const events: SimEvent[] = [];
  for (let i = 0; i < 600 && state.enemies.length === 0; i++) {
    stepGame(state, 0.05, events);
  }
  assert.ok(state.enemies.length > 0, 'wave 1 should spawn an enemy');
  return state.enemies[0];
}

test('createRun stores Threat and raises the shard multiplier', () => {
  const base = makeRun();
  assert.equal(base.threat, 0);
  assert.equal(base.shardMultiplier, 1);
  const run = createRun(makeSave((s) => (s.upgrades.greed = 2)), 0, 1280, { threat: 3 });
  assert.equal(run.threat, 3);
  // Greed and Threat both raise the multiplier (numbers come from the live formulas).
  const expected = (1 + GREED_PER_LEVEL * 2) * threatShardMult(3);
  assert.ok(Math.abs(run.shardMultiplier - expected) < 1e-9, `shardMultiplier ${run.shardMultiplier}`);
  assert.ok(run.shardMultiplier > 1);
  assert.equal(createRun(defaultSave(), 0, 1280, { threat: 99 }).threat, THREAT_STEPS);
});

test('Threat raises enemy HP and damage at spawn', () => {
  const plain = firstEnemyFor(0);
  assert.equal(plain.maxHp, 30);
  assert.equal(plain.damage, 6);
  const threat4 = firstEnemyFor(4);
  // Enemy HP uses the rounded live Threat multiplier; damage stays fractional.
  assert.equal(threat4.maxHp, Math.round(30 * threatHpMult(4)));
  assert.ok(Math.abs(threat4.damage - 6 * threatDmgMult(4)) < 1e-9);
  assert.ok(threat4.maxHp > plain.maxHp && threat4.damage > plain.damage);
  assert.equal(threat4.type, plain.type);
});

/* ------------------------------------------------------------------ */
/* 4. Oaths and run-start Workshop upgrades                            */
/* ------------------------------------------------------------------ */

section('Oaths and run-start upgrades');

test('Oaths are well formed and roll without duplicates', () => {
  assert.equal(OATH_IDS.length, 6);
  for (const id of OATH_IDS) {
    const oath = OATHS[id];
    assert.equal(oath.id, id);
    assert.ok(SPELL_IDS.includes(oath.spellId), `oath spell ${oath.spellId} must exist`);
    assert.ok(oath.favoredTags.length > 0);
    assert.ok(oath.color.startsWith('#'));
    assert.ok(oath.passive.length > 0);
    assert.ok(isOathId(id));
  }
  assert.equal(isOathId('nope'), false);
  assert.equal(isOathId(null), false);
  for (let i = 0; i < 30; i++) {
    const offered = rollOaths(3);
    assert.equal(offered.length, 3);
    assert.equal(new Set(offered).size, 3);
    for (const id of offered) assert.ok(OATH_IDS.includes(id));
  }
  const all = rollOaths(10);
  assert.equal(all.length, 6);
  assert.equal(new Set(all).size, 6);
});

test('every favored Oath tag matches a real card tag', () => {
  const tags = new Set(UTILITY_CARDS.map((card) => card.tag));
  for (const id of OATH_IDS) {
    for (const tag of OATHS[id].favoredTags) {
      assert.ok(tags.has(tag), `Oath ${id} favors unknown tag "${tag}"`);
    }
  }
});

test('Oath of Embers grants Fireball and +25% burn', () => {
  const state = makeRun({ oath: 'embers' });
  assert.equal(state.oath, 'embers');
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'fireball']);
  assert.equal(state.mods.burnMult, 1.25);
  assert.equal(state.mods.slowDurationMult, 1);
  assert.equal(state.mods.chainBonusJumps, 0);
});

test('Oath of Rime grants Frost Nova and +25% slow duration', () => {
  const state = makeRun({ oath: 'rime' });
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'frostNova']);
  assert.equal(state.mods.slowDurationMult, 1.25);
  assert.equal(state.mods.burnMult, 1);
});

test('Oath of Storms grants Chain Lightning and +1 jump', () => {
  const state = makeRun({ oath: 'storms' });
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'chainLightning']);
  assert.equal(state.mods.chainBonusJumps, 1);
});

test('Oath of Dawn grants Dawn Aegis and +25 max Wall HP', () => {
  const state = makeRun({ oath: 'dawn' });
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'dawnAegis']);
  assert.equal(state.wallMaxHp, 125);
  assert.equal(state.wallHp, 125);
  const withMasonry = createRun(makeSave((s) => (s.upgrades.masonry = 2)), 0, 1280, { oath: 'dawn' });
  assert.equal(withMasonry.wallMaxHp, 165);
  assert.equal(withMasonry.wallHp, 165);
});

test('Focused Attunement lets the player pick the second spell', () => {
  const save = makeSave((s) => {
    s.upgrades.attunement = 1;
    s.upgrades.focus = 1;
  });
  const state = createRun(save, 0, 1280, { secondSpell: 'runicSigil' });
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'runicSigil']);
  // A run can start with three spells when an Oath also grants one.
  const withOath = createRun(save, 0, 1280, { secondSpell: 'dawnAegis', oath: 'ember' as unknown as OathId });
  assert.equal(withOath.spells.length, 2, 'an unknown Oath must be ignored');
});

test('Second Attunement without Focus draws a random second spell', () => {
  const save = makeSave((s) => (s.upgrades.attunement = 1));
  // Math.random 0.5 with 7 non-starter candidates picks index 3 (dawnAegis), not the requested runicSigil.
  const state = withRandom([0.5], () =>
    createRun(save, 0, 1280, { secondSpell: 'runicSigil' }),
  );
  assert.equal(state.spells.length, 2);
  assert.equal(state.spells[1].id, 'dawnAegis');
  // Focus without Attunement does nothing.
  const noAttune = createRun(makeSave((s) => (s.upgrades.focus = 1)), 0, 1280, {
    secondSpell: 'runicSigil',
  });
  assert.deepEqual(noAttune.spells.map((s) => s.id), ['arcaneBolt']);
  // An invalid pick falls back to the random draw.
  const fallback = withRandom([0], () =>
    createRun(
      makeSave((s) => {
        s.upgrades.attunement = 1;
        s.upgrades.focus = 1;
      }),
      0,
      1280,
      { secondSpell: 'arcaneBolt' },
    ),
  );
  assert.equal(fallback.spells[1].id, 'fireball');
});

test('Oath + Attunement + Focus can start with three spells', () => {
  const save = makeSave((s) => {
    s.upgrades.attunement = 1;
    s.upgrades.focus = 1;
  });
  const state = withRandom([0], () => createRun(save, 0, 1280, { secondSpell: 'dawnAegis', oath: 'rime' }));
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'dawnAegis', 'frostNova']);
  assert.ok(state.spells.length <= MAX_EQUIPPED_SPELLS);
});

test('Ancestral Heirloom grants one of three starter boons', () => {
  const save = makeSave((s) => (s.upgrades.heirloom = 1));
  // Index 0: Deepen the Foundations.
  const foundations = withRandom([0], () => createRun(save, 0, 1280));
  assert.equal(foundations.wallMaxHp, 125);
  assert.equal(foundations.wallHp, 125);
  assert.ok(foundations.pickedCards.some((p) => p.id === 'boon-foundations'));
  // Index 1: Focused Casting.
  const focused = withRandom([0.5], () => createRun(save, 0, 1280));
  assert.ok(Math.abs(focused.damageMult - 1.12) < 1e-9);
  assert.ok(focused.pickedCards.some((p) => p.id === 'boon-focused-casting'));
  // Index 2: Second Thoughts.
  const reroll = withRandom([0.99], () => createRun(save, 0, 1280));
  assert.equal(reroll.mods.rerolls, 1);
  assert.ok(reroll.pickedCards.some((p) => p.id === 'boon-second-thoughts'));
  // Every heirloom run records the boon in the build panel list.
  assert.equal(foundations.pickedCards.length, 1);
  assert.equal(foundations.pickedCards[0].id, 'boon-foundations');
  assert.equal(foundations.pickedCards[0].count, 1);
  // Without the upgrade there is no starter boon.
  const plain = withRandom([0], () => createRun(defaultSave(), 0, 1280));
  assert.equal(plain.takenCards.length, 0);
  assert.equal(plain.pickedCards.length, 0);
});

test("Veteran's Start opens at level 2 with a draft waiting", () => {
  const state = createRun(makeSave((s) => (s.upgrades.veteran = 1)), 0, 1280);
  assert.equal(state.level, 2);
  assert.equal(state.xp, 0);
  assert.equal(state.xpToNext, xpForLevel(2));
  assert.equal(state.pendingDrafts, 1);
  assert.equal(state.phase, 'playing');
  const events: SimEvent[] = [];
  stepGame(state, 0.05, events);
  assert.equal(state.phase, 'levelup');
  assert.ok(Array.isArray(state.draft) && state.draft.length === 3);
  assert.ok(events.some((e) => e.type === 'levelUp' && e.level === 2));
  // A plain run starts at level 1 with no draft pending.
  const plain = createRun(defaultSave(), 0, 1280);
  assert.equal(plain.level, 1);
  assert.equal(plain.pendingDrafts, 0);
  stepGame(plain, 0.05, []);
  assert.equal(plain.phase, 'playing');
});

/* ------------------------------------------------------------------ */
/* 5. Spells, evolutions, and drafts                                   */
/* ------------------------------------------------------------------ */

section('Spells, evolutions, and drafts');

test('all eight spells have five levels and a true level-5 evolution', () => {
  assert.equal(SPELL_IDS.length, 8);
  for (const id of SPELL_IDS) {
    const spell = SPELLS[id];
    assert.equal(spell.id, id);
    assert.equal(spell.levels.length, 5, `${id} should have 5 levels`);
    assert.equal(spell.upgradeNames.length, 4, `${id} should have 4 upgrades`);
    assert.equal(spell.upgradeDescriptions.length, 4);
    for (const text of [...spell.upgradeNames, ...spell.upgradeDescriptions]) {
      assert.ok(text.length > 0);
    }
  }
  assert.equal(SPELLS.arcaneBolt.levels[4].pierce, 1);
  assert.equal(SPELLS.fireball.levels[4].poolDps, 16);
  assert.equal(SPELLS.fireball.levels[4].poolDuration, 3);
  assert.equal(SPELLS.fireball.levels[4].poolRadius, 96);
  assert.equal(SPELLS.frostNova.levels[4].shatterBonus, 0.75);
  assert.equal(SPELLS.chainLightning.levels[4].escalate, 0.3);
  assert.equal(SPELLS.dawnAegis.levels[4].healPerHit, 2);
  assert.equal(SPELLS.runicSigil.levels[4].echoBlasts, 1);
  assert.equal(SPELLS.runicSigil.levels[4].echoDelay, 0.8);
  assert.equal(SPELLS.runicSigil.levels[4].slowAmount, 0.36);
  assert.equal(SPELLS.voidLance.levels[4].slowAmount, 0.4);
  assert.equal(SPELLS.voidLance.levels[4].slowDuration, 2.5);
  assert.equal(SPELLS.runicSentry.levels[4].projectiles, 2);
  // Levels 1–4 do not carry the evolution effect.
  assert.equal(SPELLS.arcaneBolt.levels[3].pierce, undefined);
  assert.equal(SPELLS.fireball.levels[3].poolDps, undefined);
  assert.equal(SPELLS.frostNova.levels[3].shatterBonus, undefined);
  assert.equal(SPELLS.chainLightning.levels[3].escalate, undefined);
  assert.equal(SPELLS.dawnAegis.levels[3].healPerHit, undefined);
  assert.equal(SPELLS.runicSigil.levels[3].echoBlasts, undefined);
  assert.equal(SPELLS.runicSigil.altEvolution.stats.echoBlasts, undefined);
  assert.equal(SPELLS.voidLance.levels[3].slowAmount, undefined);
  assert.equal(SPELLS.voidLance.levels[3].slowDuration, undefined);
  for (let i = 0; i < 4; i++) {
    assert.equal(SPELLS.runicSentry.levels[i].projectiles, 1, `runicSentry L${i + 1} fires one bolt`);
  }
});

function maxedState(boltLevel: number): GameState {
  const state = makeRun();
  state.phase = 'levelup';
  state.pendingDrafts = 1;
  state.spells = [
    { id: 'arcaneBolt', level: boltLevel, cooldown: 0, cooldownMax: 1 },
    { id: 'fireball', level: 5, cooldown: 0, cooldownMax: 1 },
    { id: 'frostNova', level: 5, cooldown: 0, cooldownMax: 1 },
    { id: 'chainLightning', level: 5, cooldown: 0, cooldownMax: 1 },
  ];
  return state;
}

test('level-5 drafts offer Evolution cards and cap at level 5', () => {
  const state = maxedState(4);
  let evolution: DraftCard | null = null;
  for (let i = 0; i < 300 && !evolution; i++) {
    const draft = rollDraftFor(state);
    const found = draft.find((card) => card.id === 'upgrade-arcaneBolt-5');
    if (found) evolution = found;
  }
  assert.ok(evolution, 'evolution card should appear in drafts');
  assert.equal(evolution.kind, 'evolution');
  assert.equal(evolution.evolution, true);
  assert.equal(evolution.tag, 'Evolution');
  assert.equal(evolution.rarity, 'epic');
  assert.equal(evolution.title, 'Arcane Volley');
  assert.equal(evolution.levelText, 'Arcane Bolt · Lv 4 → 5');

  applyDraftCard(state, evolution);
  const bolt = state.spells.find((s) => s.id === 'arcaneBolt');
  assert.equal(bolt?.level, 5);
  const picked = state.pickedCards.find((p) => p.id === 'upgrade-arcaneBolt-5');
  assert.ok(picked);
  assert.equal(picked.evolution, true);
  assert.equal(picked.count, 1);

  // At level 5 the same upgrade is no longer offered.
  for (let i = 0; i < 60; i++) {
    const draft = rollDraftFor(state);
    assert.equal(draft.some((card) => card.id === 'upgrade-arcaneBolt-5'), false);
  }
});

test('every spell produces an evolution card at level 4, and never duplicates in a draft', () => {
  for (const id of SPELL_IDS) {
    const state = makeRun();
    state.phase = 'levelup';
    for (const other of SPELL_IDS) {
      state.spells.push({ id: other, level: other === id ? 4 : 5, cooldown: 0, cooldownMax: 1 });
    }
    state.takenCards = UTILITY_CARDS.filter((c) => c.unique).map((c) => c.id);
    let found: DraftCard | null = null;
    for (let i = 0; i < 400 && !found; i++) {
      const draft = rollDraftFor(state);
      assert.equal(new Set(draft.map((card) => card.id)).size, draft.length, 'draft ids must be unique');
      assert.equal(draft.length, 3);
      found = draft.find((card) => card.id === `upgrade-${id}-5`) ?? null;
    }
    assert.ok(found, `evolution for ${id} should appear`);
    assert.equal(found.kind, 'evolution');
    assert.equal(found.evolution, true);
    const expectedTitle = SPELLS[id].upgradeNames[3];
    assert.equal(found.title, expectedTitle);
  }
});

test('drafts never repeat a card or include spells already equipped', () => {
  const state = maxedState(5);
  for (let i = 0; i < 80; i++) {
    const draft = rollDraftFor(state);
    assert.equal(draft.length, 3);
    assert.equal(new Set(draft.map((card) => card.id)).size, 3);
    const full = state.spells.length >= MAX_EQUIPPED_SPELLS;
    for (const card of draft) {
      if (full) assert.notEqual(card.kind, 'newSpell');
      if (card.kind === 'newSpell') {
        const effect = card.effects.find((e) => e.type === 'learnSpell');
        if (effect && effect.type === 'learnSpell') {
          assert.equal(state.spells.some((s) => s.id === effect.spellId), false);
        }
      }
      if (card.kind === 'evolution') assert.equal(card.rarity, 'epic');
    }
  }
});

test('one-time boons are offered once and picked cards record stacks', () => {
  const state = makeRun({ oath: 'dawn' });
  const unique = utilityCard('boon-rejuvenation');
  applyDraftCard(state, unique);
  assert.deepEqual(state.takenCards, ['boon-rejuvenation']);
  applyDraftCard(state, unique);
  assert.deepEqual(state.takenCards, ['boon-rejuvenation']);
  const picked = state.pickedCards.find((p) => p.id === 'boon-rejuvenation');
  assert.ok(picked);
  assert.equal(picked.count, 2);
  assert.equal(picked.evolution, false);
  for (let i = 0; i < 120; i++) {
    const draft = rollDraftFor(state);
    assert.equal(draft.some((card) => card.id === 'boon-rejuvenation'), false);
  }

  const stackable = utilityCard('boon-foundations');
  applyDraftCard(state, stackable);
  applyDraftCard(state, stackable);
  const founded = state.pickedCards.find((p) => p.id === 'boon-foundations');
  assert.ok(founded);
  assert.equal(founded.count, 2);
  assert.equal(state.pickedCards.filter((p) => p.id === 'boon-foundations').length, 1);
});

test('learning a new spell fills a slot and records the pick', () => {
  const state = makeRun();
  const now = state.spells.length;
  applyDraftCard(state, {
    id: 'learn-runicSigil',
    kind: 'newSpell',
    rarity: 'rare',
    tag: 'New Spell',
    title: 'Runic Sigil',
    description: 'test',
    icon: 'rune',
    weight: 28,
    effects: [{ type: 'learnSpell', spellId: 'runicSigil' }],
    levelText: 'Traps · Level 1',
  });
  assert.equal(state.spells.length, now + 1);
  const learned = state.spells.find((s) => s.id === 'runicSigil');
  assert.ok(learned);
  assert.equal(learned.level, 1);
  assert.equal(learned.cooldownMax, SPELLS.runicSigil.levels[0].cooldown);
  assert.equal(state.pickedCards[0].id, 'learn-runicSigil');
  // Once four spells are equipped, new-spell cards do nothing.
  const full = makeRun();
  for (const id of ['fireball', 'frostNova', 'chainLightning', 'dawnAegis'] as SpellId[]) {
    full.spells.push({ id, level: 1, cooldown: 0, cooldownMax: 1 });
  }
  const countBefore = full.spells.length;
  applyDraftCard(full, {
    id: 'learn-runicSigil',
    kind: 'newSpell',
    rarity: 'rare',
    tag: 'New Spell',
    title: 'Runic Sigil',
    description: 'test',
    icon: 'rune',
    weight: 28,
    effects: [{ type: 'learnSpell', spellId: 'runicSigil' }],
    levelText: 'Traps · Level 1',
  });
  assert.equal(full.spells.length, countBefore);
  assert.equal(full.spells.some((s) => s.id === 'runicSigil'), false);
});

test('reroll redraws the draft only while rerolls remain', () => {
  const state = makeRun({ oath: 'rime' });
  state.phase = 'levelup';
  state.pendingDrafts = 1;
  state.mods.rerolls = 1;
  state.draft = rollDraftFor(state);
  const before = state.draft.map((card) => card.id);
  assert.equal(rerollDraft(state), true);
  assert.equal(state.mods.rerolls, 0);
  assert.equal(state.draft?.length, 3);
  assert.ok(state.draft);
  const after = state.draft.map((card) => card.id);
  // Redraws are (almost surely) different and never contain duplicates.
  assert.equal(new Set(after).size, 3);
  assert.notDeepEqual(after, before);
  assert.equal(rerollDraft(state), false);
});

test('pickDraft closes the draft or rolls the next one when stacked', () => {
  const state = makeRun();
  state.phase = 'levelup';
  state.pendingDrafts = 2;
  state.draft = rollDraftFor(state);
  const first = state.draft[0];
  const events = pickDraft(state, 0);
  assert.equal(state.pendingDrafts, 1);
  assert.equal(state.phase, 'levelup');
  assert.equal(state.draft?.length, 3);
  assert.ok(events.some((e) => e.type === 'draftPick'));
  assert.equal(state.pickedCards[0].id, first.id);
  pickDraft(state, 0);
  assert.equal(state.pendingDrafts, 0);
  assert.equal(state.phase, 'playing');
  assert.equal(state.draft, null);
  assert.equal(state.pickedCards.length >= 1, true);
  // Out-of-range picks and picks outside a draft do nothing.
  const again = pickDraft(state, 0);
  assert.equal(again.length, 0);
});

test('Oath weighting raises favored cards and the Oath spell upgrade', () => {
  const state = makeRun({ oath: 'embers' });
  state.spells.push({ id: 'fireball', level: 4, cooldown: 0, cooldownMax: 1 });
  const pool = buildDraftPool(state);
  assert.equal(new Set(pool.map((card) => card.id)).size, pool.length, 'pool ids must be unique');
  const byId = new Map(pool.map((card) => [card.id, card]));
  const cinder = byId.get('boon-cinder-wake');
  assert.ok(cinder);
  assert.ok(Math.abs(cinder.weight - 7 * 1.6) < 1e-9, 'Flame card weight is boosted by 1.6x');
  const ignition = byId.get('boon-ignition');
  assert.ok(ignition);
  assert.ok(Math.abs(ignition.weight - 9 * 1.6) < 1e-9);
  const arcane = byId.get('boon-arcane-flow');
  assert.ok(arcane);
  assert.equal(arcane.weight, 8, 'unrelated cards keep their base weight');
  const emberEvolution = byId.get('upgrade-fireball-5');
  assert.ok(emberEvolution);
  assert.equal(emberEvolution.kind, 'evolution');
  assert.ok(Math.abs(emberEvolution.weight - 16 * 1.3) < 1e-9, 'Oath spell upgrades get 1.3x');
  const boltUpgrade = byId.get('upgrade-arcaneBolt-2');
  assert.ok(boltUpgrade);
  assert.equal(boltUpgrade.weight, 15);
  // Full health: Mend the Bastion has nothing to heal, so it is not offered.
  assert.equal(byId.has('boon-mend'), false);
  assert.equal(buildDraftPool(makeRun()).some((card) => card.id === 'boon-mend'), false);

  // Without an Oath nothing is boosted.
  const plain = makeRun();
  plain.spells.push({ id: 'fireball', level: 4, cooldown: 0, cooldownMax: 1 });
  const plainById = new Map(buildDraftPool(plain).map((card) => [card.id, card]));
  assert.equal(plainById.get('boon-cinder-wake')?.weight, 7);
  assert.equal(plainById.get('boon-ignition')?.weight, 9);
  assert.equal(plainById.get('upgrade-fireball-5')?.weight, 16);
  assert.equal(plainById.get('upgrade-fireball-5')?.kind, 'evolution');
});

// rollDraft is internal to the draft module API surface we test through state.

/* ------------------------------------------------------------------ */
/* 6. Combat mechanics                                                 */
/* ------------------------------------------------------------------ */

section('Combat mechanics');

test('Dawn Aegis heals the wall at once and damages foes with a holy pulse', () => {
  const state = combatState('dawnAegis', 1);
  state.wallHp = 50;
  state.wallMaxHp = 100;
  const enemy = addEnemy(state, state.towerX, state.wallTop - 200, 500);
  const firstEvents: SimEvent[] = [];
  stepGame(state, 0.05, firstEvents);
  assert.ok(firstEvents.some((e) => e.type === 'cast' && e.spell === 'dawnAegis'));
  const heals = firstEvents.filter((e): e is Extract<SimEvent, { type: 'healWall' }> => e.type === 'healWall');
  assert.equal(heals.length, 1);
  assert.equal(heals[0].amount, 6);
  assert.equal(state.wallHp, 56);
  assert.equal(enemy.hp, 500, 'pulse has not reached the foe yet');
  assert.equal(state.novas.length, 1);
  assert.equal(state.novas[0].kind, 'dawn');
  assert.equal(state.novas[0].maxRadius, 640);

  const later = stepCollect(state, 6);
  assert.equal(enemy.hp, 500 - 14);
  assert.equal(enemy.slowTime, 0, 'Dawn Aegis must not slow');
  assert.ok(later.some((e) => e.type === 'novaHit' && e.kind === 'dawn'));
  assert.ok(later.some((e) => e.type === 'damage' && e.kind === 'holy' && e.amount === 14));
  assert.equal(state.wallHp, 56, 'no heal-per-hit before evolution');
  // The pulse stops at its maximum radius and is cleaned up.
  const tail = stepCollect(state, 12);
  assert.equal(tail.some((e) => e.type === 'novaHit'), false);
  assert.equal(state.novas.length, 0);
  // A dead wall is never healed back to life.
  const dead = combatState('dawnAegis', 1);
  dead.wallHp = 0;
  dead.wallMaxHp = 100;
  addEnemy(dead, dead.towerX, dead.wallTop - 100, 500);
  stepGame(dead, 0.05, []);
  assert.equal(dead.wallHp, 0);
  assert.equal(dead.phase, 'defeat');
});

test('Dawn Aegis evolution restores 2 Wall HP per foe struck', () => {
  const state = combatState('dawnAegis', 5);
  state.wallHp = 40;
  state.wallMaxHp = 100;
  const a = addEnemy(state, state.towerX - 40, state.wallTop - 200, 500);
  const b = addEnemy(state, state.towerX, state.wallTop - 230, 500);
  const c = addEnemy(state, state.towerX + 40, state.wallTop - 260, 500);
  const events = stepCollect(state, 12);
  const heals = events.filter((e): e is Extract<SimEvent, { type: 'healWall' }> => e.type === 'healWall');
  assert.ok(heals.length >= 2, 'one immediate heal plus pulse heals');
  assert.equal(heals[0].amount, 16);
  assert.equal(heals.reduce((sum, e) => sum + e.amount, 0), 16 + 2 * 3);
  assert.equal(state.wallHp, 62);
  assert.equal(state.wallMaxHp, 100);
  assert.equal(a.hp, 500 - 44);
  assert.equal(b.hp, 500 - 44);
  assert.equal(c.hp, 500 - 44);
  // Healing never exceeds maximum Wall HP.
  const full = combatState('dawnAegis', 5);
  full.wallHp = 98;
  full.wallMaxHp = 100;
  addEnemy(full, full.towerX, full.wallTop - 150, 500);
  addEnemy(full, full.towerX + 20, full.wallTop - 150, 500);
  stepCollect(full, 8);
  assert.equal(full.wallHp, 100);
});

test('Frost Nova evolution shatters already-slowed foes for +75% damage', () => {
  const evolved = combatState('frostNova', 5);
  const slowed = addEnemy(evolved, evolved.towerX - 30, evolved.wallTop - 100, 500);
  slowed.slowTime = 2;
  slowed.slowFactor = 0.5;
  const fresh = addEnemy(evolved, evolved.towerX + 30, evolved.wallTop - 100, 500);
  const events = stepCollect(evolved, 3);
  // 38 * 1.75 = 66.5 -> rounds to 67.
  assert.equal(slowed.hp, 500 - Math.round(38 * 1.75));
  assert.equal(fresh.hp, 500 - 38);
  assert.ok(events.some((e) => e.type === 'novaHit' && e.shatter === true));
  assert.ok(events.some((e) => e.type === 'novaHit' && e.kind === 'frost' && e.shatter !== true));
  assert.ok(slowed.slowTime > 0);
  assert.ok(fresh.slowTime > 0);

  const before = combatState('frostNova', 4);
  const old = addEnemy(before, before.towerX, before.wallTop - 100, 500);
  old.slowTime = 2;
  old.slowFactor = 0.5;
  stepCollect(before, 3);
  assert.equal(old.hp, 500 - 28, 'no shatter bonus before level 5');
});

test('Chain Lightning evolution escalates each jump by +30%', () => {
  const state = combatState('chainLightning', 5);
  const e1 = addEnemy(state, 300, 880, 500);
  const e2 = addEnemy(state, 450, 880, 500);
  const e3 = addEnemy(state, 600, 880, 500);
  state.priorityId = e1.id;
  const events = stepCollect(state, 1);
  assert.ok(events.some((e) => e.type === 'cast' && e.spell === 'chainLightning'));
  const lightning = events.find((e): e is Extract<SimEvent, { type: 'lightning' }> => e.type === 'lightning');
  assert.ok(lightning);
  assert.equal(lightning.points.length, 4);
  assert.equal(e1.hp, 500 - 50);
  assert.equal(e2.hp, 500 - 65);
  assert.equal(e3.hp, 500 - 80);

  const before = combatState('chainLightning', 4);
  const a = addEnemy(before, 300, 880, 500);
  const b = addEnemy(before, 450, 880, 500);
  const c = addEnemy(before, 600, 880, 500);
  before.priorityId = a.id;
  stepCollect(before, 1);
  assert.equal(a.hp, 500 - 34);
  assert.equal(b.hp, 500 - 34);
  assert.equal(c.hp, 500 - 34);
});

test('Oath of Storms adds one extra Chain Lightning jump', () => {
  const withOath = combatState('chainLightning', 1, 'storms');
  assert.equal(withOath.mods.chainBonusJumps, 1);
  const targets = [250, 400, 550, 700].map((x) => addEnemy(withOath, x, 880, 500));
  withOath.priorityId = targets[0].id;
  stepCollect(withOath, 1);
  assert.deepEqual(targets.map((t) => t.hp), [480, 480, 480, 480]);

  const plain = combatState('chainLightning', 1);
  const baseTargets = [250, 400, 550, 700].map((x) => addEnemy(plain, x, 880, 500));
  plain.priorityId = baseTargets[0].id;
  stepCollect(plain, 1);
  assert.deepEqual(baseTargets.map((t) => t.hp), [480, 480, 480, 500]);
});

test('Arcane Volley bolts pierce through one more foe', () => {
  const state = combatState('arcaneBolt', 5);
  const e1 = addEnemy(state, 300, 880, 500);
  const e2 = addEnemy(state, 420, 880, 500);
  state.priorityId = e1.id;
  const events = stepCollect(state, 10);
  const bolts = events.filter((e) => e.type === 'cast' && e.spell === 'arcaneBolt');
  assert.equal(bolts.length, 1);
  // 3 bolts, each hitting both foes once for 43: 129 each.
  assert.equal(e1.hp, 500 - 3 * 43);
  assert.equal(e2.hp, 500 - 3 * 43);
  assert.equal(state.playerProjectiles.length, 0);

  const before = combatState('arcaneBolt', 4);
  const a = addEnemy(before, 300, 880, 500);
  const b = addEnemy(before, 420, 880, 500);
  before.priorityId = a.id;
  stepCollect(before, 10);
  // 2 bolts, no pierce: one hit each for 34.
  assert.equal(a.hp, 500 - 34);
  assert.equal(b.hp, 500 - 34);
});

test('Arcane Bolt keeps its line when its target dies mid-flight', () => {
  const state = combatState('arcaneBolt', 1);
  const first = addEnemy(state, 600, 300, 500);
  state.priorityId = first.id;
  const castEvents: SimEvent[] = [];
  stepGame(state, 0.05, castEvents);
  assert.ok(castEvents.some((e) => e.type === 'cast' && e.spell === 'arcaneBolt'));
  const bolt = state.playerProjectiles.find((p) => p.kind === 'bolt');
  assert.ok(bolt && bolt.kind === 'bolt');
  state.spells[0].cooldown = 9999; // stop new casts while this bolt finishes its flight
  const aimX = bolt.tx;
  const aimY = bolt.ty;
  assert.equal(aimX, 600);
  assert.equal(aimY, 300);
  assert.equal(bolt.targetId, first.id);

  // The target dies while the bolt is still in the air, and a nearer foe sits
  // on the other side. The bolt must not swing toward the nearer foe.
  first.dead = true;
  first.hp = 0;
  const nearer = addEnemy(state, bolt.x - 160, aimY, 500);
  const fromX = bolt.x;
  const fromY = bolt.y;
  const events = stepCollect(state, 6);
  assert.equal(events.some((e) => e.type === 'damage' && e.enemyId === nearer.id), false, 'the bolt does not hit another foe');
  assert.equal(nearer.hp, 500);
  assert.equal(bolt.tx, aimX, 'the aim point never changes mid-flight');
  assert.equal(bolt.ty, aimY);
  const dxBefore = aimX - fromX;
  const dyBefore = aimY - fromY;
  const dxAfter = aimX - bolt.x;
  const dyAfter = aimY - bolt.y;
  const cross = dxBefore * dyAfter - dyBefore * dxAfter;
  assert.ok(
    Math.abs(cross) < 1e-6 * (Math.hypot(dxBefore, dyBefore) * Math.hypot(dxAfter, dyAfter) + 1),
    'the bolt stays on one straight line',
  );

  // It fades at the last aim point without touching the nearer foe.
  const rest = stepCollect(state, 44);
  assert.equal(rest.some((e) => e.type === 'damage' && e.enemyId === nearer.id), false);
  assert.equal(state.playerProjectiles.length, 0, 'the bolt fades at the empty aim point');
  assert.equal(nearer.hp, 500);
});

test('Fireball evolution leaves a burning pool that keeps damaging', () => {
  const state = combatState('fireball', 5);
  const enemy = addEnemy(state, 360, 900, 5000);
  state.priorityId = enemy.id;
  const events: SimEvent[] = [];
  stepGame(state, 0.05, events);
  assert.ok(events.some((e) => e.type === 'cast' && e.spell === 'fireball'));
  assert.ok(events.some((e) => e.type === 'explosion'));
  assert.equal(state.firePools.length, 1);
  const pool = state.firePools[0];
  assert.equal(pool.radius, 96);
  assert.equal(pool.dps, 16);
  assert.equal(pool.maxTime, 3);
  assert.equal(state.playerProjectiles.length, 0);
  // Explosion hit (84) and burn was applied.
  assert.equal(enemy.hp, 5000 - 84);
  assert.ok(enemy.burnTime > 0);

  const before = combatState('arcaneBolt', 1);
  before.spells = [];
  const target = addEnemy(before, 360, 900, 500);
  before.firePools.push({
    id: before.nextId++,
    x: 360,
    y: 900,
    radius: 96,
    dps: 16,
    time: 3,
    maxTime: 3,
    tick: 0.25,
  });
  stepCollect(before, 19);
  // Ticks at 0.25s and 0.65s: floor-ish round(16 * 0.4) = 6 each.
  assert.equal(target.hp, 500 - 2 * Math.round(16 * 0.4));
  stepCollect(before, 45);
  assert.equal(before.firePools.length, 0);
  assert.ok(target.hp < 500 - 2 * 6);
  assert.ok(target.hp >= 500 - 8 * 6);

  // Without the evolution no pool is created.
  const basic = combatState('fireball', 4);
  const basicEnemy = addEnemy(basic, 360, 900, 5000);
  basic.priorityId = basicEnemy.id;
  stepCollect(basic, 2);
  assert.equal(basic.firePools.length, 0);
  assert.equal(basicEnemy.hp, 5000 - 64);
});

test('Runic Sigil lands under the lead foe and blasts foes inside its circle', () => {
  const state = combatState('runicSigil', 1);
  const enemy = addEnemy(state, 360, 400, 5000);
  const events: SimEvent[] = [];
  stepGame(state, 0.05, events);
  assert.ok(events.some((e) => e.type === 'cast' && e.spell === 'runicSigil'));
  const placed = events.find((e): e is Extract<SimEvent, { type: 'sigilPlaced' }> => e.type === 'sigilPlaced');
  assert.ok(placed);
  assert.equal(placed.x, 360, 'the rune lands under the lead foe with no scatter');
  assert.equal(placed.y, 400 + 52, 'the rune lands just ahead of the lead foe');
  assert.equal(placed.radius, 118);
  assert.equal(state.sigils.length, 1);
  const sigil = state.sigils[0];
  assert.equal(sigil.damage, 76);
  assert.equal(sigil.slowAmount, 0.3);
  assert.equal(sigil.slowDuration, 2);
  assert.equal(sigil.echoBlasts, 0);
  assert.ok(Math.abs(sigil.life - (14 - 0.05)) < 1e-9, 'sigil life ticks down every step');
  assert.equal(sigil.armTime, 0.3);

  // The rune is still arming during its first 0.3s.
  stepCollect(state, 4);
  assert.equal(state.sigils.length, 1);
  assert.equal(enemy.hp, 5000);

  // Once armed, the foe inside the circle sets it off and the blast snares.
  const blastEvents = stepCollect(state, 2);
  const blasts = blastEvents.filter((e): e is Extract<SimEvent, { type: 'sigilBlast' }> => e.type === 'sigilBlast');
  assert.equal(blasts.length, 1);
  assert.equal(blasts[0].radius, 118);
  assert.ok(blastEvents.some((e) => e.type === 'damage' && e.kind === 'arcane' && e.amount === 76));
  assert.equal(enemy.hp, 5000 - 76);
  assert.equal(enemy.slowFactor, 0.3, 'the blast snares the foe');
  assert.ok(enemy.slowTime > 0);
  assert.equal(state.sigils.length, 0, 'a plain rune is gone after its one blast');

  // A foe outside the circle does not set it off; moving it inside does.
  const far = combatState('runicSigil', 1);
  const walker = addEnemy(far, 360, 400, 5000);
  stepGame(far, 0.05, []); // cast: rune at (360, 452)
  walker.x = 80;
  walker.y = 200;
  const waitEvents = stepCollect(far, 12);
  assert.equal(far.sigils.length, 1, 'a foe outside the circle leaves the rune waiting');
  assert.equal(waitEvents.some((e) => e.type === 'sigilBlast'), false);
  assert.equal(walker.hp, 5000);
  walker.x = 360;
  walker.y = 452;
  const hitEvents = stepCollect(far, 1);
  assert.ok(hitEvents.some((e) => e.type === 'sigilBlast'), 'a foe inside the circle triggers it');
  assert.equal(walker.hp, 5000 - 76);

  // Ranged foes that stop mid-field are reached too: the rune follows the front foe.
  const ranged = combatState('runicSigil', 1);
  const archer = makeEnemy(ranged, 'archer', 520, ranged.worldH * 0.45, 5000);
  const rangedEvents = stepCollect(ranged, 9);
  assert.ok(rangedEvents.some((e) => e.type === 'sigilBlast' && e.x === 520), 'an archer in the rune circle sets it off');
  assert.equal(archer.hp, 5000 - 76);
  assert.ok(archer.slowTime > 0);

  // A waiting rune that nobody triggers fades when its life runs out.
  const idle = combatState('runicSigil', 1);
  const sleeper = addEnemy(idle, 360, 400, 5000);
  stepGame(idle, 0.05, []);
  sleeper.x = 60;
  sleeper.y = 60;
  assert.equal(idle.sigils.length, 1);
  idle.spells[0].cooldown = 9999; // stop new casts while the sigil times out
  stepCollect(idle, 300);
  assert.equal(idle.sigils.length, 0);
});

test('Runic Sigil keeps at most its maxArmed count on the field', () => {
  const state = combatState('runicSigil', 3);
  const enemy = addEnemy(state, 90, 400, 5000);
  const castIds: number[] = [];
  for (let i = 0; i < 4; i++) {
    // Each cast lands on a new lane; the foe then steps away so the rune waits.
    enemy.x = 90 + i * 170;
    enemy.y = 400;
    state.spells[0].cooldown = 0;
    const events: SimEvent[] = [];
    stepGame(state, 0.05, events);
    assert.ok(events.some((e) => e.type === 'cast' && e.spell === 'runicSigil'), `cast ${i + 1}`);
    enemy.x = 680;
    enemy.y = 40;
  }
  assert.equal(state.sigils.length, 3, 'level 3 allows 3 armed sigils');
  for (const sigil of state.sigils) castIds.push(sigil.id);
  assert.equal(new Set(castIds).size, 3);
  // Oldest sigil faded first, so remaining ids are the newest three.
  assert.deepEqual(castIds, [...castIds].sort((a, b) => a - b));
  assert.ok(state.nextId > castIds[2]);

  const basic = combatState('runicSigil', 1);
  const weak = addEnemy(basic, 90, 400, 5000);
  for (let i = 0; i < 3; i++) {
    weak.x = 90 + i * 170;
    weak.y = 400;
    basic.spells[0].cooldown = 0;
    stepGame(basic, 0.05, []);
    weak.x = 680;
    weak.y = 40;
  }
  assert.equal(basic.sigils.length, 2, 'level 1 allows 2 armed sigils');
});

test('Runic Sigil evolutions: Resonance echoes a second blast, Greater Rune blasts once and harder', () => {
  const evolved = combatState('runicSigil', 5);
  const enemy = addEnemy(evolved, 360, 400, 5000);
  const firstEvents = stepCollect(evolved, 7);
  const firstBlasts = firstEvents.filter((e): e is Extract<SimEvent, { type: 'sigilBlast' }> => e.type === 'sigilBlast');
  assert.equal(firstBlasts.length, 1, 'the first blast lands after the rune arms');
  assert.equal(firstBlasts[0].radius, 152);
  assert.equal(enemy.hp, 5000 - 168);
  assert.equal(enemy.slowFactor, 0.36, 'the blast snares the foe');
  assert.equal(evolved.sigils.length, 1, 'the rune stays to echo');
  assert.equal(evolved.sigils[0].triggered, true);

  // Before 0.8s the echo has not landed; then the rune blasts again and is gone.
  const beforeEcho = stepCollect(evolved, 10);
  assert.equal(beforeEcho.some((e) => e.type === 'sigilBlast'), false);
  assert.equal(enemy.hp, 5000 - 168);
  const echoEvents = stepCollect(evolved, 8);
  assert.equal(echoEvents.filter((e) => e.type === 'sigilBlast').length, 1, 'Resonance adds exactly one extra blast');
  assert.equal(enemy.hp, 5000 - 2 * 168);
  assert.equal(evolved.sigils.length, 0, 'the rune is gone after the echo');

  // Level 4 has no echo: one blast, then the rune is spent.
  const before = combatState('runicSigil', 4);
  const plainEnemy = addEnemy(before, 360, 400, 5000);
  const plainEvents = stepCollect(before, 7);
  assert.equal(plainEvents.filter((e) => e.type === 'sigilBlast').length, 1);
  assert.equal(before.sigils.length, 0, 'the rune is spent after one blast without Resonance');
  assert.equal(plainEnemy.hp, 5000 - 142);
  assert.equal(plainEnemy.slowFactor, 0.34);

  // Greater Rune (alternate evolution): one bigger blast, stronger and longer snare.
  const greater = combatState('runicSigil', 5);
  greater.spells[0].evolution = 'b';
  const bigEnemy = addEnemy(greater, 360, 400, 5000);
  const bigEvents = stepCollect(greater, 40);
  const bigBlasts = bigEvents.filter((e) => e.type === 'sigilBlast');
  assert.equal(bigBlasts.length, 1, 'Greater Rune does not echo');
  assert.equal(bigBlasts[0]?.type === 'sigilBlast' ? bigBlasts[0].radius : 0, 205);
  assert.equal(greater.sigils.length, 0);
  assert.equal(bigEnemy.hp, 5000 - 280);
  assert.equal(bigEnemy.slowFactor, 0.42);
});

test('flawless runs and Threat payout land in the run result', () => {
  const state = createRun(defaultSave(), 0, 1280, { oath: 'dawn', threat: 2 });
  state.kills = 20;
  state.wave = WAVES_PER_STAGE;
  state.wavesCleared = WAVES_PER_STAGE - 1;
  state.waveState = 'clearing';
  state.enemies = [];
  state.spawnQueue = [];
  const events: SimEvent[] = [];
  stepGame(state, 0.05, events);
  assert.equal(state.phase, 'victory');
  assert.ok(state.result);
  const result = state.result;
  assert.equal(result.outcome, 'victory');
  assert.equal(result.threat, 2);
  assert.equal(result.oath, 'dawn');
  assert.equal(result.flawless, true);
  assert.equal(result.waveReached, WAVES_PER_STAGE);
  assert.equal(result.wavesCleared, WAVES_PER_STAGE);
  assert.equal(result.wallReview, null);
  const payout = shardPayout(20, WAVES_PER_STAGE, true, 1 * threatShardMult(2));
  assert.equal(result.baseShards, payout.base);
  assert.equal(result.baseShards, 230);
  assert.equal(result.shardsGained, payout.gained);
  assert.equal(result.shardsGained, 460);
  assert.ok(events.some((e) => e.type === 'runEnd' && e.result.outcome === 'victory'));

  const hurt = makeRun();
  hurt.wallLost = true;
  const endEvents = forfeitRun(hurt);
  assert.equal(hurt.phase, 'defeat');
  assert.ok(hurt.result);
  assert.equal(hurt.result.outcome, 'defeat');
  assert.equal(hurt.result.flawless, false);
  assert.equal(hurt.result.threat, 0);
  assert.equal(hurt.result.oath, null);
  assert.equal(hurt.result.waveReached, 1);
  assert.equal(hurt.result.wavesCleared, 0);
  assert.ok(endEvents.some((e) => e.type === 'runEnd' && e.result.outcome === 'defeat'));
  // Forfeiting twice is a no-op.
  assert.equal(forfeitRun(hurt).length, 0);
});

test('the first hit on the wall marks the run as no longer flawless', () => {
  const state = makeRun();
  state.waveState = 'spawning';
  state.spawnQueue = [];
  const enemy = addEnemy(state, state.towerX, state.wallTop - 4, 500);
  enemy.attackInterval = 0.5;
  enemy.damage = 5;
  state.intermission = 0;
  stepCollect(state, 14);
  assert.ok(state.wallHp < state.wallMaxHp);
  assert.equal(state.wallLost, true);
  forfeitRun(state);
  assert.equal(state.result?.flawless, false);
});

test('cooldown reduction stays capped by TOTAL_CDR_CAP', () => {
  const state = makeRun();
  assert.equal(state.cdr, 0);
  applyDraftCard(state, utilityCard('boon-arcane-flow'));
  assert.ok(Math.abs(state.cdr - 0.08) < 1e-9);
  state.cdr = TOTAL_CDR_CAP;
  const card: DraftCard = {
    ...utilityCard('boon-arcane-flow'),
    id: 'test-cdr',
    unique: false,
  };
  applyDraftCard(state, card);
  assert.equal(state.cdr, TOTAL_CDR_CAP);
});

/* ------------------------------------------------------------------ */
/* 7. Run snapshots                                                    */
/* ------------------------------------------------------------------ */

section('Run snapshots (save and resume)');

function snapshotState(): GameState {
  const state = createRun(defaultSave(), 0, 1280, { oath: 'dawn', threat: 2 });
  state.spells = [{ id: 'dawnAegis', level: 5, evolution: 'a', cooldown: 0, cooldownMax: 5 }];
  state.critChance = 0;
  state.waveState = 'spawning';
  state.spawnQueue = [];
  addEnemy(state, state.towerX, state.wallTop - 150, 400);
  stepCollect(state, 4);
  assert.ok(state.novas.length > 0 || state.enemies.length > 0);
  applyDraftCard(state, utilityCard('boon-foundations'));
  return state;
}

test('serializeRun converts Nova hit sets to arrays and round-trips', () => {
  const state = snapshotState();
  let foundHitSet = false;
  for (const step of [1, 2, 3, 4, 5, 6]) {
    if (step > 1) stepCollect(state, 1);
    if (state.novas.some((nova) => nova.hit.size > 0)) {
      foundHitSet = true;
      break;
    }
  }
  assert.ok(foundHitSet, 'a Nova should have hit a foe');
  const raw = serializeRun(state, 123456);
  const parsed = JSON.parse(raw) as { version: number; savedAt: number; state: Record<string, unknown> };
  assert.equal(parsed.version, 1);
  assert.equal(parsed.savedAt, 123456);
  const rawNovas = parsed.state.novas as Array<Record<string, unknown>>;
  assert.ok(Array.isArray(rawNovas[0].hit), 'Nova hit set must serialize as an array');

  const snapshot = deserializeRun(raw);
  assert.ok(snapshot);
  assert.equal(snapshot.version, 1);
  assert.equal(snapshot.savedAt, 123456);
  const restored = snapshot.state;
  assert.equal(restored.stageIndex, 0);
  assert.equal(restored.threat, 2);
  assert.equal(restored.oath, 'dawn');
  assert.equal(restored.level, state.level);
  assert.equal(restored.wallHp, state.wallHp);
  assert.equal(restored.wallMaxHp, state.wallMaxHp);
  assert.deepEqual(restored.spells, state.spells);
  assert.deepEqual(restored.pickedCards, state.pickedCards);
  assert.equal(restored.novas.length, state.novas.length);
  for (let i = 0; i < state.novas.length; i++) {
    assert.ok(restored.novas[i].hit instanceof Set);
    assert.deepEqual([...restored.novas[i].hit], [...state.novas[i].hit]);
    assert.equal(restored.novas[i].kind, state.novas[i].kind);
    assert.equal(restored.novas[i].healOnHit, state.novas[i].healOnHit);
  }
  // A restored snapshot can keep simulating.
  const before = restored.time;
  stepGame(restored, 0.05, []);
  assert.ok(restored.time > before);
});

test('deserializeRun fills defaults for older snapshots', () => {
  const state = snapshotState();
  stepCollect(state, 6);
  state.playerProjectiles.push({
    kind: 'bolt',
    id: 9001,
    x: 100,
    y: 100,
    tx: 200,
    ty: 200,
    targetId: 1,
    speed: 900,
    damage: 10,
    life: 2,
    seed: 1,
    ricochet: 0,
    pierce: 1,
  });
  state.playerProjectiles.push({
    kind: 'fireball',
    id: 9002,
    x: 100,
    y: 100,
    tx: 200,
    ty: 200,
    targetId: 1,
    speed: 400,
    damage: 10,
    radius: 100,
    burnDps: 5,
    burnDuration: 3,
    life: 2,
    seed: 1,
    poolDps: 16,
    poolDuration: 3,
    poolRadius: 96,
  });
  const parsed = JSON.parse(serializeRun(state, 111)) as {
    version: number;
    savedAt: number;
    state: Record<string, unknown>;
  };
  const legacy = parsed.state;
  for (const key of [
    'sigils',
    'firePools',
    'pickedCards',
    'takenCards',
    'threat',
    'wallLost',
    'oath',
    'endless',
    'sentries',
    'endlessRules',
    'wallCurseTime',
    'wallCurseDps',
    'wallCurseTick',
    'fieldTop',
    'bossFieldTop',
  ]) {
    delete legacy[key];
  }
  for (const spell of legacy.spells as Array<Record<string, unknown>>) {
    delete spell.evolution;
  }
  for (const enemy of legacy.enemies as Array<Record<string, unknown>>) {
    delete enemy.phase;
    delete enemy.phase2Abilities;
    delete enemy.phase3Abilities;
  }
  const rawNovas = legacy.novas as Array<Record<string, unknown>>;
  for (const nova of rawNovas) {
    delete nova.kind;
    delete nova.shatterBonus;
    delete nova.healOnHit;
    nova.hit = Array.from(nova.hit as number[]);
  }
  for (const projectile of legacy.playerProjectiles as Array<Record<string, unknown>>) {
    delete projectile.pierce;
    delete projectile.poolDps;
    delete projectile.poolDuration;
    delete projectile.poolRadius;
  }
  // Old waiting sigils have no snare or echo fields; stale triggered ones are dropped.
  const legacySigil = (id: number, triggered: boolean) => ({
    id,
    x: 200,
    y: 400,
    radius: 105,
    damage: 44,
    age: 1,
    life: 12,
    armTime: 0.35,
    chainDetonate: 0,
    triggered,
  });
  legacy.sigils = [legacySigil(9101, false), legacySigil(9102, true), legacySigil(9103, false)];
  const legacyRaw = JSON.stringify({ version: 1, savedAt: 111, state: legacy });
  const snapshot = deserializeRun(legacyRaw);
  assert.ok(snapshot);
  const restored = snapshot.state;
  assert.equal(restored.sigils.length, 2, 'waiting legacy sigils are kept and stale triggered ones are dropped');
  for (const sigil of restored.sigils) {
    assert.equal(sigil.slowAmount, 0.3);
    assert.equal(sigil.slowDuration, 2);
    assert.equal(sigil.echoBlasts, 0);
    assert.equal(sigil.echoDelay, 0.8);
    assert.equal(sigil.echoTimer, 0);
    assert.equal(sigil.triggered, false);
    assert.equal('chainDetonate' in sigil, false, 'legacy sigil fields are dropped');
  }
  assert.deepEqual(restored.firePools, []);
  assert.deepEqual(restored.sentries, []);
  assert.equal(restored.endless, false);
  assert.deepEqual(restored.pickedCards, []);
  assert.deepEqual(restored.takenCards, []);
  assert.equal(restored.threat, 0);
  assert.equal(restored.wallLost, false);
  assert.equal(restored.oath, null);
  assert.deepEqual(restored.endlessRules, []);
  assert.equal(restored.wallCurseTime, 0);
  assert.equal(restored.wallCurseDps, 0);
  assert.equal(restored.wallCurseTick, 0);
  assert.equal(restored.fieldTop, 0);
  assert.equal(restored.bossFieldTop, 0);
  assert.equal(restored.spells[0].evolution, 'a', 'legacy level-5 spells use the first evolution');
  assert.ok(restored.enemies.length > 0);
  for (const enemy of restored.enemies) {
    assert.equal(enemy.phase, 1);
    assert.deepEqual(enemy.phase2Abilities, []);
    assert.deepEqual(enemy.phase3Abilities, []);
  }
  assert.equal(restored.novas.length, rawNovas.length);
  for (const nova of restored.novas) {
    assert.equal(nova.kind, 'frost');
    assert.equal(nova.shatterBonus, 0);
    assert.equal(nova.healOnHit, 0);
    assert.ok(nova.hit instanceof Set);
  }
  const bolt = restored.playerProjectiles.find((p) => p.kind === 'bolt');
  assert.ok(bolt && bolt.kind === 'bolt');
  assert.equal(bolt.pierce, 0);
  const fireball = restored.playerProjectiles.find((p) => p.kind === 'fireball');
  assert.ok(fireball && fireball.kind === 'fireball');
  assert.equal(fireball.poolDps, 0);
  assert.equal(fireball.poolDuration, 0);
  assert.equal(fireball.poolRadius, 0);
});

test('foes spawn below the HUD band, and boss waves keep the boss-bar band clear', () => {
  const state = createRun(defaultSave(), 0, 1280, {});
  state.spells = [];
  state.critChance = 0;
  updateWorldHeight(state, 1280, 140, 220);
  assert.ok(near(state.fieldTop, 140));
  assert.ok(near(state.bossFieldTop, 220));
  let firstSpawn: Extract<SimEvent, { type: 'spawn' }> | null = null;
  for (let i = 0; i < 600 && !firstSpawn; i++) {
    const stepEvents: SimEvent[] = [];
    stepGame(state, 0.05, stepEvents);
    for (const event of stepEvents) {
      if (event.type === 'spawn') {
        firstSpawn = event;
        break;
      }
    }
  }
  assert.ok(firstSpawn, 'wave 1 should spawn a foe');
  assert.equal(firstSpawn.boss, false);
  const firstRadius = ENEMIES[firstSpawn.enemyType]?.radius ?? 0;
  assert.ok(firstSpawn.y - firstRadius >= 140 - 0.01, 'wave 1 foe enters below the normal HUD band');

  // Wave 5 carries the mini-boss; every spawn in that wave stays below the boss band.
  const bossRun = createRun(defaultSave(), 0, 1280, {});
  bossRun.spells = [];
  bossRun.critChance = 0;
  updateWorldHeight(bossRun, 1280, 140, 220);
  bossRun.wave = 5;
  bossRun.wavesCleared = 4;
  bossRun.waveState = 'intermission';
  bossRun.intermission = 0.01;
  bossRun.enemies = [];
  bossRun.spawnQueue = [];
  let bossSpawned = false;
  for (let i = 0; i < 600 && !bossRun.enemies.some((enemy) => enemy.isBoss); i++) {
    const stepEvents: SimEvent[] = [];
    stepGame(bossRun, 0.05, stepEvents);
    for (const event of stepEvents) {
      if (event.type !== 'spawn') continue;
      const radius = ENEMIES[event.enemyType]?.radius ?? 0;
      assert.ok(event.y - radius >= 220 - 0.01, `${event.enemyType} clears the boss-bar band`);
      if (event.boss) bossSpawned = true;
    }
  }
  const boss = bossRun.enemies.find((enemy) => enemy.isBoss);
  assert.ok(boss && bossSpawned, 'wave 5 should spawn the mini-boss');
  assert.ok(boss.y - boss.radius >= 220 - 0.01, 'boss sprite clears the boss-bar band');
});

test('deserializeRun rejects missing, damaged, or unknown snapshots', () => {
  assert.equal(deserializeRun(null), null);
  assert.equal(deserializeRun(''), null);
  assert.equal(deserializeRun('nope'), null);
  assert.equal(deserializeRun('{}'), null);
  assert.equal(deserializeRun('[]'), null);
  const state = makeRun();
  const base = () => JSON.parse(serializeRun(state, 1)) as { version: number; state: Record<string, unknown> };
  let parsed = base();
  parsed.version = 2;
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.phase = 'victory';
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.stageIndex = STAGES.length;
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.spells = [];
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.enemies = {};
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.mods = null;
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  parsed = base();
  parsed.state.phase = 'levelup';
  parsed.state.draft = null;
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
});

test('run storage helpers save, load, clear, and tolerate storage errors', () => {
  const memory = new Map<string, string>();
  const storage: StorageLike = {
    getItem: (key) => memory.get(key) ?? null,
    setItem: (key, value) => {
      memory.set(key, value);
    },
    removeItem: (key) => {
      memory.delete(key);
    },
  };
  const state = snapshotState();
  assert.equal(loadRunFromStorage(storage), null);
  assert.equal(saveRunToStorage(state, storage), true);
  assert.ok(memory.has(RUN_KEY));
  const loaded = loadRunFromStorage(storage);
  assert.ok(loaded);
  assert.equal(loaded.state.stageIndex, state.stageIndex);
  assert.equal(loaded.state.oath, 'dawn');
  clearRunFromStorage(storage);
  assert.equal(memory.has(RUN_KEY), false);
  assert.equal(loadRunFromStorage(storage), null);

  memory.set(RUN_KEY, 'damaged text');
  assert.equal(loadRunFromStorage(storage), null);

  const broken: StorageLike = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('quota');
    },
    removeItem: () => {
      throw new Error('blocked');
    },
  };
  assert.equal(saveRunToStorage(state, broken), false);
  assert.equal(loadRunFromStorage(broken), null);
  clearRunFromStorage(broken); // Must not throw.
  clearRunFromStorage(null);
  assert.equal(saveRunToStorage(state, null), false);
  assert.equal(loadRunFromStorage(null), null);
});

test('stage table has 30 valid stages with rising multipliers', () => {
  assert.equal(STAGES.length, 30);
  const ids = new Set<string>();
  const names = new Set<string>();
  const hex = /^#[0-9a-f]{6}$/;
  const themeKeys: Array<keyof StageConfig['theme']> = [
    'skyTop',
    'skyMid',
    'skyBottom',
    'haze',
    'accent',
    'accentSoft',
    'moon',
    'moonGlow',
    'orb',
    'orbInner',
    'mountainFar',
    'mountainNear',
    'mist',
    'wallLight',
    'wallMid',
    'wallDark',
  ];
  const enemyTypes = new Set([
    'imp',
    'golem',
    'archer',
    'knight',
    'bomber',
    'healer',
    'stalker',
    'brood',
    'wraith',
    'boss',
  ]);
  const abilityKinds = new Set(['summon', 'slam', 'volley', 'ward', 'enrage', 'siphon', 'curse', 'portal']);
  const ruleIds = new Set<string>(STAGE_RULE_IDS);
  const weathers = new Set(['none', 'rain', 'ash', 'snow', 'embers', 'motes']);
  const motifs = new Set(['classic', 'arches', 'spires', 'pillars', 'crystals', 'statues']);
  const milestones = [9, 14, 19, 24, 29];
  for (let i = 0; i < STAGES.length; i++) {
    const stage = STAGES[i];
    assert.ok(!ids.has(stage.id), `duplicate stage id ${stage.id}`);
    ids.add(stage.id);
    assert.ok(!names.has(stage.name), `duplicate stage name ${stage.name}`);
    names.add(stage.name);
    assert.ok(stage.name.length > 0 && stage.tagline.length > 0 && stage.description.length > 0);
    assert.ok(stage.miniBossName.length > 0 && stage.bossName.length > 0);
    assert.ok(stage.numeral.length > 0);
    assert.equal(stage.threatLabel, `Tier ${stage.numeral}`);
    assert.ok(stage.hpMult > 0 && stage.dmgMult > 0 && stage.shardMult > 0);
    // Stage rules, weather, and motif are valid; later stages carry rules.
    for (const rule of stage.rules) {
      assert.ok(ruleIds.has(rule), `stage ${i + 1} has unknown rule ${rule}`);
    }
    assert.equal(new Set(stage.rules).size, stage.rules.length, `stage ${i + 1} repeats a rule`);
    if (i < 5) {
      assert.equal(stage.rules.length, 0, `stage ${i + 1} should have no stage rule`);
    } else {
      assert.ok(stage.rules.length >= 1, `stage ${i + 1} needs at least one stage rule`);
    }
    if (milestones.includes(i)) {
      assert.ok(stage.rules.length >= 2, `milestone stage ${i + 1} needs at least two rules`);
    }
    assert.ok(weathers.has(stage.weather), `stage ${i + 1} weather ${stage.weather}`);
    assert.ok(motifs.has(stage.motif), `stage ${i + 1} motif ${stage.motif}`);
    if (i > 0) {
      const prev = STAGES[i - 1];
      // Rule-stacking stages carry a balance-sim trim of up to 25% against the
      // previous stage (see STAGE_TUNING); shard rewards still rise strictly.
      assert.ok(stage.hpMult >= prev.hpMult * 0.75, `stage ${i + 1} hpMult dropped more than 25%`);
      assert.ok(stage.dmgMult >= prev.dmgMult * 0.75, `stage ${i + 1} dmgMult dropped more than 25%`);
      assert.ok(stage.shardMult >= prev.shardMult, `stage ${i + 1} shardMult must not drop`);
    }
    for (const key of themeKeys) {
      assert.match(stage.theme[key], hex, `stage ${i + 1} theme.${key}`);
    }
    assert.equal(stage.waves.length, WAVES_PER_STAGE);
    let miniBosses = 0;
    let finalBosses = 0;
    for (let w = 0; w < stage.waves.length; w++) {
      const template = stage.waves[w];
      assert.ok(template.groups.length > 0, `stage ${i + 1} wave ${w + 1} is empty`);
      for (const group of template.groups) {
        assert.ok(enemyTypes.has(group.type));
        assert.ok(Number.isInteger(group.count) && group.count >= 1);
        assert.ok(group.interval > 0 && group.delay >= 0);
        if (group.type === 'boss') {
          assert.equal(group.count, 1);
          if (w === 4 || w === 14) {
            assert.equal(group.bossTier, 'mini');
            miniBosses += 1;
          } else if (w === 19) {
            assert.equal(group.bossTier, 'final');
            finalBosses += 1;
          } else {
            assert.fail(`boss in regular wave ${w + 1} of ${stage.id}`);
          }
        }
      }
    }
    assert.equal(miniBosses, 2, `stage ${i + 1} needs mini bosses in waves 5 and 15`);
    assert.equal(finalBosses, 1, `stage ${i + 1} needs one final boss in wave 20`);
    for (const tier of ['mini', 'final'] as const) {
      const abilities = stage.bossKits[tier];
      assert.ok(abilities.length >= 2, `stage ${i + 1} ${tier} kit is too small`);
      for (const ability of abilities) {
        assert.ok(abilityKinds.has(ability.kind));
        if (ability.kind === 'enrage') {
          assert.equal(ability.every, 0);
          continue;
        }
        assert.ok(ability.every > 0);
        if (ability.kind === 'summon') {
          assert.ok(ability.type && enemyTypes.has(ability.type) && ability.type !== 'boss');
          assert.ok((ability.count ?? 0) >= 1);
        }
        if (ability.kind === 'slam' || ability.kind === 'volley' || ability.kind === 'siphon') {
          assert.ok((ability.power ?? 0) > 0);
        }
        if (ability.kind === 'siphon') {
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} siphon needs a wind-up`);
        }
        if (ability.kind === 'volley') assert.ok((ability.count ?? 0) >= 1);
        if (ability.kind === 'ward') {
          assert.ok((ability.duration ?? 0) > 0 && (ability.power ?? 0) > 0);
        }
        if (ability.kind === 'curse') {
          assert.ok((ability.power ?? 0) > 0 && (ability.duration ?? 0) > 0);
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} curse needs a wind-up`);
        }
        if (ability.kind === 'portal') {
          assert.ok(ability.type && enemyTypes.has(ability.type) && ability.type !== 'boss');
          assert.ok((ability.count ?? 0) >= 1);
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} portal needs a wind-up`);
        }
      }
    }
    // Every boss has extra arts for phase 2 (66% HP) and phase 3 (33% HP).
    for (const phase of ['phase2', 'phase3'] as const) {
      const abilities = stage.bossKits[phase];
      assert.ok(abilities.length >= 1, `stage ${i + 1} needs ${phase} arts`);
      for (const ability of abilities) {
        assert.ok(abilityKinds.has(ability.kind), `stage ${i + 1} ${phase} kind ${ability.kind}`);
        assert.notEqual(ability.kind, 'enrage');
        assert.ok((ability.name ?? '').length > 0, `stage ${i + 1} ${phase} art needs a name`);
        assert.ok(ability.every > 0, `stage ${i + 1} ${phase} art needs a timer`);
        if (ability.kind === 'curse') {
          assert.ok((ability.power ?? 0) > 0 && (ability.duration ?? 0) > 0);
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} ${phase} curse needs a wind-up`);
        }
        if (ability.kind === 'portal') {
          assert.ok(ability.type && enemyTypes.has(ability.type) && ability.type !== 'boss');
          assert.ok((ability.count ?? 0) >= 1);
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} ${phase} portal needs a wind-up`);
        }
        if (ability.kind === 'summon') {
          assert.ok(ability.type && enemyTypes.has(ability.type) && ability.type !== 'boss');
          assert.ok((ability.count ?? 0) >= 1);
        }
        if (ability.kind === 'slam' || ability.kind === 'volley' || ability.kind === 'siphon') {
          assert.ok((ability.power ?? 0) > 0);
          assert.ok((ability.windup ?? 0) > 0, `stage ${i + 1} ${phase} ${ability.kind} needs a wind-up`);
        }
        if (ability.kind === 'volley') assert.ok((ability.count ?? 0) >= 1);
        if (ability.kind === 'ward') {
          assert.ok((ability.duration ?? 0) > 0 && (ability.power ?? 0) > 0);
        }
      }
    }
    const phaseArts = [...stage.bossKits.phase2, ...stage.bossKits.phase3];
    assert.ok(
      phaseArts.some((ability) => ability.kind === 'curse' || ability.kind === 'portal'),
      `stage ${i + 1} phase arts should include a curse or a portal`,
    );
  }
  // Stage ranks use Roman numerals I to XXX.
  assert.equal(STAGES[0].numeral, 'I');
  assert.equal(STAGES[4].numeral, 'V');
  assert.equal(STAGES[5].numeral, 'VI');
  assert.equal(STAGES[8].numeral, 'IX');
  assert.equal(STAGES[13].numeral, 'XIV');
  assert.equal(STAGES[24].numeral, 'XXV');
  assert.equal(STAGES[28].numeral, 'XXIX');
  assert.equal(STAGES[29].numeral, 'XXX');
  assert.equal(STAGES[29].threatLabel, 'Tier XXX');
  // Every stage uses its own palette.
  assert.equal(new Set(STAGES.map((s) => s.theme.skyTop + s.theme.accent)).size, 30);
  // Every stage rule sees use in the campaign.
  const usedRules = new Set(STAGES.flatMap((stage) => stage.rules));
  for (const rule of STAGE_RULE_IDS) {
    assert.ok(usedRules.has(rule), `stage rule ${rule} is unused`);
  }
});

test('runs, run snapshots, and saves support stage 30', () => {
  const save = defaultSave();
  save.unlockedStage = 29;
  save.selectedStage = 29;
  for (let i = 0; i < 29; i++) {
    save.bestWave[i] = WAVES_PER_STAGE;
    save.records[i].threatCleared = i % 5;
  }
  save.bestWave[29] = WAVES_PER_STAGE;
  save.records[29] = { threatCleared: 2, flawless: true, bestTime: 300 };
  assert.equal(maxSelectableThreat(save, 29), 3);
  assert.equal(maxSelectableThreat(save, 28), 4);

  const loaded = importSaveFromJson(exportSave(save));
  assert.equal(loaded.unlockedStage, 29);
  assert.equal(loaded.selectedStage, 29);
  assert.equal(loaded.records.length, 30);
  assert.equal(loaded.bestWave.length, 30);
  assert.equal(loaded.records[28].threatCleared, 3);
  assert.deepEqual(loaded.records[29], { threatCleared: 2, flawless: true, bestTime: 300 });

  const state = createRun(save, 29, 1280, { threat: 0 });
  assert.equal(state.stageIndex, 29);
  assert.equal(state.wave, 1);
  assert.equal(state.phase, 'playing');
  assert.equal(state.wallMaxHp, 100);
  const json = serializeRun(state, 1);
  const restored = deserializeRun(json);
  assert.ok(restored);
  assert.equal(restored.state.stageIndex, 29);

  // A stage 31 snapshot is rejected; an out-of-range start clamps to stage 30.
  const parsed = JSON.parse(json) as { state: Record<string, unknown> };
  parsed.state.stageIndex = STAGES.length;
  assert.equal(deserializeRun(JSON.stringify(parsed)), null);
  assert.equal(createRun(defaultSave(), 99, 1280, {}).stageIndex, 29);
});

/* ------------------------------------------------------------------ */
/* 8. Stage rules and Threat rules                                     */
/* ------------------------------------------------------------------ */

section('Stage rules and Threat rules');

test('rule helpers stack stage rules and Threat rules', () => {
  assert.equal(STAGE_RULE_IDS.length, 6);
  assert.equal(THREAT_RULES.length, 5);
  for (const id of STAGE_RULE_IDS) {
    const def = STAGE_RULES[id];
    assert.equal(def.id, id);
    assert.ok(def.name.length > 0 && def.description.length > 0);
  }
  assert.deepEqual(threatRulesFor(0), []);
  assert.deepEqual(threatRulesFor(1), ['frenzy']);
  assert.deepEqual(threatRulesFor(3), ['frenzy', 'leeching', 'warded']);
  assert.deepEqual(threatRulesFor(5), THREAT_RULES);
  assert.deepEqual(threatRulesFor(9), THREAT_RULES);
  assert.deepEqual(threatRulesFor(-2), []);

  assert.equal(ruleStacks([], 0, 'frenzy'), 0);
  assert.equal(ruleStacks(['frenzy'], 0, 'frenzy'), 1);
  assert.equal(ruleStacks([], 1, 'frenzy'), 1);
  assert.equal(ruleStacks(['frenzy'], 1, 'frenzy'), 2);
  assert.equal(ruleStacks(['frenzy'], 1, 'drowned'), 0);
  assert.equal(ruleStacks(['blinking'], 4, 'drowned'), 1);

  assert.deepEqual(activeRules([], 0), []);
  assert.deepEqual(activeRules(['warded'], 3), [
    { rule: 'frenzy', stacks: 1 },
    { rule: 'warded', stacks: 2 },
    { rule: 'leeching', stacks: 1 },
  ]);

  assert.equal(wallHealingFactor([], 0), 1);
  const oneDrowned = Math.max(MIN_WALL_HEAL_FACTOR, 1 - DROWNED_HEAL_CUT_PER_STACK);
  const twoDrowned = Math.max(MIN_WALL_HEAL_FACTOR, 1 - 2 * DROWNED_HEAL_CUT_PER_STACK);
  assert.ok(near(wallHealingFactor(['drowned'], 0), oneDrowned, 1e-9));
  assert.ok(near(wallHealingFactor(['drowned'], 4), twoDrowned, 1e-9));
  assert.ok(near(wallHealingFactor([], 5), oneDrowned, 1e-9));
  assert.ok(wallHealingFactor([], 5) >= MIN_WALL_HEAL_FACTOR);
});

test('Rift Ward gives spawned foes a ward, and stage + Threat stacks it', () => {
  const wardedStage = findStage('warded');
  const spawnFirst = (stage: number, threat: number): Enemy => {
    const state = createRun(defaultSave(), stage, 1280, { threat });
    state.spells = [];
    for (let i = 0; i < 90 && state.enemies.length === 0; i++) {
      stepGame(state, 0.05, []);
    }
    const enemy = state.enemies[0];
    assert.ok(enemy, 'wave 1 should spawn a foe');
    return enemy;
  };
  // Stage rule alone: one stack.
  const stageOnly = spawnFirst(wardedStage, 0);
  assert.equal(stageOnly.isBoss, false);
  const oneStack = Math.round(stageOnly.maxHp * WARDED_FRACTION_PER_STACK);
  assert.equal(stageOnly.wardMax, oneStack);
  assert.equal(stageOnly.ward, oneStack);
  assert.equal(stageOnly.wardTime, 0, 'a spawned ward stays until it breaks');
  // Ward on a stage without the rule but Threat III (which adds Rift Ward).
  const threatOnly = spawnFirst(0, 3);
  assert.equal(threatOnly.wardMax, Math.round(threatOnly.maxHp * WARDED_FRACTION_PER_STACK));
  // Stage rule + Threat III = two stacks.
  const stacked = spawnFirst(wardedStage, 3);
  assert.equal(stacked.wardMax, Math.round(stacked.maxHp * WARDED_FRACTION_PER_STACK * 2));
  assert.equal(stacked.ward, stacked.wardMax);
});

test('Twin Volley adds one arrow per stack to ranged attacks', () => {
  const shoot = (stage: number, threat: number) => {
    const state = ruleState(stage, threat);
    const archer = makeEnemy(state, 'archer', 360, state.worldH * 0.45);
    archer.inPosition = true;
    archer.attackTimer = 0.2;
    archer.attackInterval = 5;
    const events = stepCollect(state, 8);
    return {
      shots: events.filter((e) => e.type === 'enemyShot').length,
      projectiles: state.enemyProjectiles.length,
    };
  };
  assert.deepEqual(shoot(0, 4), { shots: 1, projectiles: 1 });
  // Threat V adds Twin Volley: two arrows per attack.
  assert.deepEqual(shoot(0, 5), { shots: 2, projectiles: 2 });
  // A Twin Volley stage plus Threat V stacks to three arrows.
  assert.deepEqual(shoot(findStage('doubleShot'), 5), { shots: 3, projectiles: 3 });
});

test('Leeching heals melee foes when they strike the wall', () => {
  const bite = (stage: number, threat: number) => {
    const state = ruleState(stage, threat);
    const attacker = makeEnemy(state, 'imp', 360, state.wallTop - 10, 200);
    attacker.y = state.wallTop - attacker.radius * 0.36;
    attacker.inPosition = true;
    attacker.hp = 100;
    attacker.damage = 40;
    attacker.attackTimer = 0.05;
    attacker.attackInterval = 5;
    const events = stepCollect(state, 2);
    return { state, attacker, events };
  };
  // No Leeching rule: the wall takes damage and the foe stays wounded.
  const plain = bite(0, 0);
  assert.equal(plain.state.wallHp, 60);
  assert.equal(plain.attacker.hp, 100);
  // Threat II adds Leeching: the foe heals 18% of the damage dealt.
  const threat = bite(0, 2);
  assert.equal(threat.state.wallHp, 60);
  assert.ok(near(threat.attacker.hp, 100 + 40 * LEECH_PER_STACK), `hp ${threat.attacker.hp}`);
  const heal = threat.events.find((e) => e.type === 'heal' && e.enemyId === threat.attacker.id);
  assert.ok(heal && heal.type === 'heal');
  assert.equal(heal.amount, Math.round(40 * LEECH_PER_STACK));
  // A Leeching stage plus Threat II stacks to 36%.
  const stacked = bite(findStage('leeching'), 2);
  assert.equal(stacked.state.wallHp, 60);
  assert.ok(near(stacked.attacker.hp, 100 + 40 * LEECH_PER_STACK * 2));
});

test('Frenzy speeds up wounded foes, and stacks with the stage rule', () => {
  // Rule strength comes from the live constants so tuning keeps this check valid.
  assert.ok(FRENZY_THRESHOLD > 0.05 && FRENZY_THRESHOLD < 0.95);
  assert.ok(FRENZY_BOOST_PER_STACK > 0 && FRENZY_BOOST_PER_STACK < 1);
  const wounded = Math.floor(100 * FRENZY_THRESHOLD) - 1;
  const move = (stage: number, threat: number, hp: number): number => {
    const state = ruleState(stage, threat);
    const enemy = makeEnemy(state, 'imp', 360, 300, 100);
    enemy.hp = hp;
    enemy.speed = 100;
    stepGame(state, 0.05, []);
    return enemy.y - 300;
  };
  assert.ok(near(move(0, 0, 100), 5, 1e-9));
  assert.ok(near(move(0, 0, wounded), 5, 1e-9));
  assert.ok(near(move(0, 1, 100), 5, 1e-9), 'healthy foes are not affected');
  assert.ok(
    near(move(0, 1, wounded), 100 * (1 + FRENZY_BOOST_PER_STACK) * 0.05, 1e-9),
    'Threat I speeds wounded foes by one stack',
  );
  // A Frenzy stage plus Threat I stacks to two steps of speed.
  assert.ok(
    near(move(findStage('frenzy'), 1, wounded), 100 * (1 + 2 * FRENZY_BOOST_PER_STACK) * 0.05, 1e-9),
  );

  // Wounded foes also strike faster.
  const timerAfterStep = (threat: number, hp: number): number => {
    const state = ruleState(0, threat);
    const enemy = makeEnemy(state, 'imp', 360, state.wallTop - 30, 100);
    enemy.y = state.wallTop - enemy.radius * 0.36;
    enemy.inPosition = true;
    enemy.hp = hp;
    enemy.attackTimer = 1;
    enemy.attackInterval = 5;
    stepGame(state, 0.05, []);
    return enemy.attackTimer;
  };
  assert.ok(near(timerAfterStep(0, 100), 0.95, 1e-9));
  assert.ok(near(timerAfterStep(1, wounded), 1 - 0.05 * (1 + FRENZY_BOOST_PER_STACK), 1e-9));
});

test('Rift Step makes melee foes blink, and leaves archers and healers alone', () => {
  const meleeTypes = new Set<EnemyType>(['imp', 'golem', 'knight', 'brood', 'wraith']);
  const blinkStage = STAGES.findIndex(
    (stage, i) =>
      i >= 5 &&
      stage.rules.includes('blinking') &&
      stage.waves[0].groups.some((group) => meleeTypes.has(group.type)),
  );
  assert.ok(blinkStage >= 0, 'expected a Rift Step stage with a melee wave-1 foe');
  const state = createRun(defaultSave(), blinkStage, 1280, { threat: 0 });
  state.spells = [];
  let walker: Enemy | undefined;
  let sawWalkerBlink = false;
  for (let i = 0; i < 220 && !sawWalkerBlink; i++) {
    const events: SimEvent[] = [];
    stepGame(state, 0.05, events);
    if (!walker) {
      walker = state.enemies.find((e) => meleeTypes.has(e.type) && !e.isBoss);
    }
    if (walker) {
      const current = walker;
      sawWalkerBlink = events.some((e) => e.type === 'blink' && e.enemyType === current.type);
    }
  }
  assert.ok(walker, 'a wave-1 melee foe should spawn');
  assert.equal(walker.blinkEvery, BLINK_INTERVAL[0]);
  assert.equal(walker.blinkDistance, BLINK_DISTANCE[0]);
  assert.ok(walker.blinkTimer > 0 && walker.blinkTimer <= BLINK_INTERVAL[0]);
  assert.ok(sawWalkerBlink, 'the melee foe should blink forward');
  const stalker = state.enemies.find((e) => e.type === 'stalker');
  if (stalker) {
    assert.equal(stalker.blinkEvery, Math.min(3.6, BLINK_INTERVAL[0]));
    assert.equal(stalker.blinkDistance, Math.max(130, BLINK_DISTANCE[0]));
  }

  // Clear wave 1 and wait for wave 2 archers: they do not gain Rift Step.
  state.enemies = [];
  state.spawnQueue = [];
  stepGame(state, 0.05, []);
  assert.equal(state.wave, 2);
  const later = stepCollect(state, 110);
  assert.ok(later.some((e) => e.type === 'waveStart' && e.wave === 2));
  const archer = state.enemies.find((e) => e.type === 'archer');
  assert.ok(archer, 'wave 2 should bring archers');
  assert.equal(archer.blinkEvery, 0);
  assert.equal(archer.blinkDistance, 0);

  // A Rift Step stage with a wave-1 healer: the healer does not blink either.
  // Bosses are not affected by Rift Step either: jump a fresh run to wave 5.
  const bossRun = createRun(defaultSave(), blinkStage, 1280, { threat: 0 });
  bossRun.spells = [];
  bossRun.wave = 5;
  let boss: Enemy | undefined;
  for (let i = 0; i < 70 && !boss; i++) {
    stepGame(bossRun, 0.05, []);
    boss = bossRun.enemies.find((e) => e.isBoss);
  }
  assert.ok(boss, 'wave 5 should bring the mini-boss');
  assert.equal(boss.blinkEvery, 0);
  assert.equal(boss.blinkDistance, 0);

  const healerStage = STAGES.findIndex(
    (stage, i) =>
      i >= 5 &&
      stage.rules.includes('blinking') &&
      stage.waves[0].groups.some((group) => group.type === 'healer'),
  );
  assert.ok(healerStage >= 0, 'expected a Rift Step stage with a wave-1 healer');
  const healerRun = createRun(defaultSave(), healerStage, 1280, { threat: 0 });
  healerRun.spells = [];
  let healer: Enemy | undefined;
  for (let i = 0; i < 140 && !healer; i++) {
    stepGame(healerRun, 0.05, []);
    healer = healerRun.enemies.find((e) => e.type === 'healer');
  }
  assert.ok(healer, 'the healer should spawn in wave 1');
  assert.equal(healer.blinkEvery, 0);
  assert.equal(healer.blinkDistance, 0);
  const walkerOnHealerStage = healerRun.enemies.find((e) => e.type === 'imp');
  assert.ok(walkerOnHealerStage);
  assert.equal(walkerOnHealerStage.blinkEvery, BLINK_INTERVAL[0]);
});

test('Drowned cuts Wall healing from boons, Dawn Aegis, and Rejuvenation', () => {
  const drownedStage = findStage('drowned');
  const plain = ruleState(0, 0);
  plain.wallHp = 50;
  applyDraftCard(plain, utilityCard('boon-mend'));
  assert.equal(plain.wallHp, 75);

  const oneStack = Math.max(MIN_WALL_HEAL_FACTOR, 1 - DROWNED_HEAL_CUT_PER_STACK);
  const twoStacks = Math.max(MIN_WALL_HEAL_FACTOR, 1 - 2 * DROWNED_HEAL_CUT_PER_STACK);
  const stageOnly = ruleState(drownedStage, 0);
  stageOnly.wallHp = 50;
  applyDraftCard(stageOnly, utilityCard('boon-mend'));
  assert.ok(near(stageOnly.wallHp, 50 + 25 * oneStack), `hp ${stageOnly.wallHp}`);
  assert.ok(stageOnly.wallHp < 75);

  // Drowned stage rule + Threat IV (which adds Drowned again) stacks the cut.
  const stacked = ruleState(drownedStage, 4);
  stacked.wallHp = 50;
  applyDraftCard(stacked, utilityCard('boon-mend'));
  assert.ok(near(stacked.wallHp, 50 + 25 * twoStacks), `hp ${stacked.wallHp}`);

  // Deepen the Foundations heals 25 HP on top of +25 max HP, cut by Drowned.
  const foundations = ruleState(drownedStage, 0);
  foundations.wallHp = 50;
  applyDraftCard(foundations, utilityCard('boon-foundations'));
  assert.equal(foundations.wallMaxHp, 125);
  assert.ok(near(foundations.wallHp, 50 + 25 * oneStack), `hp ${foundations.wallHp}`);

  // Dawn Aegis: level 1 restores 6 HP, cut by Drowned.
  const aegis = (threat: number): number => {
    const state = ruleState(0, threat);
    state.wallHp = 50;
    state.spells = [{ id: 'dawnAegis', level: 1, cooldown: 0, cooldownMax: 1 }];
    addEnemy(state, 360, 300);
    stepGame(state, 0.05, []);
    return state.wallHp;
  };
  assert.ok(near(aegis(0), 56), `hp ${aegis(0)}`);
  // Stage 1 has no Drowned rule, so Threat IV alone gives one stack.
  assert.ok(near(aegis(4), 50 + 6 * oneStack), `hp ${aegis(4)}`);

  // Rejuvenation: 5% of maximum Wall HP on wave clear is cut too.
  const rejuv = (threat: number): number => {
    const state = ruleState(0, threat);
    state.wallHp = 50;
    state.mods.waveHealFrac = 0.05;
    state.waveState = 'clearing';
    stepCollect(state, 1);
    return state.wallHp;
  };
  assert.ok(near(rejuv(0), 55), `hp ${rejuv(0)}`);
  assert.ok(near(rejuv(4), 50 + 5 * oneStack), `hp ${rejuv(4)}`);
});

/* ------------------------------------------------------------------ */
/* 9. New enemies: Rift Brood and Rift Wraith                          */
/* ------------------------------------------------------------------ */

section('New enemies');

test('Rift Brood bursts into two Swarm Imps when slain', () => {
  assert.equal(ENEMIES.brood.splitInto, 'imp');
  assert.equal(ENEMIES.brood.splitCount, 2);
  const stage = STAGES.findIndex(
    (s, i) => i >= 5 && s.waves[0].groups.some((group) => group.type === 'brood'),
  );
  assert.ok(stage >= 0, 'expected a stage with a wave-1 Rift Brood');
  const state = createRun(defaultSave(), stage, 1280, { threat: 0 });
  state.spells = [];
  let brood: Enemy | undefined;
  for (let i = 0; i < 160 && !brood; i++) {
    stepGame(state, 0.05, []);
    brood = state.enemies.find((e) => e.type === 'brood');
  }
  assert.ok(brood, 'Rift Brood should spawn in wave 1');
  // Remove the rest of the wave so only the Brood is left, then finish it.
  state.enemies = [brood];
  brood.hp = 1;
  state.spells = [{ id: 'arcaneBolt', level: 1, cooldown: 0, cooldownMax: 1 }];
  const events: SimEvent[] = [];
  let impSpawns = 0;
  for (let i = 0; i < 120 && !brood.dead; i++) {
    const ev: SimEvent[] = [];
    stepGame(state, 0.05, ev);
    for (const e of ev) {
      events.push(e);
      if (e.type === 'spawn' && e.enemyType === 'imp') impSpawns += 1;
    }
  }
  assert.equal(brood.dead, true);
  assert.equal(impSpawns, 2, 'the Brood should spawn two Imps');
  const imps = state.enemies.filter((e) => e.type === 'imp' && !e.dead);
  assert.equal(imps.length, 2);
  assert.ok(events.some((e) => e.type === 'kill' && e.enemyType === 'brood'));
  for (const imp of imps) {
    assert.ok(Math.abs(imp.x - brood.x) <= 20, 'split Imps should appear beside the Brood');
  }
});

test('Rift Wraith heals itself when it strikes the wall', () => {
  assert.equal(ENEMIES.wraith.lifesteal, 0.45);
  const stage = STAGES.findIndex(
    (s, i) => i >= 5 && s.waves[0].groups.some((group) => group.type === 'wraith'),
  );
  assert.ok(stage >= 0, 'expected a stage with a wave-1 Rift Wraith');
  const state = createRun(defaultSave(), stage, 1280, { threat: 0 });
  state.spells = [];
  let wraith: Enemy | undefined;
  for (let i = 0; i < 160 && !wraith; i++) {
    stepGame(state, 0.05, []);
    wraith = state.enemies.find((e) => e.type === 'wraith');
  }
  assert.ok(wraith, 'Rift Wraith should spawn in wave 1');
  // Put the Wraith at the wall, wounded and ready to swing.
  state.enemies = [wraith];
  wraith.x = state.towerX;
  wraith.y = state.wallTop - wraith.radius * 0.36;
  wraith.inPosition = true;
  wraith.attackTimer = 0.05;
  wraith.attackInterval = 5;
  wraith.hp = wraith.maxHp * 0.5;
  const hpBefore = wraith.hp;
  const wallBefore = state.wallHp;
  const events: SimEvent[] = [];
  stepGame(state, 0.05, events);
  const dealt = wallBefore - state.wallHp;
  assert.ok(dealt > 0, 'the Wraith should hit the wall');
  assert.ok(near(wraith.hp, hpBefore + dealt * 0.45), `wraith hp ${wraith.hp}`);
  const heal = events.find((e) => e.type === 'heal' && e.enemyId === wraith!.id);
  assert.ok(heal && heal.type === 'heal');
  assert.equal(heal.amount, Math.round(dealt * 0.45));
});

/* ------------------------------------------------------------------ */
/* 10. New spells: Void Lance and Runic Sentry                         */
/* ------------------------------------------------------------------ */

section('New spells: Void Lance and Runic Sentry');

test('Void Lance pierces every foe in its column and skips the rest', () => {
  const state = combatState('voidLance', 1);
  const front = addEnemy(state, 360, 760);
  const behind = addEnemy(state, 320, 520);
  const farBehind = addEnemy(state, 390, 300);
  const outside = addEnemy(state, 450, 700);
  const knight = addEnemy(state, 370, 420);
  knight.type = 'knight';
  knight.radius = 30;
  knight.damageReduction = { arcane: 0.45, frost: 0.45 };

  const events = stepCollect(state, 1);
  const lance = events.find((e) => e.type === 'lance');
  assert.ok(lance && lance.type === 'lance');
  assert.equal(lance.x, 360);
  assert.equal(lance.width, 50);
  assert.equal(lance.topY, 0);
  assert.equal(lance.bottomY, state.wallTop);
  assert.equal(front.hp, 500 - 34);
  assert.equal(behind.hp, 500 - 34);
  assert.equal(farBehind.hp, 500 - 34);
  // Void damage ignores the Moonward Knight's silver shield.
  assert.equal(knight.hp, 500 - 34);
  assert.equal(outside.hp, 500);
  assert.ok(events.some((e) => e.type === 'damage' && e.kind === 'void'));
  assert.ok(events.some((e) => e.type === 'cast' && e.spell === 'voidLance'));
  assert.equal(events.some((e) => e.type === 'damage' && e.enemyId === outside.id), false);
});

test('Void Lance evolution slows struck foes only', () => {
  const state = combatState('voidLance', 5);
  const target = addEnemy(state, 360, 700);
  const bystander = addEnemy(state, 520, 600);
  const events = stepCollect(state, 1);
  assert.equal(target.hp, 500 - 112);
  assert.equal(target.slowFactor, 0.4);
  assert.ok(near(target.slowTime, 2.5, 1e-9));
  assert.equal(bystander.hp, 500);
  assert.equal(bystander.slowTime, 0);
  assert.equal(bystander.slowFactor, 0);
  const lance = events.find((e) => e.type === 'lance');
  assert.ok(lance && lance.type === 'lance');
  assert.equal(lance.width, 70);
});

test('Void Lance follows the priority target to pick its column', () => {
  const state = combatState('voidLance', 1);
  const nearWall = addEnemy(state, 360, 800);
  const marked = addEnemy(state, 140, 300);
  const bystander = addEnemy(state, 600, 500);
  state.priorityId = marked.id;
  const events = stepCollect(state, 1);
  const lance = events.find((e) => e.type === 'lance');
  assert.ok(lance && lance.type === 'lance');
  assert.equal(lance.x, 140);
  assert.equal(marked.hp, 500 - 34);
  assert.equal(nearWall.hp, 500);
  assert.equal(bystander.hp, 500);
});

test('Runic Sentry fires bolts at foes and expires after its lifetime', () => {
  const state = combatState('runicSentry', 1);
  const enemy = addEnemy(state, 360, 400);
  const placed = stepCollect(state, 1);
  assert.equal(state.sentries.length, 1);
  const sentry = state.sentries[0];
  const placedEvent = placed.find((e) => e.type === 'sentryPlaced');
  assert.ok(placedEvent && placedEvent.type === 'sentryPlaced');
  assert.equal(placedEvent.x, sentry.x);
  assert.equal(placedEvent.y, state.wallTop - 8);
  assert.ok(placed.some((e) => e.type === 'cast' && e.spell === 'runicSentry'));
  assert.equal(sentry.maxTime, 8);
  assert.ok(sentry.time > 7.9 && sentry.time <= 8);
  assert.equal(sentry.bolts, 1);
  assert.ok(Math.abs(sentry.x - state.towerX) >= 105);
  assert.ok(Math.abs(sentry.x - state.towerX) <= 175);

  // The first shot leaves the post about 0.35s after it appears.
  let fired: SimEvent[] = [];
  for (let i = 0; i < 20; i++) {
    const ev: SimEvent[] = [];
    stepGame(state, 0.05, ev);
    if (ev.some((e) => e.type === 'sentryFire')) {
      fired = ev;
      break;
    }
  }
  assert.ok(fired.some((e) => e.type === 'sentryFire'));
  const bolts = state.playerProjectiles.filter((p) => p.kind === 'bolt');
  assert.equal(bolts.length, 1);
  const bolt = bolts[0];
  assert.ok(bolt && bolt.kind === 'bolt');
  assert.equal(bolt.targetId, enemy.id);
  assert.equal(bolt.damage, 11);

  // The bolt reaches the foe and deals its damage.
  let damaged = false;
  for (let i = 0; i < 40 && !damaged; i++) {
    const ev: SimEvent[] = [];
    stepGame(state, 0.05, ev);
    damaged = ev.some((e) => e.type === 'damage' && e.enemyId === enemy.id);
  }
  assert.ok(damaged, 'the sentry bolt should hit the foe');
  assert.equal(enemy.hp, 500 - 11);

  // A post with no foes to shoot waits and does not age.
  const idle = combatState('runicSentry', 1);
  addEnemy(idle, 360, 400, 5000);
  stepGame(idle, 0.05, []);
  assert.equal(idle.sentries.length, 1);
  const post = idle.sentries[0];
  const timeBefore = post.time;
  const fireBefore = post.fireTimer;
  idle.enemies = [];
  stepCollect(idle, 30);
  assert.equal(idle.sentries.length, 1);
  assert.equal(idle.sentries[0].time, timeBefore);
  assert.equal(idle.sentries[0].fireTimer, fireBefore);

  // With foes present the post fades when its time runs out, before a recast.
  const expiring = combatState('runicSentry', 1);
  addEnemy(expiring, 360, 400, 5000);
  stepGame(expiring, 0.05, []);
  assert.equal(expiring.sentries.length, 1);
  stepCollect(expiring, 170);
  assert.equal(expiring.sentries.length, 0);
});

test('Runic Sentry caps active posts and replaces the oldest', () => {
  const state = combatState('runicSentry', 3); // keeps 2 posts, lasts 10s
  addEnemy(state, 360, 400, 5000);
  stepGame(state, 0.05, []);
  assert.equal(state.sentries.length, 1);
  const first = state.sentries[0];

  state.spells[0].cooldown = 0;
  stepGame(state, 0.05, []);
  assert.equal(state.sentries.length, 2);
  const second = state.sentries[1];
  assert.equal(state.sentries[0].id, first.id);
  assert.ok(second.x < state.towerX, 'the second post takes the left side');

  state.spells[0].cooldown = 0;
  stepGame(state, 0.05, []);
  assert.equal(state.sentries.length, 2);
  assert.equal(state.sentries.some((s) => s.id === first.id), false);
  assert.equal(state.sentries[0].id, second.id);
  assert.notEqual(state.sentries[1].id, second.id);
});

test('Runic Sentry evolution fires two bolts per shot', () => {
  const state = combatState('runicSentry', 5);
  const nearFoe = addEnemy(state, 360, 420);
  const farFoe = addEnemy(state, 260, 300);
  stepGame(state, 0.05, []);
  assert.equal(state.sentries.length, 1);
  assert.equal(state.sentries[0].bolts, 2);
  let fired: SimEvent[] = [];
  for (let i = 0; i < 20; i++) {
    const ev: SimEvent[] = [];
    stepGame(state, 0.05, ev);
    if (ev.some((e) => e.type === 'sentryFire')) {
      fired = ev;
      break;
    }
  }
  assert.ok(fired.some((e) => e.type === 'sentryFire'));
  const bolts = state.playerProjectiles.filter((p) => p.kind === 'bolt');
  assert.equal(bolts.length, 2);
  const targets = bolts
    .map((p) => (p.kind === 'bolt' ? p.targetId : -1))
    .sort((a, b) => a - b);
  assert.deepEqual(targets, [nearFoe.id, farFoe.id].sort((a, b) => a - b));
});

test('new spells appear as learn and evolution cards in drafts', () => {
  for (const id of ['voidLance', 'runicSentry'] as const) {
    const fresh = makeRun();
    const learn = buildDraftPool(fresh).find((card) => card.id === `learn-${id}`);
    assert.ok(learn, `${id} learn card should be offered`);
    assert.equal(learn.kind, 'newSpell');
    assert.equal(learn.rarity, id === 'voidLance' ? 'epic' : 'rare');
    const afterLearn = makeRun();
    applyDraftCard(afterLearn, learn);
    const equipped = afterLearn.spells.find((s) => s.id === id);
    assert.ok(equipped, `${id} should join the build`);
    assert.equal(equipped.level, 1);
    // A spell already equipped is not offered as a new spell again.
    assert.equal(
      buildDraftPool(afterLearn).some((card) => card.id === `learn-${id}`),
      false,
    );

    // Level 4 opens the level 5 evolution card.
    const evolving = makeRun();
    evolving.spells.push({ id, level: 4, cooldown: 0, cooldownMax: 1 });
    const evolution = buildDraftPool(evolving).find((card) => card.id === `upgrade-${id}-5`);
    assert.ok(evolution, `${id} evolution card should be offered at level 4`);
    assert.equal(evolution.kind, 'evolution');
    assert.equal(evolution.evolution, true);
    assert.equal(evolution.rarity, 'epic');
    assert.equal(evolution.title, id === 'voidLance' ? 'Event Horizon' : 'Guardian Choir');
    applyDraftCard(evolving, evolution);
    assert.equal(evolving.spells.find((s) => s.id === id)?.level, 5);
  }
  // With four spells equipped, no new-spell cards are offered.
  const full = makeRun();
  full.spells.push(
    { id: 'fireball', level: 1, cooldown: 0, cooldownMax: 1 },
    { id: 'frostNova', level: 1, cooldown: 0, cooldownMax: 1 },
    { id: 'chainLightning', level: 1, cooldown: 0, cooldownMax: 1 },
  );
  const fullPool = buildDraftPool(full);
  assert.equal(fullPool.some((card) => card.kind === 'newSpell'), false);
});

/* ------------------------------------------------------------------ */
/* 11. New Oaths: Echoes and Wards                                     */
/* ------------------------------------------------------------------ */

section('New Oaths: Echoes and Wards');

test('Oath of Echoes grants Void Lance and +8% cooldown reduction', () => {
  const state = makeRun({ oath: 'echoes' });
  assert.equal(state.oath, 'echoes');
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'voidLance']);
  assert.ok(near(state.cdr, 0.08, 1e-9));
  assert.equal(state.attackSpeed, 1);
  assert.ok(near(state.spells[1].cooldownMax, SPELLS.voidLance.levels[0].cooldown * 0.92, 1e-6));
  // The passive adds on top of Quickened Casting (meta cap 50%).
  const trained = createRun(makeSave((s) => (s.upgrades.quickening = 10)), 0, 1280, {
    oath: 'echoes',
  });
  assert.ok(near(trained.cdr, 0.58, 1e-9));
});

test('Oath of Wards grants Runic Sentry and +10% attack speed', () => {
  const state = makeRun({ oath: 'wards' });
  assert.equal(state.oath, 'wards');
  assert.deepEqual(state.spells.map((s) => s.id), ['arcaneBolt', 'runicSentry']);
  assert.ok(near(state.attackSpeed, 1.1, 1e-9));
  assert.equal(state.cdr, 0);
  assert.ok(near(state.spells[0].cooldownMax, SPELLS.arcaneBolt.levels[0].cooldown / 1.1, 1e-6));
});

/* ------------------------------------------------------------------ */
/* 12. Siphon and milestone boss kits                                  */
/* ------------------------------------------------------------------ */

section('Siphon and milestone boss kits');

test('a boss with siphon drains the wall and heals itself', () => {
  const setup = (bossHp: number) => {
    const state = combatState('arcaneBolt', 1);
    state.spells = [];
    state.wallHp = 100;
    const boss = addEnemy(state, 360, 240, 500);
    boss.type = 'boss';
    boss.name = 'Test Siphon Boss';
    boss.isBoss = true;
    boss.bossTier = 'final';
    boss.radius = 62;
    boss.damage = 100;
    boss.speed = 0;
    boss.maxHp = 500;
    boss.hp = bossHp;
    boss.abilities = [{ kind: 'siphon', every: 5, windup: 0.1, power: 0.34, name: 'Test Siphon' }];
    boss.abilityTimers = [0];
    boss.casting = null;
    boss.enraged = false;
    const events: SimEvent[] = [];
    for (let i = 0; i < 4; i++) {
      const ev: SimEvent[] = [];
      stepGame(state, 0.05, ev);
      events.push(...ev);
    }
    return { state, boss, events };
  };

  const run = setup(200);
  const cast = run.events.find((e) => e.type === 'bossCast');
  assert.ok(cast && cast.type === 'bossCast');
  assert.equal(cast.kind, 'siphon');
  const release = run.events.find((e) => e.type === 'bossRelease');
  assert.ok(release && release.type === 'bossRelease');
  assert.equal(release.kind, 'siphon');
  const heal = run.events.find((e) => e.type === 'heal' && e.enemyId === run.boss.id);
  assert.ok(heal && heal.type === 'heal');
  assert.equal(heal.amount, 34);
  assert.equal(run.boss.hp, 234);
  assert.equal(run.state.wallHp, 100 - 34);

  // The heal is capped by the boss's maximum health.
  const capped = setup(490);
  const cappedHeal = capped.events.find((e) => e.type === 'heal' && e.enemyId === capped.boss.id);
  assert.ok(cappedHeal && cappedHeal.type === 'heal');
  assert.equal(cappedHeal.amount, 10);
  assert.equal(capped.boss.hp, 500);
  assert.equal(capped.state.wallHp, 100 - 34);
});

test('milestone stages have unique boss kits, each with siphon', () => {
  const milestones = [9, 14, 19, 24, 29];
  const signatures = new Set<string>();
  for (const index of milestones) {
    const stage = STAGES[index];
    const finalKit = stage.bossKits.final;
    assert.ok(
      finalKit.some((ability) => ability.kind === 'siphon'),
      `stage ${index + 1} final kit needs Siphon`,
    );
    for (const ability of finalKit) {
      if (ability.kind === 'siphon') {
        assert.ok((ability.power ?? 0) > 0 && ability.every > 0 && (ability.windup ?? 0) > 0);
      }
    }
    const signature = finalKit.map((ability) => ability.kind).join('+');
    assert.equal(signatures.has(signature), false, `stage ${index + 1} repeats a milestone kit`);
    signatures.add(signature);
  }
  assert.equal(signatures.size, milestones.length);
});

/* ------------------------------------------------------------------ */
/* 13. Endless Rift                                                    */
/* ------------------------------------------------------------------ */

section('Endless Rift');

test('Endless Rift forces stage 30, no Threat, and does not end at wave 20', () => {
  const state = createRun(defaultSave(), 0, 1280, { endless: true, threat: 5 });
  assert.equal(state.endless, true);
  assert.equal(state.stageIndex, 29);
  assert.equal(state.threat, 0);
  state.spells = [];
  state.enemies = [];
  state.spawnQueue = [];
  state.pendingDrafts = 0;
  state.wave = WAVES_PER_STAGE;
  state.wavesCleared = WAVES_PER_STAGE - 1;
  state.waveState = 'clearing';
  const cleared = stepCollect(state, 1);
  assert.equal(state.phase, 'playing');
  assert.equal(state.result, null);
  assert.equal(state.wavesCleared, WAVES_PER_STAGE);
  assert.equal(state.wave, WAVES_PER_STAGE + 1);
  assert.equal(state.waveState, 'intermission');
  assert.ok(cleared.some((e) => e.type === 'waveClear' && e.wave === WAVES_PER_STAGE));
  assert.equal(cleared.some((e) => e.type === 'runEnd'), false);

  // Wave 21 starts a fresh template (stage wave 1) and spawns foes.
  state.intermission = 0.01;
  const wave21 = stepCollect(state, 60);
  assert.ok(wave21.some((e) => e.type === 'waveStart' && e.wave === WAVES_PER_STAGE + 1 && !e.boss));
  assert.ok(state.enemies.length > 0, 'wave 21 should spawn foes');

  // Boss waves repeat on the 20-wave cycle: wave 25 is a mini-boss wave.
  state.enemies = [];
  state.spawnQueue = [];
  state.wave = 25;
  state.waveState = 'intermission';
  state.intermission = 0.01;
  const wave25 = stepCollect(state, 60);
  assert.ok(wave25.some((e) => e.type === 'waveStart' && e.wave === 25 && e.boss));
  assert.ok(state.enemies.some((e) => e.isBoss && e.bossTier === 'mini'));
});

test('Endless Rift defeat pays the wave bonus and keeps the full wave count', () => {
  const state = createRun(defaultSave(), 29, 1280, { endless: true });
  state.kills = 40;
  state.wavesCleared = 13;
  state.wave = 14;
  const events = forfeitRun(state);
  const result = state.result;
  assert.ok(result);
  assert.equal(result.endless, true);
  assert.equal(result.outcome, 'defeat');
  assert.equal(result.wavesCleared, 13);
  assert.equal(result.waveReached, 14);
  const base = 40 * 2 + 13 * 8;
  assert.equal(result.baseShards, base);
  const bonus = 1 + 0.2 * Math.max(0, 13 - WAVES_PER_STAGE);
  const expected = shardPayout(40, 13, false, state.shardMultiplier * bonus);
  assert.deepEqual({ base: result.baseShards, gained: result.shardsGained }, expected);
  assert.ok(events.some((e) => e.type === 'runEnd' && e.outcome === 'defeat'));

  // A deeper Endless run earns the extra wave bonus.
  const deep = createRun(defaultSave(), 29, 1280, { endless: true });
  deep.kills = 40;
  deep.wavesCleared = 23;
  deep.wave = 24;
  forfeitRun(deep);
  const deepBonus = 1 + 0.2 * (23 - WAVES_PER_STAGE);
  const deepExpected = shardPayout(40, 23, false, deep.shardMultiplier * deepBonus);
  assert.deepEqual(
    { base: deep.result?.baseShards, gained: deep.result?.shardsGained },
    deepExpected,
  );

  // A normal run at the same wave still wins at wave 20.
  const normal = createRun(defaultSave(), 29, 1280, {});
  normal.spells = [];
  normal.enemies = [];
  normal.spawnQueue = [];
  normal.wave = WAVES_PER_STAGE;
  normal.wavesCleared = WAVES_PER_STAGE - 1;
  normal.waveState = 'clearing';
  stepCollect(normal, 1);
  assert.equal(normal.phase, 'victory');
  assert.equal(normal.result?.outcome, 'victory');
  assert.equal(normal.result?.endless, false);
  assert.equal(normal.result?.waveReached, WAVES_PER_STAGE);
  assert.equal(normal.result?.wavesCleared, WAVES_PER_STAGE);
});

test('run snapshots keep Endless Rift state and sentries', () => {
  const state = createRun(defaultSave(), 0, 1280, { endless: true });
  state.spells = [{ id: 'runicSentry', level: 1, cooldown: 0, cooldownMax: 1 }];
  state.critChance = 0;
  addEnemy(state, 360, 400, 4000);
  stepCollect(state, 3);
  assert.equal(state.endless, true);
  assert.equal(state.sentries.length, 1);
  const raw = serializeRun(state, 222);
  const restored = deserializeRun(raw);
  assert.ok(restored);
  assert.equal(restored.state.endless, true);
  assert.equal(restored.state.stageIndex, 29);
  assert.deepEqual(restored.state.sentries, state.sentries);
  // A restored endless snapshot can keep simulating.
  const before = restored.state.time;
  stepGame(restored.state, 0.05, []);
  assert.ok(restored.state.time > before);
});

test('save data keeps the Endless best and unlocks the mode after Stage 30', () => {
  const fresh = defaultSave();
  assert.equal(fresh.endlessBest, 0);
  assert.equal(isEndlessUnlocked(fresh), false);

  const cleared = defaultSave();
  cleared.bestWave[29] = WAVES_PER_STAGE;
  assert.equal(isEndlessUnlocked(cleared), true);

  const recordOnly = defaultSave();
  recordOnly.records[29].threatCleared = 0;
  assert.equal(isEndlessUnlocked(recordOnly), true);

  const notLast = defaultSave();
  notLast.bestWave[28] = WAVES_PER_STAGE;
  assert.equal(isEndlessUnlocked(notLast), false);

  // Export/import round-trips the best wave and keeps the mode unlocked.
  const save = defaultSave();
  save.bestWave[29] = WAVES_PER_STAGE;
  save.records[29].threatCleared = 0;
  save.endlessBest = 17;
  const loaded = importSaveFromJson(exportSave(save));
  assert.equal(loaded.endlessBest, 17);
  assert.equal(isEndlessUnlocked(loaded), true);

  // Old backups without endlessBest load it as 0; bad values clamp safely.
  const old = JSON.parse(exportSave(save)) as Record<string, unknown>;
  delete old.endlessBest;
  assert.equal(importSaveFromJson(JSON.stringify(old)).endlessBest, 0);
  const negative = JSON.parse(exportSave(save)) as Record<string, unknown>;
  negative.endlessBest = -5;
  assert.equal(importSaveFromJson(JSON.stringify(negative)).endlessBest, 0);
  const huge = JSON.parse(exportSave(save)) as Record<string, unknown>;
  huge.endlessBest = 1e12;
  assert.equal(importSaveFromJson(JSON.stringify(huge)).endlessBest, 1e6);
});

/* ------------------------------------------------------------------ */
/* 14. Reference codex                                                 */
/* ------------------------------------------------------------------ */

section('Reference codex');

test('codex helpers record, dedupe, filter, and count entries', () => {
  const codex = emptyCodex();
  assert.deepEqual(codex, { foeIds: [], bossKeys: [], ruleIds: [], spellIds: [] });
  assert.equal(recordFoe(codex, 'imp'), true);
  assert.equal(recordFoe(codex, 'imp'), false);
  assert.equal(recordFoe(codex, 'boss'), false, 'bosses use their own list');
  assert.equal(recordFoe(codex, 'brood'), true);
  assert.equal(recordBoss(codex, bossKey(0, 'mini')), true);
  assert.equal(recordBoss(codex, bossKey(0, 'mini')), false);
  assert.equal(recordBoss(codex, 'not-a-boss'), false);
  assert.equal(recordRule(codex, 'frenzy'), true);
  assert.equal(recordRule(codex, 'frenzy'), false);
  assert.equal(recordRule(codex, 'unknown' as StageRuleId), false);
  assert.equal(recordSpell(codex, 'fireball'), true);
  assert.equal(recordSpell(codex, 'fireball'), false);
  assert.deepEqual(codex.foeIds, ['imp', 'brood']);
  assert.deepEqual(codex.bossKeys, ['ashen-gate:mini']);
  assert.deepEqual(codex.ruleIds, ['frenzy']);
  assert.deepEqual(codex.spellIds, ['fireball']);
  const counts = codexCounts(codex);
  assert.equal(counts.foes, 2);
  assert.equal(counts.bosses, 1);
  assert.equal(counts.rules, 1);
  assert.equal(counts.spells, 1);
  assert.equal(counts.seen, 5);
  assert.equal(
    counts.total,
    FOE_IDS.length + ALL_BOSS_KEYS.length + CODEX_RULE_IDS.length + CODEX_SPELL_IDS.length,
  );
  // The lists match the data tables the engine uses.
  assert.equal(FOE_IDS.length, Object.keys(ENEMIES).length - 1);
  assert.equal(FOE_IDS.includes('boss'), false);
  assert.equal(ALL_BOSS_KEYS.length, STAGES.length * 2);
  assert.equal(new Set(ALL_BOSS_KEYS).size, ALL_BOSS_KEYS.length);
  assert.equal(ALL_BOSS_KEYS[0], bossKey(0, 'mini'));
  assert.equal(ALL_BOSS_KEYS[1], bossKey(0, 'final'));
  assert.equal(ALL_BOSS_KEYS[ALL_BOSS_KEYS.length - 1], bossKey(STAGES.length - 1, 'final'));
  assert.equal(CODEX_RULE_IDS.length, STAGE_RULE_IDS.length);
  assert.equal(CODEX_SPELL_IDS.length, SPELL_IDS.length);
});

test('codex sanitizes saves and old backups load with an empty codex', () => {
  const clean = sanitizeCodex({
    foeIds: ['imp', 'imp', 'boss', 'nope', 5],
    bossKeys: ['ashen-gate:mini', 'bad'],
    ruleIds: ['frenzy', 'bad'],
    spellIds: ['fireball', 'bad'],
  });
  assert.deepEqual(clean.foeIds, ['imp']);
  assert.deepEqual(clean.bossKeys, ['ashen-gate:mini']);
  assert.deepEqual(clean.ruleIds, ['frenzy']);
  assert.deepEqual(clean.spellIds, ['fireball']);
  assert.deepEqual(sanitizeCodex(null), emptyCodex());
  assert.deepEqual(sanitizeCodex('nope'), emptyCodex());

  const save = defaultSave();
  const old = JSON.parse(exportSave(save)) as Record<string, unknown>;
  delete old.codex;
  assert.deepEqual(importSaveFromJson(JSON.stringify(old)).codex, emptyCodex());

  const bad = JSON.parse(exportSave(save)) as Record<string, unknown>;
  bad.codex = { foeIds: 'imp', bossKeys: ['nope'], ruleIds: null, spellIds: ['fireball'] };
  assert.deepEqual(importSaveFromJson(JSON.stringify(bad)).codex, {
    foeIds: [],
    bossKeys: [],
    ruleIds: [],
    spellIds: ['fireball'],
  });

  save.codex = { foeIds: ['imp'], bossKeys: ['ashen-gate:final'], ruleIds: ['frenzy'], spellIds: ['fireball'] };
  assert.deepEqual(importSaveFromJson(exportSave(save)).codex, save.codex);
});

/* ------------------------------------------------------------------ */
/* 15. Ascension shard sink                                            */
/* ------------------------------------------------------------------ */

section('Ascension shard sink');

test('Ascension costs grow and unlock only when the Workshop is full', () => {
  assert.equal(ASCENSION_MAX, 25);
  assert.equal(ascensionCost(0), Math.round(ASCENSION_BASE_COST));
  for (let level = 1; level < ASCENSION_MAX; level++) {
    assert.ok(ascensionCost(level) > ascensionCost(level - 1), `cost must rise at level ${level}`);
  }
  const save = defaultSave();
  assert.equal(workshopComplete(save.upgrades), false);
  assert.equal(ascensionUnlocked(save.upgrades), false);
  // One level short of full keeps Ascension locked.
  for (const def of WORKSHOP_UPGRADES) save.upgrades[def.id] = def.maxLevel;
  save.upgrades.quickening -= 1;
  assert.equal(workshopComplete(save.upgrades), false);
  assert.equal(ascensionUnlocked(save.upgrades), false);
  save.upgrades.quickening += 1;
  assert.equal(workshopComplete(save.upgrades), true);
  assert.equal(ascensionUnlocked(save.upgrades), true);
  assert.equal(ascensionValueText(0), '+0 max wall HP · +0% damage · +0% shards');
  assert.match(ascensionValueText(3), /\+30 max wall HP/);
  assert.ok(ascensionWallBonus(3) > ascensionWallBonus(2));
  assert.ok(ascensionDamageBonus(3) > ascensionDamageBonus(2));
  assert.ok(ascensionShardBonus(3) > ascensionShardBonus(2));
});

test('createRun applies Ascension bonuses and save sanitize clamps Ascension', () => {
  const base = createRun(defaultSave(), 0, 1280, {});
  assert.equal(base.wallMaxHp, WALL_BASE_HP);
  const save = defaultSave();
  save.ascension = 5;
  const ascended = createRun(save, 0, 1280, {});
  assert.equal(ascended.wallMaxHp, WALL_BASE_HP + ascensionWallBonus(5));
  assert.equal(ascended.wallHp, ascended.wallMaxHp);
  assert.ok(near(ascended.damageMult, base.damageMult * (1 + ascensionDamageBonus(5)), 1e-9));
  assert.ok(
    near(ascended.shardMultiplier, base.shardMultiplier * (1 + ascensionShardBonus(5)), 1e-9),
  );
  assert.ok(ascended.wallMaxHp > base.wallMaxHp);
  assert.ok(ascended.damageMult > base.damageMult);
  assert.ok(ascended.shardMultiplier > base.shardMultiplier);

  // Negative values act as zero; huge values clamp on import.
  const low = defaultSave();
  low.ascension = -4;
  assert.equal(createRun(low, 0, 1280, {}).wallMaxHp, base.wallMaxHp);
  const huge = defaultSave();
  huge.ascension = 999;
  assert.equal(importSaveFromJson(exportSave(huge)).ascension, ASCENSION_MAX);
  const neg = JSON.parse(exportSave(huge)) as Record<string, unknown>;
  neg.ascension = -3;
  assert.equal(importSaveFromJson(JSON.stringify(neg)).ascension, 0);
  const old = JSON.parse(exportSave(huge)) as Record<string, unknown>;
  delete old.ascension;
  assert.equal(importSaveFromJson(JSON.stringify(old)).ascension, 0);
  assert.equal(importSaveFromJson(exportSave(save)).ascension, 5);
});

/* ------------------------------------------------------------------ */
/* 16. Endless Rift milestones and best list                           */
/* ------------------------------------------------------------------ */

section('Endless Rift milestones and best list');

test('Endless milestones follow the rule, boss art, boon cycle', () => {
  assert.equal(ENDLESS_MILESTONE_EVERY, 5);
  for (const wave of [-5, 0, 1, 4, 6, 9, 11, 14]) {
    assert.equal(endlessMilestoneAt(wave), null, `wave ${wave} has no milestone`);
  }
  const m5 = endlessMilestoneAt(5);
  assert.ok(m5);
  assert.equal(m5.wave, 5);
  assert.equal(m5.index, 1);
  assert.equal(m5.kind, 'rule');
  assert.equal(m5.rule, 'frenzy');
  assert.ok(m5.title.includes('Frenzy'));
  assert.equal(m5.detail, STAGE_RULES.frenzy.description);

  const m10 = endlessMilestoneAt(10);
  assert.ok(m10 && m10.art);
  assert.equal(m10.kind, 'bossArt');
  assert.equal(m10.rule, undefined);
  assert.ok((m10.art.name ?? '').length > 0);
  assert.ok(m10.title.includes(m10.art.name ?? ''));

  const m15 = endlessMilestoneAt(15);
  assert.ok(m15);
  assert.equal(m15.kind, 'boon');
  assert.equal(m15.rule, undefined);

  const m20 = endlessMilestoneAt(20);
  assert.ok(m20);
  assert.equal(m20.kind, 'rule');
  assert.equal(m20.rule, 'blinking');

  const m25 = endlessMilestoneAt(25);
  assert.ok(m25 && m25.art);
  assert.equal(m25.kind, 'bossArt');
  assert.notEqual(m25.art.name, m10.art.name, 'boss art milestones bring a new art');

  const m30 = endlessMilestoneAt(30);
  assert.ok(m30);
  assert.equal(m30.kind, 'boon');

  const m35 = endlessMilestoneAt(35);
  assert.ok(m35);
  assert.equal(m35.kind, 'rule');
  assert.equal(m35.rule, 'leeching');

  // Boss arts unlock only at boss-art milestones, and only in Endless.
  assert.deepEqual(endlessBossArts(9, true), []);
  assert.deepEqual(endlessBossArts(9, false), []);
  assert.equal(endlessBossArts(10, true).length, 1);
  assert.equal(endlessBossArts(20, true).length, 1);
  assert.equal(endlessBossArts(25, true).length, 2);
  assert.equal(endlessBossArts(40, true).length, 3);
  assert.deepEqual(endlessBossArts(100, false), []);
  assert.equal(endlessBossArts(10, true)[0].name, m10.art.name);
  assert.equal(endlessBossArts(25, true)[1].name, m25.art.name);

  // runRules adds endless rules after the stage rules.
  const state = createRun(defaultSave(), 29, 1280, { endless: true });
  assert.deepEqual(runRules(state), [...STAGES[29].rules]);
  state.endlessRules.push('frenzy', 'warded');
  assert.deepEqual(runRules(state), [...STAGES[29].rules, 'frenzy', 'warded']);
  assert.equal(ruleStacks(runRules(state), 0, 'warded'), 2, 'endless rules stack with stage rules');
});

/** Jumps an Endless Rift run straight to the moment a wave clears. */
function clearEndlessWave(state: GameState, wave: number): SimEvent[] {
  state.phase = 'playing';
  state.draft = null;
  state.wave = wave;
  state.wavesCleared = wave - 1;
  state.waveState = 'clearing';
  state.waveElapsed = 0;
  state.enemies = [];
  state.spawnQueue = [];
  state.pendingDrafts = 0;
  return stepCollect(state, 1);
}

test('Endless milestones apply rules, boss arts, and boon drafts', () => {
  const state = createRun(defaultSave(), 0, 1280, { endless: true });
  state.spells = [];
  state.critChance = 0;

  // Wave 5: a new stage rule.
  const first = clearEndlessWave(state, 5);
  const m5 = first.find((e) => e.type === 'endlessMilestone');
  assert.ok(m5 && m5.type === 'endlessMilestone');
  assert.equal(m5.wave, 5);
  assert.equal(m5.kind, 'rule');
  assert.equal(m5.rule, 'frenzy');
  assert.ok(first.some((e) => e.type === 'waveClear' && e.wave === 5));
  assert.deepEqual(state.endlessRules, ['frenzy']);
  assert.ok(runRules(state).includes('frenzy'));
  assert.equal(state.wave, 6);
  assert.equal(state.waveState, 'intermission');
  assert.equal(state.pendingDrafts, 0);

  // Wave 10: a new boss art.
  const second = clearEndlessWave(state, 10);
  const m10 = second.find((e) => e.type === 'endlessMilestone');
  assert.ok(m10 && m10.type === 'endlessMilestone');
  assert.equal(m10.kind, 'bossArt');
  assert.deepEqual(state.endlessRules, ['frenzy'], 'a boss art milestone adds no rule');
  assert.equal(state.wave, 11);
  assert.equal(state.pendingDrafts, 0);
  const art = endlessBossArts(10, true)[0];
  assert.ok(art);

  // The next boss carries the unlocked art on top of its kit.
  state.wave = 15;
  state.wavesCleared = 14;
  state.waveState = 'intermission';
  state.intermission = 0.01;
  state.spawnQueue = [];
  state.enemies = [];
  stepCollect(state, 80);
  const boss = state.enemies.find((e) => e.isBoss);
  assert.ok(boss, 'wave 15 should bring a mini-boss');
  const baseMini = STAGES[29].bossKits.mini.filter((a) => a.kind !== 'enrage');
  assert.equal(boss.abilities?.length, baseMini.length + 1);
  assert.ok(boss.abilities?.some((a) => a.kind === art.kind && a.name === art.name));
  assert.equal(boss.abilities?.some((a) => a.kind === 'enrage'), false);

  // Wave 15: a boon choice opens a normal draft.
  const third = clearEndlessWave(state, 15);
  const m15 = third.find((e) => e.type === 'endlessMilestone');
  assert.ok(m15 && m15.type === 'endlessMilestone');
  assert.equal(m15.kind, 'boon');
  assert.equal(state.pendingDrafts, 1);
  assert.equal(state.wave, 16);
  const opened = stepCollect(state, 1);
  assert.equal(state.phase, 'levelup');
  assert.equal(state.draft?.length, 3);
  assert.ok(opened.some((e) => e.type === 'levelUp'));
  assert.deepEqual(state.endlessRules, ['frenzy']);
  pickDraft(state, 0);
  assert.equal(state.phase, 'playing');
  assert.equal(state.pendingDrafts, 0);

  // Wave 20: the next rule in the cycle.
  const fourth = clearEndlessWave(state, 20);
  const m20 = fourth.find((e) => e.type === 'endlessMilestone');
  assert.ok(m20 && m20.type === 'endlessMilestone');
  assert.equal(m20.kind, 'rule');
  assert.equal(m20.rule, 'blinking');
  assert.deepEqual(state.endlessRules, ['frenzy', 'blinking']);
});

test('Endless rules stack with stage rules and affect draft healing', () => {
  const factor = Math.max(MIN_WALL_HEAL_FACTOR, 1 - DROWNED_HEAL_CUT_PER_STACK);
  const stackedFactor = Math.max(MIN_WALL_HEAL_FACTOR, 1 - 2 * DROWNED_HEAL_CUT_PER_STACK);
  const state = ruleState(0);
  state.endlessRules = ['drowned'];
  state.wallHp = 40;
  applyDraftCard(state, utilityCard('boon-mend'));
  assert.ok(near(state.wallHp, 40 + 25 * factor, 1e-9));
  assert.ok(state.wallHp < 75, 'the endless rule cuts the heal');

  state.endlessRules.push('drowned');
  state.wallHp = 40;
  applyDraftCard(state, utilityCard('boon-mend'));
  assert.ok(near(state.wallHp, 40 + 25 * stackedFactor, 1e-9));
  assert.equal(ruleStacks(['drowned', 'drowned'], 0, 'drowned'), 2);
});

test('Endless local best list keeps the top five and saves round-trip', () => {
  const entry = (wave: number, date: number, oath: OathId | null = null): EndlessBestEntry => ({
    wave,
    oath,
    date,
  });
  let list: EndlessBestEntry[] = [];
  list = addEndlessBest(list, entry(12, 500));
  list = addEndlessBest(list, entry(30, 100));
  list = addEndlessBest(list, entry(21, 300, 'dawn'));
  list = addEndlessBest(list, entry(30, 50, 'rime'));
  list = addEndlessBest(list, entry(5, 600));
  list = addEndlessBest(list, entry(17, 700));
  assert.equal(list.length, ENDLESS_BEST_LIMIT);
  assert.deepEqual(
    list.map((e) => e.wave),
    [30, 30, 21, 17, 12],
  );
  assert.equal(list[0].date, 50, 'wave ties keep the older run first');
  assert.equal(list[0].oath, 'rime');
  assert.equal(list[2].oath, 'dawn');

  // Save sanitize keeps the list, sorts it, caps it at 5, and sets endlessBest from it.
  const save = defaultSave();
  save.endlessBests = [
    entry(8, 1),
    entry(44, 2, 'embers'),
    entry(19, 3),
    entry(31, 4),
    entry(2, 5),
    entry(27, 6),
    entry(50, 7, 'wards'),
  ];
  save.endlessBest = 0;
  const loaded = importSaveFromJson(exportSave(save));
  assert.equal(loaded.endlessBests.length, 5);
  assert.deepEqual(
    loaded.endlessBests.map((e) => e.wave),
    [50, 44, 31, 27, 19],
  );
  assert.equal(loaded.endlessBests[0].oath, 'wards');
  assert.equal(loaded.endlessBest, 50);

  // Bad list entries are dropped; old saves without the list load empty.
  const dirty = JSON.parse(exportSave(save)) as Record<string, unknown>;
  dirty.endlessBest = 0;
  dirty.endlessBests = [
    { wave: -3, oath: 'x', date: 'no' },
    { wave: 14, oath: 'bad', date: 5 },
    'nope',
    null,
    { wave: 9, oath: 'dawn', date: -1 },
  ];
  const cleaned = importSaveFromJson(JSON.stringify(dirty));
  assert.deepEqual(
    cleaned.endlessBests.map((e) => [e.wave, e.oath, e.date]),
    [
      [14, null, 5],
      [9, 'dawn', 0],
    ],
  );
  assert.equal(cleaned.endlessBest, 14);
  const old = JSON.parse(exportSave(defaultSave())) as Record<string, unknown>;
  delete old.endlessBests;
  assert.deepEqual(importSaveFromJson(JSON.stringify(old)).endlessBests, []);
});

test('run snapshots keep endless rules, boss phase arts, and evolution choice', () => {
  const state = createRun(defaultSave(), 0, 1280, { endless: true });
  state.endlessRules = ['frenzy', 'drowned'];
  state.wallCurseTime = 3;
  state.wallCurseDps = 2.5;
  state.wallCurseTick = 0.25;
  state.spells = [{ id: 'fireball', level: 5, evolution: 'b', cooldown: 0, cooldownMax: 2 }];
  const boss = makeBoss(state, 29, 'final', 1000);
  boss.phase = 2;
  boss.abilities = [...(boss.abilities ?? []), ...boss.phase2Abilities];
  boss.abilityTimers = boss.abilities.map(() => 5);
  boss.phase2Abilities = [];
  const restored = deserializeRun(serializeRun(state, 55));
  assert.ok(restored);
  const s = restored.state;
  assert.deepEqual(s.endlessRules, ['frenzy', 'drowned']);
  assert.equal(s.wallCurseTime, 3);
  assert.equal(s.wallCurseDps, 2.5);
  assert.equal(s.wallCurseTick, 0.25);
  assert.equal(s.spells[0].evolution, 'b');
  const savedBoss = s.enemies.find((e) => e.id === boss.id);
  assert.ok(savedBoss);
  assert.equal(savedBoss.phase, 2);
  assert.equal(savedBoss.abilities?.length, boss.abilities?.length);
  assert.equal(savedBoss.abilityTimers.length, savedBoss.abilities?.length);
  assert.deepEqual(savedBoss.phase2Abilities, []);
  assert.deepEqual(savedBoss.phase3Abilities, boss.phase3Abilities);
});

/* ------------------------------------------------------------------ */
/* 17. Boss phases and new arts                                        */
/* ------------------------------------------------------------------ */

section('Boss phases and new arts');

/** A quiet stage-1 arena with no spells and a small wall for boss tests. */
function bossArena(): GameState {
  const state = createRun(defaultSave(), 0, 1280, {});
  state.spells = [];
  state.enemies = [];
  state.spawnQueue = [];
  state.waveState = 'spawning';
  state.waveElapsed = 0;
  state.intermission = 0;
  state.critChance = 0;
  state.wallHp = 100;
  state.wallMaxHp = 100;
  return state;
}

/** Adds a stationary boss built from a stage kit, with quiet base timers. */
function makeBoss(state: GameState, stageIndex: number, tier: 'mini' | 'final', hp = 1000): Enemy {
  const stage = STAGES[stageIndex];
  const kit = tier === 'mini' ? stage.bossKits.mini : stage.bossKits.final;
  const boss = makeEnemy(state, 'boss', 360, 300, hp);
  boss.isBoss = true;
  boss.bossTier = tier;
  boss.name = tier === 'mini' ? stage.miniBossName : stage.bossName;
  boss.speed = 0;
  boss.radius = 50;
  boss.damage = 10;
  boss.attackTimer = 999;
  boss.attackInterval = 1;
  boss.abilities = kit.filter((a) => a.kind !== 'enrage').map((a) => ({ ...a }));
  boss.abilityTimers = boss.abilities.map(() => 999);
  boss.casting = null;
  boss.enraged = false;
  boss.phase = 1;
  boss.phase2Abilities = stage.bossKits.phase2.map((a) => ({ ...a }));
  boss.phase3Abilities = stage.bossKits.phase3.map((a) => ({ ...a }));
  return boss;
}

test('bosses enter phase 2 at 66% and phase 3 (enraged) at 33%', () => {
  assert.equal(BOSS_PHASE2_AT, 0.66);
  assert.equal(BOSS_PHASE3_AT, 0.33);
  const state = bossArena();
  const boss = makeBoss(state, 0, 'final', 1000);
  const baseCount = boss.abilities?.length ?? 0;
  const p2 = boss.phase2Abilities.length;
  const p3 = boss.phase3Abilities.length;
  assert.ok(baseCount >= 2 && p2 >= 1 && p3 >= 1);

  // Above 66%: still phase 1.
  boss.hp = Math.floor(1000 * 0.7);
  let events = stepCollect(state, 1);
  assert.equal(boss.phase, 1);
  assert.equal(boss.enraged, false);
  assert.equal(boss.abilities?.length, baseCount);
  assert.equal(events.some((e) => e.type === 'bossPhase'), false);

  // Cross 66%: phase 2 adds the phase-2 arts.
  boss.hp = Math.floor(1000 * BOSS_PHASE2_AT);
  events = stepCollect(state, 1);
  assert.equal(boss.phase, 2);
  assert.equal(boss.abilities?.length, baseCount + p2);
  assert.equal(boss.abilityTimers.length, baseCount + p2);
  assert.equal(boss.enraged, false);
  const phase2Event = events.find((e) => e.type === 'bossPhase');
  assert.ok(phase2Event && phase2Event.type === 'bossPhase');
  assert.equal(phase2Event.phase, 2);
  assert.equal(phase2Event.enemyId, boss.id);
  assert.equal(events.some((e) => e.type === 'enrage'), false);

  // Between 66% and 33%: no phase 3 yet.
  boss.hp = Math.floor(1000 * 0.4);
  events = stepCollect(state, 1);
  assert.equal(boss.phase, 2);
  assert.equal(events.some((e) => e.type === 'bossPhase'), false);

  // Cross 33%: phase 3 adds its arts, enrages, and speeds the boss up.
  const attackBefore = boss.attackInterval;
  const speedBefore = boss.speed;
  boss.hp = Math.floor(1000 * BOSS_PHASE3_AT);
  events = stepCollect(state, 1);
  assert.equal(boss.phase, 3);
  assert.equal(boss.enraged, true);
  assert.equal(boss.abilities?.length, baseCount + p2 + p3);
  assert.equal(boss.abilityTimers.length, baseCount + p2 + p3);
  const phase3Event = events.find((e) => e.type === 'bossPhase');
  assert.ok(phase3Event && phase3Event.type === 'bossPhase');
  assert.equal(phase3Event.phase, 3);
  assert.ok(events.some((e) => e.type === 'enrage' && e.enemyId === boss.id));
  assert.ok(near(boss.attackInterval, attackBefore * 0.65, 1e-9));
  assert.ok(near(boss.speed, speedBefore * 1.25, 1e-9));
  assert.equal(boss.abilities?.some((a) => a.kind === 'enrage'), false);

  // A single big hit can cross both thresholds at once.
  const fast = bossArena();
  const quick = makeBoss(fast, 0, 'final', 1000);
  const quickBase = quick.abilities?.length ?? 0;
  quick.hp = 100;
  stepCollect(fast, 1);
  assert.equal(quick.phase, 3);
  assert.equal(quick.enraged, true);
  assert.equal(quick.abilities?.length, quickBase + quick.phase2Abilities.length + quick.phase3Abilities.length);
});

test('mini-bosses also gain phase arts and enrage', () => {
  const state = bossArena();
  const boss = makeBoss(state, 29, 'mini', 1000);
  const base = boss.abilities?.length ?? 0;
  const p2 = boss.phase2Abilities.length;
  const p3 = boss.phase3Abilities.length;
  assert.ok(p2 >= 1 && p3 >= 1);
  boss.hp = 600;
  let events = stepCollect(state, 1);
  assert.equal(boss.phase, 2);
  assert.equal(boss.abilities?.length, base + p2);
  assert.ok(events.some((e) => e.type === 'bossPhase' && e.phase === 2));
  boss.hp = 300;
  events = stepCollect(state, 1);
  assert.equal(boss.phase, 3);
  assert.equal(boss.enraged, true);
  assert.equal(boss.abilities?.length, base + p2 + p3);
  assert.ok(events.some((e) => e.type === 'bossPhase' && e.phase === 3));
  assert.ok(events.some((e) => e.type === 'enrage' && e.enemyId === boss.id));
});

test('a wall curse damages the wall over time and then ends', () => {
  const state = bossArena();
  const boss = makeBoss(state, 0, 'final', 1000);
  boss.abilities = [{ kind: 'curse', every: 5, windup: 0.1, power: 0.5, duration: 2, name: 'Test Curse' }];
  boss.abilityTimers = [0];
  boss.phase2Abilities = [];
  boss.phase3Abilities = [];
  const all: SimEvent[] = [];
  all.push(...stepCollect(state, 4));
  const cast = all.find((e) => e.type === 'bossCast');
  assert.ok(cast && cast.type === 'bossCast');
  assert.equal(cast.kind, 'curse');
  assert.equal(cast.name, 'Test Curse');
  const release = all.find((e) => e.type === 'bossRelease');
  assert.ok(release && release.type === 'bossRelease');
  assert.equal(release.kind, 'curse');
  assert.ok(state.wallCurseTime > 0 && state.wallCurseDps > 0);
  const startHp = state.wallHp;

  // Two seconds of curse: total damage is boss.damage * power = 5, paid in ticks.
  all.push(...stepCollect(state, 44));
  assert.equal(state.wallCurseTime, 0);
  assert.equal(state.wallCurseDps, 0);
  assert.equal(state.wallCurseTick, 0);
  assert.ok(state.wallHp < startHp, 'the curse must hurt the wall');
  assert.ok(state.wallHp >= startHp - 8, `curse budget overshot: wall ${state.wallHp}`);
  assert.ok(state.wallLost);
  const curseHits = all.filter((e) => e.type === 'wallHit');
  assert.ok(curseHits.length >= 3, 'the curse should tick several times');
  assert.equal(all.filter((e) => e.type === 'bossRelease' && e.kind === 'curse').length, 1);

  // After the curse ends the wall stops losing HP to it.
  const afterCurse = state.wallHp;
  stepCollect(state, 30);
  assert.equal(state.wallHp, afterCurse);
});

test('a portal art summons a pack of foes around mid-field', () => {
  const state = bossArena();
  const boss = makeBoss(state, 0, 'final', 1000);
  boss.abilities = [{ kind: 'portal', every: 5, windup: 0.1, count: 3, type: 'knight', name: 'Test Portal' }];
  boss.abilityTimers = [0];
  boss.phase2Abilities = [];
  boss.phase3Abilities = [];
  const events = stepCollect(state, 6);
  const cast = events.find((e) => e.type === 'bossCast');
  assert.ok(cast && cast.type === 'bossCast');
  assert.equal(cast.kind, 'portal');
  const release = events.find((e) => e.type === 'bossRelease');
  assert.ok(release && release.type === 'bossRelease');
  assert.equal(release.kind, 'portal');
  assert.equal(release.radius, 96);
  assert.ok(release.x >= 90 && release.x <= 720 - 90);
  const knights = state.enemies.filter((e) => e.type === 'knight');
  assert.equal(knights.length, 3, 'the portal releases its whole pack at once');
  for (const knight of knights) {
    assert.ok(Math.abs(knight.y - release.y) <= 40, 'portal foes appear near the portal');
    assert.ok(knight.hp > 0 && knight.dead === false);
  }
  assert.equal(events.filter((e) => e.type === 'spawn' && e.enemyType === 'knight').length, 3);
});

/* ------------------------------------------------------------------ */
/* 18. Two evolution choices per spell                                 */
/* ------------------------------------------------------------------ */

section('Two evolution choices per spell');

test('every spell has a valid alternate evolution and stat resolver', () => {
  assert.equal(MAX_SPELL_LEVEL, 5);
  for (const id of SPELL_IDS) {
    const spell = SPELLS[id];
    const alt = spell.altEvolution;
    assert.ok(alt.name.length > 0 && alt.description.length > 0, `${id} alt text`);
    assert.notEqual(alt.name, spell.upgradeNames[3], `${id} alt name must differ from the first`);
    assert.ok(alt.stats.damage > 0 && alt.stats.cooldown > 0, `${id} alt stats`);
    assert.notDeepEqual(alt.stats, spell.levels[4], `${id} alt stats must differ`);
    assert.equal(spellStatsFor(id, 5).damage, spell.levels[4].damage);
    assert.equal(spellStatsFor(id, 5, 'a').damage, spell.levels[4].damage);
    assert.equal(spellStatsFor(id, 5, 'b').damage, alt.stats.damage);
    assert.equal(spellStatsFor(id, 4, 'b').damage, spell.levels[3].damage, 'alt only applies at level 5');
    assert.equal(spellStatsFor(id, 1).damage, spell.levels[0].damage);
    assert.equal(getSpellStats(id, 5, 'b').damage, alt.stats.damage);
    assert.equal(getSpellStats(id, 5, 'a').damage, spell.levels[4].damage);
    assert.equal(spellEvolutionName(id, 'b'), alt.name);
    assert.equal(spellEvolutionName(id, 'a'), spell.upgradeNames[3]);
    assert.equal(spellEvolutionName(id), spell.upgradeNames[3]);
  }
  assert.equal(isSpellEvolved({ level: 4 }), false);
  assert.equal(isSpellEvolved({ level: 5 }), true);
  assert.equal(SPELLS.fireball.altEvolution.stats.radius, 225);
  assert.equal(SPELLS.arcaneBolt.altEvolution.stats.ricochet, 0.7);
  assert.equal(SPELLS.runicSentry.altEvolution.stats.maxSentries, 3);
  assert.equal(SPELLS.runicSentry.altEvolution.stats.projectiles, 1);
});

test('level-4 drafts offer both evolutions and the alt card sets evolution b', () => {
  const state = makeRun();
  state.phase = 'levelup';
  state.spells = [{ id: 'arcaneBolt', level: 4, cooldown: 0, cooldownMax: 1 }];
  const pool = buildDraftPool(state);
  const base = pool.find((card) => card.id === 'upgrade-arcaneBolt-5');
  const alt = pool.find((card) => card.id === 'upgrade-arcaneBolt-5-alt');
  assert.ok(base && alt, 'both evolution cards should be in the pool');
  assert.equal(base.kind, 'evolution');
  assert.equal(alt.kind, 'evolution');
  assert.equal(base.evolution, true);
  assert.equal(alt.evolution, true);
  assert.equal(alt.rarity, 'epic');
  assert.equal(alt.tag, 'Evolution');
  assert.equal(alt.title, SPELLS.arcaneBolt.altEvolution.name);
  assert.equal(alt.description, SPELLS.arcaneBolt.altEvolution.description);
  assert.equal(alt.levelText, 'Arcane Bolt · Lv 4 → 5');
  assert.equal(alt.weight, base.weight);
  const altEffect = alt.effects.find((e) => e.type === 'upgradeSpell');
  assert.ok(altEffect && altEffect.type === 'upgradeSpell');
  assert.equal(altEffect.evolution, 'b');

  applyDraftCard(state, alt);
  const bolt = state.spells.find((s) => s.id === 'arcaneBolt');
  assert.ok(bolt);
  assert.equal(bolt.level, 5);
  assert.equal(bolt.evolution, 'b');
  assert.equal(bolt.cooldownMax, SPELLS.arcaneBolt.altEvolution.stats.cooldown);
  assert.equal(state.pickedCards[0].id, 'upgrade-arcaneBolt-5-alt');
  assert.equal(state.pickedCards[0].evolution, true);
  // At level 5 neither evolution card is offered again.
  const after = buildDraftPool(state);
  assert.equal(after.some((card) => card.id.startsWith('upgrade-arcaneBolt-5')), false);

  // The first evolution card sets evolution 'a' and uses the base stats.
  const other = makeRun();
  other.phase = 'levelup';
  other.spells = [{ id: 'fireball', level: 4, cooldown: 0, cooldownMax: 1 }];
  const baseCard = buildDraftPool(other).find((card) => card.id === 'upgrade-fireball-5');
  assert.ok(baseCard);
  const baseEffect = baseCard.effects.find((e) => e.type === 'upgradeSpell');
  assert.ok(baseEffect && baseEffect.type === 'upgradeSpell');
  assert.equal(baseEffect.evolution, 'a');
  applyDraftCard(other, baseCard);
  const fireball = other.spells.find((s) => s.id === 'fireball');
  assert.equal(fireball?.level, 5);
  assert.equal(fireball?.evolution, 'a');
  assert.equal(fireball?.cooldownMax, SPELLS.fireball.levels[4].cooldown);

  // Alt cooldown caps use alt stats: Runic Sentry 6.4s (base evolution is 7.2s).
  const sentry = makeRun();
  sentry.phase = 'levelup';
  sentry.spells = [{ id: 'runicSentry', level: 4, cooldown: 0, cooldownMax: 1 }];
  const sentryAlt = buildDraftPool(sentry).find((card) => card.id === 'upgrade-runicSentry-5-alt');
  assert.ok(sentryAlt);
  applyDraftCard(sentry, sentryAlt);
  const equipped = sentry.spells.find((s) => s.id === 'runicSentry');
  assert.equal(equipped?.cooldownMax, 6.4);
});

test('alternate evolutions change combat: Arcane Bolt ricochets, Fireball and Sentry differ', () => {
  // Seeker Storm: two bolts, each bounces for 70% damage; the base evolution never bounces.
  const state = combatState('arcaneBolt', 5);
  state.spells[0].evolution = 'b';
  state.mods.boltRicochet = 0;
  const first = addEnemy(state, 360, 400, 500);
  const second = addEnemy(state, 400, 430, 500);
  stepCollect(state, 2);
  const launched = state.playerProjectiles.filter((p) => p.kind === 'bolt');
  assert.equal(launched.length, 2, 'Seeker Storm fires two bolts');
  for (const bolt of launched) {
    assert.ok(bolt.kind === 'bolt');
    assert.equal(bolt.ricochet, 0.7);
  }
  const hits = stepCollect(state, 30).filter(
    (e) => e.type === 'damage' && (e.enemyId === first.id || e.enemyId === second.id),
  );
  assert.ok(hits.length >= 3, 'two direct bolts plus at least one ricochet hit');

  const plain = combatState('arcaneBolt', 5);
  plain.mods.boltRicochet = 0;
  addEnemy(plain, 360, 400, 500);
  addEnemy(plain, 400, 430, 500);
  stepCollect(plain, 2);
  const baseBolts = plain.playerProjectiles.filter((p) => p.kind === 'bolt');
  assert.equal(baseBolts.length, 3, 'Arcane Volley fires three bolts');
  for (const bolt of baseBolts) {
    assert.ok(bolt.kind === 'bolt');
    assert.equal(bolt.ricochet, 0);
  }

  // Solar Flare: a huge blast with no burning pool.
  const flare = combatState('fireball', 5);
  flare.spells[0].evolution = 'b';
  const target = addEnemy(flare, 360, 500, 2000);
  const flareEvents = stepCollect(flare, 45);
  const explosion = flareEvents.find((e) => e.type === 'explosion');
  assert.ok(explosion && explosion.type === 'explosion');
  assert.equal(explosion.radius, SPELLS.fireball.altEvolution.stats.radius);
  assert.equal(explosion.radius, 225);
  assert.equal(flare.firePools.length, 0, 'Solar Flare leaves no burning pool');
  assert.ok(target.hp < 2000, 'Solar Flare should damage the target');

  // Eternal Watch: three sentries at once, each firing one bolt and lasting 16s.
  const sentry = combatState('runicSentry', 5);
  sentry.spells[0].evolution = 'b';
  addEnemy(sentry, 360, 400, 5000);
  stepCollect(sentry, 1);
  assert.equal(sentry.sentries.length, 1);
  assert.equal(sentry.sentries[0].bolts, 1);
  assert.equal(sentry.sentries[0].maxTime, 16);
  for (let count = 2; count <= 4; count++) {
    sentry.spells[0].cooldown = 0;
    stepCollect(sentry, 1);
    assert.equal(sentry.sentries.length, Math.min(3, count));
  }
  assert.equal(sentry.sentries.length, 3, 'Eternal Watch keeps at most 3 sentries');
});

/* ------------------------------------------------------------------ */
/* 19. Ascension perks                                                 */
/* ------------------------------------------------------------------ */

section('Ascension perks');

function pickedUpgrade(id: SpellId, step: number, alt = false): PickedCard {
  const config = SPELLS[id];
  return {
    id: alt ? `upgrade-${id}-${step}-alt` : `upgrade-${id}-${step}`,
    title: alt ? config.altEvolution.name : (config.upgradeNames[step - 2] ?? `Upgrade ${step}`),
    tag: 'Spell',
    icon: config.icon,
    count: 1,
    evolution: step >= 5,
  };
}

/** Clears foes, spells, and wave flow so only the test's own actions run. */
function quietInPlace(state: GameState): GameState {
  state.enemies = [];
  state.spawnQueue = [];
  state.spells = [];
  state.critChance = 0;
  state.waveState = 'intermission';
  state.intermission = 9999;
  return state;
}

/** A run with no wave flow and no summons, for wall-hit tests. */
function quietState(stageIndex = 0, threat = 0): GameState {
  return quietInPlace(ruleState(stageIndex, threat));
}

/** A run pinned to an arena that never sends new waves, keeping its equipped spell. */
function arenaState(spell: SpellId, level: number, oath: OathId | null = null): GameState {
  const state = combatState(spell, level, oath);
  state.waveState = 'intermission';
  state.intermission = 9999;
  return state;
}

function perkRun(level: number, perks: AscensionPerkId[], patch?: (save: SaveData) => void): GameState {
  return createRun(
    makeSave((save) => {
      save.ascension = level;
      save.ascensionPerks = perks;
      patch?.(save);
    }),
    0,
    1280,
    {},
  );
}

/** Adds a foe at the wall, ready to strike on the next step. */
function wallAttacker(state: GameState, damage: number, hp = 500, type: EnemyType = 'imp'): Enemy {
  const attacker = makeEnemy(state, type, state.towerX, state.wallTop - 10, hp);
  attacker.y = state.wallTop - attacker.radius * 0.36;
  attacker.inPosition = true;
  attacker.damage = damage;
  attacker.attackTimer = 0.05;
  attacker.attackInterval = 5;
  return attacker;
}

test('Ascension perk catalog is well formed with a perk every five levels', () => {
  assert.equal(ASCENSION_PERK_EVERY, 5);
  assert.equal(ASCENSION_PERKS.length, 10);
  assert.deepEqual(
    ASCENSION_PERKS.map((perk) => perk.id),
    ['keenEye', 'fleetFingers', 'wallMender', 'secondWind', 'titanBreaker', 'openingHand', 'fieldMedic', 'scholar', 'ironWall', 'shardSense'],
  );
  assert.equal(new Set(ASCENSION_PERKS.map((perk) => perk.id)).size, 10);
  assert.equal(new Set(ASCENSION_PERKS.map((perk) => perk.name)).size, 10);
  for (const perk of ASCENSION_PERKS) {
    assert.equal(ASCENSION_PERK_BY_ID[perk.id], perk);
    assert.ok(perk.name.length > 0 && perk.description.length > 0, `${perk.id} text`);
    assert.equal(isAscensionPerkId(perk.id), true);
  }
  assert.equal(isAscensionPerkId('bogus'), false);
  assert.equal(isAscensionPerkId(null), false);
  assert.equal(isAscensionPerkId(5), false);
});

test('Ascension perk slots, pending count, and offers behave', () => {
  assert.equal(ascensionPerkSlots(-3), 0);
  assert.equal(ascensionPerkSlots(0), 0);
  assert.equal(ascensionPerkSlots(4), 0);
  assert.equal(ascensionPerkSlots(5), 1);
  assert.equal(ascensionPerkSlots(9), 1);
  assert.equal(ascensionPerkSlots(10), 2);
  assert.equal(ascensionPerkSlots(25), 5);
  assert.equal(ascensionPerkSlots(999), 5, 'levels above the cap use the cap');

  assert.equal(pendingAscensionPerks(4, []), 0);
  assert.equal(pendingAscensionPerks(5, []), 1);
  assert.equal(pendingAscensionPerks(5, ['keenEye']), 0);
  assert.equal(pendingAscensionPerks(10, ['keenEye']), 1);
  assert.equal(pendingAscensionPerks(10, ['keenEye', 'keenEye', 'bogus' as AscensionPerkId]), 1);
  assert.equal(pendingAscensionPerks(5, ['keenEye', 'wallMender']), 0, 'extra owned perks never make pending negative');

  // No offers when nothing is pending.
  assert.deepEqual(ascensionPerkOffers(4, []), []);
  assert.deepEqual(ascensionPerkOffers(5, ['keenEye', 'wallMender']), []);

  const first = ascensionPerkOffers(5, [], 3, () => 0);
  assert.deepEqual(first.map((perk) => perk.id), ['keenEye', 'fleetFingers', 'wallMender']);
  const last = ascensionPerkOffers(5, [], 3, () => 0.99);
  assert.deepEqual(last.map((perk) => perk.id), ['shardSense', 'ironWall', 'scholar']);
  const random = ascensionPerkOffers(5, [], 3);
  assert.equal(random.length, 3);
  assert.equal(new Set(random.map((perk) => perk.id)).size, 3, 'offers are different perks');

  const owned: AscensionPerkId[] = ['keenEye', 'wallMender'];
  assert.deepEqual(ascensionPerkOffers(10, owned, 3, () => 0), [], 'two owned perks fill both slots at Ascension 10');
  const excluding = ascensionPerkOffers(15, owned, 3, () => 0);
  assert.deepEqual(excluding.map((perk) => perk.id), ['fleetFingers', 'secondWind', 'titanBreaker']);
  assert.equal(excluding.some((perk) => owned.includes(perk.id)), false, 'owned perks are never offered');
  const allButOne = ascensionPerkOffers(25, ['keenEye'], 20, () => 0);
  assert.equal(allButOne.length, 9, 'offers stop when every unowned perk is listed');
  assert.deepEqual(ascensionPerkOffers(5, [], 0), []);
});

test('sanitizeAscensionPerks cleans and caps perk lists', () => {
  assert.deepEqual(sanitizeAscensionPerks(undefined, 10), []);
  assert.deepEqual(sanitizeAscensionPerks('keenEye', 10), []);
  assert.deepEqual(sanitizeAscensionPerks(['keenEye', 'wallMender'], 4), [], 'no slots below Ascension 5');
  assert.deepEqual(
    sanitizeAscensionPerks(['keenEye', 'keenEye', 'bogus', 7, 'wallMender', 'openingHand'], 10),
    ['keenEye', 'wallMender'],
  );
  assert.deepEqual(
    sanitizeAscensionPerks(['keenEye', 'wallMender', 'openingHand'], 5),
    ['keenEye'],
    'only the first earned slot counts at Ascension 5',
  );
  assert.deepEqual(sanitizeAscensionPerks([], 25), []);
});

test('every Ascension perk changes createRun, and extra perks beyond slots are ignored', () => {
  const none = perkRun(5, []);
  const alone = (id: AscensionPerkId): GameState => perkRun(5, [id]);

  const keen = alone('keenEye');
  assert.ok(near(keen.critChance, CRIT_BASE + 0.04, 1e-9));
  assert.ok(near(keen.critMult, CRIT_MULT_BASE + 0.1, 1e-9));
  assert.equal(keen.cdr, none.cdr);

  const fleet = alone('fleetFingers');
  assert.ok(near(fleet.cdr, 0.04, 1e-9));
  assert.equal(fleet.wallRegen, 0);

  const mender = alone('wallMender');
  assert.equal(mender.wallRegen, 0.5);

  const wind = alone('secondWind');
  assert.ok(near(wind.mods.secondWindFrac, 0.2, 1e-9));
  assert.equal(wind.mods.secondWindUsed, false);

  const titan = alone('titanBreaker');
  assert.ok(near(titan.mods.bossDamage, 0.12, 1e-9));

  const hand = alone('openingHand');
  assert.equal(hand.mods.rerolls, none.mods.rerolls + 2);

  const medic = alone('fieldMedic');
  assert.ok(near(medic.mods.waveHealFrac, 0.02, 1e-9));

  const scholar = alone('scholar');
  assert.ok(near(scholar.mods.xpMult, 1.1, 1e-9));

  const iron = alone('ironWall');
  assert.ok(near(iron.mods.wallDamageMult, 0.96, 1e-9));

  const shard = alone('shardSense');
  assert.ok(near(shard.shardMultiplier, none.shardMultiplier * 1.1, 1e-9));

  // The plain run keeps the unperked values.
  assert.equal(none.wallRegen, 0);
  assert.ok(near(none.critChance, CRIT_BASE, 1e-9));
  assert.ok(near(none.critMult, CRIT_MULT_BASE, 1e-9));
  assert.ok(near(none.mods.wallDamageMult, 1, 1e-9));
  assert.equal(none.mods.secondWindFrac, 0);
  assert.equal(none.mods.rerolls, 0);
  assert.equal(none.mods.bossDamage, 0);

  // Perks need the matching Ascension level.
  const locked = perkRun(4, ['keenEye', 'wallMender', 'openingHand']);
  assert.ok(near(locked.critChance, CRIT_BASE, 1e-9));
  assert.equal(locked.wallRegen, 0);
  assert.equal(locked.mods.rerolls, 0);

  // One slot at Ascension 5: only the first valid perk applies.
  const capped = perkRun(5, ['keenEye', 'wallMender', 'openingHand']);
  assert.ok(near(capped.critChance, CRIT_BASE + 0.04, 1e-9));
  assert.equal(capped.wallRegen, 0);
  assert.equal(capped.mods.rerolls, 0);

  // Duplicates and unknown ids do not use up the one real slot.
  const dupes = perkRun(10, ['keenEye', 'keenEye']);
  assert.ok(near(dupes.critChance, CRIT_BASE + 0.04, 1e-9));
  assert.equal(dupes.wallRegen, 0);
  const junk = perkRun(5, ['bogus' as AscensionPerkId, 'wallMender']);
  assert.equal(junk.wallRegen, 0.5);

  // Ascension 25 grants five slots: only the first five listed perks apply, even if all ten are saved.
  const none25 = perkRun(25, []);
  const firstFive = perkRun(25, ASCENSION_PERKS.map((perk) => perk.id));
  assert.ok(near(firstFive.critChance, CRIT_BASE + 0.04, 1e-9));
  assert.ok(near(firstFive.cdr, 0.04, 1e-9));
  assert.equal(firstFive.wallRegen, 0.5);
  assert.ok(near(firstFive.mods.secondWindFrac, 0.2, 1e-9));
  assert.ok(near(firstFive.mods.bossDamage, 0.12, 1e-9));
  assert.equal(firstFive.mods.rerolls, 0, 'the sixth perk on the list is beyond the five slots');
  assert.ok(near(firstFive.shardMultiplier, none25.shardMultiplier, 1e-9));
  // Shard Sense works alongside four other perks, multiplying on top of Ascension shards.
  const shardFive = perkRun(25, ['keenEye', 'fleetFingers', 'wallMender', 'secondWind', 'shardSense']);
  assert.ok(near(shardFive.shardMultiplier, none25.shardMultiplier * 1.1, 1e-9));
  assert.ok(near(shardFive.mods.xpMult, 1, 1e-9), 'Scholar is not among these five');
  const scholarFive = perkRun(25, ['keenEye', 'fleetFingers', 'wallMender', 'scholar', 'fieldMedic']);
  assert.ok(near(scholarFive.mods.xpMult, 1.1, 1e-9));
  assert.ok(near(scholarFive.mods.waveHealFrac, 0.02, 1e-9));
});

test('Second Wind heals once at 35% wall HP or less, and never on a lethal hit', () => {
  const state = quietInPlace(perkRun(5, ['secondWind']));
  const max = state.wallMaxHp;
  const dmg = Math.round(max * 0.2);
  const attacker = wallAttacker(state, dmg);
  // One hit leaves the wall above 35%: no heal yet.
  state.wallHp = Math.round(max * 0.36) + dmg;
  let events = stepCollect(state, 2);
  assert.equal(events.filter((e) => e.type === 'wallHit').length, 1);
  assert.equal(state.wallHp, Math.round(max * 0.36));
  assert.equal(state.mods.secondWindUsed, false);
  assert.equal(events.some((e) => e.type === 'healWall'), false);

  // The next hit takes the wall to 35% or less: Second Wind restores 20% max HP once.
  attacker.attackTimer = 0.05;
  events = stepCollect(state, 2);
  const beforeHeal = Math.round(max * 0.36) - dmg;
  const afterHeal = Math.min(max, beforeHeal + max * 0.2);
  assert.ok(near(state.wallHp, afterHeal, 1e-9), `wall ${state.wallHp} should be ${afterHeal}`);
  assert.equal(state.mods.secondWindUsed, true);
  const heal = events.find((e): e is Extract<SimEvent, { type: 'healWall' }> => e.type === 'healWall');
  assert.ok(heal, 'Second Wind should emit a healWall event');
  assert.equal(heal.amount, Math.round(afterHeal - beforeHeal));
  assert.equal(heal.x, state.towerX);
  assert.equal(heal.y, state.wallTop - 18);

  // A later hit does not trigger it again.
  attacker.attackTimer = 0.05;
  events = stepCollect(state, 2);
  assert.equal(events.some((e) => e.type === 'healWall'), false);
  assert.ok(near(state.wallHp, afterHeal - dmg, 1e-9));
  assert.equal(state.mods.secondWindUsed, true);

  // A lethal hit never saves the wall.
  const lethal = quietInPlace(perkRun(5, ['secondWind']));
  lethal.wallHp = 5;
  wallAttacker(lethal, 50);
  events = stepCollect(lethal, 2);
  assert.equal(lethal.wallHp, 0);
  assert.equal(lethal.phase, 'defeat');
  assert.equal(lethal.mods.secondWindUsed, false);
  assert.equal(events.some((e) => e.type === 'healWall'), false);
});

test('Iron Wall cuts wall damage by 4%, Wall Mender regenerates, and Field Medic heals on wave clear', () => {
  const plain = quietState();
  wallAttacker(plain, 40);
  stepCollect(plain, 2);
  assert.equal(plain.wallMaxHp - plain.wallHp, 40);

  const iron = quietInPlace(perkRun(5, ['ironWall']));
  assert.ok(near(iron.mods.wallDamageMult, 0.96, 1e-9));
  wallAttacker(iron, 40);
  const ironEvents = stepCollect(iron, 2);
  assert.equal(iron.wallMaxHp - iron.wallHp, 38, 'Iron Wall turns 40 damage into 38');
  const hit = ironEvents.find((e): e is Extract<SimEvent, { type: 'wallHit' }> => e.type === 'wallHit');
  assert.ok(hit && hit.amount === 38);

  const mender = quietInPlace(perkRun(5, ['wallMender']));
  assert.equal(mender.wallRegen, 0.5);
  mender.wallHp = mender.wallMaxHp - 10;
  stepCollect(mender, 20);
  assert.ok(near(mender.wallHp, mender.wallMaxHp - 9.5, 1e-9), `regen wall ${mender.wallHp}`);
  const noMender = quietState();
  noMender.wallHp = noMender.wallMaxHp - 10;
  stepCollect(noMender, 20);
  assert.equal(noMender.wallHp, noMender.wallMaxHp - 10);

  const medic = quietInPlace(perkRun(5, ['fieldMedic']));
  assert.ok(near(medic.mods.waveHealFrac, 0.02, 1e-9));
  medic.wallHp = medic.wallMaxHp - 40;
  medic.wave = 1;
  medic.wavesCleared = 0;
  medic.waveState = 'clearing';
  // A cleared wave restores 2% of maximum Wall HP on top of the existing bonus.
  stepGame(medic, 0.05, []);
  assert.ok(
    near(medic.wallHp, medic.wallMaxHp - 40 + medic.wallMaxHp * 0.02, 1e-9),
    `wave-clear wall ${medic.wallHp} of ${medic.wallMaxHp}`,
  );
});

/* ------------------------------------------------------------------ */
/* 20. Run history, career stats, sharing, and display save fields     */
/* ------------------------------------------------------------------ */

section('Run history, career stats, and sharing');

function hist(patch: Partial<RunHistoryEntry> = {}): RunHistoryEntry {
  return {
    date: 0,
    stageIndex: 0,
    endless: false,
    oath: null,
    threat: 0,
    outcome: 'defeat',
    waveReached: 1,
    wavesCleared: 0,
    kills: 0,
    level: 1,
    duration: 0,
    shards: 0,
    flawless: false,
    spells: [],
    ...patch,
  };
}

const victoryResult: RunResult = {
  outcome: 'victory',
  endless: false,
  stageIndex: 4,
  threat: 2,
  waveReached: 10,
  wavesCleared: 10,
  kills: 123,
  level: 14,
  duration: 272.6,
  baseShards: 100,
  shardsGained: 150,
  flawless: true,
  oath: 'storms',
};

test('historyEntryFromRun maps a RunResult into a clean history entry', () => {
  const entry = historyEntryFromRun(
    victoryResult,
    ['chainLightning', 'arcaneBolt', 'chainLightning', 'not-a-spell' as SpellId],
    1234567,
  );
  assert.deepEqual(entry, {
    date: 1234567,
    stageIndex: 4,
    endless: false,
    oath: 'storms',
    threat: 2,
    outcome: 'victory',
    waveReached: 10,
    wavesCleared: 10,
    kills: 123,
    level: 14,
    duration: 273,
    shards: 150,
    flawless: true,
    spells: ['chainLightning', 'arcaneBolt'],
  });
  const defeat = historyEntryFromRun(
    { ...victoryResult, outcome: 'defeat', stageIndex: 99, threat: 99, duration: 0, flawless: false, oath: null, endless: true },
    [],
    0,
  );
  assert.equal(defeat.outcome, 'defeat');
  assert.equal(defeat.stageIndex, STAGES.length - 1);
  assert.equal(defeat.threat, THREAT_STEPS - 1);
  assert.equal(defeat.endless, true);
  assert.equal(defeat.oath, null);
  assert.deepEqual(defeat.spells, []);
});

test('addHistoryEntry keeps the newest 20 runs, and sanitizeHistory drops bad rows', () => {
  assert.equal(HISTORY_LIMIT, 20);
  let list: RunHistoryEntry[] = [];
  for (let i = 0; i < 25; i++) list = addHistoryEntry(list, hist({ kills: i }));
  assert.equal(list.length, HISTORY_LIMIT);
  assert.equal(list[0].kills, 24, 'newest entry is first');
  assert.equal(list[19].kills, 5, 'oldest entries are dropped');
  assert.deepEqual(addHistoryEntry([hist({ kills: 1 })], hist({ kills: 2 })).map((e) => e.kills), [2, 1]);

  assert.deepEqual(sanitizeHistory('nope'), []);
  assert.deepEqual(sanitizeHistory({ outcome: 'victory' }), []);
  const dirty = sanitizeHistory([
    null,
    42,
    { outcome: 'maybe' },
    {
      outcome: 'victory',
      date: 'x',
      stageIndex: -4,
      endless: 'yes',
      oath: 'nope',
      threat: 99,
      waveReached: 0,
      wavesCleared: -2,
      kills: -5,
      level: 0,
      duration: -9,
      shards: -3,
      flawless: 1,
      spells: ['fireball', 'fireball', 'bogus', 7],
    },
  ]);
  assert.equal(dirty.length, 1);
  assert.deepEqual(dirty[0], {
    date: 0,
    stageIndex: 0,
    endless: false,
    oath: null,
    threat: THREAT_STEPS - 1,
    outcome: 'victory',
    waveReached: 1,
    wavesCleared: 0,
    kills: 0,
    level: 1,
    duration: 0,
    shards: 0,
    flawless: false,
    spells: ['fireball'],
  });
  const many = Array.from({ length: 26 }, (_, i) => hist({ kills: i }));
  const capped = sanitizeHistory(many);
  assert.equal(capped.length, HISTORY_LIMIT);
  assert.equal(capped[0].kills, 0);
  assert.equal(capped[19].kills, 19);
});

test('careerStats totals career numbers and win rates by Oath and spell', () => {
  const save = defaultSave();
  save.totalRuns = 10;
  save.victories = 6;
  save.lifetimeShards = 5000;
  save.endlessBest = 33;
  save.ascension = 10;
  save.records[0] = { threatCleared: 1, flawless: true, bestTime: 200 };
  save.records[2] = { threatCleared: 0, flawless: false, bestTime: 240 };
  save.records[5] = { threatCleared: -1, flawless: false, bestTime: null };
  save.history = [
    hist({ outcome: 'victory', oath: 'embers', spells: ['fireball', 'arcaneBolt'], shards: 100, duration: 200, kills: 50 }),
    hist({ outcome: 'defeat', oath: 'embers', spells: ['fireball'], shards: 20, duration: 60, kills: 10 }),
    hist({ outcome: 'victory', oath: 'rime', spells: ['arcaneBolt'], shards: 80, duration: 150, kills: 30 }),
    hist({ outcome: 'victory', oath: null, spells: [], shards: 0, duration: 10, kills: 0 }),
  ];
  const stats = careerStats(save);
  assert.equal(stats.totalRuns, 10);
  assert.equal(stats.victories, 6);
  assert.ok(near(stats.winRate, 0.6, 1e-12));
  assert.equal(stats.stagesCleared, 2, 'only stages with a cleared Threat count');
  assert.equal(stats.totalStages, STAGES.length);
  assert.equal(stats.flawlessClears, 1);
  assert.equal(stats.fastestVictory, 200, 'only cleared stages count for the fastest time');
  assert.equal(stats.bestEndless, 33);
  assert.equal(stats.ascension, 10);
  assert.equal(stats.lifetimeShards, 5000);
  assert.equal(stats.historyRuns, 4);
  assert.equal(stats.historyWins, 3);
  assert.deepEqual(stats.byOath.embers, { runs: 2, wins: 1 });
  assert.deepEqual(stats.byOath.rime, { runs: 1, wins: 1 });
  assert.deepEqual(stats.byOath.storms, { runs: 0, wins: 0 });
  assert.deepEqual(stats.bySpell.fireball, { runs: 2, wins: 1 });
  assert.deepEqual(stats.bySpell.arcaneBolt, { runs: 2, wins: 2 });
  assert.deepEqual(stats.bySpell.chainLightning, { runs: 0, wins: 0 });
  for (const id of OATH_IDS) assert.ok(stats.byOath[id], `oath ${id} has a row`);
  for (const id of SPELL_IDS) assert.ok(stats.bySpell[id], `spell ${id} has a row`);
  assert.equal(stats.recentShards, 200);
  assert.equal(stats.recentTime, 420);
  assert.equal(stats.recentKills, 90);

  const fresh = careerStats(defaultSave());
  assert.equal(fresh.winRate, 0);
  assert.equal(fresh.fastestVictory, null);
  assert.equal(fresh.stagesCleared, 0);
});

test('historyEntryTitle and share text describe runs and careers', () => {
  const victory = historyEntryFromRun(victoryResult, ['chainLightning'], 123);
  assert.equal(historyEntryTitle(victory), `Stage 5 · ${STAGES[4].name} · Threat II`);
  const text = historyShareText(victory);
  assert.ok(text.includes('Cleared Stage 5'));
  assert.ok(text.includes(STAGES[4].name));
  assert.ok(text.includes('Threat II'));
  assert.ok(text.includes('4:33'));
  assert.ok(text.includes('without a scratch'));
  assert.ok(text.includes('Oath of Storms'));
  assert.ok(text.includes('123 kills · 150 shards'));
  assert.ok(text.endsWith('.'));

  const defeatResult: RunResult = {
    outcome: 'defeat',
    endless: false,
    stageIndex: 0,
    threat: 0,
    waveReached: 3,
    wavesCleared: 2,
    kills: 20,
    level: 4,
    duration: 61.2,
    baseShards: 5,
    shardsGained: 12,
    flawless: false,
    oath: 'embers',
  };
  const defeat = historyEntryFromRun(defeatResult, ['fireball'], 0);
  assert.equal(historyEntryTitle(defeat), `Stage 1 · ${STAGES[0].name}`);
  const defeatText = historyShareText(defeat);
  assert.ok(defeatText.includes(`Fell at wave 3 of Stage 1 (${STAGES[0].name})`));
  assert.ok(defeatText.includes('Oath of Embers'));
  assert.ok(defeatText.includes('20 kills · 12 shards'));
  assert.equal(defeatText.includes('Threat'), false, 'Threat 0 is not printed');

  const endlessResult: RunResult = {
    ...defeatResult,
    endless: true,
    stageIndex: 29,
    threat: 3,
    waveReached: 47,
    wavesCleared: 46,
    kills: 500,
    shardsGained: 300,
    oath: null,
  };
  const endless = historyEntryFromRun(endlessResult, ['fireball'], 0);
  assert.equal(historyEntryTitle(endless), 'Endless Rift');
  const endlessText = historyShareText(endless);
  assert.ok(endlessText.includes('Endless Rift: reached wave 47'));
  assert.ok(endlessText.includes('Threat III'));
  assert.ok(endlessText.includes('500 kills · 300 shards'));

  const save = defaultSave();
  save.totalRuns = 10;
  save.victories = 6;
  save.endlessBest = 33;
  save.ascension = 10;
  save.records[0] = { threatCleared: 1, flawless: true, bestTime: 200 };
  save.records[2] = { threatCleared: 0, flawless: false, bestTime: 240 };
  assert.equal(
    careerShareText(save),
    'Arcane Bastion — 6/10 victories (60%) · 2/30 stages cleared · Endless best wave 33 · Ascension 10.',
  );
});

test('default save adds empty history, no perks, and default display settings', () => {
  const save = defaultSave();
  assert.deepEqual(save.history, []);
  assert.deepEqual(save.ascensionPerks, []);
  assert.deepEqual(save.display, {
    textSize: 'normal',
    highContrast: false,
    reduceEffects: false,
    batterySaver: false,
    shapeCues: false,
  });
  assert.deepEqual(save.display, defaultDisplay());
  assert.notEqual(save.display, defaultDisplay(), 'defaultDisplay returns a fresh object');
});

test('sanitizeDisplay cleans untrusted display settings', () => {
  assert.deepEqual(sanitizeDisplay(undefined), defaultDisplay());
  assert.deepEqual(sanitizeDisplay('nope'), defaultDisplay());
  assert.deepEqual(sanitizeDisplay({}), defaultDisplay());
  assert.deepEqual(
    sanitizeDisplay({ textSize: 'large', highContrast: true, reduceEffects: 'yes', batterySaver: 1, shapeCues: true }),
    { textSize: 'large', highContrast: true, reduceEffects: false, batterySaver: false, shapeCues: true },
  );
  assert.equal(sanitizeDisplay({ textSize: 'xlarge' }).textSize, 'xlarge');
  assert.equal(sanitizeDisplay({ textSize: 'giant' }).textSize, 'normal');
});

test('old saves and bad fields get safe history, perk, and display values', () => {
  const old = JSON.parse(exportSave(defaultSave())) as Record<string, unknown>;
  delete old.history;
  delete old.ascensionPerks;
  delete old.display;
  const migrated = importSaveFromJson(JSON.stringify(old));
  assert.deepEqual(migrated.history, []);
  assert.deepEqual(migrated.ascensionPerks, []);
  assert.deepEqual(migrated.display, defaultDisplay());

  const dirty = JSON.parse(exportSave(defaultSave())) as Record<string, unknown>;
  dirty.ascension = 10;
  dirty.ascensionPerks = ['keenEye', 'keenEye', 'bogus', 'wallMender', 'openingHand'];
  dirty.display = { textSize: 'huge', highContrast: true, reduceEffects: 'true', batterySaver: true, shapeCues: 'no' };
  dirty.history = [
    {
      date: 1000,
      stageIndex: 2,
      endless: false,
      oath: 'embers',
      threat: 1,
      outcome: 'victory',
      waveReached: 10,
      wavesCleared: 10,
      kills: 80,
      level: 12,
      duration: 310,
      shards: 90,
      flawless: true,
      spells: ['fireball', 'fireball', 'bogus', 'arcaneBolt'],
    },
    { outcome: 'lost', kills: 1 },
    'junk',
    { outcome: 'defeat', stageIndex: 99, threat: 99, waveReached: -5, spells: 'nope', oath: 'not-an-oath' },
  ];
  const save = importSaveFromJson(JSON.stringify(dirty));
  assert.deepEqual(save.ascensionPerks, ['keenEye', 'wallMender'], 'perks cap at two slots for Ascension 10');
  assert.deepEqual(save.display, {
    textSize: 'normal',
    highContrast: true,
    reduceEffects: false,
    batterySaver: true,
    shapeCues: false,
  });
  assert.equal(save.history.length, 2);
  assert.equal(save.history[0].outcome, 'victory');
  assert.deepEqual(save.history[0].spells, ['fireball', 'arcaneBolt']);
  assert.equal(save.history[1].outcome, 'defeat');
  assert.equal(save.history[1].stageIndex, STAGES.length - 1);
  assert.equal(save.history[1].threat, THREAT_STEPS - 1);
  assert.equal(save.history[1].oath, null);
  assert.equal(save.history[1].waveReached, 1);
  assert.deepEqual(save.history[1].spells, []);

  // Low Ascension levels cannot keep perks.
  const low = JSON.parse(exportSave(defaultSave())) as Record<string, unknown>;
  low.ascension = 4;
  low.ascensionPerks = ['keenEye', 'wallMender'];
  assert.deepEqual(importSaveFromJson(JSON.stringify(low)).ascensionPerks, []);

  // Round trip keeps history, perks, and display.
  const full = defaultSave();
  full.ascension = 5;
  full.ascensionPerks = ['secondWind'];
  full.display = { textSize: 'xlarge', highContrast: true, reduceEffects: true, batterySaver: true, shapeCues: true };
  full.history = save.history;
  const back = importSaveFromJson(exportSave(full));
  assert.deepEqual(back.ascensionPerks, ['secondWind']);
  assert.deepEqual(back.display, full.display);
  assert.deepEqual(back.history, save.history);
});

testAsync('shareOrCopyText uses the share sheet, falls back to the clipboard, and fails safely', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const setNav = (value: unknown): void => {
    Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
  };
  try {
    setNav(undefined);
    assert.equal(await shareOrCopyText('hello'), 'failed', 'no navigator and no document fails safely');

    setNav({ share: async () => {} });
    assert.equal(await shareOrCopyText('hello'), 'shared');

    setNav({
      share: async () => {
        throw Object.assign(new Error('cancel'), { name: 'AbortError' });
      },
    });
    assert.equal(await shareOrCopyText('hello'), 'cancelled', 'a dismissed share sheet is not an error');

    let copied = '';
    setNav({
      share: async () => {
        throw new Error('no share sheet');
      },
      clipboard: {
        writeText: async (text: string) => {
          copied = text;
        },
      },
    });
    assert.equal(await shareOrCopyText('copy me'), 'copied', 'share failure falls through to clipboard');
    assert.equal(copied, 'copy me');

    setNav({
      clipboard: {
        writeText: async () => {
          throw new Error('denied');
        },
      },
    });
    assert.equal(await shareOrCopyText('hello'), 'failed');
    setNav({});
    assert.equal(await shareOrCopyText('hello'), 'failed');
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
});

test('deserializeRun fills defaults for meter, perk, and new enemy fields and keeps valid ones', () => {
  const state = snapshotState();
  stepCollect(state, 6);
  const burning = state.enemies.find((enemy) => !enemy.dead) ?? addEnemy(state, 360, 500, 500);
  burning.burnDps = 5;
  burning.burnTime = 2;
  burning.burnSource = 'fireball';
  burning.births = 3;
  const calm = addEnemy(state, 220, 520, 500);
  calm.burnDps = 0;
  calm.burnTime = 0;
  calm.burnSource = undefined;
  calm.births = 0;
  state.playerProjectiles.push({
    kind: 'bolt',
    id: 9101,
    x: 100,
    y: 100,
    tx: 200,
    ty: 200,
    targetId: 1,
    speed: 900,
    damage: 10,
    life: 2,
    seed: 1,
    ricochet: 0,
    pierce: 0,
    source: 'runicSentry',
  });
  state.damageBySource = { fireball: 123, thorns: 7 };
  state.mods.wallDamageMult = 0.96;
  state.mods.secondWindFrac = 0.2;
  state.mods.secondWindUsed = true;

  // Valid new fields survive a round trip.
  const kept = deserializeRun(serializeRun(state, 222));
  assert.ok(kept);
  assert.deepEqual(kept.state.damageBySource, { fireball: 123, thorns: 7 });
  assert.equal(kept.state.mods.wallDamageMult, 0.96);
  assert.equal(kept.state.mods.secondWindFrac, 0.2);
  assert.equal(kept.state.mods.secondWindUsed, true);
  const keptBurning = kept.state.enemies.find((enemy) => enemy.id === burning.id);
  assert.ok(keptBurning);
  assert.equal(keptBurning.births, 3);
  assert.equal(keptBurning.burnSource, 'fireball');
  const keptBolt = kept.state.playerProjectiles.find((p) => p.kind === 'bolt' && p.id === 9101);
  assert.ok(keptBolt && keptBolt.kind === 'bolt');
  assert.equal(keptBolt.source, 'runicSentry');

  // Legacy snapshots without the new fields get safe defaults.
  const parsed = JSON.parse(serializeRun(state, 222)) as {
    version: number;
    savedAt: number;
    state: Record<string, unknown>;
  };
  const legacy = parsed.state;
  delete legacy.damageBySource;
  const legacyMods = legacy.mods as Record<string, unknown>;
  delete legacyMods.wallDamageMult;
  delete legacyMods.secondWindFrac;
  delete legacyMods.secondWindUsed;
  for (const enemy of legacy.enemies as Array<Record<string, unknown>>) {
    delete enemy.births;
    delete enemy.burnSource;
  }
  for (const projectile of legacy.playerProjectiles as Array<Record<string, unknown>>) {
    delete projectile.source;
  }
  const legacySnap = deserializeRun(JSON.stringify({ version: 1, savedAt: 222, state: legacy }));
  assert.ok(legacySnap);
  const restored = legacySnap.state;
  assert.deepEqual(restored.damageBySource, {});
  assert.equal(restored.mods.wallDamageMult, 1);
  assert.equal(restored.mods.secondWindFrac, 0);
  assert.equal(restored.mods.secondWindUsed, false);
  const restoredBurning = restored.enemies.find((enemy) => enemy.id === burning.id);
  assert.ok(restoredBurning);
  assert.equal(restoredBurning.burnSource, 'fireball', 'a burning legacy foe credits fireball');
  const restoredCalm = restored.enemies.find((enemy) => enemy.id === calm.id);
  assert.ok(restoredCalm);
  assert.equal(restoredCalm.burnSource, undefined, 'a foe that is not burning gets no burn source');
  for (const enemy of restored.enemies) assert.equal(enemy.births, 0);
  const restoredBolt = restored.playerProjectiles.find((p) => p.kind === 'bolt' && p.id === 9101);
  assert.ok(restoredBolt && restoredBolt.kind === 'bolt');
  assert.equal(restoredBolt.source, 'arcaneBolt');

  // Damaged values are replaced, not trusted.
  const broken = JSON.parse(serializeRun(state, 222)) as {
    version: number;
    savedAt: number;
    state: Record<string, unknown>;
  };
  const bad = broken.state;
  bad.damageBySource = ['fireball'];
  bad.playerProjectiles = [];
  const badMods = bad.mods as Record<string, unknown>;
  badMods.wallDamageMult = 'tough';
  badMods.secondWindFrac = null;
  badMods.secondWindUsed = 'yes';
  for (const enemy of bad.enemies as Array<Record<string, unknown>>) {
    enemy.births = 'many';
    enemy.burnSource = 42;
  }
  const brokenSnap = deserializeRun(JSON.stringify(broken));
  assert.ok(brokenSnap);
  assert.deepEqual(brokenSnap.state.damageBySource, {});
  assert.equal(brokenSnap.state.mods.wallDamageMult, 1);
  assert.equal(brokenSnap.state.mods.secondWindFrac, 0);
  assert.equal(brokenSnap.state.mods.secondWindUsed, false);
  for (const enemy of brokenSnap.state.enemies) {
    assert.equal(enemy.births, 0);
    assert.equal(enemy.burnSource, undefined);
  }
});

/* ------------------------------------------------------------------ */
/* 21. Damage meter                                                    */
/* ------------------------------------------------------------------ */

section('Damage meter');

test('damage meter records, totals, shares, DPS, and labels per source', () => {
  const state = arenaState('fireball', 1);
  assert.deepEqual(state.damageBySource, {});
  assert.deepEqual(emptyDamage(), {});
  assert.equal(totalDamage(state), 0);
  assert.deepEqual(meterRows(state), []);
  assert.equal(sourceShare(state, 'fireball'), 0);

  recordDamage(state, 'fireball', 50);
  recordDamage(state, 'fireball', -5);
  recordDamage(state, 'fireball', 0);
  recordDamage(state, 'fireball', Number.NaN);
  recordDamage(state, 'chainLightning', 150);
  recordDamage(state, 'thorns', 100);
  state.damageBySource.other = 0;
  assert.equal(sourceDamage(state, 'fireball'), 50);
  assert.equal(sourceDamage(state, 'iceNova' as 'fireball'), 0, 'unknown and unrecorded sources read 0');
  assert.equal(totalDamage(state), 300);
  assert.ok(near(sourceShare(state, 'chainLightning'), 0.5, 1e-12));
  assert.ok(near(sourceShare(state, 'thorns'), 1 / 3, 1e-12));

  // DPS divides by elapsed time, with a floor of one second.
  state.time = 10;
  let rows = meterRows(state);
  assert.deepEqual(rows.map((row) => row.source), ['chainLightning', 'thorns', 'fireball'], 'sorted by total, zero rows omitted');
  assert.equal(rows[0].label, 'Chain Lightning');
  assert.equal(rows[0].color, SPELLS.chainLightning.color);
  assert.equal(rows[0].icon, SPELLS.chainLightning.icon);
  assert.equal(rows[0].total, 150);
  assert.equal(rows[0].dps, 15);
  assert.ok(near(rows[0].share, 0.5, 1e-12));
  assert.equal(rows[1].label, 'Runic Thorns');
  assert.equal(rows[1].dps, 10);
  assert.equal(rows[2].label, 'Fireball');
  assert.equal(rows[2].dps, 5);
  assert.ok(near(rows.reduce((sum, row) => sum + row.share, 0), 1, 1e-12));
  state.time = 0.2;
  rows = meterRows(state);
  assert.equal(rows[0].dps, 150, 'DPS uses at least one second of elapsed time');

  // Equal totals keep the fixed spell order, with thorns and other last.
  const ties = arenaState('arcaneBolt', 1);
  ties.time = 1;
  recordDamage(ties, 'other', 40);
  recordDamage(ties, 'runicSigil', 40);
  recordDamage(ties, 'thorns', 40);
  recordDamage(ties, 'arcaneBolt', 40);
  assert.deepEqual(meterRows(ties).map((row) => row.source), ['arcaneBolt', 'runicSigil', 'thorns', 'other']);
  assert.equal(damageSourceLabel('thorns'), 'Runic Thorns');
  assert.equal(damageSourceLabel('other'), 'Other');
  assert.equal(damageSourceLabel('dawnAegis'), 'Dawn Aegis');
  assert.equal(damageSourceLabel('not-a-spell' as 'fireball'), 'Other');
});

test('Arcane Bolt damage is credited to arcaneBolt, and overkill is not counted', () => {
  const state = arenaState('arcaneBolt', 1);
  const enemy = addEnemy(state, 360, 500, 500);
  stepCollect(state, 30);
  assert.ok(enemy.hp < 500, 'the bolt should hit');
  assert.equal(sourceDamage(state, 'arcaneBolt'), 500 - enemy.hp, 'credited damage matches HP lost');
  assert.equal(totalDamage(state), 500 - enemy.hp);
  assert.deepEqual(meterRows(state).map((row) => row.source), ['arcaneBolt']);
  assert.ok(near(sourceShare(state, 'arcaneBolt'), 1, 1e-12));

  // A 5 HP foe hit for 18 credits only 5 (22 steps: the first bolt lands, the second is still in flight).
  const over = arenaState('arcaneBolt', 1);
  const frail = addEnemy(over, 360, 500, 5);
  stepCollect(over, 22);
  assert.equal(frail.dead, true);
  assert.equal(sourceDamage(over, 'arcaneBolt'), 5, 'overkill damage is not recorded');
  assert.equal(totalDamage(over), 5);
});

test('Fireball blast, burn, and pools are credited to fireball', () => {
  const state = arenaState('fireball', 1);
  const enemy = addEnemy(state, 360, 500, 500);
  const events = stepCollect(state, 60);
  assert.ok(events.some((e) => e.type === 'explosion'), 'the fireball should burst');
  assert.ok(events.some((e) => e.type === 'damage' && e.kind === 'burn'), 'the foe should burn');
  assert.ok(enemy.hp < 500);
  assert.equal(enemy.burnSource ?? 'fireball', 'fireball');
  assert.equal(sourceDamage(state, 'fireball'), 500 - enemy.hp, 'blast and burn ticks are both credited');
  assert.deepEqual(meterRows(state).map((row) => row.source), ['fireball']);
});

test('Frost Nova, Dawn Aegis, and Chain Lightning credit their own sources', () => {
  const frost = arenaState('frostNova', 1);
  const f1 = addEnemy(frost, 360, 500, 500);
  const f2 = addEnemy(frost, 150, 500, 500);
  stepCollect(frost, 40);
  assert.ok(f1.hp < 500 && f2.hp < 500, 'the frost ring hits both foes');
  assert.equal(sourceDamage(frost, 'frostNova'), 1000 - f1.hp - f2.hp);
  assert.deepEqual(meterRows(frost).map((row) => row.source), ['frostNova']);

  const dawn = arenaState('dawnAegis', 1);
  const d1 = addEnemy(dawn, 360, 500, 500);
  stepCollect(dawn, 30);
  assert.ok(d1.hp < 500);
  assert.equal(sourceDamage(dawn, 'dawnAegis'), 500 - d1.hp);
  assert.deepEqual(meterRows(dawn).map((row) => row.source), ['dawnAegis']);

  const chain = arenaState('chainLightning', 1);
  const c1 = addEnemy(chain, 360, 500, 500);
  const c2 = addEnemy(chain, 420, 520, 500);
  stepCollect(chain, 8);
  assert.ok(c1.hp < 500 && c2.hp < 500, 'the arc jumps to the second foe');
  assert.equal(sourceDamage(chain, 'chainLightning'), 1000 - c1.hp - c2.hp);
  assert.deepEqual(meterRows(chain).map((row) => row.source), ['chainLightning']);
});

test('Void Lance, Runic Sigil, and Runic Sentry credit their own sources', () => {
  const lance = arenaState('voidLance', 1);
  const a = addEnemy(lance, 360, 500, 500);
  const b = addEnemy(lance, 360, 580, 500);
  const side = addEnemy(lance, 620, 500, 500);
  stepCollect(lance, 6);
  assert.ok(a.hp < 500 && b.hp < 500, 'both foes in the column are struck');
  assert.equal(side.hp, 500, 'a foe outside the column is untouched');
  assert.equal(sourceDamage(lance, 'voidLance'), 1000 - a.hp - b.hp);
  assert.deepEqual(meterRows(lance).map((row) => row.source), ['voidLance']);

  const sigil = arenaState('runicSigil', 1);
  const mark = addEnemy(sigil, 360, 400, 500);
  stepCollect(sigil, 8);
  assert.equal(mark.hp, 500 - 76, 'the sigil blast hits for 76');
  assert.equal(sourceDamage(sigil, 'runicSigil'), 76);
  assert.deepEqual(meterRows(sigil).map((row) => row.source), ['runicSigil']);

  const sentry = arenaState('runicSentry', 1);
  const target = addEnemy(sentry, 360, 400, 8000);
  let sawSentryBolt = false;
  for (let i = 0; i < 90; i++) {
    stepGame(sentry, 0.05, []);
    if (sentry.playerProjectiles.some((p) => p.kind === 'bolt' && p.source === 'runicSentry')) {
      sawSentryBolt = true;
    }
  }
  assert.ok(sawSentryBolt, 'sentry bolts are tagged with the runicSentry source');
  assert.ok(target.hp < 8000, 'the sentry should hit the foe');
  assert.equal(sourceDamage(sentry, 'runicSentry'), 8000 - target.hp, 'only sentry damage is credited');
  assert.deepEqual(meterRows(sentry).map((row) => row.source), ['runicSentry']);
});

test('Runic Thorns credits reflected damage to thorns', () => {
  const state = quietState();
  state.mods.thornsFrac = 0.09;
  const attacker = wallAttacker(state, 20, 200);
  const events = stepCollect(state, 2);
  const reflected = Math.max(1, Math.round(attacker.maxHp * 0.09));
  assert.ok(events.some((e) => e.type === 'wallHit'));
  assert.equal(attacker.hp, 200 - reflected);
  assert.equal(sourceDamage(state, 'thorns'), reflected);
  assert.equal(totalDamage(state), reflected, 'wall damage is not credited to the player meter');
  assert.deepEqual(meterRows(state).map((row) => row.source), ['thorns']);
});

/* ------------------------------------------------------------------ */
/* 22. Mid-run spell stats sheet                                       */
/* ------------------------------------------------------------------ */

section('Mid-run spell stats sheet');

test('spellInfoFor applies run-wide damage, cooldown, crit, and bounce bonuses', () => {
  const state = arenaState('chainLightning', 3);
  state.damageMult = 1.5;
  state.cdr = 0.2;
  state.attackSpeed = 1.25;
  state.critChance = 0.15;
  state.critMult = 2;
  state.mods.chainBonusJumps = 1;
  state.mods.lightningVsSlowed = 0.2;
  state.mods.lightningBounceOnSlowed = 1;
  state.pickedCards.push(
    pickedUpgrade('chainLightning', 2),
    pickedUpgrade('chainLightning', 3),
    pickedUpgrade('chainLightning', 4),
    pickedUpgrade('chainLightning', 5),
  );
  const info = spellInfoFor(state, state.spells[0]);
  const base = spellStatsFor('chainLightning', 3);
  assert.equal(info.id, 'chainLightning');
  assert.equal(info.name, 'Chain Lightning');
  assert.equal(info.level, 3);
  assert.equal(info.maxLevel, 5);
  assert.equal(info.evolved, false);
  assert.equal(info.damagePerHit, base.damage * 1.5);
  assert.ok(near(info.cooldown, effectiveCooldown(state, base.cooldown), 1e-9));
  assert.ok(near(info.cooldown, 1.248, 1e-9));
  assert.equal(info.castDamage, info.damagePerHit);
  assert.ok(near(info.dps, info.castDamage / info.cooldown, 1e-9));
  assert.equal(info.critChance, 0.15);
  assert.equal(info.critMult, 2);
  assert.equal(info.stats.find((row) => row.label === 'Bounces')?.value, '+5 foes', '4 base bounces + 1 from the oath');
  assert.equal(info.stats.find((row) => row.label === 'Jump range')?.value, '245');
  assert.equal(info.stats.some((row) => row.label === 'Escalation'), false, 'level 3 has no escalation yet');
  assert.ok(info.notes.some((note) => note.includes('one cast can hit 6 foes')));
  assert.ok(info.notes.includes('Oath of Storms: +1 jump on every cast.'));
  assert.ok(info.notes.includes('Superconductor: +1 jumps when the first foe is slowed.'));
  assert.ok(info.notes.includes('+20% damage to slowed foes.'));
  assert.ok(info.bonuses.includes('Spell damage ×1.5'));
  assert.ok(info.bonuses.some((line) => line.includes('Critical chance 15%') && line.includes('Critical damage ×2')));
  assert.ok(info.bonuses.some((line) => line.includes('attack speed') && line.includes('cooldown reduction 20%')));
  assert.deepEqual(info.upgrades, ['Forked Arc', 'Overcharge', 'Storm Chain', 'Tempest Crown']);
});

test('spellInfoFor reflects evolution choice, multishot, and upgrade titles', () => {
  const base = arenaState('arcaneBolt', 5);
  base.spells[0].evolution = 'a';
  base.pickedCards.push(pickedUpgrade('arcaneBolt', 5));
  const baseInfo = spellInfoFor(base, base.spells[0]);
  assert.equal(baseInfo.evolved, true);
  assert.equal(baseInfo.evolutionName, SPELLS.arcaneBolt.upgradeNames[3]);
  assert.equal(baseInfo.damagePerHit, 43);
  assert.equal(baseInfo.stats.find((row) => row.label === 'Bolts per cast')?.value, '3');
  assert.equal(baseInfo.stats.find((row) => row.label === 'Pierce')?.value, '+1 foe');
  assert.equal(baseInfo.stats.some((row) => row.label === 'Ricochet'), false);
  assert.equal(baseInfo.castDamage, 43 * 3);
  assert.ok(near(baseInfo.cooldown, 0.58, 1e-9));
  assert.deepEqual(baseInfo.upgrades, ['Arcane Volley']);

  const alt = arenaState('arcaneBolt', 5);
  alt.spells[0].evolution = 'b';
  alt.pickedCards.push(pickedUpgrade('arcaneBolt', 5, true));
  const altInfo = spellInfoFor(alt, alt.spells[0]);
  assert.equal(altInfo.evolved, true);
  assert.equal(altInfo.evolutionName, 'Seeker Storm');
  assert.equal(altInfo.evolutionName, SPELLS.arcaneBolt.altEvolution.name);
  assert.equal(altInfo.damagePerHit, 50);
  assert.equal(altInfo.stats.find((row) => row.label === 'Bolts per cast')?.value, '2');
  assert.equal(altInfo.stats.find((row) => row.label === 'Ricochet')?.value, '70% damage to 1 nearby foe');
  assert.equal(altInfo.stats.some((row) => row.label === 'Pierce'), false, 'Seeker Storm does not pierce');
  assert.equal(altInfo.castDamage, 100);
  assert.deepEqual(altInfo.upgrades, ['Seeker Storm']);

  // Before level 5 the sheet previews the next evolution name.
  const early = arenaState('arcaneBolt', 4);
  assert.equal(spellInfoFor(early, early.spells[0]).evolutionName, 'Arcane Volley');
  const plain = arenaState('arcaneBolt', 1);
  const plainInfo = spellInfoFor(plain, plain.spells[0]);
  assert.equal(plainInfo.evolved, false);
  assert.equal(plainInfo.castDamage, 18);
  assert.deepEqual(plainInfo.upgrades, []);
  assert.ok(plainInfo.notes.includes('No pierce or ricochet. One bolt stops on its target.'));
});

test('spellInfoFor reports sentry, fireball, and Dawn Aegis details', () => {
  const sentry = arenaState('runicSentry', 3);
  const sentryInfo = spellInfoFor(sentry, sentry.spells[0]);
  assert.ok(near(sentryInfo.cooldown, effectiveCooldown(sentry, 8.2), 1e-9));
  assert.equal(sentryInfo.castDamage, 17);
  assert.ok(near(sentryInfo.dps, 17 / 0.48, 1e-9), 'sentry DPS uses its fire interval');
  assert.equal(sentryInfo.stats.find((row) => row.label === 'Fire interval')?.value, '0.48s');
  assert.equal(sentryInfo.stats.find((row) => row.label === 'Sentries at once')?.value, '2');
  assert.equal(sentryInfo.stats.find((row) => row.label === 'Sentry duration')?.value, '10s');
  assert.equal(sentryInfo.stats.find((row) => row.label === 'Bolts per shot')?.value, '1');
  assert.equal(sentryInfo.stats.find((row) => row.label === 'Damage per sentry')?.value, '340 over 10s');
  assert.ok(sentryInfo.notes.some((note) => note.startsWith('DPS is one sentry')));

  const fire = arenaState('fireball', 5);
  fire.damageMult = 2;
  fire.mods.burnMult = 1.25;
  fire.pickedCards.push(pickedUpgrade('fireball', 2), pickedUpgrade('fireball', 5));
  const fireInfo = spellInfoFor(fire, fire.spells[0]);
  assert.equal(fireInfo.damagePerHit, 168);
  assert.equal(fireInfo.castDamage, 168);
  assert.ok(near(fireInfo.cooldown, 1.85, 1e-9));
  assert.equal(fireInfo.stats.find((row) => row.label === 'Blast radius')?.value, '198');
  assert.equal(fireInfo.stats.find((row) => row.label === 'Burn damage')?.value, '65/s for 4.5s');
  assert.equal(fireInfo.stats.find((row) => row.label === 'Burn total')?.value, '293');
  assert.equal(fireInfo.stats.find((row) => row.label === 'Burning pool')?.value, '40/s for 3s');
  assert.deepEqual(fireInfo.upgrades, ['Kindled Core', 'Cataclysm']);
  assert.ok(fireInfo.bonuses.includes('Spell damage ×2'));

  const flare = arenaState('fireball', 5);
  flare.spells[0].evolution = 'b';
  flare.pickedCards.push(pickedUpgrade('fireball', 5, true));
  const flareInfo = spellInfoFor(flare, flare.spells[0]);
  assert.equal(flareInfo.castDamage, 108);
  assert.ok(near(flareInfo.cooldown, 1.9, 1e-9));
  assert.equal(flareInfo.evolutionName, 'Solar Flare');
  assert.equal(flareInfo.stats.some((row) => row.label === 'Burning pool'), false);
  assert.ok(flareInfo.notes.includes('This evolution leaves no burning pool.'));
  assert.deepEqual(flareInfo.upgrades, ['Solar Flare']);

  const dawn4 = arenaState('dawnAegis', 4);
  const dawn4Info = spellInfoFor(dawn4, dawn4.spells[0]);
  assert.equal(dawn4Info.stats.find((row) => row.label === 'Pulse radius')?.value, '740');
  assert.equal(dawn4Info.stats.find((row) => row.label === 'Wall heal')?.value, '13 HP per cast');
  assert.ok(dawn4Info.notes.includes('Each foe struck does not heal the wall with this evolution.'));
  const dawn5 = arenaState('dawnAegis', 5);
  const dawn5Info = spellInfoFor(dawn5, dawn5.spells[0]);
  assert.ok(dawn5Info.stats.some((row) => row.label === 'Heal per foe hit'), 'Sunward Oath heals per hit');
  assert.equal(dawn5Info.evolved, true);
});

test('spellInfoFor reads dealt damage and share from the damage meter', () => {
  const state = arenaState('chainLightning', 1);
  state.damageBySource = { fireball: 300, thorns: 100 };
  const chainInfo = spellInfoFor(state, state.spells[0]);
  assert.equal(chainInfo.damageDealt, 0);
  assert.equal(chainInfo.damageShare, 0);
  assert.equal(chainInfo.runDamage, 400);

  state.spells.push({ id: 'fireball', level: 2, cooldown: 0, cooldownMax: 2 });
  const fireInfo = spellInfoFor(state, state.spells[1]);
  assert.equal(fireInfo.damageDealt, 300);
  assert.ok(near(fireInfo.damageShare, 0.75, 1e-12));
  assert.equal(fireInfo.runDamage, 400);
  assert.equal(fireInfo.level, 2);
});

/* ------------------------------------------------------------------ */
/* 23. New enemies: Rift Bulwark, Dread Banneret, Rift Matron          */
/* ------------------------------------------------------------------ */

section('New foes: Rift Bulwark, Dread Banneret, and Rift Matron');

/** A fresh run placed directly at a wave, with no spells so nothing dies. */
function freshWaveRun(stageIndex: number, wave: number, endless = false): GameState {
  const state = createRun(defaultSave(), stageIndex, 1280, { endless, threat: 0 });
  state.spells = [];
  state.critChance = 0;
  state.wave = wave;
  state.wavesCleared = Math.max(0, wave - 1);
  state.waveState = 'intermission';
  state.intermission = 0.001;
  state.enemies = [];
  state.spawnQueue = [];
  return state;
}

/** Steps one tick into a wave so its spawn queue is built but nothing has spawned yet. */
function queueFor(stageIndex: number, wave: number, endless = false): GameState['spawnQueue'] {
  const state = freshWaveRun(stageIndex, wave, endless);
  stepGame(state, 0.05, []);
  return state.spawnQueue.slice();
}

function assertExtraCounts(
  queue: GameState['spawnQueue'],
  expected: { bulwark?: number; banneret?: number; matron?: number },
  label: string,
): void {
  for (const type of ['bulwark', 'banneret', 'matron'] as const) {
    const want = expected[type] ?? 0;
    const got = queue.filter((order) => order.type === type).length;
    assert.equal(got, want, `${label}: ${type} count`);
  }
  for (let i = 1; i < queue.length; i++) {
    assert.ok(queue[i].at >= queue[i - 1].at, `${label}: spawn queue is sorted by time`);
  }
}

test('new foes have valid configs, art cases, and codex coverage', () => {
  assert.equal(ENEMY_IDS.length, 13);
  assert.equal(Object.keys(ENEMIES).length, 13);
  assert.equal(FOE_IDS.length, 12, 'every foe except the boss has a codex entry');
  for (const id of ['bulwark', 'banneret', 'matron'] as EnemyType[]) {
    assert.ok(ENEMY_IDS.includes(id), `${id} is in ENEMY_IDS`);
    assert.ok((FOE_IDS as string[]).includes(id), `${id} is in the codex foe list`);
    assert.ok(ENEMIES[id].name.length > 0 && ENEMIES[id].description.length > 0, `${id} text`);
    assert.equal(ENEMIES[id].isBoss, undefined, `${id} is a normal foe`);
  }
  assert.equal(ENEMIES.bulwark.shieldPct, 0.55);
  assert.ok(ENEMIES.bulwark.hp > ENEMIES.imp.hp, 'the Bulwark is tougher than an Imp');
  assert.ok(ENEMIES.bulwark.speed < ENEMIES.imp.speed, 'the Bulwark is slower than an Imp');
  assert.equal(ENEMIES.banneret.support, true);
  assert.equal(ENEMIES.banneret.damage, 0);
  assert.equal(ENEMIES.banneret.allyWardPct, 0.18);
  assert.equal(ENEMIES.banneret.allyWardRange, 320);
  assert.equal(ENEMIES.banneret.allyWardTargets, 4);
  assert.equal(ENEMIES.banneret.stopFraction, 0.58);
  assert.equal(ENEMIES.matron.damage, 0);
  assert.equal(ENEMIES.matron.stopFraction, 0.62);
  assert.equal(ENEMIES.matron.birthEvery, 6);
  assert.equal(ENEMIES.matron.birthType, 'imp');
  assert.equal(ENEMIES.matron.birthCount, 2);
  assert.equal(ENEMIES.matron.birthCap, 6);

  // Renderer type tables and draw cases cover all three new foes.
  const renderer = readFileSync('src/render/renderer.ts', 'utf8');
  for (const id of ['bulwark', 'banneret', 'matron']) {
    assert.ok(renderer.includes(`${id}:`), `renderer tables include ${id}`);
  }
  assert.ok(renderer.includes('setDisplayOptions'), 'renderer keeps the comfort options API');
  const enemyArt = readFileSync('src/render/enemies.ts', 'utf8');
  for (const id of ['bulwark', 'banneret', 'matron']) {
    assert.ok(enemyArt.includes(`case '${id}'`), `drawEnemy has a case for ${id}`);
  }
});

test('Rift Bulwark spawns behind a rune shield stacked on rule wards', () => {
  // First stage that adds Bulwarks (index 8+) and carries the Rift Ward rule.
  const wardedStage = STAGES.findIndex((stage, i) => i >= 8 && stage.rules.includes('warded'));
  assert.ok(wardedStage >= 8, 'expected a Bulwark stage with the Rift Ward rule');
  const state = freshWaveRun(wardedStage, 2);
  let bulwark: Enemy | undefined;
  const events: SimEvent[] = [];
  for (let i = 0; i < 100 && !bulwark; i++) {
    const stepEvents: SimEvent[] = [];
    stepGame(state, 0.05, stepEvents);
    events.push(...stepEvents);
    bulwark = state.enemies.find((enemy) => enemy.type === 'bulwark');
  }
  assert.ok(bulwark, 'a Rift Bulwark should spawn in wave 2');
  assert.ok(events.some((e) => e.type === 'spawn' && e.enemyType === 'bulwark'));
  const stacks = ruleStacks(runRules(state), state.threat, 'warded');
  assert.ok(stacks >= 1, 'the stage carries the Rift Ward rule');
  const ruleWard = Math.round(bulwark.maxHp * WARDED_FRACTION_PER_STACK * stacks);
  const shield = Math.round(bulwark.maxHp * 0.55);
  assert.ok(ruleWard > 0 && shield > 0);
  assert.equal(bulwark.ward, ruleWard + shield, 'shield adds to the rule ward');
  assert.equal(bulwark.wardMax, ruleWard + shield);
  assert.equal(bulwark.wardTime, 0, 'the shield never expires on its own');
  assert.equal(ENEMIES.bulwark.shieldPct, 0.55);
});

test('Dread Banneret wards up to four nearby allies, skips bosses and far foes, and never heals HP', () => {
  const state = quietState();
  const banneret = makeEnemy(state, 'banneret', 360, 300, 500);
  banneret.attackTimer = 0.05;
  const nearA = makeEnemy(state, 'imp', 360, 400, 500);
  nearA.hp = 200;
  const nearB = makeEnemy(state, 'knight', 500, 300, 500);
  const nearC = makeEnemy(state, 'imp', 300, 500, 500);
  const nearD = makeEnemy(state, 'imp', 420, 450, 500);
  const nearE = makeEnemy(state, 'imp', 380, 470, 500);
  const far = makeEnemy(state, 'imp', 360, 900, 500);
  const boss = makeEnemy(state, 'boss', 400, 350, 1000);
  boss.isBoss = true;
  boss.attackTimer = 999;
  const near = [nearA, nearB, nearC, nearD, nearE];
  const wallBefore = state.wallHp;
  const pulse = (): SimEvent[] => {
    banneret.attackTimer = 0.05;
    return stepCollect(state, 2);
  };

  // Pulse 1: the four nearest non-boss allies get a 18% max-HP ward.
  let events = pulse();
  const expectedWard = Math.round(500 * 0.18);
  assert.equal(expectedWard, 90);
  assert.equal(near.filter((ally) => ally.ward > 0).length, 4, 'exactly four allies are warded');
  for (const ally of [nearA, nearB, nearD, nearE]) {
    assert.equal(ally.ward, expectedWard, `${ally.type} at (${ally.x}, ${ally.y}) should be warded`);
    assert.equal(ally.wardMax, expectedWard);
    assert.equal(ally.wardTime, 0);
    assert.equal(ally.hp, ally.id === nearA.id ? 200 : 500, 'the pulse never heals HP');
  }
  assert.equal(nearC.ward, 0, 'the farthest ally is left out of the first pulse');
  assert.equal(far.ward, 0, 'allies outside 320 range are skipped');
  assert.equal(boss.ward, 0, 'bosses never receive the ward');
  assert.equal(boss.wardMax, 0);
  const rings = events.filter((e): e is Extract<SimEvent, { type: 'healPulse' }> => e.type === 'healPulse');
  assert.equal(rings.length, 1, 'one ring marks the pulse');
  assert.equal(rings[0].x, banneret.x);
  assert.equal(rings[0].y, banneret.y);
  assert.equal(rings[0].radius, 320);
  assert.equal(banneret.hp, 500);
  assert.equal(banneret.inPosition, false, 'the Banneret stays in the back line');
  assert.equal(state.wallHp, wallBefore);
  assert.equal(events.some((e) => e.type === 'wallHit'), false);

  // Pulse 2: the last unwarded ally is filled in.
  events = pulse();
  assert.equal(nearC.ward, expectedWard);
  assert.equal(events.filter((e) => e.type === 'healPulse').length, 1);

  // Pulse 3: a chipped ward is raised back to the target value.
  nearA.ward = 5;
  events = pulse();
  assert.equal(nearA.ward, expectedWard, 'a depleted ward is topped up');
  assert.equal(events.filter((e) => e.type === 'healPulse').length, 1);

  // Pulse 4: every eligible ally is already warded, so nothing happens.
  events = pulse();
  assert.equal(events.filter((e) => e.type === 'healPulse').length, 0, 'no ring when no ally gains a ward');
  assert.equal(events.some((e) => e.type === 'wallHit'), false);
  assert.equal(far.ward, 0);
  assert.equal(boss.ward, 0);
  assert.equal(state.wallHp, wallBefore);
});

test('Rift Matron births two imps every six seconds up to six, then stops', () => {
  const state = quietState();
  const matron = makeEnemy(state, 'matron', 360, 850, 600);
  matron.attackTimer = 0.05;
  const stopY = 1280 * 0.62;
  const pulse = (): SimEvent[] => {
    matron.attackTimer = 0.05;
    return stepCollect(state, 2);
  };
  const imps = (): Enemy[] => state.enemies.filter((enemy) => enemy.type === 'imp' && !enemy.dead);

  // Pulse 1: two imps appear beside the Matron, which stops at its back-line spot.
  let events = pulse();
  assert.ok(near(matron.y, stopY, 1e-9), 'the Matron stops at 62% of the field height');
  assert.equal(matron.inPosition, true);
  assert.equal(matron.births, 2);
  assert.equal(imps().length, 2, 'two imps join the field');
  assert.equal(state.enemies.length, 3, 'the Matron and two imps share the field');
  for (const imp of imps()) {
    assert.equal(imp.dead, false);
    assert.ok(imp.hp > 0 && imp.maxHp > 0, 'birthed imps are real foes');
    assert.ok(Math.abs(imp.x - matron.x) <= 60, 'imps appear beside the Matron');
    assert.ok(Math.abs(imp.y - matron.y) <= 40, 'imps appear near the Matron');
    assert.equal(imp.births, 0);
  }
  assert.equal(events.filter((e) => e.type === 'spawn' && e.enemyType === 'imp').length, 2);
  const birthRing = events.find((e): e is Extract<SimEvent, { type: 'healPulse' }> => e.type === 'healPulse');
  assert.ok(birthRing, 'a ring marks the birth');
  assert.equal(birthRing.x, matron.x);
  assert.equal(state.wallHp, state.wallMaxHp, 'the Matron never hits the wall');

  // Pulses 2 and 3 bring the total to six.
  pulse();
  assert.equal(matron.births, 4);
  assert.equal(imps().length, 4);
  pulse();
  assert.equal(matron.births, 6);
  assert.equal(imps().length, 6);

  // Pulse 4 is capped: no more spawns and no ring.
  events = pulse();
  assert.equal(matron.births, 6);
  assert.equal(imps().length, 6);
  assert.equal(events.filter((e) => e.type === 'spawn' && e.enemyType === 'imp').length, 0);
  assert.equal(events.filter((e) => e.type === 'healPulse').length, 0);

  // Even placed at the wall, the Matron walks back to its spot and never melees.
  matron.attackTimer = 5;
  matron.y = state.wallTop - 10;
  const wallBefore = state.wallHp;
  events = stepCollect(state, 1);
  assert.ok(near(matron.y, stopY, 1e-9));
  assert.equal(state.wallHp, wallBefore);
  assert.equal(events.some((e) => e.type === 'wallHit'), false);
});

test('extra campaign foes join waves only from their stage thresholds', () => {
  // Stage 8 (stage 9) has Bulwarks only.
  assertExtraCounts(queueFor(7, 2), {}, 'stage 8 wave 2');
  assertExtraCounts(queueFor(7, 8), {}, 'stage 8 wave 8');
  assertExtraCounts(queueFor(8, 1), {}, 'stage 9 wave 1');
  assertExtraCounts(queueFor(8, 2), { bulwark: 1 }, 'stage 9 wave 2');
  assertExtraCounts(queueFor(8, 3), {}, 'stage 9 wave 3');
  assertExtraCounts(queueFor(8, 4), {}, 'stage 9 wave 4');
  assertExtraCounts(queueFor(8, 5), {}, 'stage 9 wave 5');
  assertExtraCounts(queueFor(8, 6), { bulwark: 1 }, 'stage 9 wave 6');
  assertExtraCounts(queueFor(8, 7), {}, 'stage 9 wave 7');
  assertExtraCounts(queueFor(8, 8), { bulwark: 2 }, 'stage 9 wave 8');
  assertExtraCounts(queueFor(8, 9), {}, 'stage 9 wave 9');
  assertExtraCounts(queueFor(8, 10), {}, 'stage 9 wave 10');
  assertExtraCounts(queueFor(8, 11), {}, 'stage 9 wave 11');
  assertExtraCounts(queueFor(8, 12), { bulwark: 1 }, 'stage 9 wave 12');
  assertExtraCounts(queueFor(8, 15), {}, 'stage 9 wave 15 (mini-boss)');
  assertExtraCounts(queueFor(8, 16), { bulwark: 1 }, 'stage 9 wave 16');
  assertExtraCounts(queueFor(8, 18), { bulwark: 2 }, 'stage 9 wave 18');
  assertExtraCounts(queueFor(8, 20), {}, 'stage 9 wave 20 (final boss)');
  assertExtraCounts(queueFor(8, 21), {}, 'stage 9 wave 21 returns to slot 1');

  // Stages 14-19 add Dread Bannerets, still no Matrons.
  assertExtraCounts(queueFor(13, 3), {}, 'stage 14 wave 3');
  assertExtraCounts(queueFor(13, 2), { bulwark: 1 }, 'stage 14 wave 2');
  assertExtraCounts(queueFor(14, 3), { banneret: 1 }, 'stage 15 wave 3');
  assertExtraCounts(queueFor(14, 7), { banneret: 1 }, 'stage 15 wave 7');
  assertExtraCounts(queueFor(14, 9), { banneret: 1 }, 'stage 15 wave 9');
  assertExtraCounts(queueFor(14, 8), { bulwark: 2 }, 'stage 15 wave 8');
  assertExtraCounts(queueFor(14, 4), {}, 'stage 15 wave 4');
  assertExtraCounts(queueFor(14, 1), {}, 'stage 15 wave 1');
  assertExtraCounts(queueFor(14, 5), {}, 'stage 15 wave 5');
  assertExtraCounts(queueFor(14, 10), {}, 'stage 15 wave 10');
  assertExtraCounts(queueFor(14, 13), { banneret: 1 }, 'stage 15 wave 13');
  assertExtraCounts(queueFor(14, 15), {}, 'stage 15 wave 15 (mini-boss)');
  assertExtraCounts(queueFor(14, 17), { banneret: 1 }, 'stage 15 wave 17');
  assertExtraCounts(queueFor(14, 18), { bulwark: 2 }, 'stage 15 wave 18');
  assertExtraCounts(queueFor(14, 19), { banneret: 1 }, 'stage 15 wave 19');
  assertExtraCounts(queueFor(14, 20), {}, 'stage 15 wave 20 (final boss)');
  assertExtraCounts(queueFor(19, 4), {}, 'stage 20 wave 4');
  assertExtraCounts(queueFor(19, 8), { bulwark: 2 }, 'stage 20 wave 8');

  // Stages 21+ add Rift Matrons on slots 4 and 8.
  assertExtraCounts(queueFor(20, 1), {}, 'stage 21 wave 1');
  assertExtraCounts(queueFor(20, 2), { bulwark: 1 }, 'stage 21 wave 2');
  assertExtraCounts(queueFor(20, 3), { banneret: 1 }, 'stage 21 wave 3');
  assertExtraCounts(queueFor(20, 4), { matron: 1 }, 'stage 21 wave 4');
  assertExtraCounts(queueFor(20, 5), {}, 'stage 21 wave 5');
  assertExtraCounts(queueFor(20, 6), { bulwark: 1 }, 'stage 21 wave 6');
  assertExtraCounts(queueFor(20, 7), { banneret: 1 }, 'stage 21 wave 7');
  assertExtraCounts(queueFor(20, 8), { bulwark: 2, matron: 1 }, 'stage 21 wave 8');
  assertExtraCounts(queueFor(20, 9), { banneret: 1 }, 'stage 21 wave 9');
  assertExtraCounts(queueFor(20, 10), {}, 'stage 21 wave 10');
  assertExtraCounts(queueFor(20, 13), { banneret: 1 }, 'stage 21 wave 13');
  assertExtraCounts(queueFor(20, 14), { matron: 1 }, 'stage 21 wave 14');
  assertExtraCounts(queueFor(20, 15), {}, 'stage 21 wave 15 (mini-boss)');
  assertExtraCounts(queueFor(20, 16), { bulwark: 1 }, 'stage 21 wave 16');
  assertExtraCounts(queueFor(20, 18), { bulwark: 2, matron: 1 }, 'stage 21 wave 18');
  assertExtraCounts(queueFor(20, 20), {}, 'stage 21 wave 20 (final boss)');

  // The last stage fills every eligible slot and keeps boss waves clean.
  assertExtraCounts(queueFor(29, 2), { bulwark: 1 }, 'stage 30 wave 2');
  assertExtraCounts(queueFor(29, 3), { banneret: 1 }, 'stage 30 wave 3');
  assertExtraCounts(queueFor(29, 4), { matron: 1 }, 'stage 30 wave 4');
  assertExtraCounts(queueFor(29, 6), { bulwark: 1 }, 'stage 30 wave 6');
  assertExtraCounts(queueFor(29, 7), { banneret: 1 }, 'stage 30 wave 7');
  assertExtraCounts(queueFor(29, 8), { bulwark: 2, matron: 1 }, 'stage 30 wave 8');
  assertExtraCounts(queueFor(29, 9), { banneret: 1 }, 'stage 30 wave 9');
  for (const wave of [1, 5, 10, 11, 15, 20]) {
    assertExtraCounts(queueFor(29, wave), {}, `stage 30 wave ${wave}`);
  }
});

test('Endless Rift reuses the wave slots for extra foes', () => {
  // Endless forces stage 30 (index 29), where all three extras are unlocked.
  assertExtraCounts(queueFor(29, 11, true), {}, 'endless wave 11 (slot 11)');
  assertExtraCounts(queueFor(29, 12, true), { bulwark: 1 }, 'endless wave 12 (slot 12)');
  assertExtraCounts(queueFor(29, 13, true), { banneret: 1 }, 'endless wave 13 (slot 13)');
  assertExtraCounts(queueFor(29, 14, true), { matron: 1 }, 'endless wave 14 (slot 14)');
  assertExtraCounts(queueFor(29, 15, true), {}, 'endless wave 15 (slot 15, mini-boss)');
  assertExtraCounts(queueFor(29, 16, true), { bulwark: 1 }, 'endless wave 16 (slot 16)');
  assertExtraCounts(queueFor(29, 17, true), { banneret: 1 }, 'endless wave 17 (slot 17)');
  assertExtraCounts(queueFor(29, 18, true), { bulwark: 2, matron: 1 }, 'endless wave 18 (slot 18)');
  assertExtraCounts(queueFor(29, 19, true), { banneret: 1 }, 'endless wave 19 (slot 19)');
  assertExtraCounts(queueFor(29, 20, true), {}, 'endless wave 20 (slot 20, final boss)');
  assertExtraCounts(queueFor(29, 21, true), {}, 'endless wave 21 (slot 1 again)');
  assertExtraCounts(queueFor(29, 22, true), { bulwark: 1 }, 'endless wave 22 (slot 2 again)');
});

/* ------------------------------------------------------------------ */
/* 24. UI hooks for the new features (static source checks)            */
/* ------------------------------------------------------------------ */

section('UI hooks for new features (static)');

test('UI source exposes the new controls, screens, modals, tips, and comfort hooks', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  const icons = readFileSync('src/ui/icons.ts', 'utf8');

  // Spell stats sheet, damage meter, Records screen, and share buttons.
  for (const marker of [
    'data-action="spell-info"',
    'data-action="toggle-meter"',
    'id="run-meter-toggle"',
    'id="run-meter-panel"',
    'data-action="share-result"',
    'data-action="share-career"',
    'data-action="share-run"',
    'data-screen="records"',
    "'spellInfo'",
    "'ascensionPerk'",
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  for (const fn of ['spellInfoFor', 'meterRows', 'careerStats', 'historyEntryFromRun', 'addHistoryEntry', 'shareOrCopyText', 'historyShareText', 'careerShareText']) {
    assert.ok(app.includes(fn), `app.ts should use ${fn}`);
  }
  for (const marker of ['records:', 'share:', 'meter:']) {
    assert.ok(icons.includes(marker), `icons.ts should include ${marker}`);
  }

  // Display and comfort settings.
  for (const marker of [
    'data-action="set-text-size"',
    "value: 'normal'",
    "value: 'large'",
    "value: 'xlarge'",
    'data-action="toggle-display"',
    "key: 'highContrast'",
    "key: 'reduceEffects'",
    "key: 'batterySaver'",
    "key: 'shapeCues'",
    'setDisplayOptions',
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  for (const marker of [
    'html[data-text-size="large"]',
    'html[data-text-size="xlarge"]',
    'html[data-contrast="high"]',
    'html[data-calm="on"]',
    'html[data-battery="on"]',
    '.run-meter',
  ]) {
    assert.ok(css.includes(marker), `styles.css should include ${marker}`);
  }

  // Ascension perk controls.
  for (const marker of ['data-action="open-ascension-perks"', 'data-action="pick-ascension-perk"', 'ascensionPerkOffers', 'pendingAscensionPerks']) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }

  // Guided first-run tips.
  for (const id of ['first-target', 'first-draft', 'first-boss', 'threat-unlocked', 'ascension-unlocked', 'first-endless']) {
    assert.ok(app.includes(`'${id}'`), `app.ts should define tip ${id}`);
  }
  for (const id of ['healer', 'brood', 'wraith', 'reroll']) {
    assert.ok(app.includes(`'${id}'`), `existing tip ${id} should remain`);
  }
});

/* ------------------------------------------------------------------ */
/* 25. Run flow fixes: Oath setup, summary meter, Oath spell upgrade   */
/* ------------------------------------------------------------------ */

section('Run flow fixes: Oath setup, summary meter, Oath spell upgrade');

test('Picking the Oath spell as the second spell starts it at level 2', () => {
  const save = makeSave((s) => {
    s.upgrades.attunement = 1;
    s.upgrades.focus = 1;
  });
  for (const id of OATH_IDS) {
    const spellId = OATHS[id].spellId;
    const state = createRun(save, 0, 1280, { secondSpell: spellId, oath: id });
    const owned = state.spells.filter((s) => s.id === spellId);
    assert.equal(owned.length, 1, `${id}: the Oath spell must stay in one slot`);
    assert.equal(owned[0].level, 2, `${id}: the Oath spell must start at level 2`);
    assert.equal(state.spells.length, 2, `${id}: Arcane Bolt plus the upgraded Oath spell`);
  }
  // Picking another spell keeps it at level 1 and gives three spells.
  const other = createRun(save, 0, 1280, { secondSpell: 'runicSigil', oath: 'storms' });
  assert.deepEqual(
    other.spells.map((s) => `${s.id}:${s.level}`),
    ['arcaneBolt:1', 'runicSigil:1', 'chainLightning:1'],
  );
});

test('Summary shows the damage meter and Next Stage opens the Oath picker', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  for (const marker of [
    'summaryMeterTemplate',
    'class="summary-meter"',
    "this.beginRunSetup(stage, 'summary')",
    "this.beginEndlessSetup('summary')",
    "backToSummary ? 'summary' : null",
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  assert.ok(css.includes('.summary-meter'), 'styles.css should include .summary-meter');
});

test('Second spell setup marks the Oath spell as a Level 2 upgrade', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  for (const marker of [
    'Oath spell upgrade',
    'is-upgrade',
    'Level 1 → 2',
    'upgradeNames[0]',
    'upgradeDescriptions[0]',
    'this.setup?.oath',
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  assert.ok(css.includes('.spell-choice.is-upgrade'), 'styles.css should style .spell-choice.is-upgrade');
});

/* ------------------------------------------------------------------ */
/* 26. 20 waves, defeat review, buy max, and the share card            */
/* ------------------------------------------------------------------ */

section('20 waves, defeat review, buy max, and the share card');

test('every stage has 20 waves and old saves keep their cleared stages', () => {
  assert.equal(WAVES_PER_STAGE, 20);
  assert.equal(STAGES.length, 30);
  for (const stage of STAGES) assert.equal(stage.waves.length, 20, `${stage.id} waves`);
  const legacy = importSaveFromJson(
    JSON.stringify({
      version: 1,
      shards: 0,
      unlockedStage: 29,
      selectedStage: 29,
      upgrades: {},
      bestWave: STAGES.map((_, i) => (i === 29 ? 10 : 0)),
      records: [],
    }),
  );
  assert.equal(legacy.version, 2);
  assert.equal(legacy.bestWave[29], 20, 'an old 10/10 clear stays cleared');
  assert.equal(isEndlessUnlocked(legacy), true, 'Endless Rift stays open after the update');
  // A new save that reached wave 10 of 20 is not treated as a clear.
  const partial = importSaveFromJson(
    JSON.stringify({
      version: 2,
      shards: 0,
      unlockedStage: 0,
      selectedStage: 0,
      upgrades: {},
      bestWave: [10],
      records: [],
    }),
  );
  assert.equal(partial.bestWave[0], 10);
});

test('defeat review names the top wall breakers, the worst wave, and a tip', () => {
  const state = createRun(defaultSave(), 0, 1280, {});
  state.wallDamageByEnemy = { archer: 300, imp: 120, healer: 60, golem: 20 };
  state.wallBreachesByEnemy = { archer: 3, imp: 4, healer: 1, golem: 1 };
  state.wallDamageByWave = [0, 80, 300, 120];
  const review = buildDefeatReview(state);
  assert.ok(review, 'a hurt wall gives a review');
  assert.equal(review.totalWallDamage, 500);
  assert.deepEqual(
    review.topEnemies.map((foe) => [foe.type, foe.damage, foe.count]),
    [
      ['archer', 300, 3],
      ['imp', 120, 4],
      ['healer', 60, 1],
    ],
  );
  assert.deepEqual(review.worstWave, { wave: 3, damage: 300 });
  assert.match(review.tip, /Shadow Archers|priority target/);
  const clean = createRun(defaultSave(), 0, 1280, {});
  assert.equal(buildDefeatReview(clean), null, 'no wall damage means no review');
});

test('a real defeat carries a wall review; abandon and victory do not', () => {
  const state = createRun(defaultSave(), 0, 1280, {});
  state.spells = [];
  state.wallHp = 5;
  state.wallMaxHp = 5;
  for (let i = 0; i < 1600 && state.phase === 'playing'; i++) stepGame(state, 0.05, []);
  assert.equal(state.phase, 'defeat');
  const review = state.result?.wallReview;
  assert.ok(review, 'a defeat has a wall review');
  assert.equal(review.totalWallDamage, 5);
  assert.equal(review.topEnemies[0]?.type, 'imp');
  assert.equal(review.topEnemies[0]?.count, 1, 'one imp reached the wall once');
  assert.deepEqual(review.worstWave, { wave: 1, damage: 5 });
  assert.ok(review.tip.length > 0 && review.tip.length <= 90, 'tip is one short sentence');

  const abandoned = createRun(defaultSave(), 0, 1280, {});
  forfeitRun(abandoned);
  assert.equal(abandoned.result?.wallReview, null, 'abandoning with a full wall gives no review');
});

test('maxAffordableLevels buys the most levels the shard balance allows', () => {
  assert.deepEqual(maxAffordableLevels(40, 0, 50, 0), { levels: 0, cost: 0 });
  assert.deepEqual(maxAffordableLevels(40, 0, 50, 39), { levels: 0, cost: 0 });
  assert.deepEqual(maxAffordableLevels(40, 0, 50, 40), { levels: 1, cost: 40 });
  const bulk = maxAffordableLevels(40, 0, 50, 1000);
  assert.ok(bulk.levels >= 2, '1000 shards buy several Masonry levels');
  let expectedCost = 0;
  for (let i = 0; i < bulk.levels; i++) expectedCost += workshopCost(40, i);
  assert.equal(bulk.cost, expectedCost);
  assert.ok(expectedCost <= 1000);
  assert.ok(expectedCost + workshopCost(40, bulk.levels) > 1000, 'stops before an unaffordable level');
  const capped = maxAffordableLevels(40, 49, 50, 1e9);
  assert.equal(capped.levels, 1, 'never passes the max level');
  assert.equal(capped.cost, workshopCost(40, 49));
  assert.deepEqual(maxAffordableLevels(40, 50, 50, 1e9), { levels: 0, cost: 0 });
});

test('defeat review, share card, and buy max UI hooks are wired', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  const card = readFileSync('src/ui/share-card.ts', 'utf8');
  for (const marker of [
    'defeatReviewTemplate',
    'Why the wall fell',
    'result.wallReview',
    'renderShareCardPng',
    'shareCardFile',
    'shareResultImage',
    'shareCardData',
    'data-action="buy-max-upgrade"',
    'maxAffordableLevels',
    'Twenty waves. One wall.',
    'twenty waves and three boss fights',
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  assert.ok(!app.includes('Ten waves. One wall.'), 'the old 10-wave tagline is gone');
  for (const marker of ['.defeat-review', '.btn-buy-max']) {
    assert.ok(css.includes(marker), `styles.css should include ${marker}`);
  }
  for (const marker of ['SHARE_CARD_WIDTH = 1080', 'SHARE_CARD_HEIGHT = 1350', 'renderShareCardPng', 'shareCardFile', 'image/png']) {
    assert.ok(card.includes(marker), `share-card.ts should include ${marker}`);
  }
});

/* ------------------------------------------------------------------ */
/* 27. Music, past run details, and Bastion styles                     */
/* ------------------------------------------------------------------ */

section('Music, past run details, and Bastion styles');

test('Bastion styles: catalog, prices, and wall/banner overrides', () => {
  assert.equal(BASTION_STYLE_IDS.length, 6);
  assert.equal(new Set(BASTION_STYLE_IDS).size, 6, 'style ids are unique');
  assert.equal(DEFAULT_BASTION_STYLE, 'standard');
  assert.equal(BASTION_STYLES.standard.cost, 0, 'the standard look is free');
  assert.equal(BASTION_STYLES.standard.wall, null, 'standard keeps each stage wall');
  const hex = /^#[0-9a-fA-F]{6}$/;
  let lastCost = 0;
  for (const id of BASTION_STYLE_IDS) {
    const def = BASTION_STYLES[id];
    assert.equal(def.id, id);
    assert.ok(def.name.length > 0 && def.description.length > 0, `${id} has text`);
    assert.ok(Number.isInteger(def.cost) && def.cost >= 0, `${id} cost`);
    assert.match(def.frame, hex, `${id} frame color`);
    assert.match(def.banner.top, hex, `${id} banner top`);
    assert.match(def.banner.bottom, hex, `${id} banner bottom`);
    assert.match(def.banner.trim, hex, `${id} banner trim`);
    if (id !== 'standard') {
      assert.ok(def.wall, `${id} repaints the wall`);
      assert.ok(def.cost > lastCost, 'paid styles cost more than the previous ones');
      lastCost = def.cost;
      if (def.wall) {
        assert.match(def.wall.light, hex, `${id} wall light`);
        assert.match(def.wall.mid, hex, `${id} wall mid`);
        assert.match(def.wall.dark, hex, `${id} wall dark`);
      }
    }
  }
  assert.equal(isBastionStyleId('gilded'), true);
  assert.equal(isBastionStyleId('nope'), false);
  assert.equal(isBastionStyleId(7), false);
  assert.equal(bastionStyleDef(undefined).id, 'standard');
  const base = STAGES[0].theme;
  const plain = styledTheme(base, 'standard');
  assert.equal(plain.wallLight, base.wallLight, 'standard keeps the stage wall colors');
  assert.equal(plain.bannerTop, BASTION_STYLES.standard.banner.top);
  assert.equal(plain.bannerBottom, BASTION_STYLES.standard.banner.bottom);
  const astral = styledTheme(base, 'astral');
  assert.equal(astral.wallLight, BASTION_STYLES.astral.wall?.light);
  assert.equal(astral.wallMid, BASTION_STYLES.astral.wall?.mid);
  assert.equal(astral.wallDark, BASTION_STYLES.astral.wall?.dark);
  assert.equal(astral.bannerTop, BASTION_STYLES.astral.banner.top);
  assert.notEqual(astral.wallLight, base.wallLight);
  assert.equal(base.wallLight, STAGES[0].theme.wallLight, 'the stage theme is not mutated');
});

test('save sanitizes music and Bastion styles across old saves and imports', () => {
  const fresh = defaultSave();
  assert.equal(fresh.music, true, 'music is on by default');
  assert.deepEqual(fresh.ownedStyles, ['standard']);
  assert.equal(fresh.bastionStyle, 'standard');
  const legacy = importSaveFromJson(
    JSON.stringify({ version: 2, shards: 500, unlockedStage: 0, selectedStage: 0, upgrades: {}, bestWave: [], records: [] }),
  );
  assert.equal(legacy.music, true, 'saves made before music existed turn it on');
  assert.deepEqual(legacy.ownedStyles, ['standard']);
  assert.equal(legacy.bastionStyle, 'standard');
  const saved = importSaveFromJson(
    JSON.stringify({
      ...fresh,
      shards: 12000,
      music: false,
      ownedStyles: ['standard', 'gilded', 'astral', 'bogus', 'gilded'],
      bastionStyle: 'gilded',
    }),
  );
  assert.equal(saved.music, false);
  assert.deepEqual(saved.ownedStyles, ['standard', 'gilded', 'astral'], 'unknown and duplicate styles are dropped');
  assert.equal(saved.bastionStyle, 'gilded');
  const notOwned = importSaveFromJson(JSON.stringify({ ...fresh, ownedStyles: ['standard'], bastionStyle: 'astral' }));
  assert.equal(notOwned.bastionStyle, 'standard', 'an unowned equipped style falls back to standard');
  const missingStandard = importSaveFromJson(
    JSON.stringify({ ...fresh, ownedStyles: ['astral'], bastionStyle: 'astral' }),
  );
  assert.deepEqual(missingStandard.ownedStyles, ['standard', 'astral'], 'standard is always owned');
  const badMusic = importSaveFromJson(JSON.stringify({ ...fresh, music: 'yes' }));
  assert.equal(badMusic.music, true);
  const round = importSaveFromJson(exportSave(saved));
  assert.equal(round.bastionStyle, 'gilded');
  assert.equal(round.music, false);
  assert.deepEqual(round.ownedStyles, ['standard', 'gilded', 'astral']);
});

test('past runs keep a share-card snapshot that survives sanitizing', () => {
  const result: RunResult = {
    outcome: 'victory',
    endless: false,
    stageIndex: 2,
    threat: 1,
    waveReached: 20,
    wavesCleared: 20,
    kills: 321,
    level: 12,
    duration: 245,
    baseShards: 1000,
    shardsGained: 1500,
    flawless: true,
    oath: 'rime',
    wallReview: null,
  };
  const card: RunCardSnapshot = {
    outcome: 'victory',
    endless: false,
    title: 'Stage 3 cleared',
    stageLabel: 'Emberfall Reach',
    threatLabel: 'Threat I',
    oathName: 'Oath of Rime',
    oathColor: '#bfe9ff',
    stats: [
      { label: 'Waves cleared', value: '20/20' },
      { label: 'Enemies slain', value: '321' },
      { label: 'Level reached', value: '12' },
      { label: 'Time', value: '4:05' },
    ],
    badges: ['Flawless'],
    damage: [
      { name: 'Arcane Bolt', color: '#6ee7e0', damage: 9000, share: 0.6 },
      { name: 'Fireball', color: '#ff9d52', damage: 6000, share: 0.4 },
    ],
    totalDamage: 15000,
    dps: 61.2,
    shardsGained: 1500,
    spells: [{ name: 'Arcane Bolt', level: 5, color: '#6ee7e0' }],
    footer: 'Face the rift. Hold the wall.',
  };
  const entry = historyEntryFromRun(result, ['arcaneBolt', 'fireball'], 1700000000000, card);
  assert.ok(entry.card, 'the snapshot is attached to the history entry');
  assert.equal(entry.card?.title, 'Stage 3 cleared');
  const cleaned = sanitizeHistory([entry]);
  assert.equal(cleaned.length, 1);
  assert.deepEqual(cleaned[0].card, card, 'a valid card round-trips');
  // Old entries without a card still load.
  const old = sanitizeHistory([
    { outcome: 'defeat', stageIndex: 1, waveReached: 7, wavesCleared: 6, kills: 40, level: 4, duration: 80, shards: 20, spells: ['fireball'] },
  ]);
  assert.equal(old.length, 1);
  assert.equal(old[0].card, undefined);
  // Malformed or hostile card data is dropped or made safe.
  const empty = sanitizeHistory([{ ...entry, card: { ...card, title: '  ', stats: [] } }]);
  assert.equal(empty.length, 1);
  assert.equal(empty[0].card, undefined, 'an empty card is dropped');
  const dirty = sanitizeHistory([
    {
      ...entry,
      card: {
        ...card,
        oathColor: 'red;background:url(x)',
        damage: [
          { name: 'Arcane Bolt', color: 'url(javascript:1)', damage: 'lots', share: 4 },
          { name: '', color: '#ffffff', damage: 1, share: 0.5 },
        ],
        badges: ['Flawless', 42, 'x'.repeat(200)],
        stats: Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, value: '1' })),
      },
    },
  ]);
  const dirtyCard = dirty[0].card;
  assert.ok(dirtyCard);
  assert.equal(dirtyCard?.oathColor, '#e7c780', 'bad colors fall back to gold');
  assert.equal(dirtyCard?.damage.length, 1, 'nameless damage rows are dropped');
  assert.equal(dirtyCard?.damage[0].color, '#e7c780');
  assert.equal(dirtyCard?.damage[0].damage, 0);
  assert.equal(dirtyCard?.damage[0].share, 1, 'share is clamped to 0..1');
  assert.equal(dirtyCard?.stats.length, 4, 'at most four stat tiles are kept');
  assert.equal(dirtyCard?.badges.length, 2, 'non-text badges are dropped and text is capped');
  assert.equal(dirtyCard?.badges[1].length, 32);
  const cleanCard = sanitizeCardSnapshot({ ...card, damage: [], spells: [], outcome: 'weird' });
  assert.ok(cleanCard);
  assert.equal(cleanCard?.outcome, 'defeat');
  assert.equal(sanitizeCardSnapshot(null), undefined);
});

test('music bar plan gives quiet menu, run, and boss layers', () => {
  assert.ok(MUSIC_BAR_SECONDS > 2 && MUSIC_BAR_SECONDS < 5, 'bar length is reasonable');
  assert.ok(MUSIC_VOLUME > 0 && MUSIC_VOLUME < 1, 'music bus stays under the master');
  const menu = musicBarPlan('menu', 0);
  const run = musicBarPlan('run', 0);
  const boss = musicBarPlan('boss', 0);
  assert.ok(menu.length >= 6, 'pad tones plus bells');
  assert.ok(run.length > menu.length, 'run adds arpeggio notes');
  assert.ok(boss.length > run.length, 'boss adds a pulse layer');
  assert.ok(boss.some((n) => n.toFreq && n.toFreq < n.freq), 'boss pulse falls in pitch');
  assert.ok(menu.every((n) => n.type !== 'sawtooth'), 'menu has no harsh wave');
  for (const [name, plan] of [
    ['menu', menu],
    ['run', run],
    ['boss', boss],
  ] as const) {
    for (const note of plan) {
      assert.ok(Number.isFinite(note.freq) && note.freq >= 30 && note.freq <= 1200, `${name} pitch`);
      assert.ok(note.at >= 0 && note.at < MUSIC_BAR_SECONDS, `${name} starts inside the bar`);
      assert.ok(note.dur > 0 && note.dur <= MUSIC_BAR_SECONDS, `${name} length`);
      assert.ok(note.at + note.dur <= MUSIC_BAR_SECONDS + 1, `${name} ends near the bar`);
      assert.ok(note.vol > 0 && note.vol <= 0.12, `${name} stays quiet`);
      assert.ok(note.attack > 0 && note.release > 0, `${name} has a soft envelope`);
    }
  }
  // The four-bar chord loop repeats and moves between bars.
  assert.deepEqual(musicBarPlan('run', 4), musicBarPlan('run', 0));
  assert.notDeepEqual(musicBarPlan('run', 1), musicBarPlan('run', 0));
});

test('music, run details, and Bastion style UI hooks are wired', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  const audio = readFileSync('src/game/audio.ts', 'utf8');
  const card = readFileSync('src/ui/share-card.ts', 'utf8');
  const renderer = readFileSync('src/render/renderer.ts', 'utf8');
  for (const marker of [
    'data-action="toggle-music"',
    'toggleMusic',
    'syncMusicMode',
    'setMusicMode',
    'stylesCardTemplate',
    'data-action="buy-style"',
    'data-action="equip-style"',
    'runDetailTemplate',
    'openRunDetail',
    'shareRunImage',
    'shareCardImage',
    'data-action="share-run-image"',
    'data-action="open-run"',
    'cardForEntry',
    'this.renderer.setBastionStyle(this.save.bastionStyle)',
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  for (const marker of ['setMusicEnabled', 'setMusicMode', 'musicBarPlan', 'scheduleMusicBar', 'isMusicRunning']) {
    assert.ok(audio.includes(marker), `audio.ts should include ${marker}`);
  }
  for (const marker of ['frameColor', 'frameColor(data)']) {
    assert.ok(card.includes(marker), `share-card.ts should include ${marker}`);
  }
  assert.ok(renderer.includes('styledTheme(stage.theme, this.bastionStyle)'), 'renderer applies the Bastion style');
  for (const marker of [
    '.styles-card',
    '.style-card',
    '.style-swatch',
    '.run-detail .reward-box',
    '.history-open',
    '.history-share',
  ]) {
    assert.ok(css.includes(marker), `styles.css should include ${marker}`);
  }
});

/* ------------------------------------------------------------------ */
/* 28. UI/UX fixes: touch targets, text floor, dialog focus, rows      */
/* ------------------------------------------------------------------ */

section('UI/UX fixes: touch targets, text floor, dialog focus, history rows, archive');

test('CSS keeps a 12 px text floor, 44 px hit areas, and leaves pinch zoom on', () => {
  const css = readFileSync('src/styles.css', 'utf8');
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const match of clean.matchAll(/font-size:\s*([0-9.]+)(px|rem)/g)) {
    const value = Number(match[1]) * (match[2] === 'rem' ? 16 : 1);
    assert.ok(value >= 12, `font-size ${match[0]} is below the 12 px floor`);
  }
  const blocks = (selector: string): string => {
    const out: string[] = [];
    for (const match of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sels = match[1].split(',').map((s) => s.trim());
      if (sels.includes(selector)) out.push(match[2]);
    }
    return out.join('\n');
  };
  const has44 = (selector: string): boolean => {
    const body = `${blocks(selector)}\n${blocks(`${selector}::after`)}`;
    return /(?:min-)?(?:height|width):\s*44px/.test(body) || /(?:width|height):\s*max\([^)]*44px\)/.test(body);
  };
  for (const sel of [
    '.threat-btn',
    '.threat-info-btn',
    '.rule-chip',
    '.stage-index-btn',
    '.stage-arrow',
    '.install-btn',
    '.sheet-close',
    '.icon-btn',
    '.hud-btn',
    '.seg-btn',
    '.btn-buy',
    '.history-share',
    '.summary-share',
  ]) {
    assert.ok(has44(sel), `${sel} should have a 44 px hit area`);
  }
  for (const sel of ['.threat-btn', '.threat-info-btn', '.rule-chip', '.stage-arrow', '.switch']) {
    assert.ok(/44px/.test(`${blocks(`${sel}::after`)} ${blocks(sel)}`) || /top:\s*-7px/.test(blocks(`${sel}::after`)), `${sel} needs a 44 px hit overlay`);
  }
  // Pinch zoom stays available outside the battlefield.
  const noneSelectors = [...css.matchAll(/([^{}]+)\{([^{}]*touch-action:\s*none[^{}]*)\}/g)].map((m) => m[1].trim());
  assert.deepEqual(noneSelectors, ['#game-canvas'], 'touch-action: none stays only on the game canvas');
  assert.ok(!/html,\s*body\s*\{[^}]*touch-action/.test(css), 'html and body must not block pinch zoom');
  // Locked medals are readable and no longer faded.
  const lockedMedal = blocks('.medal-chip.is-locked');
  assert.ok(lockedMedal.length > 0, 'locked medal style exists');
  assert.ok(!/opacity:\s*0\.4/.test(lockedMedal), 'locked medals are not faded below text contrast');
  for (const marker of ['.history-open', '.history-open:focus-visible', '.howto-bar', '.howto-group h3', '.codex-locked-grid', '.codex-locked-tile', '.install-help']) {
    assert.ok(css.includes(marker), `styles.css should include ${marker}`);
  }
  assert.ok(
    /\.stage-grid \{[^}]*grid-template-columns: repeat\(auto-fill, minmax\(44px, 1fr\)\);/.test(clean),
    'the stage grid keeps every tile at least 44 px wide at any width',
  );
  assert.equal((css.match(/\.threat-info-btn::after/g) ?? []).length, 1, 'threat buttons share one hit-overlay rule');
  for (const sel of ['.sheet-close', '.rule-chip', '.codex-locked-tile', '.medal-chip.is-locked']) {
    assert.ok(css.includes(`html[data-contrast="high"] ${sel},`) || css.includes(`html[data-contrast="high"] ${sel} {`), `high contrast should style ${sel}`);
  }
  assert.ok(!css.includes('data-action="open-run"'), 'history rows use the overlay button, not a row action');
  assert.ok(!css.includes('.codex-new'), 'the old Not seen yet tag style is removed');
});

test('app.ts wires dialog focus, archive locked tiles, history overlay, and plural copy', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  for (const marker of [
    'trapModalTab',
    'modalOpener',
    'restoreModalOpener',
    'class="history-open"',
    'aria-label="Open details for ${escapeHtml(title)}',
    'aria-label="Share this run as text"',
    'class="codex-locked-grid"',
    'class="codex-locked-tile"',
    'class="modal install-help"',
    'data-autofocus aria-label="Close guide"',
    'data-autofocus aria-label="Share this run as a picture"',
    'data-autofocus aria-label="Close">',
    "plural(this.save.totalRuns, 'run', 'runs')",
    "plural(this.save.victories, 'victory', 'victories')",
    "'.stage-index-btn')?.focus()",
    'howto-bar',
    'howto-body',
    'howto-foot',
    'howto-group-run',
    'howto-group-stages',
    'howto-group-further',
    'howto-group-records',
    'function plural(',
    "plural(tally.wins, 'win', 'wins')",
    "plural(tally.runs, 'run', 'runs')",
    "plural(stats.historyWins, 'win', 'wins')",
    "plural(stats.historyRuns, 'recent run', 'recent runs')",
    "plural(entry.kills, 'kill', 'kills')",
    "'Not cleared'",
    "'Not flawless'",
    "'No time'",
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  assert.equal((app.match(/howto-modal/g) ?? []).length, 1, 'only the guide uses the howto-modal layout');
  assert.ok(!/howto-foot[\s\S]{0,160}data-autofocus/.test(app), 'the guide opens with focus on its visible close button');
  assert.ok(!/sheet-ok"[^>]*data-autofocus/.test(app), 'reference sheets focus their visible close button');
  assert.ok(
    !app.includes('last.focus({ preventScroll: true })') && !app.includes('first.focus({ preventScroll: true })'),
    'wrapped focus scrolls into view',
  );
  assert.equal((app.match(/data-autofocus aria-label="Close">/g) ?? []).length, 2, 'rule and Threat sheets focus their close button');
  assert.ok(!app.includes('handleDeviceKey'), 'the old row keydown shim is gone');
  assert.ok(!/class="history-row[^>]*role="button"/.test(app), 'history rows no longer nest Share inside a role=button row');
  assert.ok(!app.includes('codex-new'), 'the old Not seen yet tag is gone from templates');
  assert.ok(!app.includes('is-unseen'), 'unseen rules no longer show names or details');
  assert.ok(!app.includes('settings-card how-card'), 'Settings no longer repeats the guide bullets');
  assert.equal((app.match(/class="howto-group"/g) ?? []).length, 4, 'the guide has four groups');
  assert.ok(!/\$\{tally\.wins\} wins|\$\{stats\.historyWins\} wins|\$\{tally\.runs\} runs/.test(app), 'win/run counts use the plural helper');
});

/* ------------------------------------------------------------------ */
/* 29. Follow-ups: next goal, evolution hints, archive portraits       */
/* ------------------------------------------------------------------ */

section('Follow-ups: next goal, draft evolution hints, archive portraits');

test('nextGoal picks one clear next step from the save', () => {
  // Fresh save: clear the first stage.
  let save = defaultSave();
  let goal = nextGoal(save);
  assert.equal(goal.title, 'Clear Stage 1 · The Ashen Gate');
  assert.equal(goal.icon, 'sword');
  assert.equal(goal.detail, 'Best wave 0 of 20');
  assert.equal(goal.progress, 0);
  assert.equal(goal.now, 0);
  assert.equal(goal.max, WAVES_PER_STAGE);

  // The best wave fills the bar; a cleared stage moves the goal to the next one.
  save.bestWave[0] = 12;
  goal = nextGoal(save);
  assert.equal(goal.title, 'Clear Stage 1 · The Ashen Gate');
  assert.equal(goal.detail, 'Best wave 12 of 20');
  assert.equal(goal.progress, 12 / 20);
  save.bestWave[0] = WAVES_PER_STAGE;
  save.unlockedStage = 1;
  goal = nextGoal(save);
  assert.equal(goal.title, `Clear Stage 2 · ${STAGES[1].name}`);
  assert.equal(goal.detail, 'Best wave 0 of 20');

  // Shards that already cover an upgrade point at the Workshop first.
  save.shards = 1000;
  goal = nextGoal(save);
  assert.equal(goal.icon, 'workshop');
  assert.ok(goal.title.startsWith('Buy '), 'affordable upgrade goal');
  assert.ok(goal.detail.includes('Ready in the Workshop'));
  assert.equal(goal.progress, 1);
  assert.equal(goal.now, goal.max, 'a ready goal shows a full bar');

  // A pending Ascension perk choice comes before everything else.
  const perk = defaultSave();
  perk.shards = 1000;
  perk.ascension = 5;
  goal = nextGoal(perk);
  assert.equal(goal.icon, 'gift');
  assert.equal(goal.title, 'Choose your Ascension perk');
  assert.equal(goal.detail, 'Ascension Lv 5');
  assert.equal(goal.progress, null);
  perk.ascension = 10;
  assert.equal(nextGoal(perk).title, 'Choose 2 Ascension perks');

  // All stages cleared: save for the cheapest Workshop upgrade.
  save = defaultSave();
  save.bestWave = STAGES.map(() => WAVES_PER_STAGE);
  save.unlockedStage = STAGES.length - 1;
  goal = nextGoal(save);
  assert.equal(goal.icon, 'workshop');
  assert.equal(goal.title, 'Save for Reinforced Masonry');
  assert.equal(goal.detail, '0 / 40 shards');
  assert.equal(goal.progress, 0);
  save.shards = 20;
  goal = nextGoal(save);
  assert.equal(goal.detail, '20 / 40 shards');
  assert.equal(goal.progress, 0.5);
  save.shards = 999;
  goal = nextGoal(save);
  assert.equal(goal.title, 'Buy Quickened Casting', 'enough shards switches the goal to buying');
  assert.equal(goal.progress, 1);

  // Workshop maxed: the next Ascension level.
  save.shards = 0;
  for (const def of WORKSHOP_UPGRADES) save.upgrades[def.id] = def.maxLevel;
  goal = nextGoal(save);
  assert.equal(goal.icon, 'star');
  assert.equal(goal.title, 'Ascend to Ascension Lv 1');
  assert.equal(goal.detail, '0 / 300 shards');
  assert.equal(goal.progress, 0);
  save.shards = 150;
  assert.equal(nextGoal(save).progress, 0.5);

  // Everything maxed: the Endless Rift, then its next five-wave milestone.
  save.shards = 0;
  save.ascension = ASCENSION_MAX;
  save.ascensionPerks = ASCENSION_PERKS.slice(0, 5).map((perkDef) => perkDef.id);
  goal = nextGoal(save);
  assert.equal(goal.icon, 'rune');
  assert.equal(goal.title, 'Enter the Endless Rift');
  assert.equal(goal.progress, null);
  save.endlessBest = 12;
  goal = nextGoal(save);
  assert.equal(goal.title, 'Reach wave 15 in the Endless Rift');
  assert.equal(goal.detail, 'Best wave 12');
  assert.equal(goal.now, 2);
  assert.equal(goal.max, 5);
  assert.equal(goal.progress, 2 / 5);
  save.endlessBest = 15;
  goal = nextGoal(save);
  assert.equal(goal.title, 'Reach wave 20 in the Endless Rift');
  assert.equal(goal.now, 0, 'a finished milestone starts the next bar at zero');
});

test('affordableUpgrade and nextGoal respect Workshop requirements', () => {
  const save = defaultSave();
  save.bestWave = STAGES.map(() => WAVES_PER_STAGE);
  save.shards = 200;
  for (const def of WORKSHOP_UPGRADES) {
    if (def.id !== 'attunement' && def.id !== 'focus') save.upgrades[def.id] = def.maxLevel;
  }
  // Focused Attunement needs Second Attunement first.
  assert.equal(affordableUpgrade(save)?.def.id, 'attunement');
  assert.equal(nextGoal(save).title, 'Buy Second Attunement');
  save.upgrades.attunement = 1;
  assert.equal(affordableUpgrade(save)?.def.id, 'focus');
  assert.equal(nextGoal(save).title, 'Buy Focused Attunement');
  save.shards = 0;
  assert.equal(affordableUpgrade(save), null);
});

test('draftEvolutionHint names both level-5 evolutions only on non-evolution spell cards', () => {
  const pool = buildDraftPool(combatState('arcaneBolt', 3));
  const learn = pool.find((card) => card.id === 'learn-fireball');
  assert.ok(learn);
  assert.equal(draftEvolutionHint(learn), 'Lv 5: Cataclysm or Solar Flare');
  const upgrade = pool.find((card) => card.id === 'upgrade-arcaneBolt-4');
  assert.ok(upgrade);
  assert.equal(draftEvolutionHint(upgrade), 'Lv 5: Arcane Volley or Seeker Storm');
  for (const id of SPELL_IDS) {
    const first = spellEvolutionName(id, 'a');
    const second = spellEvolutionName(id, 'b');
    assert.notEqual(first, second);
    const card: DraftCard = {
      id: `learn-${id}`,
      kind: 'newSpell',
      rarity: 'rare',
      tag: 'New Spell',
      title: SPELLS[id].name,
      description: '',
      icon: SPELLS[id].icon,
      weight: 1,
      effects: [{ type: 'learnSpell', spellId: id }],
    };
    assert.equal(draftEvolutionHint(card), `Lv 5: ${first} or ${second}`);
  }
  const evolutions = buildDraftPool(combatState('fireball', 4)).filter((card) => card.kind === 'evolution');
  assert.equal(evolutions.length, 2);
  for (const card of evolutions) assert.equal(draftEvolutionHint(card), null);
  const legacyEvolution: DraftCard = { ...evolutions[0], effects: [{ type: 'upgradeSpell', spellId: 'fireball', evolution: 'a' }] };
  delete legacyEvolution.evolution;
  assert.equal(draftEvolutionHint(legacyEvolution), null, 'old evolution cards without the flag are skipped');
  assert.equal(draftEvolutionHint(utilityCard('boon-foundations')), null);
});

test('spellInfoFor shows Runic Sigil rows that match the cast', () => {
  const base = arenaState('runicSigil', 1);
  const info = spellInfoFor(base, base.spells[0]);
  const row = (label: string, source = info) => source.stats.find((item) => item.label === label)?.value;
  assert.equal(row('Blast radius'), '118');
  assert.equal(row('Armed at once'), '2');
  assert.equal(row('Rune life'), '14s');
  assert.equal(row('Snare'), '30% slower for 2s');
  assert.equal(row('Echo blast'), undefined);
  assert.ok(info.notes.includes('The rune lands under the lead foe and bursts when a foe is inside its circle.'));

  const resonance = arenaState('runicSigil', 5);
  const resonanceInfo = spellInfoFor(resonance, resonance.spells[0]);
  assert.equal(row('Blast radius', resonanceInfo), '152');
  assert.equal(row('Armed at once', resonanceInfo), '4');
  assert.equal(row('Rune life', resonanceInfo), '18s');
  assert.equal(row('Snare', resonanceInfo), '36% slower for 2.8s');
  assert.equal(row('Echo blast', resonanceInfo), 'One extra blast after 0.8s');

  const greater = arenaState('runicSigil', 5);
  greater.spells[0].evolution = 'b';
  const greaterInfo = spellInfoFor(greater, greater.spells[0]);
  assert.equal(row('Blast radius', greaterInfo), '205');
  assert.equal(row('Armed at once', greaterInfo), '5');
  assert.equal(row('Rune life', greaterInfo), '22s');
  assert.equal(row('Snare', greaterInfo), '42% slower for 3.2s');
  assert.equal(row('Echo blast', greaterInfo), undefined);

  // Raw-radius spells show their true world radius on tall screens; rings scale like the cast.
  base.worldH = 1600;
  assert.equal(row('Blast radius', spellInfoFor(base, base.spells[0])), '118');
  const fire = arenaState('fireball', 5);
  fire.worldH = 1600;
  assert.equal(row('Blast radius', spellInfoFor(fire, fire.spells[0])), '198');
  const lance = arenaState('voidLance', 4);
  lance.worldH = 1600;
  assert.equal(row('Lane width', spellInfoFor(lance, lance.spells[0])), '62');
  const frost = arenaState('frostNova', 1);
  frost.worldH = 1600;
  assert.equal(row('Max reach', spellInfoFor(frost, frost.spells[0])), '1550');
  const dawn = arenaState('dawnAegis', 4);
  dawn.worldH = 1600;
  assert.equal(row('Pulse radius', spellInfoFor(dawn, dawn.spells[0])), '925');
});

test('a pending Resonance echo survives save and load', () => {
  const state = combatState('runicSigil', 5);
  const enemy = addEnemy(state, 360, 400, 5000);
  stepCollect(state, 7);
  assert.equal(state.sigils.length, 1);
  assert.equal(state.sigils[0].triggered, true);
  assert.ok(state.sigils[0].echoTimer > 0);
  assert.equal(enemy.hp, 5000 - 168);

  const snapshot = deserializeRun(serializeRun(state));
  assert.ok(snapshot);
  const restored = snapshot.state;
  assert.equal(restored.sigils.length, 1, 'the echo rune is kept');
  assert.equal(restored.sigils[0].triggered, true);
  assert.ok(restored.sigils[0].echoTimer > 0);
  assert.equal(restored.sigils[0].echoBlasts, 0);

  restored.spells[0].cooldown = 9999;
  const echo = stepCollect(restored, 30);
  assert.equal(echo.filter((event) => event.type === 'sigilBlast').length, 1, 'the pending echo lands after load');
  assert.equal(restored.sigils.length, 0);
  const restoredEnemy = restored.enemies[0];
  assert.ok(restoredEnemy);
  assert.equal(restoredEnemy.hp, 5000 - 2 * 168);
});

test('parseCodexArtKey reads foe and boss keys and rejects unknown ones', () => {
  for (const id of FOE_IDS) {
    assert.deepEqual(parseCodexArtKey(`foe:${id}`), { kind: 'foe', id });
  }
  for (let i = 0; i < STAGES.length; i++) {
    assert.deepEqual(parseCodexArtKey(`boss:${i}:mini`), { kind: 'boss', stageIndex: i, tier: 'mini' });
    assert.deepEqual(parseCodexArtKey(`boss:${i}:final`), { kind: 'boss', stageIndex: i, tier: 'final' });
  }
  for (const key of [
    '',
    'junk',
    'foe:',
    'foe:boss',
    'foe:nope',
    'foe:imp:extra',
    `boss:${STAGES.length}:mini`,
    'boss:-1:mini',
    'boss:x:mini',
    'boss:0:boss',
    'boss:0',
    'boss:0:mini:extra',
  ]) {
    assert.equal(parseCodexArtKey(key), null, key);
  }
});

test('draft hints, next goal card, and archive portraits are wired', () => {
  const app = readFileSync('src/ui/app.ts', 'utf8');
  const css = readFileSync('src/styles.css', 'utf8');
  const art = readFileSync('src/ui/codex-art.ts', 'utf8');
  for (const marker of [
    "import { affordableUpgrade, nextGoal } from '../game/goals'",
    "import { draftEvolutionHint } from '../game/draft'",
    "import { paintCodexArt } from './codex-art'",
    'private goalCardTemplate()',
    '${this.goalCardTemplate()}',
    'class="goal-card" aria-label="Next goal"',
    'class="goal-bar" role="progressbar" aria-label="Next goal progress"',
    'aria-valuetext="${escapeHtml(goal.detail)}"',
    'const goal = nextGoal(this.save)',
    'const nextUp = affordableUpgrade(this.save)',
    'class="card-evo"',
    'const evoText = draftEvolutionHint(card)',
    'aria-label="${aria}"',
    'data-codex-art="foe:${id}"',
    'data-codex-art="boss:${stageIndex}:${tier}"',
    "if (this.screen === 'codex') paintCodexArt(this.screenRoot);",
  ]) {
    assert.ok(app.includes(marker), `app.ts should include ${marker}`);
  }
  for (const marker of ['.goal-card', '.goal-bar', '.goal-fill', '.card-evo', '.codex-portrait', '.codex-art']) {
    assert.ok(css.includes(marker), `styles.css should include ${marker}`);
  }
  for (const marker of ['html[data-contrast="high"] .goal-card,', 'html[data-contrast="high"] .card-evo,', 'html[data-contrast="high"] .codex-portrait,']) {
    assert.ok(css.includes(marker), `high contrast should style ${marker}`);
  }
  for (const marker of [
    "querySelectorAll<HTMLCanvasElement>('canvas[data-codex-art]')",
    'drawEnemy(',
    "parts[0] === 'foe'",
    "parts[0] === 'boss'",
    "getContext('2d'",
    'export function parseCodexArtKey(key: string): CodexArtKey | null',
    'export function paintCodexArt(root: ParentNode): void',
  ]) {
    assert.ok(art.includes(marker), `codex-art.ts should include ${marker}`);
  }
  assert.ok(!art.includes('http://') && !art.includes('https://'), 'archive portraits use no external assets');
});

/* Async checks run after every sync check and before the report. */
for (const item of asyncChecks) {
  try {
    await item.fn();
    passed += 1;
  } catch (error) {
    failures.push(item.name);
    console.error(`FAIL ${item.name}`);
    console.error(error);
  }
}

/* ------------------------------------------------------------------ */
/* Report                                                              */
/* ------------------------------------------------------------------ */

console.log(`\n${passed} checks passed, ${failures.length} failed.`);
if (failures.length > 0) {
  console.error('Failed checks:');
  for (const name of failures) console.error(`  - ${name}`);
  process.exit(1);
}
