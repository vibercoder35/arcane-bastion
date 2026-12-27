/**
 * Progression simulator for Arcane Bastion (npm run sim:progress).
 *
 * It plays a fresh save from Stage 1 to Stage 30 with the real engine and the
 * real Workshop costs. After every run it applies the app's save rules
 * (shards, best wave, records, unlocks) and spends shards on Workshop upgrades
 * with a fixed greedy policy. Several seeded careers are simulated and their
 * results are averaged per stage.
 *
 * Spending policy: buy a missing unique unlock (Second Attunement, then
 * Focused Attunement, Ancestral Heirloom, Veteran's Start) whenever the
 * current shard balance covers it; otherwise buy the cheapest available
 * upgrade. Once the Workshop is complete, leftover shards buy Ascension
 * levels. Repeat until nothing is affordable.
 *
 * The table shows, for each stage, the average attempts and runs, the upgrade
 * levels at the START of the stage (what the player brings to it), shards
 * earned, shards held after spending, and Workshop progress after the stage.
 */
import { STAGES } from '../src/game/data/stages';
import { STAGE_RULES } from '../src/game/data/rules';
import { WORKSHOP_BY_ID, WORKSHOP_UPGRADES, workshopCost } from '../src/game/data/workshop';
import {
  ASCENSION_MAX,
  ascensionCost,
  ascensionPerkOffers,
  ascensionUnlocked,
  pendingAscensionPerks,
} from '../src/game/ascension';
import { defaultSave } from '../src/game/save';
import type { MetaUpgradeId, MetaUpgradeLevels, RunResult, SaveData } from '../src/game/types';
import { WAVES_PER_STAGE } from '../src/game/types';
import { envValue, mulberry32, pad, padLeft, simulateRun } from './sim-lib';

const MAX_ATTEMPTS = 8;
const DEFAULT_CAREERS = 10;
const CAREERS = Math.max(1, Math.round(Number(envValue('PROGRESS_CAREERS')) || DEFAULT_CAREERS));

const UNLOCK_ORDER: MetaUpgradeId[] = ['attunement', 'focus', 'heirloom', 'veteran'];
const CORE_IDS: MetaUpgradeId[] = ['masonry', 'mastery', 'quickening', 'greed', 'foresight', 'thorns'];
const TOTAL_LEVELS = WORKSHOP_UPGRADES.reduce((sum, def) => sum + def.maxLevel, 0);

// Prefix sums of level costs: COST_PREFIX[id][level] = total cost of levels 0..level-1.
const COST_PREFIX = new Map<MetaUpgradeId, number[]>();
for (const def of WORKSHOP_UPGRADES) {
  const prefix = [0];
  for (let level = 0; level < def.maxLevel; level++) {
    prefix.push(prefix[level] + workshopCost(def.baseCost, level));
  }
  COST_PREFIX.set(def.id, prefix);
}
const TOTAL_COST = WORKSHOP_UPGRADES.reduce(
  (sum, def) => sum + (COST_PREFIX.get(def.id)?.[def.maxLevel] ?? 0),
  0,
);

/** Share of the whole Workshop cost that the owned levels represent. */
function spentShare(upgrades: MetaUpgradeLevels): number {
  let spent = 0;
  for (const id of Object.keys(upgrades) as MetaUpgradeId[]) {
    spent += COST_PREFIX.get(id)?.[upgrades[id]] ?? 0;
  }
  return (spent / TOTAL_COST) * 100;
}

function availableUpgrade(save: SaveData, id: MetaUpgradeId): boolean {
  const def = WORKSHOP_BY_ID[id];
  if (save.upgrades[id] >= def.maxLevel) return false;
  if (def.requires && save.upgrades[def.requires] < 1) return false;
  return true;
}

/**
 * Picks every owed Ascension perk from a seeded 3-card offer (first card), like
 * a player choosing one of the three cards shown after a fifth-level purchase.
 */
