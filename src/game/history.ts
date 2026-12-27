import { OATH_IDS, OATHS } from './data/oaths';
import { SPELL_IDS } from './data/spells';
import { STAGES } from './data/stages';
import { THREAT_STEPS } from './types';
import type {
  OathId,
  RunCardDamage,
  RunCardSnapshot,
  RunCardSpell,
  RunHistoryEntry,
  RunResult,
  SaveData,
  SpellId,
} from './types';

/** Maximum number of finished runs kept in the local history list. */
export const HISTORY_LIMIT = 20;

function finiteInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function roman(n: number): string {
  const table: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let left = Math.max(0, Math.floor(n));
  let out = '';
  for (const [value, glyph] of table) {
    while (left >= value) {
      out += glyph;
      left -= value;
    }
  }
  return out;
}

function timeText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Adds a finished run to the front of the list and keeps only the newest entries. */
export function addHistoryEntry(
  history: readonly RunHistoryEntry[],
  entry: RunHistoryEntry,
): RunHistoryEntry[] {
  return [entry, ...history].slice(0, HISTORY_LIMIT);
}

/**
 * Builds a history entry from a finished run result. Pass the run's summary
 * card snapshot so the run can be reopened and shared again from Records.
 */
export function historyEntryFromRun(
  result: RunResult,
  spells: readonly SpellId[],
  date: number = Date.now(),
  card?: RunCardSnapshot,
): RunHistoryEntry {
  const unique: SpellId[] = [];
  for (const id of spells) {
    if (SPELL_IDS.includes(id) && !unique.includes(id)) unique.push(id);
  }
  const stageIndex = Math.min(
    STAGES.length - 1,
    Math.max(0, Math.floor(Number.isFinite(result.stageIndex) ? result.stageIndex : 0)),
  );
  const entry: RunHistoryEntry = {
    date: Number.isFinite(date) ? Math.round(date) : Date.now(),
    stageIndex,
    endless: result.endless === true,
    oath: result.oath,
    threat: finiteInt(result.threat, 0, 0, THREAT_STEPS - 1),
    outcome: result.outcome === 'victory' ? 'victory' : 'defeat',
    waveReached: finiteInt(result.waveReached, 1, 1, 9999),
    wavesCleared: finiteInt(result.wavesCleared, 0, 0, 9999),
    kills: finiteInt(result.kills, 0, 0, 999999),
    level: finiteInt(result.level, 1, 1, 999),
    duration: Math.round(finiteNumber(result.duration, 0, 0, 86400 * 7)),
    shards: finiteInt(result.shardsGained, 0, 0, 99999999),
    flawless: result.flawless === true,
    spells: unique,
  };
  if (card) entry.card = card;
  return entry;
}

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Only plain 6-digit hex colors are kept, because card data can come from an imported save. */
function safeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim()) ? value.trim() : fallback;
}

/** Validates a stored share-card snapshot. Malformed cards are dropped. */
export function sanitizeCardSnapshot(raw: unknown): RunCardSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const d = raw as Record<string, unknown>;
  const title = cleanText(d.title, 80);
  const stageLabel = cleanText(d.stageLabel, 60);
  const stats: Array<{ label: string; value: string }> = [];
  if (Array.isArray(d.stats)) {
    for (const item of d.stats.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const label = cleanText(row.label, 24);
      const value = cleanText(row.value, 24);
      if (label && value) stats.push({ label, value });
    }
  }
  if (!title || !stageLabel || stats.length === 0) return undefined;
  const damage: RunCardDamage[] = [];
  if (Array.isArray(d.damage)) {
    for (const item of d.damage.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const name = cleanText(row.name, 40);
      if (!name) continue;
      damage.push({
        name,
        color: safeColor(row.color, '#e7c780'),
        damage: finiteInt(row.damage, 0, 0, 1e12),
        share: finiteNumber(row.share, 0, 0, 1),
      });
    }
  }
  const spells: RunCardSpell[] = [];
  if (Array.isArray(d.spells)) {
    for (const item of d.spells.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const name = cleanText(row.name, 40);
      if (!name) continue;
      spells.push({
        name,
        level: finiteInt(row.level, 1, 1, 99),
        color: safeColor(row.color, '#e7c780'),
      });
    }
  }
  const badges: string[] = [];
  if (Array.isArray(d.badges)) {
    for (const badge of d.badges.slice(0, 4)) {
      const text = cleanText(badge, 32);
      if (text) badges.push(text);
    }
  }
  return {
    outcome: d.outcome === 'victory' ? 'victory' : 'defeat',
    endless: d.endless === true,
    title,
    stageLabel,
    threatLabel: cleanText(d.threatLabel, 24),
    oathName: cleanText(d.oathName, 40) || null,
    oathColor: safeColor(d.oathColor, '#e7c780'),
    stats,
    badges,
    damage,
    totalDamage: finiteInt(d.totalDamage, 0, 0, 1e12),
    dps: finiteNumber(d.dps, 0, 0, 1e9),
    shardsGained: finiteInt(d.shardsGained, 0, 0, 99999999),
    spells,
    footer: cleanText(d.footer, 80) || 'Face the rift. Hold the wall.',
  };
}

