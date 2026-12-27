import { ENEMIES } from './data/enemies';
import type { EnemyType, GameState } from './types';

/** One enemy source that reached the wall during a run. */
export interface WallBreacher {
  type: EnemyType;
  name: string;
  /** Melee foes count once; shots, boss arts, and curse ticks count per hit. */
  count: number;
  damage: number;
}

/** Why the wall fell, built when a run ends in defeat. */
export interface DefeatReview {
  totalWallDamage: number;
  /** Up to 3 sources, highest damage first. Only sources with damage > 0. */
  topEnemies: WallBreacher[];
  /** Wave that lost the most Wall HP, or null when no wave took damage. */
  worstWave: { wave: number; damage: number } | null;
  /** One short, actionable tip based on the top source. */
  tip: string;
}

function breacherName(type: EnemyType): string {
  return type === 'boss' ? 'Bosses' : ENEMIES[type]?.name ?? type;
}

function tipFor(type: EnemyType | null): string {
  switch (type) {
    case 'archer':
      return 'Tap Shadow Archers to make them your priority target.';
    case 'bomber':
      return 'Stop Cinder Husks before they burst on the wall.';
    case 'healer':
      return 'Kill Tide Acolytes first, before they mend the wave.';
    case 'brood':
    case 'matron':
      return 'Clear Rift Broods and Matrons before they split or spawn.';
    case 'bulwark':
    case 'banneret':
      return 'Burn shielded foes and Dread Bannerets early.';
    case 'imp':
    case 'stalker':
      return 'Draft area or multi-target spells for swarm waves.';
    case 'golem':
    case 'knight':
      return 'Heavy hitters hurt: add Wall HP, slow, or thorns.';
    case 'wraith':
      return 'Kill Rift Wraiths before their wall hits heal them.';
    case 'boss':
      return 'Save wall boons and big cooldowns for boss waves.';
    default:
      return 'Draft a wall boon before the worst wave.';
  }
}

/**
 * Summarizes how the wall fell from the run's wall-damage tracking.
 * Returns null when no Wall HP was lost to attacks (for example, an abandoned run).
 */
export function buildDefeatReview(state: GameState): DefeatReview | null {
  const damageMap = state.wallDamageByEnemy ?? {};
  const breachMap = state.wallBreachesByEnemy ?? {};
  const entries: WallBreacher[] = [];
  let total = 0;

  for (const key of Object.keys(damageMap) as EnemyType[]) {
    const raw = damageMap[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    total += raw;
    const count = breachMap[key];
    entries.push({
      type: key,
      name: breacherName(key),
      count: typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.round(count) : 1,
      damage: Math.round(raw),
    });
  }

  if (entries.length === 0 || Math.round(total) <= 0) return null;

  entries.sort((a, b) => b.damage - a.damage);
  const topEnemies = entries.slice(0, 3);

  let worstWave: { wave: number; damage: number } | null = null;
  const waves = state.wallDamageByWave ?? [];
  for (let i = 0; i < waves.length; i++) {
    const raw = waves[i];
    if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) continue;
    const damage = Math.round(raw);
    if (damage > 0 && (!worstWave || damage > worstWave.damage)) {
      worstWave = { wave: i + 1, damage };
    }
  }

  return {
    totalWallDamage: Math.round(total),
    topEnemies,
    worstWave,
    tip: tipFor(topEnemies[0]?.type ?? null),
  };
}
