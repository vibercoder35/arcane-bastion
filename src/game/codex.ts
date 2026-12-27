import type { CodexSeen, EnemyType, SpellId, StageRuleId } from './types';
import { ENEMIES } from './data/enemies';
import { STAGE_RULE_IDS } from './data/rules';
import { SPELL_IDS } from './data/spells';
import { STAGES } from './data/stages';

/**
 * Reference ("codex") helpers: the lists of known entries, seen tracking,
 * and progress counts. Data comes from the same tables the engine uses.
 */

export type BossTierKey = 'mini' | 'final';

export const FOE_IDS: EnemyType[] = (Object.keys(ENEMIES) as EnemyType[]).filter(
  (id) => id !== 'boss',
);

export const CODEX_RULE_IDS: StageRuleId[] = [...STAGE_RULE_IDS];

export const CODEX_SPELL_IDS: SpellId[] = [...SPELL_IDS];

/** Stable key for one boss entry, e.g. "ashen-gate:final". */
export function bossKey(stageIndex: number, tier: BossTierKey): string {
  return `${STAGES[stageIndex].id}:${tier}`;
}

/** Every boss entry in stage order: mini-boss then final boss. */
export const ALL_BOSS_KEYS: string[] = STAGES.flatMap((_, i) => [
  bossKey(i, 'mini'),
  bossKey(i, 'final'),
]);

export function emptyCodex(): CodexSeen {
  return { foeIds: [], bossKeys: [], ruleIds: [], spellIds: [] };
}

function cleanList<T extends string>(raw: unknown, allowed: readonly T[]): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  for (const value of raw) {
    if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
      if (!out.includes(value as T)) out.push(value as T);
    }
  }
  return out;
}

/** Fills missing or bad codex fields so old saves load without errors. */
export function sanitizeCodex(raw: unknown): CodexSeen {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    foeIds: cleanList(data.foeIds, FOE_IDS),
    bossKeys: cleanList(data.bossKeys, ALL_BOSS_KEYS),
    ruleIds: cleanList(data.ruleIds, CODEX_RULE_IDS),
    spellIds: cleanList(data.spellIds, CODEX_SPELL_IDS),
  };
}

/** Adds to a codex list. Returns true when the entry is new. */
function add<K extends 'foeIds' | 'bossKeys' | 'ruleIds' | 'spellIds'>(
  codex: CodexSeen,
  key: K,
  value: CodexSeen[K][number],
): boolean {
  const list = codex[key] as string[];
  if (list.includes(value)) return false;
  list.push(value);
  return true;
}

export function recordFoe(codex: CodexSeen, type: EnemyType): boolean {
  if (!FOE_IDS.includes(type)) return false;
  return add(codex, 'foeIds', type);
}

export function recordBoss(codex: CodexSeen, key: string): boolean {
  if (!ALL_BOSS_KEYS.includes(key)) return false;
  return add(codex, 'bossKeys', key);
}

export function recordRule(codex: CodexSeen, rule: StageRuleId): boolean {
  if (!CODEX_RULE_IDS.includes(rule)) return false;
  return add(codex, 'ruleIds', rule);
}

export function recordSpell(codex: CodexSeen, id: SpellId): boolean {
  if (!CODEX_SPELL_IDS.includes(id)) return false;
  return add(codex, 'spellIds', id);
}

export interface CodexCounts {
  foes: number;
  bosses: number;
  rules: number;
  spells: number;
  seen: number;
  total: number;
}

export function codexCounts(codex: CodexSeen): CodexCounts {
  const foes = codex.foeIds.length;
  const bosses = codex.bossKeys.length;
  const rules = codex.ruleIds.length;
  const spells = codex.spellIds.length;
  const seen = foes + bosses + rules + spells;
  const total = FOE_IDS.length + ALL_BOSS_KEYS.length + CODEX_RULE_IDS.length + CODEX_SPELL_IDS.length;
  return { foes, bosses, rules, spells, seen, total };
}
