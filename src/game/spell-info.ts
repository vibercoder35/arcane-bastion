import { runRules } from './endless';
import { wallHealingFactor } from './data/rules';
import { SPELLS, SPELL_IDS, spellEvolutionName, spellStatsFor } from './data/spells';
import { effectiveCooldown } from './formulas';
import { sourceDamage, sourceShare, totalDamage } from './damage-meter';
import type { CardIcon, EquippedSpell, GameState, SpellId } from './types';

export interface SpellInfoRow {
  label: string;
  value: string;
}

/** Effective numbers for one equipped spell, as they apply in the current run. */
export interface SpellInfo {
  id: SpellId;
  name: string;
  role: string;
  description: string;
  color: string;
  icon: CardIcon;
  level: number;
  maxLevel: number;
  /** Display name of the chosen level-5 evolution (or the next one to come). */
  evolutionName: string;
  /** True once the spell has reached level 5 and taken an evolution. */
  evolved: boolean;
  /** Effective damage of one hit after run-wide damage bonuses. */
  damagePerHit: number;
  /** Effective cooldown in seconds after cooldown reduction and attack speed. */
  cooldown: number;
  /** Effective critical strike chance (0–1). */
  critChance: number;
  /** Effective critical strike damage multiplier. */
  critMult: number;
  /** Sum of hits in one cast (bolts, sentry volleys, pulse, etc.). */
  castDamage: number;
  /** Estimated single-target damage per second (castDamage / cooldown). */
  dps: number;
  /** Spell-specific readout (blast radius, slows, bounces, heals…). */
  stats: SpellInfoRow[];
  /** Run-wide bonuses that apply to this spell. */
  bonuses: string[];
  /** Spell-specific notes from upgrades, evolutions, and run modifiers. */
  notes: string[];
  /** Titles of the upgrade cards picked for this spell this run, in order. */
  upgrades: string[];
  /** Damage this spell has dealt so far this run. */
  damageDealt: number;
  /** Share of all recorded run damage (0–1). */
  damageShare: number;
  /** Total recorded run damage across all sources. */
  runDamage: number;
}

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function num(value: number, digits = 1): string {
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function seconds(value: number): string {
  return `${num(value, 2)}s`;
}

function mult(value: number): string {
  return `×${num(value, 2)}`;
}

/** Effective bonus (as a fraction) to a spell's damage against slowed foes. */
export function slowedDamageBonus(state: GameState, id: SpellId): number {
  let bonus = state.mods.vulnVsSlowed;
  if (id === 'fireball') bonus += state.mods.fireVsSlowed;
  if (id === 'chainLightning') bonus += state.mods.lightningVsSlowed;
  return bonus;
}

/**
 * Builds the mid-run stats sheet for one equipped spell. All values are the
 * effective numbers after the run's current damage, cooldown, critical, and
 * upgrade bonuses, so the sheet matches what the next cast will do.
 */
export function spellInfoFor(state: GameState, equipped: EquippedSpell): SpellInfo {
  const config = SPELLS[equipped.id];
  const stats = spellStatsFor(equipped.id, equipped.level, equipped.evolution);
  const evolved = equipped.level >= config.levels.length;
  const cooldown = effectiveCooldown(state, stats.cooldown);
  const damage = stats.damage * state.damageMult;
  const burnMult = state.damageMult * state.mods.burnMult;
  // Frost Nova and Dawn Aegis rings scale with world height at cast. Blast
  // radii (Fireball, Runic Sigil) and the Void Lance width do not.
  const scale = state.worldH > 0 ? state.worldH / 1280 : 1;
  const rows: SpellInfoRow[] = [];
  const notes: string[] = [];
  let castDamage = damage;
  let castCooldown = cooldown;

  switch (equipped.id) {
    case 'arcaneBolt': {
      const projectiles = Math.max(1, stats.projectiles ?? 1);
      castDamage = damage * projectiles;
      rows.push({ label: 'Bolts per cast', value: String(projectiles) });
      const pierce = stats.pierce ?? 0;
      const ricochet = Math.max(stats.ricochet ?? 0, state.mods.boltRicochet);
      if (pierce > 0) rows.push({ label: 'Pierce', value: `+${pierce} ${pierce === 1 ? 'foe' : 'foes'}` });
      if (ricochet > 0) {
        rows.push({ label: 'Ricochet', value: `${pct(ricochet)} damage to 1 nearby foe` });
      }
      if (pierce === 0 && ricochet === 0) notes.push('No pierce or ricochet. One bolt stops on its target.');
      break;
    }
    case 'fireball': {
      const radius = stats.radius ?? 0;
      rows.push({ label: 'Blast radius', value: num(radius, 0) });
      const burnDps = (stats.burnDps ?? 0) * burnMult;
      if (burnDps > 0) {
        rows.push({ label: 'Burn damage', value: `${num(burnDps, 0)}/s for ${seconds(stats.burnDuration ?? 0)}` });
        rows.push({ label: 'Burn total', value: num(burnDps * (stats.burnDuration ?? 0), 0) });
      }
      if ((stats.poolDps ?? 0) > 0) {
        rows.push({
          label: 'Burning pool',
          value: `${num((stats.poolDps ?? 0) * burnMult, 0)}/s for ${seconds(stats.poolDuration ?? 0)}`,
        });
      } else {
        notes.push('This evolution leaves no burning pool.');
      }
      if (state.mods.fireVsSlowed > 0) {
        notes.push(`Kindling: +${pct(state.mods.fireVsSlowed)} blast damage to slowed foes.`);
      }
      if (state.mods.burnSpreadRadius > 0 && state.mods.burnSpreadFrac > 0) {
        notes.push(
          `Cinder Wake: burning deaths burst for ${pct(state.mods.burnSpreadFrac)} of their burn to nearby foes.`,
        );
      }
      break;
    }
    case 'frostNova': {
      const radius = (stats.radius ?? 0) * scale;
      const slow = stats.slowAmount ?? 0;
      const slowDuration = (stats.slowDuration ?? 0) * state.mods.slowDurationMult;
      rows.push({ label: 'Max reach', value: num(radius, 0) });
      rows.push({ label: 'Slow', value: `${pct(slow)} slower for ${seconds(slowDuration)}` });
      const shatter = stats.shatterBonus ?? 0;
      if (shatter > 0) {
        rows.push({ label: 'Shatter bonus', value: `+${pct(shatter)} vs slowed foes` });
      }
      if (state.mods.frostVsBurning > 0) {
        notes.push(`Steam Burst: +${pct(state.mods.frostVsBurning)} damage to burning foes.`);
      }
      notes.push('Foes already slowed take more damage from this spell once upgraded.');
      break;
    }
    case 'chainLightning': {
      const bounces = Math.max(0, stats.bounces ?? 0) + state.mods.chainBonusJumps;
      rows.push({ label: 'Bounces', value: `+${bounces} ${bounces === 1 ? 'foe' : 'foes'}` });
      rows.push({ label: 'Jump range', value: num(stats.bounceRange ?? 0, 0) });
      const escalate = stats.escalate ?? 0;
      if (escalate > 0) {
        rows.push({ label: 'Escalation', value: `+${pct(escalate)} damage per jump` });
      } else {
        notes.push('Every jump deals the same damage as the first hit.');
      }
      notes.push(`DPS uses the first hit only. With ${bounces} ${bounces === 1 ? 'bounce' : 'bounces'}, one cast can hit ${bounces + 1} foes.`);
      if (state.mods.chainBonusJumps > 0) {
        notes.push(`Oath of Storms: +${state.mods.chainBonusJumps} ${state.mods.chainBonusJumps === 1 ? 'jump' : 'jumps'} on every cast.`);
      }
      if (state.mods.lightningBounceOnSlowed > 0) {
        notes.push(`Superconductor: +${state.mods.lightningBounceOnSlowed} jumps when the first foe is slowed.`);
      }
      if (state.mods.lightningVsSlowed > 0) {
        notes.push(`+${pct(state.mods.lightningVsSlowed)} damage to slowed foes.`);
      }
      break;
    }
    case 'dawnAegis': {
      const radius = (stats.radius ?? 0) * scale;
      const healFactor = wallHealingFactor(runRules(state), state.threat);
      const heal = (stats.heal ?? 0) * healFactor;
      rows.push({ label: 'Pulse radius', value: num(radius, 0) });
      if (heal > 0) rows.push({ label: 'Wall heal', value: `${num(heal, 1)} HP per cast` });
      if ((stats.healPerHit ?? 0) > 0) {
        rows.push({ label: 'Heal per foe hit', value: `${num((stats.healPerHit ?? 0) * healFactor, 1)} HP` });
      }
      if (stats.healPerHit === undefined || stats.healPerHit <= 0) {
        notes.push('Each foe struck does not heal the wall with this evolution.');
      }
      if (healFactor !== 1) {
        notes.push(`Stage rules multiply wall healing by ${mult(healFactor)}.`);
      }
      break;
    }
    case 'runicSigil': {
      const radius = stats.radius ?? 0;
      rows.push({ label: 'Blast radius', value: num(radius, 0) });
      rows.push({ label: 'Armed at once', value: String(Math.max(1, stats.maxArmed ?? 2)) });
      rows.push({ label: 'Rune life', value: seconds(stats.sigilLife ?? 14) });
      const slow = stats.slowAmount ?? 0;
      if (slow > 0) {
        rows.push({
          label: 'Snare',
          value: `${pct(slow)} slower for ${seconds((stats.slowDuration ?? 0) * state.mods.slowDurationMult)}`,
        });
      } else {
        notes.push('This rune does not snare.');
      }
      const echoes = stats.echoBlasts ?? 0;
      if (echoes > 0) {
        rows.push({
          label: 'Echo blast',
          value: `${echoes === 1 ? 'One extra blast' : `${echoes} extra blasts`} after ${seconds(stats.echoDelay ?? 0.8)}`,
        });
      }
      notes.push('The rune lands under the lead foe and bursts when a foe is inside its circle.');
      break;
    }
    case 'voidLance': {
      const radius = stats.radius ?? 0;
      rows.push({ label: 'Lane width', value: num(radius, 0) });
      if ((stats.slowAmount ?? 0) > 0) {
        rows.push({
          label: 'Slow',
          value: `${pct(stats.slowAmount ?? 0)} slower for ${seconds((stats.slowDuration ?? 0) * state.mods.slowDurationMult)}`,
        });
      } else {
        notes.push('This evolution does not slow.');
      }
      notes.push('The lance hits every foe in its column.');
      break;
    }
    case 'runicSentry': {
      const fireInterval = stats.fireInterval ?? 1;
      const bolts = Math.max(1, stats.projectiles ?? 1);
      const maxSentries = stats.maxSentries ?? 1;
      const life = stats.sentryLife ?? 0;
      const shots = fireInterval > 0 ? Math.floor(life / fireInterval) : 0;
      castDamage = damage * bolts;
      castCooldown = fireInterval;
      rows.push({ label: 'Bolts per shot', value: String(bolts) });
      rows.push({ label: 'Fire interval', value: seconds(fireInterval) });
      rows.push({ label: 'Sentry duration', value: seconds(life) });
      rows.push({ label: 'Sentries at once', value: String(maxSentries) });
      rows.push({ label: 'Damage per sentry', value: `${num(damage * bolts * shots, 0)} over ${seconds(life)}` });
      notes.push('DPS is one sentry firing non-stop; a cast can keep up to ' + maxSentries + ' active.');
      break;
    }
  }

  const dps = castCooldown > 0 ? castDamage / castCooldown : 0;

  const bonuses: string[] = [];
  bonuses.push(`Spell damage ${mult(state.damageMult)}`);
  bonuses.push(
    `Cooldown ${seconds(cooldown)} base${state.attackSpeed > 1.001 ? ` · attack speed ${mult(state.attackSpeed)}` : ''}${state.cdr > 0.0001 ? ` · cooldown reduction ${pct(state.cdr)}` : ''}`,
  );
  bonuses.push(`Critical chance ${pct(state.critChance)} · Critical damage ${mult(state.critMult)}`);
  if (state.mods.bossDamage > 0) bonuses.push(`+${pct(state.mods.bossDamage)} damage to bosses and mini-bosses`);
  const slowed = slowedDamageBonus(state, equipped.id);
  if (slowed > 0 && equipped.id !== 'chainLightning') {
    bonuses.push(`+${pct(slowed)} damage to slowed foes`);
  }
  if (state.mods.executeThreshold > 0 && state.mods.executeBonus > 0) {
    bonuses.push(`+${pct(state.mods.executeBonus)} damage to foes at or below ${pct(state.mods.executeThreshold)} HP`);
  }

  const upgrades: string[] = [];
  const prefix = `upgrade-${equipped.id}-`;
  const seen = new Set<string>();
  for (const card of state.pickedCards) {
    if (!card.id.startsWith(prefix) || seen.has(card.id)) continue;
    seen.add(card.id);
    const step = Number(card.id.split('-')[2]);
    const alt = card.id.endsWith('-alt');
    let title = '';
    if (alt) title = config.altEvolution.name;
    else if (Number.isInteger(step) && step >= 2 && step <= config.levels.length) {
      title = config.upgradeNames[step - 2] ?? '';
    }
    if (title) upgrades.push(title);
  }

  const evolutionName = evolved
    ? spellEvolutionName(equipped.id, equipped.evolution)
    : config.upgradeNames[config.levels.length - 2] ?? config.altEvolution.name;

  return {
    id: equipped.id,
    name: config.name,
    role: config.role,
    description: config.description,
    color: config.color,
    icon: config.icon,
    level: equipped.level,
    maxLevel: config.levels.length,
    evolutionName,
    evolved,
    damagePerHit: damage,
    cooldown,
    critChance: state.critChance,
    critMult: state.critMult,
    castDamage,
    dps,
    stats: rows,
    bonuses,
    notes,
    upgrades,
    damageDealt: sourceDamage(state, equipped.id),
    damageShare: sourceShare(state, equipped.id),
    runDamage: totalDamage(state),
  };
}

/** True for a spell id the game knows. */
export function isKnownSpell(id: string): id is SpellId {
  return SPELL_IDS.includes(id as SpellId);
}
