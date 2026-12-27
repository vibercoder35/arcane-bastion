import type { OathDef, OathId } from '../types';

/**
 * Run-start Oaths. Before each new run the player picks one of three offered
 * Oaths. Each Oath grants a signature spell, a passive bonus, and makes
 * matching boons appear more often in drafts.
 */
export const OATH_IDS: OathId[] = ['embers', 'rime', 'storms', 'dawn', 'echoes', 'wards'];

export const OATHS: Record<OathId, OathDef> = {
  embers: {
    id: 'embers',
    name: 'Oath of Embers',
    tagline: 'Let the rift burn.',
    description: 'Start with Fireball. Flame boons appear more often in drafts.',
    passive: '+25% burn damage',
    spellId: 'fireball',
    color: '#ff9d52',
    icon: 'fire',
    favoredTags: ['Flame', 'Frost & Flame'],
  },
  rime: {
    id: 'rime',
    name: 'Oath of Rime',
    tagline: 'Stillness before the wall.',
    description: 'Start with Frost Nova. Frost boons appear more often in drafts.',
    passive: '+25% slow duration',
    spellId: 'frostNova',
    color: '#bfe9ff',
    icon: 'frost',
    favoredTags: ['Frost', 'Storm & Frost', 'Frost & Flame'],
  },
  storms: {
    id: 'storms',
    name: 'Oath of Storms',
    tagline: 'One strike. Then another.',
    description: 'Start with Chain Lightning. Storm arts appear more often in drafts.',
    passive: 'Chain Lightning gains +1 jump',
    spellId: 'chainLightning',
    color: '#b79bff',
    icon: 'lightning',
    favoredTags: ['Storm & Frost', 'Arcane Art'],
  },
  dawn: {
    id: 'dawn',
    name: 'Oath of Dawn',
    tagline: 'The wall endures.',
    description: 'Start with Dawn Aegis. Wall boons appear more often in drafts.',
    passive: '+25 max Wall HP',
    spellId: 'dawnAegis',
    color: '#ffd98a',
    icon: 'sun',
    favoredTags: ['Wall Boon'],
  },
  echoes: {
    id: 'echoes',
    name: 'Oath of Echoes',
    tagline: 'What falls here falls twice.',
    description: 'Start with Void Lance. Arcane arts and boons appear more often in drafts.',
    passive: '+8% cooldown reduction',
    spellId: 'voidLance',
    color: '#c76bff',
    icon: 'lance',
    favoredTags: ['Arcane Art', 'Arcane Boon'],
  },
  wards: {
    id: 'wards',
    name: 'Oath of Wards',
    tagline: 'Stone remembers those who tend it.',
    description: 'Start with Runic Sentry. Wall boons and pacts appear more often in drafts.',
    passive: '+10% attack speed',
    spellId: 'runicSentry',
    color: '#7cc4ff',
    icon: 'sentry',
    favoredTags: ['Wall Boon', 'Pact'],
  },
};

/** Picks `count` different Oaths to offer at run start. */
export function rollOaths(count = 3): OathId[] {
  const pool = [...OATH_IDS];
  const out: OathId[] = [];
  while (out.length < count && pool.length > 0) {
    const index = Math.floor(Math.random() * pool.length);
    out.push(pool.splice(index, 1)[0]);
  }
  return out;
}

/** True when `id` is a valid Oath id. */
export function isOathId(id: unknown): id is OathId {
  return typeof id === 'string' && (OATH_IDS as string[]).includes(id);
}
