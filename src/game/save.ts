import { STAGES } from './data/stages';
import { WORKSHOP_BY_ID } from './data/workshop';
import { ASCENSION_MAX, sanitizeAscensionPerks } from './ascension';
import { DEFAULT_BASTION_STYLE, isBastionStyleId } from './data/bastion-styles';
import { emptyCodex, sanitizeCodex } from './codex';
import { sanitizeHistory } from './history';
import { isOathId } from './data/oaths';
import { addEndlessBest } from './endless';
import type {
  BastionStyleId,
  DisplaySettings,
  EndlessBestEntry,
  MetaUpgradeId,
  MetaUpgradeLevels,
  SaveData,
  StageRecord,
} from './types';
import { THREAT_STEPS, WAVES_PER_STAGE } from './types';

export const SAVE_KEY = 'arcane-bastion-save-v1';
export const SAVE_VERSION = 2 as const;
/** Old saves were made when a stage had 10 waves. A full clear was bestWave 10. */
const LEGACY_SAVE_VERSION = 1;
const LEGACY_WAVES_PER_STAGE = 10;

export const UPGRADE_IDS: MetaUpgradeId[] = [
  'masonry',
  'mastery',
  'quickening',
  'greed',
  'attunement',
  'focus',
  'heirloom',
  'veteran',
  'foresight',
  'thorns',
];

function emptyRecord(): StageRecord {
  return { threatCleared: -1, flawless: false, bestTime: null };
}

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    shards: 0,
    unlockedStage: 0,
    selectedStage: 0,
    selectedThreat: 0,
    upgrades: {
      masonry: 0,
      mastery: 0,
      quickening: 0,
      greed: 0,
      attunement: 0,
      focus: 0,
      heirloom: 0,
      veteran: 0,
      foresight: 0,
      thorns: 0,
    },
    bestWave: STAGES.map(() => 0),
    records: STAGES.map(() => emptyRecord()),
    totalRuns: 0,
    victories: 0,
    lifetimeShards: 0,
    endlessBest: 0,
    endlessBests: [],
    ascension: 0,
    ascensionPerks: [],
    history: [],
    display: defaultDisplay(),
    codex: emptyCodex(),
    muted: false,
    music: true,
    vibration: true,
    ownedStyles: [DEFAULT_BASTION_STYLE],
    bastionStyle: DEFAULT_BASTION_STYLE,
  };
}

/** Default readability, motion, and battery settings. */
export function defaultDisplay(): DisplaySettings {
  return { textSize: 'normal', highContrast: false, reduceEffects: false, batterySaver: false, shapeCues: false };
}

/** Cleans untrusted display settings, filling missing fields with defaults. */
export function sanitizeDisplay(raw: unknown): DisplaySettings {
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const textSize = data.textSize === 'large' || data.textSize === 'xlarge' ? data.textSize : 'normal';
  return {
    textSize,
    highContrast: data.highContrast === true,
    reduceEffects: data.reduceEffects === true,
    batterySaver: data.batterySaver === true,
    shapeCues: data.shapeCues === true,
  };
}

