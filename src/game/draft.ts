import {
  MAX_EQUIPPED_SPELLS,
  MAX_SPELL_LEVEL,
  SPELLS,
  SPELL_IDS,
  spellEvolutionName,
  spellStatsFor,
} from './data/spells';
import { OATHS } from './data/oaths';
import { UTILITY_CARDS } from './data/workshop';
import { runRules } from './endless';
import { wallHealingFactor } from './data/rules';
import { effectiveCooldown, TOTAL_CDR_CAP } from './formulas';
import type { DraftCard, EquippedSpell, GameState, Rarity } from './types';

const MAX_REROLLS = 9;

function spellById(state: GameState, id: string): EquippedSpell | undefined {
  return state.spells.find((s) => s.id === id);
}

/**
 * Recomputes cooldown caps after a boon changes cooldown reduction or attack
 * speed. Existing recharge progress is preserved, then clamped to the new cap.
 */
export function syncCooldownCaps(state: GameState): void {
  for (const equipped of state.spells) {
    const stats = spellStatsFor(equipped.id, equipped.level, equipped.evolution);
    equipped.cooldownMax = effectiveCooldown(state, stats.cooldown);
    equipped.cooldown = Math.min(equipped.cooldown, equipped.cooldownMax);
  }
}

/** True when a utility card can still do something useful for this run. */
function utilityAvailable(state: GameState, card: DraftCard): boolean {
  if (card.unique && state.takenCards.includes(card.id)) return false;
  if (card.id === 'boon-mend' && state.wallHp >= state.wallMaxHp - 1) return false;
  if (card.id === 'boon-blood-pact' && state.wallHp <= 25) return false;
  if (
    card.effects.some((e) => e.type === 'cdr') &&
    state.cdr >= TOTAL_CDR_CAP - 1e-6
  ) {
    return false;
  }
  if (card.effects.some((e) => e.type === 'reroll') && state.mods.rerolls >= MAX_REROLLS) {
    return false;
  }
  return true;
}

/**
 * Text for a draft card's level-5 evolution preview, or null when the card
 * is not a spell card or already is an evolution.
 */
export function draftEvolutionHint(card: DraftCard): string | null {
  const effect = card.effects.find(
    (item) => item.type === 'learnSpell' || item.type === 'upgradeSpell',
  );
  if (!effect) return null;
  // Restored snapshots can hold older evolution cards without the flag.
  const isEvolution =
    card.evolution === true ||
    (effect.type === 'upgradeSpell' && effect.evolution !== undefined);
  if (isEvolution) return null;
  const first = spellEvolutionName(effect.spellId, 'a');
  const second = spellEvolutionName(effect.spellId, 'b');
  return `Lv 5: ${first} or ${second}`;
}

