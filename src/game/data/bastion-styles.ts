import type { BastionStyleId, StageTheme } from '../types';

/**
 * Cosmetic Bastion styles. Each style repaints the wall stone, the hanging
 * banners, and the frame of the shared run card. Looks never change the fight.
 */
export interface BastionWallColors {
  light: string;
  mid: string;
  dark: string;
}

export interface BastionBannerColors {
  top: string;
  bottom: string;
  trim: string;
}

export interface BastionStyleDef {
  id: BastionStyleId;
  name: string;
  description: string;
  /** Shard price. The standard style is free. */
  cost: number;
  /** Wall stone colors, or null to keep each stage's own wall colors. */
  wall: BastionWallColors | null;
  banner: BastionBannerColors;
  /** Share card frame and header accent. */
  frame: string;
}

export const DEFAULT_BASTION_STYLE: BastionStyleId = 'standard';

export const BASTION_STYLE_IDS: BastionStyleId[] = [
  'standard',
  'moonlit',
  'emberforged',
  'gilded',
  'abyssal',
  'astral',
];

export const BASTION_STYLES: Record<BastionStyleId, BastionStyleDef> = {
  standard: {
    id: 'standard',
    name: 'Bastion Standard',
    description: 'The classic stone wall and crimson banners.',
    cost: 0,
    wall: null,
    banner: { top: '#932f4b', bottom: '#451226', trim: '#f0d18a' },
    frame: '#e7c780',
  },
  moonlit: {
    id: 'moonlit',
    name: 'Moonlit Marble',
    description: 'Pale marble stone and silver-blue banners.',
    cost: 2500,
    wall: { light: '#e9ecf9', mid: '#a3abd0', dark: '#454e78' },
    banner: { top: '#46659e', bottom: '#1e3059', trim: '#dfe8ff' },
    frame: '#bcd0ff',
  },
  emberforged: {
    id: 'emberforged',
    name: 'Emberforged',
    description: 'Sun-baked stone and furnace-red banners.',
    cost: 5000,
    wall: { light: '#f0b48c', mid: '#9c5038', dark: '#3f1b16' },
    banner: { top: '#b83e2c', bottom: '#4d1710', trim: '#ffd166' },
    frame: '#ff9d52',
  },
  gilded: {
    id: 'gilded',
    name: 'Gilded Bastion',
    description: 'Gold-veined stone and ochre banners.',
    cost: 10000,
    wall: { light: '#f4e0aa', mid: '#aa8642', dark: '#403018' },
    banner: { top: '#c99636', bottom: '#644414', trim: '#fff0c2' },
    frame: '#ffd166',
  },
  abyssal: {
    id: 'abyssal',
    name: 'Abyssal Glass',
    description: 'Sea-glass stone and deep teal banners.',
    cost: 16000,
    wall: { light: '#a6d9ea', mid: '#3b6582', dark: '#13283a' },
    banner: { top: '#237a9c', bottom: '#0c2f43', trim: '#9be7ff' },
    frame: '#6ee7e0',
  },
  astral: {
    id: 'astral',
    name: 'Astral Bastion',
    description: 'Violet stone and star-forged banners.',
    cost: 25000,
    wall: { light: '#d0bcff', mid: '#5e4ca9', dark: '#22184d' },
    banner: { top: '#7043bd', bottom: '#281350', trim: '#e7dcff' },
    frame: '#b79bff',
  },
};

export function isBastionStyleId(value: unknown): value is BastionStyleId {
  return typeof value === 'string' && (BASTION_STYLE_IDS as string[]).includes(value);
}

export function bastionStyleDef(id: BastionStyleId | string | null | undefined): BastionStyleDef {
  return isBastionStyleId(id) ? BASTION_STYLES[id] : BASTION_STYLES[DEFAULT_BASTION_STYLE];
}

/** Copy of a stage theme with the chosen style's wall and banner colors applied. */
export function styledTheme(theme: StageTheme, styleId: BastionStyleId): StageTheme {
  const def = bastionStyleDef(styleId);
  return {
    ...theme,
    ...(def.wall ? { wallLight: def.wall.light, wallMid: def.wall.mid, wallDark: def.wall.dark } : {}),
    bannerTop: def.banner.top,
    bannerBottom: def.banner.bottom,
    bannerTrim: def.banner.trim,
  };
}
