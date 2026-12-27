import { ASCENSION_MAX, ascensionCost, pendingAscensionPerks } from './ascension';
import { STAGES } from './data/stages';
import { WORKSHOP_UPGRADES, workshopCost } from './data/workshop';
import { ENDLESS_MILESTONE_EVERY } from './endless';
import { WAVES_PER_STAGE } from './types';
import type { SaveData, WorkshopDef } from './types';

/** Icon names used by the Next goal card (all exist in ui/icons.ts). */
export type GoalIcon = 'gift' | 'workshop' | 'sword' | 'rune' | 'star';

/** One suggested next step for the player, with an optional progress bar. */
export interface NextGoal {
  icon: GoalIcon;
  title: string;
  detail: string;
  /** Bar fill from 0 to 1, or null when the goal has no bar. */
  progress: number | null;
  /** Bar values for assistive tech; null when the goal has no bar. */
  now: number | null;
  max: number | null;
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function bar(now: number, max: number): Pick<NextGoal, 'progress' | 'now' | 'max'> {
  const safeMax = Math.max(1, max);
  const safeNow = Math.min(safeMax, Math.max(0, now));
  return { progress: clamp01(safeNow / safeMax), now: safeNow, max: safeMax };
}

/** Workshop upgrades that are not maxed and have their requirement met. */
function availableUpgrades(save: SaveData): Array<{ def: WorkshopDef; cost: number }> {
  const out: Array<{ def: WorkshopDef; cost: number }> = [];
  for (const def of WORKSHOP_UPGRADES) {
    const level = save.upgrades[def.id] ?? 0;
    if (level >= def.maxLevel) continue;
    if (def.requires && (save.upgrades[def.requires] ?? 0) < 1) continue;
    out.push({ def, cost: workshopCost(def.baseCost, level) });
  }
  return out;
}

/** Picks the most expensive Workshop upgrade the current shards already cover. */
export function affordableUpgrade(save: SaveData): { def: WorkshopDef; cost: number } | null {
  const shards = Math.max(0, Math.floor(save.shards ?? 0));
  let best: { def: WorkshopDef; cost: number } | null = null;
  for (const item of availableUpgrades(save)) {
    if (shards < item.cost) continue;
    if (!best || item.cost > best.cost) best = item;
  }
  return best;
}

/**
 * Picks one clear next step for the main menu, in this order:
 * 1. Claim a pending Ascension perk.
 * 2. Buy a Workshop upgrade that the current shards already cover.
 * 3. Clear the first stage that is not cleared yet.
 * 4. After all stages: save for the cheapest Workshop upgrade.
 * 5. Then: buy the next Ascension level.
 * 6. Then: reach the next Endless Rift milestone.
 */
export function nextGoal(save: SaveData): NextGoal {
  const shards = Math.max(0, Math.floor(save.shards ?? 0));

  // 1. A perk choice is waiting.
  const ascension = Math.min(ASCENSION_MAX, Math.max(0, Math.round(save.ascension ?? 0)));
  const pending = pendingAscensionPerks(ascension, save.ascensionPerks ?? []);
  if (pending > 0) {
    return {
      icon: 'gift',
      title: pending === 1 ? 'Choose your Ascension perk' : `Choose ${pending} Ascension perks`,
      detail: `Ascension Lv ${ascension}`,
      progress: null,
      now: null,
      max: null,
    };
  }

  // 2. Shards can buy an upgrade right now (same pick as the Workshop hint).
  const available = availableUpgrades(save);
  const affordable = affordableUpgrade(save);
  if (affordable) {
    return {
      icon: 'workshop',
      title: `Buy ${affordable.def.name}`,
      detail: `${formatNumber(affordable.cost)} shards · Ready in the Workshop`,
      ...bar(affordable.cost, affordable.cost),
    };
  }

  // 3. The first stage that still waits for a clear.
  const uncleared = STAGES.findIndex((_, i) => (save.bestWave[i] ?? 0) < WAVES_PER_STAGE);
  if (uncleared >= 0) {
    const best = Math.max(0, Math.round(save.bestWave[uncleared] ?? 0));
    return {
      icon: 'sword',
      title: `Clear Stage ${uncleared + 1} · ${STAGES[uncleared].name}`,
      detail: `Best wave ${best} of ${WAVES_PER_STAGE}`,
      ...bar(best, WAVES_PER_STAGE),
    };
  }

  // 4. Every stage is cleared: save for the next Workshop upgrade.
  if (available.length > 0) {
    let cheapest = available[0];
    for (const item of available) {
      if (item.cost < cheapest.cost) cheapest = item;
    }
    return {
      icon: 'workshop',
      title: `Save for ${cheapest.def.name}`,
      detail: `${formatNumber(Math.min(shards, cheapest.cost))} / ${formatNumber(cheapest.cost)} shards`,
      ...bar(shards, cheapest.cost),
    };
  }

  // 5. Workshop is full: the next Ascension level.
  if (ascension < ASCENSION_MAX) {
    const cost = ascensionCost(ascension);
    return {
      icon: 'star',
      title: `Ascend to Ascension Lv ${ascension + 1}`,
      detail: `${formatNumber(Math.min(shards, cost))} / ${formatNumber(cost)} shards`,
      ...bar(shards, cost),
    };
  }

  // 6. Everything else is done: the next Endless Rift milestone.
  const bestEndless = Math.max(0, Math.floor(save.endlessBest ?? 0));
  if (bestEndless <= 0) {
    return {
      icon: 'rune',
      title: 'Enter the Endless Rift',
      detail: 'Waves never stop',
      progress: null,
      now: null,
      max: null,
    };
  }
  const target = (Math.floor(bestEndless / ENDLESS_MILESTONE_EVERY) + 1) * ENDLESS_MILESTONE_EVERY;
  const base = target - ENDLESS_MILESTONE_EVERY;
  return {
    icon: 'rune',
    title: `Reach wave ${target} in the Endless Rift`,
    detail: `Best wave ${bestEndless}`,
    ...bar(bestEndless - base, ENDLESS_MILESTONE_EVERY),
  };
}
