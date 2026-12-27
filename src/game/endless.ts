import type {
  BossAbility,
  EndlessBestEntry,
  GameState,
  StageRuleId,
} from './types';
import { STAGES } from './data/stages';
import { STAGE_RULES } from './data/rules';

/**
 * Endless Rift milestones. Every five cleared waves brings one change, in a
 * fixed cycle: a new stage rule, a new boss art, then a boon choice.
 */
export const ENDLESS_MILESTONE_EVERY = 5;

/** Rules added by rule milestones, one after another, then repeating. */
export const ENDLESS_RULE_CYCLE: StageRuleId[] = [
  'frenzy',
  'blinking',
  'leeching',
  'drowned',
  'warded',
  'doubleShot',
];

/** Boss arts added by boss-art milestones. Bosses use every unlocked art. */
export const ENDLESS_BOSS_ARTS: BossAbility[] = [
  { kind: 'curse', every: 15, windup: 1.0, power: 0.6, duration: 4, name: 'Rift Curse' },
  { kind: 'portal', every: 16, windup: 1.1, count: 3, type: 'stalker', name: 'Void Portal' },
  { kind: 'slam', every: 13, windup: 1.05, power: 0.36, name: 'Endless Quake' },
  { kind: 'volley', every: 11.5, windup: 0.9, count: 6, power: 0.1, name: 'Endless Volley' },
  { kind: 'curse', every: 13, windup: 1.0, power: 0.8, duration: 5, name: 'Deepening Curse' },
  { kind: 'portal', every: 15, windup: 1.0, count: 2, type: 'knight', name: 'Knight Portal' },
];

export type EndlessMilestoneKind = 'rule' | 'bossArt' | 'boon';

export interface EndlessMilestone {
  /** Wave that was just cleared, e.g. 5, 10, 15. */
  wave: number;
  /** 1-based milestone number (wave / 5). */
  index: number;
  kind: EndlessMilestoneKind;
  title: string;
  detail: string;
  rule?: StageRuleId;
  art?: BossAbility;
}

const KIND_CYCLE: EndlessMilestoneKind[] = ['rule', 'bossArt', 'boon'];

/** The milestone granted after clearing `wave` in the Endless Rift, or null. */
export function endlessMilestoneAt(wave: number): EndlessMilestone | null {
  if (!Number.isFinite(wave) || wave <= 0 || wave % ENDLESS_MILESTONE_EVERY !== 0) return null;
  const index = Math.round(wave / ENDLESS_MILESTONE_EVERY);
  const cycle = Math.floor((index - 1) / KIND_CYCLE.length);
  const kind = KIND_CYCLE[(index - 1) % KIND_CYCLE.length];
  if (kind === 'rule') {
    const rule = ENDLESS_RULE_CYCLE[cycle % ENDLESS_RULE_CYCLE.length];
    return {
      wave,
      index,
      kind,
      rule,
      title: `New rule: ${STAGE_RULES[rule].name}`,
      detail: STAGE_RULES[rule].description,
    };
  }
  if (kind === 'bossArt') {
    const art = ENDLESS_BOSS_ARTS[cycle % ENDLESS_BOSS_ARTS.length];
    return {
      wave,
      index,
      kind,
      art: { ...art },
      title: `New boss art: ${art.name ?? 'Rift Art'}`,
      detail: 'Bosses now use this art too.',
    };
  }
  return {
    wave,
    index,
    kind,
    title: 'Rift gift',
    detail: 'Choose one boon.',
  };
}

/** Boss arts unlocked by the boss-art milestones already cleared. */
export function endlessBossArts(wavesCleared: number, endless: boolean): BossAbility[] {
  if (!endless) return [];
  const out: BossAbility[] = [];
  const cleared = Math.floor(Math.max(0, wavesCleared) / ENDLESS_MILESTONE_EVERY);
  for (let index = 1; index <= cleared; index++) {
    if (KIND_CYCLE[(index - 1) % KIND_CYCLE.length] !== 'bossArt') continue;
    const art = ENDLESS_BOSS_ARTS[Math.floor((index - 1) / KIND_CYCLE.length) % ENDLESS_BOSS_ARTS.length];
    if (art) out.push({ ...art });
  }
  return out;
}

/** Rules that apply to a run: stage rules plus any Endless Rift additions. */
export function runRules(state: Pick<GameState, 'stageIndex' | 'endlessRules'>): StageRuleId[] {
  const base = STAGES[state.stageIndex]?.rules ?? [];
  const extra = state.endlessRules ?? [];
  return extra.length === 0 ? [...base] : [...base, ...extra];
}

/** Local Endless best list: sorted by wave (high first), at most 5 entries. */
export const ENDLESS_BEST_LIMIT = 5;

export function addEndlessBest(
  list: readonly EndlessBestEntry[],
  entry: EndlessBestEntry,
): EndlessBestEntry[] {
  const next = [...list, entry].sort((a, b) => b.wave - a.wave || a.date - b.date);
  return next.slice(0, ENDLESS_BEST_LIMIT);
}
