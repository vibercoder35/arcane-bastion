/**
 * Shared helpers for the headless simulators (balance-sim and progression-sim).
 *
 * A run uses the real engine, a seeded RNG, a rotating Oath, an optional
 * Focused Attunement choice, and a simple score-based auto-draft.
 */
import { createRun, stepGame, pickDraft, forfeitRun, type RunOptions } from '../src/game/engine';
import { SPELL_IDS } from '../src/game/data/spells';
import { OATH_IDS, OATHS } from '../src/game/data/oaths';
import { ASCENSION_MAX, sanitizeAscensionPerks } from '../src/game/ascension';
import { defaultSave } from '../src/game/save';
import type {
  AscensionPerkId,
  DraftCard,
  GameState,
  MetaUpgradeId,
  OathId,
  RunResult,
  SaveData,
  SimEvent,
  SpellId,
} from '../src/game/types';

/* ------------------------------------------------------------------ */
/* Seeded RNG                                                          */
/* ------------------------------------------------------------------ */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Presets                                                             */
/* ------------------------------------------------------------------ */

export type Preset = {
  name: string;
  upgrades: Partial<Record<MetaUpgradeId, number>>;
  /** Ascension levels owned. Only meaningful with a complete Workshop. */
  ascension?: number;
  /** Ascension perks picked (one per earned slot; extras are ignored by sanitize). */
  ascensionPerks?: AscensionPerkId[];
};

export const PRESETS: Record<string, Preset> = {
  fresh: { name: 'fresh', upgrades: {} },
  starter: {
    name: 'starter',
    upgrades: { masonry: 1, mastery: 1, attunement: 1, foresight: 1, thorns: 1 },
  },
  s2early: {
    name: 's2-early',
    upgrades: { masonry: 2, mastery: 2, attunement: 1, foresight: 1, thorns: 1 },
  },
  s2mid: {
    name: 's2-mid',
    upgrades: {
      masonry: 4,
      mastery: 3,
      quickening: 1,
      attunement: 1,
      focus: 1,
      foresight: 1,
      thorns: 1,
      heirloom: 1,
      greed: 2,
    },
  },
  s3mid: {
    name: 's3-mid',
    upgrades: {
      masonry: 7,
      mastery: 4,
      quickening: 2,
      attunement: 1,
      focus: 1,
      foresight: 2,
      thorns: 2,
      heirloom: 1,
      veteran: 1,
      greed: 4,
    },
  },
  s4late: {
    name: 's4-late',
    upgrades: {
      masonry: 12,
      mastery: 9,
      quickening: 6,
      attunement: 1,
      focus: 1,
      foresight: 2,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 9,
    },
  },
  s5end: {
    name: 's5-end',
    upgrades: {
      masonry: 15,
      mastery: 12,
      quickening: 8,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 12,
    },
  },
  s6: {
    name: 's6',
    upgrades: {
      masonry: 21,
      mastery: 18,
      quickening: 7,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 18,
    },
  },
  s10: {
    name: 's10',
    upgrades: {
      masonry: 30,
      mastery: 27,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 27,
    },
  },
  s15: {
    name: 's15',
    upgrades: {
      masonry: 39,
      mastery: 36,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 36,
    },
  },
  s20: {
    name: 's20',
    upgrades: {
      masonry: 44,
      mastery: 41,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 41,
    },
  },
  s25: {
    name: 's25',
    upgrades: {
      masonry: 48,
      mastery: 45,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 45,
    },
  },
  s30: {
    name: 's30',
    upgrades: {
      masonry: 50,
      mastery: 50,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 50,
    },
  },
  // Full Workshop plus some Ascension levels: a post-Workshop player.
  s30a10: {
    name: 's30-a10',
    upgrades: {
      masonry: 50,
      mastery: 50,
      quickening: 10,
      attunement: 1,
      focus: 1,
      foresight: 3,
      thorns: 3,
      heirloom: 1,
      veteran: 1,
      greed: 50,
    },
    ascension: 10,
    ascensionPerks: ['keenEye', 'fleetFingers'],
  },
};

export function saveForPreset(preset: Preset): SaveData {
  const save = defaultSave();
  for (const [id, level] of Object.entries(preset.upgrades)) {
    if (level !== undefined) save.upgrades[id as MetaUpgradeId] = level;
  }
  if (preset.ascension !== undefined) {
    save.ascension = Math.min(ASCENSION_MAX, Math.max(0, Math.round(preset.ascension)));
  }
  // Perks need the sanitized Ascension level, so assign them after it.
  save.ascensionPerks = sanitizeAscensionPerks(preset.ascensionPerks ?? [], save.ascension);
  return save;
}

/* ------------------------------------------------------------------ */
/* Auto-draft                                                          */
/* ------------------------------------------------------------------ */