function int(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function cleanUpgrades(raw: unknown): MetaUpgradeLevels {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = defaultSave().upgrades;
  for (const id of UPGRADE_IDS) {
    out[id] = int(source[id], 0, 0, WORKSHOP_BY_ID[id].maxLevel);
  }
  return out;
}

/** True once the last stage has been cleared at least once (Endless Rift). */
export function isEndlessUnlocked(save: SaveData): boolean {
  const last = STAGES.length - 1;
  return (
    (save.bestWave[last] ?? 0) >= WAVES_PER_STAGE ||
    (save.records[last]?.threatCleared ?? -1) >= 0
  );
}

/**
 * Highest Threat level a player may pick for a stage. The base stage is always
 * open. Each cleared Threat level unlocks the next one, up to Threat V.
 */
export function maxSelectableThreat(save: SaveData, stageIndex: number): number {
  const best = save.bestWave[stageIndex] ?? 0;
  if (best < WAVES_PER_STAGE) return 0;
  const cleared = Math.max(0, save.records[stageIndex]?.threatCleared ?? 0);
  return Math.min(THREAT_STEPS, cleared + 1);
}

/** Roman numeral for a Threat level (0 = standard, 1–5 = I–V). */
export function threatRoman(threat: number): string {
  const t = int(threat, 0, 0, THREAT_STEPS);
  return t === 0 ? '0' : ['I', 'II', 'III', 'IV', 'V'][t - 1];
}

function sanitize(raw: unknown): SaveData {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const data = raw as Record<string, unknown>;
  const unlockedStage = int(data.unlockedStage, 0, 0, STAGES.length - 1);
  const selectedStage = int(data.selectedStage, unlockedStage, 0, unlockedStage);
  const upgrades = cleanUpgrades(data.upgrades);
  const legacy = data.version !== SAVE_VERSION;
  const savedBest = Array.isArray(data.bestWave) ? data.bestWave : [];
  const bestWave = STAGES.map((_, i) => {
    const wave = int(savedBest[i], 0, 0, WAVES_PER_STAGE);
    // A cleared stage in an old save (10/10) stays cleared with 20 waves.
    return legacy && wave >= LEGACY_WAVES_PER_STAGE ? WAVES_PER_STAGE : wave;
  });
  const savedRecords = Array.isArray(data.records) ? data.records : [];
  const records: StageRecord[] = STAGES.map((_, i) => {
    const rawRec = (savedRecords[i] && typeof savedRecords[i] === 'object'
      ? savedRecords[i]
      : {}) as Record<string, unknown>;
    let threatCleared = int(rawRec.threatCleared, -1, -1, THREAT_STEPS);
    // Saves from before Threat levels: a cleared stage starts at Threat 0 cleared.
    if (bestWave[i] >= WAVES_PER_STAGE && threatCleared < 0) threatCleared = 0;
    const bestTimeRaw = rawRec.bestTime;
    const bestTime =
      typeof bestTimeRaw === 'number' && Number.isFinite(bestTimeRaw) && bestTimeRaw > 0
        ? Math.min(1e7, bestTimeRaw)
        : null;
    return { threatCleared, flawless: rawRec.flawless === true, bestTime };
  });

  const rawBests = Array.isArray(data.endlessBests) ? data.endlessBests : [];
  let endlessBests: EndlessBestEntry[] = [];
  for (const item of rawBests) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const wave = int(rec.wave, 0, 0, 1e6);
    if (wave <= 0) continue;
    const oath = isOathId(rec.oath) ? rec.oath : null;
    const date =
      typeof rec.date === 'number' && Number.isFinite(rec.date) && rec.date > 0
        ? Math.min(1e15, rec.date)
        : 0;
    endlessBests = addEndlessBest(endlessBests, { wave, oath, date });
  }
  const endlessBest = Math.max(
    int(data.endlessBest, 0, 0, 1e6),
    ...endlessBests.map((entry) => entry.wave),
  );
  const ascension = int(data.ascension, 0, 0, ASCENSION_MAX);
  const codex = sanitizeCodex(data.codex);
  const ascensionPerks = sanitizeAscensionPerks(data.ascensionPerks, ascension);
  const history = sanitizeHistory(data.history);
  const display = sanitizeDisplay(data.display);

  // Cosmetic styles: the standard look is always owned; the chosen look must be owned.
  const ownedStyles: BastionStyleId[] = [DEFAULT_BASTION_STYLE];
  if (Array.isArray(data.ownedStyles)) {
    for (const id of data.ownedStyles) {
      if (isBastionStyleId(id) && !ownedStyles.includes(id)) ownedStyles.push(id);
    }
  }
  const bastionStyle: BastionStyleId =
    isBastionStyleId(data.bastionStyle) && ownedStyles.includes(data.bastionStyle)
      ? data.bastionStyle
      : DEFAULT_BASTION_STYLE;

  const save: SaveData = {
    version: SAVE_VERSION,
    shards: Math.floor(num(data.shards, 0, 0, 1e12)),
    unlockedStage,
    selectedStage,
    selectedThreat: int(data.selectedThreat, 0, 0, THREAT_STEPS),
    upgrades,
    bestWave,
    records,
    totalRuns: int(data.totalRuns, 0, 0, 1e9),
    victories: int(data.victories, 0, 0, 1e9),
    lifetimeShards: Math.floor(num(data.lifetimeShards, 0, 0, 1e12)),
    endlessBest,
    endlessBests,
    ascension,
    ascensionPerks,
    history,
    display,
    codex,
    muted: data.muted === true,
    music: data.music !== false,
    vibration: data.vibration !== false,
    ownedStyles,
    bastionStyle,
  };
  save.selectedThreat = Math.min(save.selectedThreat, maxSelectableThreat(save, selectedStage));
  return save;
}

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return sanitize(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function persistSave(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Storage can be unavailable in private windows. The run still works in memory.
  }
}

export function exportSave(save: SaveData): string {
  return JSON.stringify(save, null, 2);
}

/**
 * Validates pasted JSON before replacing a save. Throws a short, readable
 * error when the text is not an Arcane Bastion save.
 */
export function importSaveFromJson(text: string): SaveData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('That text is not valid JSON.');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('The save must be a JSON object.');
  }
  const data = raw as Record<string, unknown>;
  if (data.version !== LEGACY_SAVE_VERSION && data.version !== SAVE_VERSION) {
    throw new Error('Unsupported save version. Expected version 1 or 2.');
  }
  if (typeof data.shards !== 'number' || !Number.isFinite(data.shards) || data.shards < 0) {
    throw new Error('The save is missing a valid shard balance.');
  }
  if (data.upgrades === null || typeof data.upgrades !== 'object' || Array.isArray(data.upgrades)) {
    throw new Error('The save is missing Workshop upgrades.');
  }
  const upgrades = data.upgrades as Record<string, unknown>;
  for (const id of UPGRADE_IDS) {
    const value = upgrades[id];
    // Backups from before a Workshop upgrade existed simply start it at 0.
    if (value === undefined) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      throw new Error(`The save has an invalid "${id}" upgrade level.`);
    }
  }
  if (
    typeof data.unlockedStage !== 'number' ||
    !Number.isFinite(data.unlockedStage) ||
    data.unlockedStage < 0
  ) {
    throw new Error('The save has an invalid unlocked stage.');
  }
  return sanitize(data);
}