/** Builds the full weighted pool of cards that can appear in a draft right now. */
export function buildDraftPool(state: GameState): DraftCard[] {
  const pool: DraftCard[] = [];

  // 1. New spells while a slot is open.
  if (state.spells.length < MAX_EQUIPPED_SPELLS) {
    for (const id of SPELL_IDS) {
      if (spellById(state, id)) continue;
      const config = SPELLS[id];
      const rarity: Rarity = id === 'chainLightning' || id === 'voidLance' ? 'epic' : 'rare';
      pool.push({
        id: `learn-${id}`,
        kind: 'newSpell',
        rarity,
        tag: 'New Spell',
        title: config.name,
        description: config.description,
        icon: config.icon,
        weight: 28,
        effects: [{ type: 'learnSpell', spellId: id }],
        levelText: `${config.role} · Level 1`,
      });
    }
  }

  // 2. Upgrades for equipped spells that are not yet at maximum level.
  //    Level 5 offers two Evolution cards; the player picks one.
  const oath = state.oath ? OATHS[state.oath] : null;
  for (const equipped of state.spells) {
    const config = SPELLS[equipped.id];
    const next = equipped.level + 1;
    if (next > MAX_SPELL_LEVEL) continue;
    const evolution = next === MAX_SPELL_LEVEL;
    const rarity: Rarity = evolution ? 'epic' : next === 2 ? 'common' : 'rare';
    let weight = evolution ? 16 : 15;
    if (oath && oath.spellId === equipped.id) weight *= 1.3;
    const levelText = `${config.name} · Lv ${equipped.level} → ${next}`;

    if (evolution) {
      pool.push({
        id: `upgrade-${equipped.id}-${next}`,
        kind: 'evolution',
        rarity,
        tag: 'Evolution',
        title: config.upgradeNames[3],
        description: config.upgradeDescriptions[3],
        icon: config.icon,
        weight,
        effects: [{ type: 'upgradeSpell', spellId: equipped.id, evolution: 'a' }],
        levelText,
        evolution: true,
      });
      pool.push({
        id: `upgrade-${equipped.id}-${next}-alt`,
        kind: 'evolution',
        rarity,
        tag: 'Evolution',
        title: config.altEvolution.name,
        description: config.altEvolution.description,
        icon: config.icon,
        weight,
        effects: [{ type: 'upgradeSpell', spellId: equipped.id, evolution: 'b' }],
        levelText,
        evolution: true,
      });
      continue;
    }

    const upgradeIndex = next - 2;
    const title = config.upgradeNames[upgradeIndex];
    const description = config.upgradeDescriptions[upgradeIndex];
    if (!title || !description) continue;
    pool.push({
      id: `upgrade-${equipped.id}-${next}`,
      kind: 'spellUpgrade',
      rarity,
      tag: 'Spell Upgrade',
      title,
      description,
      icon: config.icon,
      weight,
      effects: [{ type: 'upgradeSpell', spellId: equipped.id }],
      levelText,
    });
  }

  // 3. Utility, wall, and synergy boons that can still help this run.
  //    Cards that match the chosen Oath appear more often.
  for (const card of UTILITY_CARDS) {
    if (!utilityAvailable(state, card)) continue;
    if (oath && oath.favoredTags.includes(card.tag)) {
      pool.push({ ...card, weight: card.weight * 1.6 });
    } else {
      pool.push(card);
    }
  }

  return pool;
}

/** Builds the weighted, distinct three-card draft for the current run state. */
export function rollDraft(state: GameState): DraftCard[] {
  const pool = buildDraftPool(state);
  const picks: DraftCard[] = [];
  const candidates = [...pool];
  while (picks.length < 3 && candidates.length > 0) {
    const total = candidates.reduce((sum, card) => sum + card.weight, 0);
    let roll = Math.random() * total;
    let chosen = candidates.length - 1;
    for (let i = 0; i < candidates.length; i++) {
      roll -= candidates[i].weight;
      if (roll <= 0) {
        chosen = i;
        break;
      }
    }
    picks.push(candidates.splice(chosen, 1)[0]);
  }

  // Safety net for a fully maxed build with almost no available cards.
  if (picks.length < 3) {
    for (const card of UTILITY_CARDS) {
      if (picks.length >= 3) break;
      if (!utilityAvailable(state, card)) continue;
      if (!picks.some((p) => p.id === card.id)) picks.push(card);
    }
  }
  return picks;
}