function pickPendingPerks(save: SaveData, rng: () => number): void {
  let guard = 0;
  while (pendingAscensionPerks(save.ascension, save.ascensionPerks) > 0 && guard++ < 20) {
    const offers = ascensionPerkOffers(save.ascension, save.ascensionPerks, 3, rng);
    if (offers.length === 0) break;
    save.ascensionPerks.push(offers[0].id);
  }
}

/** Spends shards with the greedy policy described in the file header. */
function spendShards(save: SaveData, perkRng: () => number): number {
  let spent = 0;
  let guard = 0;
  while (guard++ < 20000) {
    let boughtUnlock = false;
    for (const id of UNLOCK_ORDER) {
      if (!availableUpgrade(save, id)) continue;
      const cost = workshopCost(WORKSHOP_BY_ID[id].baseCost, save.upgrades[id]);
      if (save.shards >= cost) {
        save.shards -= cost;
        save.upgrades[id] += 1;
        spent += cost;
        boughtUnlock = true;
        break;
      }
    }
    if (boughtUnlock) continue;

    let bestId: MetaUpgradeId | null = null;
    let bestCost = Infinity;
    for (const id of CORE_IDS) {
      if (!availableUpgrade(save, id)) continue;
      const cost = workshopCost(WORKSHOP_BY_ID[id].baseCost, save.upgrades[id]);
      if (cost <= save.shards && cost < bestCost) {
        bestCost = cost;
        bestId = id;
      }
    }
    if (!bestId) break;
    save.shards -= bestCost;
    save.upgrades[bestId] += 1;
    spent += bestCost;
  }
  // Ascension: the second track, open once the Workshop is complete.
  if (ascensionUnlocked(save.upgrades)) {
    while (save.ascension < ASCENSION_MAX) {
      const cost = ascensionCost(save.ascension);
      if (save.shards < cost) break;
      save.shards -= cost;
      save.ascension += 1;
      spent += cost;
      pickPendingPerks(save, perkRng);
    }
    pickPendingPerks(save, perkRng);
  }
  return spent;
}

function ownedLevels(upgrades: MetaUpgradeLevels): number {
  let total = 0;
  for (const id of Object.keys(upgrades) as MetaUpgradeId[]) total += upgrades[id];
  return total;
}

/** Applies a finished run to the save exactly like the app does. */
function applyRunToSave(save: SaveData, result: RunResult): void {
  save.shards += result.shardsGained;
  save.lifetimeShards += result.shardsGained;
  save.totalRuns += 1;
  if (result.outcome === 'victory') save.victories += 1;
  const idx = result.stageIndex;
  save.bestWave[idx] = Math.max(
    save.bestWave[idx] ?? 0,
    Math.min(WAVES_PER_STAGE, result.wavesCleared),
  );
  if (result.outcome === 'victory') {
    const record = save.records[idx];
    if (result.flawless) record.flawless = true;
    record.threatCleared = Math.max(record.threatCleared, result.threat);
    if (record.bestTime === null || result.duration < record.bestTime) {
      record.bestTime = result.duration;
    }
    if (idx === save.unlockedStage && idx + 1 < STAGES.length) {
      save.unlockedStage = idx + 1;
    }
  }
}

interface StageTotals {
  reached: number;
  cleared: number;
  attempts: number;
  runs: number;
  masonry: number;
  mastery: number;
  quickening: number;
  greed: number;
  shardsEarned: number;
  shardsHeldAfter: number;
  workshopPctAfter: number;
}

function emptyStageTotals(): StageTotals {
  return {
    reached: 0,
    cleared: 0,
    attempts: 0,
    runs: 0,
    masonry: 0,
    mastery: 0,
    quickening: 0,
    greed: 0,
    shardsEarned: 0,
    shardsHeldAfter: 0,
    workshopPctAfter: 0,
  };
}

interface CareerSummary {
  career: number;
  runs: number;
  simSeconds: number;
  stalledAt: number | null;
  maxedAt: number | null;
  shardsLeft: number;
  ascension: number;
  perks: number;
  levels: MetaUpgradeLevels;
}

interface StageAttemptRecord {
  attempts: number;
  cleared: boolean;
}

