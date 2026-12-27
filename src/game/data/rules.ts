import type { CardIcon, StageRuleId } from '../types';

/**
 * Stage rules and Threat rules. A stage lists one or more rules of its own.
 * Each Threat step (I–V) adds one more rule on top. When a stage and a Threat
 * step share a rule, the rule stacks (two stacks).
 */

export interface StageRuleDef {
  id: StageRuleId;
  name: string;
  /** Short line shown on the stage card and in tooltips. */
  description: string;
  icon: CardIcon;
}

export const STAGE_RULES: Record<StageRuleId, StageRuleDef> = {
  frenzy: {
    id: 'frenzy',
    name: 'Frenzy',
    description: 'Foes below 45% health move and strike 25% faster.',
    icon: 'haste',
  },
  warded: {
    id: 'warded',
    name: 'Rift Ward',
    description: 'Foes arrive with a ward that soaks 10% of their health.',
    icon: 'shield',
  },
  blinking: {
    id: 'blinking',
    name: 'Rift Step',
    description: 'Foes blink forward through the rift.',
    icon: 'storm',
  },
  doubleShot: {
    id: 'doubleShot',
    name: 'Twin Volley',
    description: 'Ranged foes loose one extra shot.',
    icon: 'spread',
  },
  leeching: {
    id: 'leeching',
    name: 'Leeching',
    description: 'Foes heal when they strike the wall.',
    icon: 'sword',
  },
  drowned: {
    id: 'drowned',
    name: 'Drowned',
    description: 'Wall healing from spells and boons is cut by 30%.',
    icon: 'heart',
  },
};

export const STAGE_RULE_IDS: StageRuleId[] = [
  'frenzy',
  'warded',
  'blinking',
  'doubleShot',
  'leeching',
  'drowned',
];

/** Rule added by each Threat step: index 0 = Threat I, index 4 = Threat V. */
export const THREAT_RULES: StageRuleId[] = [
  'frenzy',
  'leeching',
  'warded',
  'drowned',
  'doubleShot',
];

/** Rules active at a Threat level (cumulative). */
export function threatRulesFor(threat: number): StageRuleId[] {
  const steps = Math.min(THREAT_RULES.length, Math.max(0, Math.round(threat)));
  return THREAT_RULES.slice(0, steps);
}

/** How many times a rule applies: once per time it is listed in the run rules, plus once for the Threat step. */
export function ruleStacks(
  stageRules: readonly StageRuleId[],
  threat: number,
  rule: StageRuleId,
): number {
  let stacks = 0;
  for (const listed of stageRules) {
    if (listed === rule) stacks += 1;
  }
  if (threatRulesFor(threat).includes(rule)) stacks += 1;
  return stacks;
}

/** All rules that apply to a run, with their stack counts, in a stable order. */
export function activeRules(
  stageRules: readonly StageRuleId[],
  threat: number,
): Array<{ rule: StageRuleId; stacks: number }> {
  const out: Array<{ rule: StageRuleId; stacks: number }> = [];
  for (const rule of STAGE_RULE_IDS) {
    const stacks = ruleStacks(stageRules, threat, rule);
    if (stacks > 0) out.push({ rule, stacks });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rule numbers shared by the engine, draft, checks and simulator      */
/* ------------------------------------------------------------------ */

export const FRENZY_THRESHOLD = 0.45;
export const FRENZY_BOOST_PER_STACK = 0.25;
export const WARDED_FRACTION_PER_STACK = 0.1;
/** Blink interval (seconds) and distance (world units) for 1 and 2 stacks. */
export const BLINK_INTERVAL = [4.8, 3.4];
export const BLINK_DISTANCE = [85, 120];
export const DOUBLE_SHOT_SPREAD = 72;
export const LEECH_PER_STACK = 0.18;
export const DROWNED_HEAL_CUT_PER_STACK = 0.3;
export const MIN_WALL_HEAL_FACTOR = 0.1;

/** Multiplier on every wall heal from spells and boons (Drowned rule). */
export function wallHealingFactor(stageRules: readonly StageRuleId[], threat: number): number {
  const stacks = ruleStacks(stageRules, threat, 'drowned');
  return Math.max(MIN_WALL_HEAL_FACTOR, 1 - DROWNED_HEAL_CUT_PER_STACK * stacks);
}