/** Applies a chosen card to the run. Cooldown caps are synced afterwards. */
export function applyDraftCard(state: GameState, card: DraftCard): void {
  for (const effect of card.effects) {
    switch (effect.type) {
      case 'learnSpell': {
        if (state.spells.length >= MAX_EQUIPPED_SPELLS || spellById(state, effect.spellId)) break;
        const config = SPELLS[effect.spellId];
        const stats = config.levels[0];
        const cap = effectiveCooldown(state, stats.cooldown);
        state.spells.push({
          id: effect.spellId,
          level: 1,
          cooldown: cap * 0.25,
          cooldownMax: cap,
        });
        break;
      }
      case 'upgradeSpell': {
        const equipped = spellById(state, effect.spellId);
        if (!equipped) break;
        if (equipped.level >= MAX_SPELL_LEVEL) break;
        equipped.level += 1;
        if (equipped.level >= MAX_SPELL_LEVEL) {
          equipped.evolution = effect.evolution === 'b' ? 'b' : 'a';
        }
        break;
      }
      case 'restoreWall': {
        const factor = wallHealingFactor(runRules(state), state.threat);
        state.wallHp = Math.min(
          state.wallMaxHp,
          state.wallHp + state.wallMaxHp * effect.fraction * factor,
        );
        break;
      }
      case 'maxWall': {
        const factor = wallHealingFactor(runRules(state), state.threat);
        state.wallMaxHp += effect.amount;
        state.wallHp = Math.min(state.wallMaxHp, state.wallHp + effect.heal * factor);
        break;
      }
      case 'maxWallFrac': {
        state.wallMaxHp = Math.max(40, Math.round(state.wallMaxHp * (1 + effect.fraction)));
        state.wallHp = Math.min(state.wallHp, state.wallMaxHp);
        break;
      }
      case 'loseWall': {
        state.wallHp = Math.max(1, state.wallHp - effect.amount);
        break;
      }
      case 'regen': {
        state.wallRegen += effect.amount;
        break;
      }
      case 'attackSpeed': {
        state.attackSpeed *= effect.multiplier;
        break;
      }
      case 'damageMult': {
        state.damageMult *= effect.multiplier;
        break;
      }
      case 'critChance': {
        state.critChance = Math.min(0.85, state.critChance + effect.amount);
        break;
      }
      case 'critMult': {
        state.critMult += effect.amount;
        break;
      }
      case 'cdr': {
        state.cdr = Math.min(TOTAL_CDR_CAP, state.cdr + effect.amount);
        break;
      }
      case 'frostVsBurning': {
        state.mods.frostVsBurning += effect.amount;
        break;
      }
      case 'fireVsSlowed': {
        state.mods.fireVsSlowed += effect.amount;
        break;
      }
      case 'vulnVsSlowed': {
        state.mods.vulnVsSlowed += effect.amount;
        break;
      }
      case 'lightningVsSlowed': {
        state.mods.lightningVsSlowed += effect.amount;
        break;
      }
      case 'lightningBounceOnSlowed': {
        state.mods.lightningBounceOnSlowed += effect.amount;
        break;
      }
      case 'burnMult': {
        state.mods.burnMult *= effect.multiplier;
        break;
      }
      case 'burnSpread': {
        state.mods.burnSpreadRadius = Math.max(state.mods.burnSpreadRadius, effect.radius);
        state.mods.burnSpreadFrac = Math.max(state.mods.burnSpreadFrac, effect.fraction);
        break;
      }
      case 'boltRicochet': {
        state.mods.boltRicochet = Math.max(state.mods.boltRicochet, effect.fraction);
        break;
      }
      case 'execute': {
        state.mods.executeThreshold = Math.max(state.mods.executeThreshold, effect.threshold);
        state.mods.executeBonus = Math.max(state.mods.executeBonus, effect.bonus);
        break;
      }
      case 'bossDamage': {
        state.mods.bossDamage += effect.amount;
        break;
      }
      case 'wallHealOnClear': {
        state.mods.waveHealFrac += effect.fraction;
        break;
      }
      case 'xpMult': {
        state.mods.xpMult *= effect.multiplier;
        break;
      }
      case 'reroll': {
        state.mods.rerolls = Math.min(MAX_REROLLS, state.mods.rerolls + effect.amount);
        break;
      }
    }
  }
  if (card.unique && !state.takenCards.includes(card.id)) {
    state.takenCards.push(card.id);
  }
  const existing = state.pickedCards.find((picked) => picked.id === card.id);
  if (existing) {
    existing.count += 1;
  } else {
    state.pickedCards.push({
      id: card.id,
      title: card.title,
      tag: card.tag,
      icon: card.icon,
      count: 1,
      evolution: card.evolution === true,
    });
  }
  syncCooldownCaps(state);
}