export function cardScore(card: DraftCard, state: GameState): number {
  if (card.kind === 'evolution') {
    // Use both level-5 evolutions across runs: the alt card wins ties on odd kill counts.
    const effect = card.effects.find((e) => e.type === 'upgradeSpell');
    const isAlt = effect && effect.type === 'upgradeSpell' && effect.evolution === 'b';
    const preferAlt = state.kills % 2 === 1;
    return 1000 + (isAlt === preferAlt ? 5 : 0);
  }
  if (card.kind === 'newSpell') return 520;
  if (card.kind === 'spellUpgrade') {
    const effect = card.effects.find((e) => e.type === 'upgradeSpell');
    const equipped =
      effect && effect.type === 'upgradeSpell'
        ? state.spells.find((s) => s.id === effect.spellId)
        : undefined;
    const level = equipped?.level ?? 1;
    return 300 + level * 30;
  }
  const has = (type: string) => card.effects.some((e) => e.type === type);
  const lowWall = state.wallHp / state.wallMaxHp < 0.45;
  const wallCard =
    has('restoreWall') || has('maxWall') || has('regen') || has('wallHealOnClear');
  if (lowWall && wallCard) return 700;
  if (card.kind === 'wall') return lowWall ? 400 : 170;
  const rarityBonus = card.rarity === 'epic' ? 40 : card.rarity === 'rare' ? 20 : 0;
  return 240 + rarityBonus;
}

export function chooseDraftIndex(state: GameState): number {
  const draft = state.draft;
  if (!draft || draft.length === 0) return 0;
  let best = 0;
  let bestScore = -Infinity;
  for (let i = 0; i < draft.length; i++) {
    const score = cardScore(draft[i], state);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Run simulation                                                      */
/* ------------------------------------------------------------------ */

export const MAX_TIME = 1500;
export const DT = 0.05;

export interface SimRequest {
  save: SaveData;
  stageIndex: number;
  threat: number;
  /** Picks the Oath and (with Focused Attunement) the second spell. */
  runIndex: number;
  seed: number;
  endless?: boolean;
}

export interface RunOutcome {
  win: boolean;
  wave: number;
  time: number;
  level: number;
  kills: number;
  timedOut: boolean;
  spells: string;
  result: RunResult;
}

/** Options for a run: rotating Oath and, if owned, a Focused second spell. */
export function optionsForRun(save: SaveData, runIndex: number, threat: number): RunOptions {
  const oath: OathId = OATH_IDS[runIndex % OATH_IDS.length];
  const options: RunOptions = { oath, threat };
  if (save.upgrades.attunement > 0 && save.upgrades.focus > 0) {
    const candidates: SpellId[] = SPELL_IDS.filter(
      (id) => id !== 'arcaneBolt' && id !== OATHS[oath].spellId,
    );
    options.secondSpell = candidates[runIndex % candidates.length];
  }
  return options;
}

/** Plays one full run with a seeded RNG and returns its outcome. */
export function simulateRun(request: SimRequest): RunOutcome {
  const options = optionsForRun(request.save, request.runIndex, request.threat);
  if (request.endless) options.endless = true;

  const random = mulberry32(request.seed);
  const originalRandom = Math.random;
  Math.random = random;
  try {
    const state = createRun(request.save, request.stageIndex, 1280, options);
    const maxSteps = Math.floor(MAX_TIME / DT);
    let steps = 0;
    let timedOut = false;
    while ((state.phase === 'playing' || state.phase === 'levelup') && steps < maxSteps) {
      steps += 1;
      if (state.phase === 'levelup') {
        pickDraft(state, chooseDraftIndex(state));
        continue;
      }
      const events: SimEvent[] = [];
      stepGame(state, DT, events);
    }
    if (state.phase === 'playing' || state.phase === 'levelup') {
      timedOut = true;
      forfeitRun(state);
    }
    const result = state.result as RunResult;
    return {
      win: result.outcome === 'victory',
      wave: result.waveReached,
      time: result.duration,
      level: result.level,
      kills: result.kills,
      timedOut,
      spells: state.spells
        .map((s) => `${s.id}:${s.level}${s.evolution === 'b' ? 'b' : ''}`)
        .join(','),
      result,
    };
  } finally {
    Math.random = originalRandom;
  }
}

/** Plays one run for a balance-sim preset. */
export function simulatePresetRun(
  preset: Preset,
  stageIndex: number,
  threat: number,
  runIndex: number,
  seed: number,
): RunOutcome {
  return simulateRun({
    save: saveForPreset(preset),
    stageIndex,
    threat,
    runIndex,
    seed,
  });
}

/* ------------------------------------------------------------------ */
/* Table output                                                        */
/* ------------------------------------------------------------------ */

export function pad(text: string, width: number): string {
  return text.length >= width ? text.slice(0, width) : text + ' '.repeat(width - text.length);
}

export function padLeft(text: string, width: number): string {
  return text.length >= width ? text : ' '.repeat(width - text.length) + text;
}

/** Reads a numeric env override (for example SIM_STAGES=6,10,30). */
export function envValue(name: string): string {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
    ?.env;
  return env?.[name] ?? '';
}