/** Drops malformed history rows and keeps at most HISTORY_LIMIT entries. */
export function sanitizeHistory(raw: unknown): RunHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: RunHistoryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    if (row.outcome !== 'victory' && row.outcome !== 'defeat') continue;
    const oath = typeof row.oath === 'string' && row.oath in OATHS ? (row.oath as OathId) : null;
    const spells: SpellId[] = [];
    if (Array.isArray(row.spells)) {
      for (const id of row.spells) {
        if (typeof id === 'string' && SPELL_IDS.includes(id as SpellId) && !spells.includes(id as SpellId)) {
          spells.push(id as SpellId);
        }
      }
    }
    const card = sanitizeCardSnapshot(row.card);
    out.push({
      date: finiteInt(row.date, 0, 0, 8_640_000_000_000_000),
      stageIndex: finiteInt(row.stageIndex, 0, 0, STAGES.length - 1),
      endless: row.endless === true,
      oath,
      threat: finiteInt(row.threat, 0, 0, THREAT_STEPS - 1),
      outcome: row.outcome,
      waveReached: finiteInt(row.waveReached, 1, 1, 9999),
      wavesCleared: finiteInt(row.wavesCleared, 0, 0, 9999),
      kills: finiteInt(row.kills, 0, 0, 999999),
      level: finiteInt(row.level, 1, 1, 999),
      duration: finiteInt(row.duration, 0, 0, 86400 * 7),
      shards: finiteInt(row.shards, 0, 0, 99999999),
      flawless: row.flawless === true,
      spells,
      ...(card ? { card } : {}),
    });
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

export interface HistoryTally {
  runs: number;
  wins: number;
}

export interface HistoryCareerStats {
  totalRuns: number;
  victories: number;
  winRate: number;
  stagesCleared: number;
  totalStages: number;
  flawlessClears: number;
  fastestVictory: number | null;
  bestEndless: number;
  ascension: number;
  lifetimeShards: number;
  historyRuns: number;
  historyWins: number;
  byOath: Record<OathId, HistoryTally>;
  bySpell: Record<SpellId, HistoryTally>;
  recentShards: number;
  recentTime: number;
  recentKills: number;
}