function runCareer(career: number, stageTotals: StageTotals[]): {
  summary: CareerSummary;
  attemptsByStage: StageAttemptRecord[];
} {
  const save = defaultSave();
  const seedBase = 50_000 + career * 100_000;
  const perkRng = mulberry32((seedBase ^ 0x5bd1e995) >>> 0);
  let runCounter = 0;
  let simSeconds = 0;
  let stalledAt: number | null = null;
  let maxedAt: number | null = null;
  const attemptsByStage: StageAttemptRecord[] = [];

  for (let stageIndex = 0; stageIndex < STAGES.length; stageIndex++) {
    // Snapshot what the player brings into this stage.
    const entry = { ...save.upgrades };
    let attempts = 0;
    let runsHere = 0;
    let earnedHere = 0;
    let cleared = false;

    while (!cleared && attempts < MAX_ATTEMPTS) {
      const outcome = simulateRun({
        save,
        stageIndex,
        threat: 0,
        runIndex: runCounter,
        seed: seedBase + runCounter * 7919,
      });
      runCounter += 1;
      attempts += 1;
      runsHere += 1;
      simSeconds += outcome.result.duration;
      earnedHere += outcome.result.shardsGained;
      applyRunToSave(save, outcome.result);
      spendShards(save, perkRng);
      if (ownedLevels(save.upgrades) >= TOTAL_LEVELS && maxedAt === null) {
        maxedAt = stageIndex + 1;
      }
      if (outcome.win) cleared = true;
    }
    attemptsByStage.push({ attempts, cleared });

    const totals = stageTotals[stageIndex];
    totals.reached += 1;
    if (cleared) totals.cleared += 1;
    totals.attempts += attempts;
    totals.runs += runsHere;
    totals.masonry += entry.masonry;
    totals.mastery += entry.mastery;
    totals.quickening += entry.quickening;
    totals.greed += entry.greed;
    totals.shardsEarned += earnedHere;
    totals.shardsHeldAfter += save.shards;
    totals.workshopPctAfter += spentShare(save.upgrades);

    if (!cleared) {
      stalledAt = stageIndex + 1;
      break;
    }
  }

  return {
    summary: {
      career,
      runs: save.totalRuns,
      simSeconds,
      stalledAt,
      maxedAt,
      shardsLeft: save.shards,
      ascension: save.ascension,
      perks: save.ascensionPerks.length,
      levels: save.upgrades,
    },
    attemptsByStage,
  };
}

function formatLevels(levels: Record<MetaUpgradeId, number>): string {
  const n = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));
  return `M${n(levels.masonry)}/Ma${n(levels.mastery)}/Q${n(levels.quickening)}/G${n(levels.greed)}/T${n(levels.thorns)}/F${n(levels.foresight)}`;
}