/** Career totals from the save plus win rates from the recent run history. */
export function careerStats(save: SaveData): HistoryCareerStats {
  const byOath = {} as Record<OathId, HistoryTally>;
  for (const oath of OATH_IDS) byOath[oath] = { runs: 0, wins: 0 };
  const bySpell = {} as Record<SpellId, HistoryTally>;
  for (const id of SPELL_IDS) bySpell[id] = { runs: 0, wins: 0 };

  let historyWins = 0;
  let recentShards = 0;
  let recentTime = 0;
  let recentKills = 0;
  for (const entry of save.history) {
    const win = entry.outcome === 'victory';
    if (win) historyWins += 1;
    recentShards += entry.shards;
    recentTime += entry.duration;
    recentKills += entry.kills;
    if (entry.oath && byOath[entry.oath]) {
      byOath[entry.oath].runs += 1;
      if (win) byOath[entry.oath].wins += 1;
    }
    for (const spell of entry.spells) {
      if (bySpell[spell]) {
        bySpell[spell].runs += 1;
        if (win) bySpell[spell].wins += 1;
      }
    }
  }

  let stagesCleared = 0;
  let flawlessClears = 0;
  let fastestVictory: number | null = null;
  for (const record of save.records) {
    if (record.threatCleared >= 0) stagesCleared += 1;
    if (record.flawless) flawlessClears += 1;
    if (record.bestTime !== null && (fastestVictory === null || record.bestTime < fastestVictory)) {
      fastestVictory = record.bestTime;
    }
  }

  return {
    totalRuns: save.totalRuns,
    victories: save.victories,
    winRate: save.totalRuns > 0 ? save.victories / save.totalRuns : 0,
    stagesCleared,
    totalStages: STAGES.length,
    flawlessClears,
    fastestVictory,
    bestEndless: save.endlessBest,
    ascension: save.ascension,
    lifetimeShards: save.lifetimeShards,
    historyRuns: save.history.length,
    historyWins,
    byOath,
    bySpell,
    recentShards,
    recentTime,
    recentKills,
  };
}

/** Short title for a history row, e.g. "Stage 12 · Threat II" or "Endless Rift". */
export function historyEntryTitle(entry: RunHistoryEntry): string {
  if (entry.endless) return 'Endless Rift';
  const stage = STAGES[entry.stageIndex] ?? STAGES[0];
  const threat = entry.threat > 0 ? ` · Threat ${roman(entry.threat)}` : '';
  return `Stage ${entry.stageIndex + 1} · ${stage.name}${threat}`;
}

/** One-line result text for sharing a single run. */
export function historyShareText(entry: RunHistoryEntry): string {
  const pieces: string[] = [];
  const oathName = entry.oath && OATHS[entry.oath] ? OATHS[entry.oath].name : null;
  if (entry.endless) {
    pieces.push(
      `Arcane Bastion — Endless Rift: reached wave ${entry.waveReached}${entry.threat > 0 ? ` · Threat ${roman(entry.threat)}` : ''}, level ${entry.level}`,
    );
  } else {
    const stage = STAGES[entry.stageIndex] ?? STAGES[0];
    const threat = entry.threat > 0 ? ` at Threat ${roman(entry.threat)}` : '';
    pieces.push(
      entry.outcome === 'victory'
        ? `Arcane Bastion — Cleared Stage ${entry.stageIndex + 1} (${stage.name})${threat} in ${timeText(entry.duration)}${entry.flawless ? ' without a scratch' : ''}`
        : `Arcane Bastion — Fell at wave ${entry.waveReached} of Stage ${entry.stageIndex + 1} (${stage.name})${threat}`,
    );
  }
  if (oathName) pieces.push(`with ${oathName}`);
  pieces.push(`${entry.kills} kills · ${entry.shards} shards`);
  return `${pieces.join(' · ')}.`;
}

/** One-line career summary for sharing. */
export function careerShareText(save: SaveData): string {
  const stats = careerStats(save);
  const winPct = Math.round(stats.winRate * 100);
  return `Arcane Bastion — ${stats.victories}/${stats.totalRuns} victories (${winPct}%) · ${stats.stagesCleared}/${stats.totalStages} stages cleared · Endless best wave ${stats.bestEndless} · Ascension ${stats.ascension}.`;
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Uses the native share sheet when the device has one; otherwise copies the
 * text to the clipboard. Never throws.
 */
export async function shareOrCopyText(text: string): Promise<ShareOutcome> {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'Arcane Bastion', text });
      return 'shared';
    } catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '';
      if (name === 'AbortError') return 'cancelled';
      // Share failed for another reason: fall through to copying.
    }
  }
  try {
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // Clipboard API blocked: try the legacy path below.
  }
  try {
    if (typeof document !== 'undefined' && document.body) {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'true');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      area.style.pointerEvents = 'none';
      document.body.appendChild(area);
      area.select();
      area.setSelectionRange(0, text.length);
      const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
      area.remove();
      if (ok) return 'copied';
    }
  } catch {
    // Fall through to failed.
  }
  return 'failed';
}