function main(): void {
  const started = Date.now();
  const stageTotals = STAGES.map(() => emptyStageTotals());
  const summaries: CareerSummary[] = [];
  const attemptsByStageAll: StageAttemptRecord[][] = [];

  for (let c = 0; c < CAREERS; c++) {
    const { summary, attemptsByStage } = runCareer(c, stageTotals);
    summaries.push(summary);
    attemptsByStageAll.push(attemptsByStage);
  }

  const ruleLabel = (index: number) =>
    STAGES[index].rules.map((r) => STAGE_RULES[r].name).join(' + ') || '—';

  console.log(`Arcane Bastion progression sim (${CAREERS} seeded careers, real engine + Workshop)`);
  console.log(
    'Policy: buy a missing unique unlock (attunement, focus, heirloom, veteran) when affordable, else the cheapest upgrade; after the Workshop is full, buy Ascension.',
  );
  console.log('WShop = share of the total Workshop cost bought (levels owned / 170 levels at 100%).');
  const header = `${pad('Stage', 27)} ${padLeft('Att', 4)} ${padLeft('Runs', 5)} ${padLeft('M/Ma/Q/G (start)', 17)} ${padLeft('Shards', 7)} ${padLeft('Held', 7)} ${padLeft('WShop', 6)}  Rules`;
  console.log(header);
  console.log('-'.repeat(header.length + 14));

  for (let i = 0; i < STAGES.length; i++) {
    const t = stageTotals[i];
    if (t.reached === 0) continue;
    const reached = t.reached;
    const label = `S${String(i + 1).padStart(2, ' ')} ${STAGES[i].name}`;
    const levels = `${(t.masonry / reached).toFixed(0)}/${(t.mastery / reached).toFixed(0)}/${(t.quickening / reached).toFixed(1)}/${(t.greed / reached).toFixed(0)}`;
    const line =
      `${pad(label, 27)} ${padLeft((t.attempts / reached).toFixed(1), 4)} ${padLeft((t.runs / reached).toFixed(1), 5)} ` +
      `${padLeft(levels, 17)} ${padLeft(String(Math.round(t.shardsEarned / reached)), 7)} ${padLeft(String(Math.round(t.shardsHeldAfter / reached)), 7)} ` +
      `${padLeft((t.workshopPctAfter / reached).toFixed(0) + '%', 6)}  ${ruleLabel(i)}${t.cleared < reached ? `  (stalled ${reached - t.cleared}/${reached})` : ''}`;
    console.log(line);
  }
  console.log('-'.repeat(header.length + 14));

  const avg = (values: number[]) =>
    values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length;
  const stalled = summaries.filter((s) => s.stalledAt !== null);
  const maxedStages = summaries.map((s) => s.maxedAt).filter((v): v is number => v !== null);
  const hardStages: string[] = [];
  for (let i = 0; i < STAGES.length; i++) {
    const over = attemptsByStageAll.filter((career) => (career[i]?.attempts ?? 0) > 3).length;
    if (over > 0) hardStages.push(`S${i + 1} ×${over}`);
  }
  console.log(`Careers: ${CAREERS}`);
  console.log(
    `Avg runs per career: ${avg(summaries.map((s) => s.runs)).toFixed(1)}; avg simulated time: ${(avg(summaries.map((s) => s.simSeconds)) / 60).toFixed(1)} min`,
  );
  console.log(
    `Stages with >3 attempts (stage ×careers): ${hardStages.length > 0 ? hardStages.join(', ') : 'none'}`,
  );
  const sortedMaxed = [...maxedStages].sort((a, b) => a - b);
  const maxedText =
    sortedMaxed.length > 0
      ? `stage ${sortedMaxed[0]}–${sortedMaxed[sortedMaxed.length - 1]} (median ${sortedMaxed[Math.floor(sortedMaxed.length / 2)]}); ${sortedMaxed.length}/${CAREERS} careers maxed by S30`
      : 'never within 30 stages';
  console.log(`Workshop reaches 100% at: ${maxedText}`);
  console.log(
    `Stalled careers: ${stalled.length > 0 ? stalled.map((s) => `career ${s.career} at S${s.stalledAt}`).join(', ') : 'none'}`,
  );
  const avgLevels = {} as Record<MetaUpgradeId, number>;
  for (const id of Object.keys(summaries[0].levels) as MetaUpgradeId[]) {
    avgLevels[id] = avg(summaries.map((s) => s.levels[id]));
  }
  const sortedAsc = summaries.map((s) => s.ascension).sort((a, b) => a - b);
  const medianAsc = sortedAsc[Math.floor(sortedAsc.length / 2)] ?? 0;
  const ascMaxed = summaries.filter((s) => s.ascension >= ASCENSION_MAX).length;
  console.log(
    `Ascension at end: avg ${avg(summaries.map((s) => s.ascension)).toFixed(1)}, median ${medianAsc}, maxed (Lv ${ASCENSION_MAX}) in ${ascMaxed}/${CAREERS} careers`,
  );
  console.log(
    `Ascension perks picked at end: avg ${avg(summaries.map((s) => s.perks)).toFixed(1)}; pending choices: ${summaries.reduce((sum, s) => sum + Math.max(0, Math.floor(s.ascension / 5) - s.perks), 0)}`,
  );
  console.log(
    `Leftover shards at end: ${avg(summaries.map((s) => s.shardsLeft)).toFixed(0)}; avg final levels: ${formatLevels(avgLevels)}`,
  );
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
}

main();
