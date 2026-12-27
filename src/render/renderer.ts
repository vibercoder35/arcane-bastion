import { STAGES } from '../game/data/stages';
import { DEFAULT_BASTION_STYLE, styledTheme } from '../game/data/bastion-styles';
import type {
  BastionStyleId,
  BossAbilityKind,
  Enemy,
  EnemyType,
  FirePool,
  GameState,
  PlayerProjectile,
  Sentry,
  Sigil,
  SimEvent,
  StageTheme,
} from '../game/types';
import { WORLD_WIDTH } from '../game/types';
import { drawEnemy } from './enemies';
import {
  TAU,
  clamp,
  drawDiamond,
  drawGlow,
  easeOutCubic,
  lerp,
  polygonPath,
  rgba,
} from './draw';
import { SceneRenderer } from './scene';

type ParticleShape = 'dot' | 'spark' | 'ember' | 'shard' | 'ice' | 'smoke';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
  shape: ParticleShape;
  rot: number;
  vr: number;
}

interface FloatText {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  size: number;
  weight: number;
}

interface ShockRing {
  x: number;
  y: number;
  fromR: number;
  toR: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

interface LightningFx {
  pts: Array<{ x: number; y: number }>;
  life: number;
  maxLife: number;
  color: string;
}

/** Void Lance: a vertical pillar of light with jagged energy edges. */
interface LanceFx {
  x: number;
  topY: number;
  bottomY: number;
  width: number;
  life: number;
  maxLife: number;
  core: Array<{ x: number; y: number }>;
  sideA: Array<{ x: number; y: number }>;
  sideB: Array<{ x: number; y: number }>;
}

interface BannerFx {
  title: string;
  subtitle: string;
  time: number;
  duration: number;
  tone: 'normal' | 'boss';
}

/** Bold shape cue left on the field by a boss cast (shape-cues option). */
interface CastCueFx {
  x: number;
  y: number;
  kind: BossAbilityKind;
  life: number;
  maxLife: number;
}

interface BurstOptions {
  count: number;
  colors: string[];
  speed: [number, number];
  life: [number, number];
  size: [number, number];
  gravity?: number;
  drag?: number;
  shape?: ParticleShape;
  angle?: number;
  spread?: number;
}

const MAX_PARTICLES = 520;
/** Lower live-particle cap when Battery Saver is on. */
const BATTERY_PARTICLES = 140;
const MAX_TEXTS = 70;
const WAVE_ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

const KILL_COLORS: Record<EnemyType, string[]> = {
  imp: ['#ff6b8b', '#e0476b', '#ffb36b', '#7a1c48'],
  golem: ['#c2bbd2', '#8580a0', '#ffb65c', '#5a5674'],
  archer: ['#8a71ff', '#c3b0ff', '#8ef7ff', '#4c368c'],
  knight: ['#cfdcff', '#8fa4e8', '#f3e3b8', '#55639a'],
  bomber: ['#ffd166', '#ff8a3d', '#ff5c3d', '#8a2c1c'],
  healer: ['#a8f6e6', '#3fb3a4', '#e2fff7', '#1a565a'],
  stalker: ['#d3b6ff', '#7c52dc', '#ffe38a', '#34206e'],
  brood: ['#d98cff', '#8a3fc2', '#7df0c4', '#ffd166'],
  wraith: ['#8fe9df', '#5fbfbf', '#ffe9a8', '#1d4b63'],
  bulwark: ['#8fa8ff', '#c9d6ff', '#f2c46b', '#3d4f8f'],
  banneret: ['#ff7d9c', '#ffb36b', '#f6e3ff', '#7a2448'],
  matron: ['#c98aff', '#7df0c4', '#ffe38a', '#3d1f63'],
  boss: ['#ffd166', '#ff8a5b', '#b79bff', '#ffffff', '#6ee7e0'],
};

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function jagged(
  points: Array<{ x: number; y: number }>,
  amplitude: number,
  segments = 7,
): Array<{ x: number; y: number }> {
  if (points.length < 2) return points;
  const out: Array<{ x: number; y: number }> = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let s = 1; s <= segments; s++) {
      const t = s / segments;
      const offset = s === segments ? 0 : (Math.random() - 0.5) * 2 * amplitude;
      out.push({
        x: a.x + dx * t + nx * offset,
        y: a.y + dy * t + ny * offset,
      });
    }
  }
  return out;
}

/** Comfort and readability flags set by the player in Settings. */
export interface RenderDisplayOptions {
  /** Less shake, flash, and particles. */
  calm: boolean;
  /** Fewer particles, weather, and shadows to save battery. */
  batterySaver: boolean;
  /** Bold shape cues on enemy projectiles and boss telegraphs. */
  shapeCues: boolean;
}

/**
 * Canvas renderer. It reads simulation state and visual events, and never
 * changes the simulation. All particles, floating text, rings, arcs and
 * banners live here and are cleaned up when their lifetimes end.
 */
export class Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly worldW = WORLD_WIDTH;
  worldHeight = 1280;

  private ctx: CanvasRenderingContext2D;
  private scene = new SceneRenderer();
  private menuStageIndex = 0;
  private bastionStyle: BastionStyleId = DEFAULT_BASTION_STYLE;
  private lastTheme: StageTheme = STAGES[0].theme;
  private lastWallTop = 1280 * 0.85;
  private lastOrbX = 360;
  private lastOrbY = 1280 * 0.85 - 152;
  private reducedMotion = false;
  private display: RenderDisplayOptions = { calm: false, batterySaver: false, shapeCues: false };

  private particles: Particle[] = [];
  private texts: FloatText[] = [];
  private rings: ShockRing[] = [];
  private arcs: LightningFx[] = [];
  private lances: LanceFx[] = [];
  private banners: BannerFx[] = [];
  private castCues: CastCueFx[] = [];

  private shakeTime = 0;
  private shakeDur = 0.2;
  private shakeAmp = 0;
  private wallFlash = 0;
  private screenFlash = 0;
  private flashColor = '#ffffff';

  constructor(canvas: HTMLCanvasElement, menuStageIndex = 0) {
    this.canvas = canvas;
    this.menuStageIndex = menuStageIndex;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not available.');
    this.ctx = context;
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = mq.matches;
      mq.addEventListener?.('change', (event) => {
        this.reducedMotion = event.matches;
      });
    }
    this.resize();
  }

  setMenuStage(index: number): void {
    this.menuStageIndex = clamp(index, 0, STAGES.length - 1);
  }

  /** Applies a cosmetic Bastion style to the wall, banners, and menu backdrop. */
  setBastionStyle(style: BastionStyleId): void {
    this.bastionStyle = style;
  }

  /** Applies comfort and readability options from the UI (calm, battery saver, shape cues). */
  setDisplayOptions(options: Partial<RenderDisplayOptions>): void {
    this.display = { ...this.display, ...options };
  }

  /** Current comfort and readability options. */
  getDisplayOptions(): RenderDisplayOptions {
    return { ...this.display };
  }

  /** Syncs the backing store with the CSS size and device pixel ratio. */
  resize(): number {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, rect.width);
    const cssH = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pxW = Math.max(1, Math.round(cssW * dpr));
    const pxH = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }
    this.worldHeight = Math.max(960, (WORLD_WIDTH * cssH) / cssW);
    return this.worldHeight;
  }

  /** Converts a pointer event position to world coordinates. */
  worldPoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_WIDTH,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * this.worldHeight,
    };
  }

  resetFx(): void {
    this.particles = [];
    this.texts = [];
    this.rings = [];
    this.arcs = [];
    this.lances = [];
    this.banners = [];
    this.castCues = [];
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.wallFlash = 0;
    this.screenFlash = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Event-to-effect translation                                         */
  /* ------------------------------------------------------------------ */

  handleEvent(ev: SimEvent): void {
    const theme = this.lastTheme;
    const ox = this.lastOrbX;
    const oy = this.lastOrbY;

    switch (ev.type) {
      case 'cast': {
        if (ev.spell === 'arcaneBolt') {
          this.addRing(ox, oy, 4, 32, 0.22, '#6ee7e0', 3);
          this.burst(ox, oy, {
            count: 5,
            colors: ['#bff8f3', '#6ee7e0', '#ffffff'],
            speed: [45, 150],
            life: [0.18, 0.4],
            size: [1.6, 3.2],
            gravity: -20,
            shape: 'spark',
          });
        } else if (ev.spell === 'fireball') {
          this.addRing(ox, oy, 4, 42, 0.28, '#ff9d52', 4);
          this.burst(ox, oy, {
            count: 8,
            colors: ['#ffd166', '#ff9d52', '#ff6b4a'],
            speed: [35, 140],
            life: [0.22, 0.48],
            size: [2, 4.2],
            gravity: -40,
            shape: 'ember',
          });
        } else if (ev.spell === 'frostNova') {
          this.addRing(ox, oy, 8, 76, 0.4, '#bfe9ff', 5);
          this.burst(ox, oy - 24, {
            count: 18,
            colors: ['#e4fbff', '#8ed8f2', '#ffffff'],
            speed: [70, 240],
            life: [0.35, 0.75],
            size: [2, 4.4],
            gravity: 16,
            shape: 'ice',
          });
          this.addShake(2.2, 0.12);
        } else if (ev.spell === 'chainLightning') {
          this.addRing(ox, oy, 4, 38, 0.2, '#b79bff', 3);
        } else if (ev.spell === 'dawnAegis') {
          this.addRing(ox, oy, 8, 92, 0.45, '#ffe0a0', 5);
          this.burst(ox, oy - 10, {
            count: 18,
            colors: ['#fff1cc', '#ffd98a', '#ffffff'],
            speed: [50, 220],
            life: [0.35, 0.75],
            size: [2, 3.8],
            gravity: -36,
            shape: 'spark',
          });
        } else if (ev.spell === 'runicSigil') {
          this.addRing(ox, oy, 4, 28, 0.2, '#7df0c4', 2.5);
        } else if (ev.spell === 'voidLance') {
          this.addRing(ox, oy, 6, 56, 0.26, '#b98cff', 4);
          this.burst(ox, oy, {
            count: 8,
            colors: ['#e6d4ff', '#b98cff', '#7c4dff'],
            speed: [40, 170],
            life: [0.2, 0.42],
            size: [1.6, 3.6],
            gravity: -30,
            shape: 'spark',
          });
        } else if (ev.spell === 'runicSentry') {
          this.addRing(ox, oy, 4, 36, 0.22, '#7cc4ff', 3);
          this.burst(ox, oy, {
            count: 6,
            colors: ['#bfe6ff', '#7cc4ff', '#ffffff'],
            speed: [30, 120],
            life: [0.2, 0.4],
            size: [1.4, 3],
            gravity: -20,
            shape: 'spark',
          });
        }
        break;
      }

      case 'damage': {
        if (ev.kind === 'burn') {
          this.addText(
            ev.x + rand(-8, 8),
            ev.y,
            `${ev.amount}`,
            '#ffb86b',
            18,
            700,
            0.5,
            rand(-18, 18),
            -48,
          );
        } else if (ev.crit) {
          this.addText(ev.x, ev.y, `${ev.amount}`, '#ffd166', 38, 800, 0.95, rand(-26, 26), -88);
          this.burst(ev.x, ev.y, {
            count: 3,
            colors: ['#ffd166', '#fff1c2'],
            speed: [60, 190],
            life: [0.18, 0.34],
            size: [1.6, 3],
            gravity: 80,
            shape: 'spark',
          });
        } else {
          const color = ev.kind === 'void' ? '#d6b6ff' : '#fff8ea';
          this.addText(ev.x, ev.y, `${ev.amount}`, color, 26, 700, 0.7, rand(-22, 22), -64);
        }
        break;
      }

      case 'kill': {
        this.handleKill(ev.x, ev.y, ev.enemyType, ev.isBoss, ev.bossTier, ev.radius);
        break;
      }

      case 'explosion': {
        this.addRing(ev.x, ev.y, 12, ev.radius * 1.06, 0.34, '#ffb35c', 7);
        this.addRing(ev.x, ev.y, 4, ev.radius * 0.72, 0.22, '#fff1c2', 3);
        this.burst(ev.x, ev.y, {
          count: 22,
          colors: ['#ffd166', '#ff9d52', '#ff5c5c', '#fff1c2'],
          speed: [60, 310],
          life: [0.28, 0.64],
          size: [2.2, 5.6],
          gravity: 70,
          shape: 'ember',
        });
        this.burst(ev.x, ev.y, {
          count: 8,
          colors: ['#3a2342', '#241a36', '#5a2a3a'],
          speed: [20, 110],
          life: [0.5, 0.9],
          size: [11, 22],
          gravity: -30,
          drag: 0.94,
          shape: 'smoke',
        });
        this.burst(ev.x, ev.y, {
          count: 8,
          colors: ['#ffe3a0'],
          speed: [140, 350],
          life: [0.2, 0.4],
          size: [1.6, 3],
          gravity: 120,
          shape: 'spark',
        });
        this.addShake(6.5, 0.22);
        break;
      }

      case 'novaHit': {
        const dawn = ev.kind === 'dawn';
        this.burst(ev.x, ev.y, {
          count: ev.shatter ? 7 : 3,
          colors: dawn ? ['#fff1cc', '#ffd98a', '#ffffff'] : ['#e4fbff', '#9fe8ff', '#ffffff'],
          speed: [25, ev.shatter ? 200 : 110],
          life: [0.28, 0.52],
          size: dawn ? [1.6, 3.4] : [1.6, 3.2],
          gravity: 30,
          shape: dawn ? 'ember' : 'ice',
        });
        break;
      }

      case 'lightning': {
        this.arcs.push({
          pts: jagged(ev.points, 15, 7),
          life: 0.28,
          maxLife: 0.28,
          color: '#c9b4ff',
        });
        for (let i = 1; i < ev.points.length; i++) {
          this.burst(ev.points[i].x, ev.points[i].y, {
            count: 4,
            colors: ['#e4d9ff', '#b79bff', '#ffffff'],
            speed: [50, 190],
            life: [0.18, 0.36],
            size: [1.5, 3],
            gravity: 30,
            shape: 'spark',
          });
        }
        this.addShake(2.2, 0.1);
        break;
      }

      case 'enemyShot': {
        this.burst(ev.x, ev.y, {
          count: 2,
          colors: ['#b79bff', '#e4d9ff'],
          speed: [25, 80],
          life: [0.16, 0.28],
          size: [1.4, 2.4],
          shape: 'spark',
        });
        break;
      }

      case 'wallHit': {
        this.wallFlash = Math.min(1, Math.max(this.wallFlash, ev.heavy ? 0.85 : 0.35 + ev.amount / 90));
        this.addShake(ev.heavy ? 8.5 : 3.6, ev.heavy ? 0.3 : 0.16);
        this.addText(
          ev.x + rand(-16, 16),
          this.lastWallTop - 14,
          `-${ev.amount}`,
          '#ff8a8a',
          ev.heavy ? 30 : 24,
          800,
          0.82,
          rand(-16, 16),
          -62,
        );
        this.burst(ev.x, ev.y, {
          count: ev.heavy ? 16 : 8,
          colors: [theme.wallLight, '#c2bbd2', '#ffcf7a', '#ff8a8a'],
          speed: [40, ev.heavy ? 260 : 170],
          life: [0.28, 0.64],
          size: [1.8, 4.2],
          gravity: 340,
          drag: 0.97,
          shape: 'shard',
          angle: -Math.PI / 2,
          spread: Math.PI * 1.15,
        });
        this.burst(ev.x, ev.y - 4, {
          count: ev.heavy ? 6 : 3,
          colors: ['#8f8bb5', '#6b6794'],
          speed: [15, 70],
          life: [0.4, 0.8],
          size: [5, 10],
          gravity: -20,
          drag: 0.94,
          shape: 'smoke',
          angle: -Math.PI / 2,
          spread: 1.8,
        });
        break;
      }

      case 'spawn': {
        if (ev.boss) {
          const final = ev.bossTier === 'final';
          this.addShake(final ? 8.5 : 5.5, final ? 0.45 : 0.3);
          this.banners = this.banners.filter((b) => b.tone !== 'boss');
          this.banners.push({
            title: ev.bossName ?? 'Champion of the Rift',
            subtitle: ev.bossTier === 'mini' ? 'Mini-Boss' : 'Stage Boss',
            time: 0,
            duration: final ? 2.6 : 2.2,
            tone: 'boss',
          });
          const fy = ev.y > 0 ? ev.y : 96;
          this.addRing(ev.x, fy, 10, final ? 185 : 130, 0.5, '#ffb35c', 5);
          this.burst(ev.x, fy, {
            count: final ? 26 : 16,
            colors: ['#ffd166', '#b79bff', '#ffffff', '#ff9d52'],
            speed: [50, 260],
            life: [0.5, 0.95],
            size: [2, 5],
            gravity: -50,
            shape: 'ember',
            angle: Math.PI / 2,
            spread: 2.4,
          });
        } else if (ev.y > -10) {
          this.addRing(ev.x, ev.y, 4, 38, 0.3, '#b79bff', 3);
          this.burst(ev.x, ev.y, {
            count: 6,
            colors: ['#3a2342', '#6b48b8', '#b79bff'],
            speed: [25, 100],
            life: [0.3, 0.55],
            size: [4, 9],
            gravity: -20,
            drag: 0.94,
            shape: 'smoke',
          });
        }
        break;
      }

      case 'bossCast': {
        const color =
          ev.kind === 'ward'
            ? '#9fd8ff'
            : ev.kind === 'volley'
              ? '#c9a7ff'
              : ev.kind === 'siphon'
                ? '#ff6bd6'
                : ev.kind === 'curse'
                  ? '#9dff5c'
                  : ev.kind === 'portal'
                    ? '#39d7ff'
                    : '#ff9d52';
        this.addRing(ev.x, ev.y + 24, 18, 150, Math.max(0.5, ev.duration), color, 4);
        if (this.display.shapeCues) {
          const cueLife = Math.max(0.5, ev.duration);
          this.castCues.push({ x: ev.x, y: ev.y + 20, kind: ev.kind, life: cueLife, maxLife: cueLife });
        }
        this.addText(ev.x, ev.y - 92, ev.name, color, 22, 800, Math.max(0.85, ev.duration), 0, -12);
        this.burst(ev.x, ev.y, {
          count: 6,
          colors: [color, '#ffffff'],
          speed: [40, 130],
          life: [0.3, 0.6],
          size: [1.6, 3.4],
          gravity: -30,
          shape: 'spark',
        });
        break;
      }

      case 'bossRelease': {
        if (ev.kind === 'slam') {
          this.addRing(ev.x, ev.y, 16, 230, 0.5, '#ff9d52', 7);
          this.addRing(ev.x, ev.y, 8, 140, 0.36, '#fff1c2', 3);
          this.burst(ev.x, ev.y, {
            count: 22,
            colors: ['#ffd166', '#ff9d52', '#ff6b4a', '#c2bbd2'],
            speed: [60, 300],
            life: [0.3, 0.7],
            size: [2, 5],
            gravity: 320,
            shape: 'shard',
            angle: -Math.PI / 2,
            spread: Math.PI * 1.3,
          });
          this.addShake(9, 0.34);
        } else if (ev.kind === 'ward') {
          const radius = ev.radius ?? 130;
          this.addRing(ev.x, ev.y, 16, radius, 0.5, '#9fd8ff', 5);
          this.addRing(ev.x, ev.y, 8, radius * 0.65, 0.36, '#ffffff', 2.5);
          this.burst(ev.x, ev.y, {
            count: 16,
            colors: ['#bfe6ff', '#9fd8ff', '#ffffff'],
            speed: [40, 190],
            life: [0.35, 0.7],
            size: [1.6, 3.6],
            gravity: -30,
            shape: 'ice',
          });
        } else if (ev.kind === 'summon') {
          this.addRing(ev.x, ev.y, 14, ev.radius ?? 100, 0.42, '#b79bff', 4);
          this.burst(ev.x, ev.y, {
            count: 10,
            colors: ['#3a2342', '#6b48b8', '#b79bff'],
            speed: [30, 130],
            life: [0.3, 0.6],
            size: [4, 9],
            gravity: -20,
            drag: 0.94,
            shape: 'smoke',
          });
        } else if (ev.kind === 'siphon') {
          const wallY = this.lastWallTop - 8;
          this.addRing(ev.x, ev.y, 16, (ev.radius ?? 120) * 1.7, 0.46, '#ff6bd6', 5);
          this.addRing(this.lastOrbX, wallY, 10, 84, 0.42, '#ff9de6', 3);
          this.burst(ev.x, ev.y, {
            count: 16,
            colors: ['#ff6bd6', '#ff9de6', '#ffd1f3', '#ffffff'],
            speed: [40, 170],
            life: [0.3, 0.7],
            size: [1.8, 4],
            gravity: -40,
            shape: 'ember',
          });
          this.burst(this.lastOrbX, wallY, {
            count: 14,
            colors: ['#ff6bd6', '#ffb3ec', '#ffffff'],
            speed: [50, 220],
            life: [0.3, 0.6],
            size: [1.8, 4],
            gravity: -80,
            shape: 'spark',
          });
          this.addShake(4.5, 0.22);
        } else if (ev.kind === 'curse') {
          // Wall curse: a lime ring on the boss and a lingering miasma on the wall.
          const wallY = this.lastWallTop - 8;
          this.addRing(ev.x, ev.y, 16, (ev.radius ?? 120) * 1.7, 0.5, '#9dff5c', 5);
          this.burst(ev.x, ev.y, {
            count: 14,
            colors: ['#9dff5c', '#d7ffb0', '#4f8a2e', '#ffffff'],
            speed: [30, 150],
            life: [0.45, 0.9],
            size: [2, 4.4],
            gravity: 90,
            drag: 0.94,
            shape: 'smoke',
          });
          this.addRing(this.lastOrbX, wallY, 18, 130, 0.7, '#9dff5c', 4);
          this.burst(this.lastOrbX, wallY, {
            count: 18,
            colors: ['#9dff5c', '#d7ffb0', '#6b8a3a', '#ffffff'],
            speed: [40, 170],
            life: [0.5, 1.0],
            size: [1.8, 4],
            gravity: -120,
            drag: 0.95,
            shape: 'dot',
            angle: -Math.PI / 2,
            spread: 2.6,
          });
        } else if (ev.kind === 'portal') {
          // Portal summon: a cyan gate tears open mid-field.
          const radius = ev.radius ?? 96;
          this.addRing(ev.x, ev.y, 12, radius * 1.7, 0.55, '#39d7ff', 6);
          this.addRing(ev.x, ev.y, radius * 0.9, 14, 0.46, '#b9f2ff', 3);
          this.addRing(ev.x, ev.y, 10, radius * 0.8, 0.34, '#ffffff', 2.5);
          this.burst(ev.x, ev.y, {
            count: 22,
            colors: ['#39d7ff', '#8cebff', '#c9a7ff', '#2a1858', '#ffffff'],
            speed: [50, 230],
            life: [0.35, 0.75],
            size: [1.8, 4.2],
            gravity: -30,
            drag: 0.94,
            shape: 'ember',
          });
          this.addShake(5.5, 0.26);
        } else {
          this.burst(ev.x, ev.y, {
            count: 8,
            colors: ['#c9a7ff', '#e4d9ff'],
            speed: [40, 150],
            life: [0.2, 0.45],
            size: [1.6, 3],
            gravity: -20,
            shape: 'spark',
          });
        }
        break;
      }

      case 'enrage': {
        this.addShake(10, 0.5);
        this.addRing(ev.x, ev.y, 18, 240, 0.6, '#ff5c72', 7);
        this.burst(ev.x, ev.y, {
          count: 26,
          colors: ['#ff5c72', '#ff9d52', '#ffd166', '#ffffff'],
          speed: [70, 320],
          life: [0.4, 0.9],
          size: [2, 5],
          gravity: -30,
          shape: 'ember',
        });
        this.addText(ev.x, ev.y - 104, 'ENRAGED', '#ff7a8a', 32, 800, 1.15, 0, -18);
        this.screenFlash = Math.max(this.screenFlash, 0.3);
        this.flashColor = '#ff5c72';
        break;
      }

      case 'bossPhase': {
        if (ev.phase === 2) {
          this.addRing(ev.x, ev.y, 18, 190, 0.5, '#9fd8ff', 5);
          this.addRing(ev.x, ev.y, 10, 110, 0.36, '#ffffff', 2.5);
          this.burst(ev.x, ev.y, {
            count: 16,
            colors: ['#bfe6ff', '#9fd8ff', '#ffd166', '#ffffff'],
            speed: [50, 220],
            life: [0.35, 0.75],
            size: [2, 4.2],
            gravity: -30,
            shape: 'spark',
          });
          this.addText(ev.x, ev.y - 104, ev.name || 'PHASE II', '#bfe6ff', 28, 800, 1.0, 0, -16);
          this.addShake(5, 0.3);
          this.screenFlash = Math.max(this.screenFlash, 0.18);
          this.flashColor = '#9fd8ff';
        } else {
          // Phase 3 also emits the existing 'enrage' event, which draws the big effect.
          this.addRing(ev.x, ev.y, 18, 200, 0.5, '#ff5c72', 5);
        }
        break;
      }

      case 'endlessMilestone': {
        const colors =
          ev.kind === 'rule'
            ? ['#ffd166', '#fff1c2', '#ffffff']
            : ev.kind === 'bossArt'
              ? ['#ff7a8a', '#ffd166', '#ffffff']
              : ['#b9a7ff', '#e4d9ff', '#8ef7ff'];
        this.addRing(ox, oy, 16, 150, 0.55, colors[0], 4);
        this.burst(ox, oy, {
          count: 16,
          colors,
          speed: [40, 190],
          life: [0.45, 0.85],
          size: [1.8, 3.8],
          gravity: -30,
          shape: 'spark',
        });
        break;
      }

      case 'wardHit': {
        this.addText(ev.x, ev.y, `${ev.amount}`, '#b9e2ff', 20, 700, 0.55, rand(-14, 14), -46);
        this.burst(ev.x, ev.y, {
          count: 2,
          colors: ['#bfe6ff', '#ffffff'],
          speed: [30, 110],
          life: [0.16, 0.3],
          size: [1.4, 2.6],
          gravity: 40,
          shape: 'ice',
        });
        break;
      }

      case 'wardBreak': {
        this.addRing(ev.x, ev.y, 20, 120, 0.4, '#bfe6ff', 5);
        this.burst(ev.x, ev.y, {
          count: 16,
          colors: ['#bfe6ff', '#9fd8ff', '#ffffff'],
          speed: [60, 240],
          life: [0.35, 0.7],
          size: [2, 4.6],
          gravity: 60,
          shape: 'ice',
        });
        this.screenFlash = Math.max(this.screenFlash, 0.16);
        this.flashColor = '#cfeaff';
        break;
      }

      case 'healPulse': {
        this.addRing(ev.x, ev.y, 14, ev.radius, 0.55, '#7df0c4', 3);
        break;
      }

      case 'heal': {
        this.addText(ev.x, ev.y, `+${ev.amount}`, '#8ef7d0', 22, 800, 0.8, rand(-10, 10), -56);
        this.burst(ev.x, ev.y, {
          count: 3,
          colors: ['#8ef7d0', '#e2fff7'],
          speed: [20, 80],
          life: [0.3, 0.5],
          size: [1.6, 3],
          gravity: -50,
          shape: 'spark',
        });
        break;
      }

      case 'blink': {
        this.addRing(ev.x, ev.y, 8, 62, 0.34, '#b98cff', 4);
        this.addRing(ev.tx, ev.ty, 56, 10, 0.34, '#d3b6ff', 4);
        this.burst(ev.x, ev.y, {
          count: 10,
          colors: ['#c9a7ff', '#7c52dc', '#2a1858'],
          speed: [30, 150],
          life: [0.24, 0.5],
          size: [3, 7],
          gravity: -20,
          drag: 0.94,
          shape: 'smoke',
        });
        this.burst(ev.tx, ev.ty, {
          count: 8,
          colors: ['#d3b6ff', '#ffffff'],
          speed: [40, 150],
          life: [0.2, 0.4],
          size: [1.6, 3.2],
          gravity: 0,
          shape: 'spark',
        });
        break;
      }

      case 'burnSpread': {
        this.addRing(ev.x, ev.y, 10, ev.radius, 0.32, '#ff9d52', 5);
        this.burst(ev.x, ev.y, {
          count: 14,
          colors: ['#ffd166', '#ff9d52', '#ff6b4a'],
          speed: [60, 240],
          life: [0.26, 0.56],
          size: [2, 4.4],
          gravity: -20,
          shape: 'ember',
        });
        break;
      }

      case 'healWall': {
        this.addText(ev.x, ev.y, `+${ev.amount}`, '#ffe2a0', 24, 800, 0.85, 0, -54);
        break;
      }

      case 'sigilPlaced': {
        this.addRing(ev.x, ev.y, 84, 10, 0.3, '#7df0c4', 3);
        this.burst(ev.x, ev.y, {
          count: 6,
          colors: ['#b8ffe6', '#7df0c4', '#ffffff'],
          speed: [20, 90],
          life: [0.25, 0.5],
          size: [1.4, 2.8],
          gravity: -30,
          shape: 'spark',
        });
        break;
      }

      case 'sigilBlast': {
        this.addRing(ev.x, ev.y, 12, ev.radius * 1.08, 0.32, '#7df0c4', 6);
        this.addRing(ev.x, ev.y, 4, ev.radius * 0.7, 0.2, '#eafff7', 2.5);
        this.burst(ev.x, ev.y, {
          count: 18,
          colors: ['#b8ffe6', '#7df0c4', '#4fd1a8', '#ffffff'],
          speed: [60, 280],
          life: [0.26, 0.58],
          size: [2, 4.6],
          gravity: 30,
          shape: 'spark',
        });
        this.addShake(4.5, 0.16);
        break;
      }

      case 'lance': {
        const width = Math.max(12, ev.width);
        const topY = ev.topY;
        const bottomY = ev.bottomY;
        const life = 0.32;
        const base = [
          { x: ev.x, y: topY },
          { x: ev.x, y: bottomY },
        ];
        this.lances.push({
          x: ev.x,
          topY,
          bottomY,
          width,
          life,
          maxLife: life,
          core: jagged(base, width * 0.24, 12),
          sideA: jagged(
            [
              { x: ev.x - width * 0.72, y: topY },
              { x: ev.x - width * 0.72, y: bottomY },
            ],
            width * 0.3,
            9,
          ),
          sideB: jagged(
            [
              { x: ev.x + width * 0.72, y: topY },
              { x: ev.x + width * 0.72, y: bottomY },
            ],
            width * 0.3,
            9,
          ),
        });
        if (this.lances.length > 6) this.lances.shift();
        this.addRing(ev.x, bottomY, 12, width * 2.4, 0.36, '#b98cff', 5);
        this.addRing(ev.x, bottomY, 6, width * 1.3, 0.24, '#ffffff', 2.5);
        this.burst(ev.x, bottomY - 12, {
          count: 16,
          colors: ['#e6d4ff', '#b98cff', '#7c4dff', '#ffffff'],
          speed: [60, 280],
          life: [0.24, 0.55],
          size: [1.8, 4.2],
          gravity: -40,
          shape: 'spark',
          angle: -Math.PI / 2,
          spread: 2.6,
        });
        this.burst(ev.x, topY + (bottomY - topY) * 0.35, {
          count: 8,
          colors: ['#d3b6ff', '#7c4dff', '#ffffff'],
          speed: [30, 150],
          life: [0.22, 0.46],
          size: [1.4, 3],
          gravity: 30,
          shape: 'spark',
        });
        this.addShake(5.5, 0.22);
        this.screenFlash = Math.max(this.screenFlash, 0.16);
        this.flashColor = '#b98cff';
        break;
      }

      case 'sentryPlaced': {
        this.addRing(ev.x, ev.y - 14, 8, ev.radius * 2.4, 0.32, '#7cc4ff', 3.2);
        this.burst(ev.x, ev.y - 18, {
          count: 10,
          colors: ['#bfe6ff', '#7cc4ff', '#ffffff'],
          speed: [30, 140],
          life: [0.24, 0.5],
          size: [1.4, 3.2],
          gravity: -50,
          shape: 'spark',
        });
        break;
      }

      case 'sentryFire': {
        this.burst(ev.x, ev.y - 22, {
          count: 4,
          colors: ['#bfe6ff', '#7cc4ff', '#ffffff'],
          speed: [30, 120],
          life: [0.12, 0.26],
          size: [1.4, 2.6],
          gravity: -30,
          shape: 'spark',
        });
        break;
      }

      case 'waveStart': {
        const roman = WAVE_ROMAN[(ev.wave - 1) % WAVE_ROMAN.length];
        this.banners = [
          {
            title: `Wave ${roman}`,
            subtitle: ev.subtitle ?? '',
            time: 0,
            duration: ev.boss ? 1.9 : 2.0,
            tone: ev.boss ? 'boss' : 'normal',
          },
        ];
        break;
      }

      case 'waveClear': {
        this.burst(ox, oy, {
          count: 12,
          colors: [theme.accentSoft, '#ffd166', '#ffffff'],
          speed: [40, 170],
          life: [0.5, 0.9],
          size: [1.8, 3.6],
          gravity: -15,
          shape: 'dot',
          angle: -Math.PI / 2,
          spread: 2.8,
        });
        break;
      }

      case 'levelUp': {
        this.addRing(ox, oy, 20, 175, 0.6, '#ffd166', 5);
        this.burst(ox, oy, {
          count: 28,
          colors: ['#ffd166', '#fff1c2', theme.accent, '#ffffff'],
          speed: [70, 280],
          life: [0.55, 1.0],
          size: [2.2, 4.6],
          gravity: -40,
          shape: 'ember',
        });
        this.screenFlash = Math.max(this.screenFlash, 0.26);
        this.flashColor = '#ffe7b0';
        break;
      }

      case 'draftPick': {
        const colors =
          ev.card.rarity === 'epic'
            ? ['#ffd166', '#ffb35c', '#fff1c2']
            : ev.card.rarity === 'rare'
              ? ['#b9a7ff', '#e4d9ff', '#8ef7ff']
              : ['#cbd5f5', '#ffffff', '#9fb4e8'];
        this.addRing(ox, oy, 8, 90, 0.38, colors[0], 4);
        this.burst(ox, oy, {
          count: 16,
          colors,
          speed: [50, 220],
          life: [0.4, 0.8],
          size: [2, 4.2],
          gravity: -25,
          shape: 'spark',
        });
        break;
      }

      case 'spellLearned': {
        this.screenFlash = Math.max(this.screenFlash, 0.2);
        this.flashColor = theme.accent;
        break;
      }

      case 'runEnd': {
        if (ev.outcome === 'victory') {
          this.addRing(ox, oy, 20, 240, 0.8, '#ffd166', 6);
          this.burst(ox, oy, {
            count: 44,
            colors: ['#ffd166', '#fff1c2', theme.accent, '#ffffff', '#b9a7ff'],
            speed: [70, 360],
            life: [0.7, 1.3],
            size: [2.4, 5.2],
            gravity: -30,
            shape: 'ember',
          });
          this.addShake(3, 0.25);
        } else {
          this.addShake(13, 0.55);
          this.wallFlash = 1;
          this.screenFlash = Math.max(this.screenFlash, 0.44);
          this.flashColor = '#ff5c72';
          this.burst(ox, this.lastWallTop - 20, {
            count: 26,
            colors: [theme.wallLight, '#8f8bb5', '#3a2342', '#ff8a8a'],
            speed: [60, 300],
            life: [0.6, 1.15],
            size: [2.4, 5.4],
            gravity: 300,
            shape: 'shard',
            angle: -Math.PI / 2,
            spread: Math.PI * 1.4,
          });
        }
        break;
      }
    }
  }

  private handleKill(
    x: number,
    y: number,
    type: EnemyType,
    isBoss: boolean,
    bossTier: 'mini' | 'final' | null,
    radius: number,
  ): void {
    const colors = KILL_COLORS[type];
    if (isBoss) {
      const final = bossTier === 'final';
      this.burst(x, y, {
        count: final ? 48 : 30,
        colors,
        speed: [70, final ? 430 : 300],
        life: [0.5, 1.15],
        size: [2.4, 6],
        gravity: 130,
        drag: 0.955,
        shape: 'dot',
      });
      this.burst(x, y, {
        count: final ? 22 : 12,
        colors,
        speed: [120, 420],
        life: [0.25, 0.55],
        size: [1.8, 3.6],
        gravity: 60,
        shape: 'spark',
      });
      this.burst(x, y, {
        count: final ? 18 : 10,
        colors: ['#2a1d45', '#3c2554', '#1b1433'],
        speed: [20, 130],
        life: [0.6, 1.1],
        size: [14, 28],
        gravity: -35,
        drag: 0.94,
        shape: 'smoke',
      });
      this.addRing(x, y, 16, final ? 260 : 180, 0.55, '#ffd166', 6);
      this.addRing(x, y, 8, final ? 150 : 110, 0.38, '#ffffff', 3);
      this.addShake(final ? 13 : 8, 0.55);
      this.screenFlash = Math.max(this.screenFlash, final ? 0.5 : 0.28);
      this.flashColor = '#fff1c2';
      return;
    }

    const counts: Record<EnemyType, number> = {
      imp: 10,
      golem: 16,
      archer: 12,
      knight: 14,
      bomber: 12,
      healer: 12,
      stalker: 12,
      brood: 14,
      wraith: 14,
      bulwark: 16,
      banneret: 12,
      matron: 14,
      boss: 0,
    };
    this.burst(x, y, {
      count: counts[type],
      colors,
      speed: [40, type === 'golem' ? 230 : 190],
      life: [0.3, 0.7],
      size: [1.8, type === 'golem' ? 5 : 4],
      gravity: type === 'golem' ? 280 : 70,
      drag: 0.96,
      shape: type === 'archer' ? 'spark' : 'dot',
    });
    if (type === 'golem') {
      this.burst(x, y, {
        count: 5,
        colors: ['#8580a0', '#5a5674'],
        speed: [15, 70],
        life: [0.45, 0.8],
        size: [6, 12],
        gravity: -20,
        drag: 0.94,
        shape: 'smoke',
      });
      this.addRing(x, y + radius * 0.4, 6, radius * 2.2, 0.35, '#c2bbd2', 3);
    } else if (type === 'archer') {
      this.burst(x, y, {
        count: 4,
        colors: ['#6b48b8', '#8ef7ff'],
        speed: [15, 60],
        life: [0.4, 0.7],
        size: [4, 8],
        gravity: -30,
        drag: 0.94,
        shape: 'smoke',
      });
    } else if (type === 'brood') {
      this.burst(x, y, {
        count: 6,
        colors: ['#7df0c4', '#d98cff', '#fff3c4'],
        speed: [30, 130],
        life: [0.3, 0.55],
        size: [2, 4.4],
        gravity: 90,
        shape: 'dot',
      });
      this.addRing(x, y, 8, radius * 2.1, 0.3, '#d98cff', 3);
    } else if (type === 'wraith') {
      this.burst(x, y, {
        count: 6,
        colors: ['#5fbfbf', '#c9f4ee', '#1d4b63'],
        speed: [15, 90],
        life: [0.45, 0.85],
        size: [5, 11],
        gravity: -40,
        drag: 0.94,
        shape: 'smoke',
      });
      this.burst(x, y, {
        count: 8,
        colors: ['#ffe9a8', '#c9f4ee', '#ffffff'],
        speed: [40, 150],
        life: [0.25, 0.5],
        size: [1.6, 3.4],
        gravity: -70,
        shape: 'spark',
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* FX primitives                                                       */
  /* ------------------------------------------------------------------ */

  /** Live-particle cap: lower with Battery Saver, a little lower with Reduce Effects. */
  private particleCap(): number {
    if (this.display.batterySaver) return BATTERY_PARTICLES;
    if (this.display.calm) return Math.round(MAX_PARTICLES * 0.45);
    return MAX_PARTICLES;
  }

  private addParticle(p: Particle): void {
    const cap = this.particleCap();
    if (this.particles.length >= cap) {
      this.particles.splice(0, this.particles.length - cap + 1);
    }
    this.particles.push(p);
  }

  private burst(x: number, y: number, o: BurstOptions): void {
    const shape = o.shape ?? 'dot';
    const drag = o.drag ?? 0.96;
    const gravity = o.gravity ?? 0;
    // Comfort options thin out particles; functional rings, text, arcs and beams stay.
    let count = o.count;
    if (this.display.calm) count = Math.ceil(count * 0.3);
    if (this.display.batterySaver) count = Math.ceil(count * 0.5);
    if (count <= 0) return;
    for (let i = 0; i < count; i++) {
      const angle =
        o.angle !== undefined
          ? o.angle + (Math.random() - 0.5) * (o.spread ?? 0.8)
          : Math.random() * TAU;
      const speed = rand(o.speed[0], o.speed[1]);
      const life = rand(o.life[0], o.life[1]);
      this.addParticle({
        x: x + rand(-5, 5),
        y: y + rand(-5, 5),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: rand(o.size[0], o.size[1]),
        color: pick(o.colors),
        gravity,
        drag,
        shape,
        rot: Math.random() * TAU,
        vr: rand(-5, 5),
      });
    }
  }

  private addRing(
    x: number,
    y: number,
    fromR: number,
    toR: number,
    life: number,
    color: string,
    width: number,
  ): void {
    if (this.rings.length > 24) this.rings.shift();
    this.rings.push({ x, y, fromR, toR, life, maxLife: life, color, width });
  }

  private addText(
    x: number,
    y: number,
    text: string,
    color: string,
    size: number,
    weight: number,
    life: number,
    vx: number,
    vy: number,
  ): void {
    if (this.texts.length >= MAX_TEXTS) this.texts.shift();
    this.texts.push({ x, y, vx, vy, life, maxLife: life, text, color, size, weight });
  }

  private addShake(amount: number, duration: number): void {
    // Reduce Effects removes screen shake completely.
    if (this.display.calm) return;
    const amp = this.reducedMotion ? amount * 0.25 : amount;
    if (amp >= this.shakeAmp || this.shakeTime <= 0) {
      this.shakeAmp = Math.min(amp, 16);
      this.shakeTime = duration;
      this.shakeDur = duration;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  render(state: GameState | null, dt: number, time: number): void {
    const worldH = state ? state.worldH : this.worldHeight;
    const stageIndex = state ? state.stageIndex : this.menuStageIndex;
    const stage = STAGES[stageIndex] ?? STAGES[0];
    const theme = styledTheme(stage.theme, this.bastionStyle);
    const wallTop = state ? state.wallTop : worldH * 0.85;

    this.lastTheme = theme;
    this.lastWallTop = wallTop;
    this.lastOrbX = state ? state.orbX : WORLD_WIDTH / 2;
    this.lastOrbY = state ? state.orbY : wallTop - 152;

    this.updateFx(dt);

    const ctx = this.ctx;
    const cw = this.canvas.width || 1;
    const ch = this.canvas.height || 1;
    const scaleX = cw / WORLD_WIDTH;
    const scaleY = ch / worldH;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.clearRect(0, 0, WORLD_WIDTH, worldH);

    let sx = 0;
    let sy = 0;
    if (this.shakeTime > 0 && !this.reducedMotion && !this.display.calm) {
      const decay = clamp(this.shakeTime / Math.max(0.001, this.shakeDur), 0, 1);
      const amp = this.shakeAmp * decay;
      sx = Math.sin(time * 97 + 1.3) * amp;
      sy = Math.cos(time * 83 + 0.7) * amp * 0.8;
    }

    ctx.save();
    ctx.translate(sx, sy);
    this.scene.drawBackdrop(
      ctx,
      WORLD_WIDTH,
      worldH,
      wallTop,
      theme,
      time,
      stageIndex,
      stage.weather,
      stage.motif,
      this.reducedMotion || this.display.batterySaver,
      this.display.batterySaver,
    );

    if (!state) {
      this.scene.drawWall(ctx, WORLD_WIDTH, worldH, wallTop, 1, time, theme);
      this.scene.drawTower(ctx, WORLD_WIDTH / 2, wallTop, time, theme);
      this.drawMotes(ctx, wallTop, theme, time, true);
    } else {
      this.drawGameScene(ctx, state, theme, time);
    }
    ctx.restore();

    this.drawScreenOverlays(ctx, state, worldH, theme, time);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  private updateFx(dt: number): void {
    if (dt <= 0) return;
    const step = Math.min(dt, 0.05);

    for (const p of this.particles) {
      p.life -= step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += p.gravity * step;
      const damping = Math.pow(p.drag, step * 60);
      p.vx *= damping;
      p.vy *= damping;
      p.rot += p.vr * step;
    }
    if (this.particles.length > 0) {
      this.particles = this.particles.filter((p) => p.life > 0);
    }

    for (const t of this.texts) {
      t.life -= step;
      t.x += t.vx * step;
      t.y += t.vy * step;
      t.vy += 46 * step;
    }
    if (this.texts.length > 0) {
      this.texts = this.texts.filter((t) => t.life > 0);
    }

    for (const r of this.rings) r.life -= step;
    if (this.rings.length > 0) this.rings = this.rings.filter((r) => r.life > 0);

    for (const a of this.arcs) a.life -= step;
    if (this.arcs.length > 0) this.arcs = this.arcs.filter((a) => a.life > 0);

    for (const l of this.lances) l.life -= step;
    if (this.lances.length > 0) this.lances = this.lances.filter((l) => l.life > 0);

    for (const b of this.banners) b.time += step;
    if (this.banners.length > 0) this.banners = this.banners.filter((b) => b.time < b.duration);

    for (const c of this.castCues) c.life -= step;
    if (this.castCues.length > 0) this.castCues = this.castCues.filter((c) => c.life > 0);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - step);
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }
    if (this.wallFlash > 0) this.wallFlash = Math.max(0, this.wallFlash - step * 2.2);
    if (this.screenFlash > 0) this.screenFlash = Math.max(0, this.screenFlash - step * 3.4);
    // Reduce Effects: keep only a faint hint of wall and screen flash.
    if (this.display.calm) {
      this.wallFlash = Math.min(this.wallFlash, 0.1);
      this.screenFlash = Math.min(this.screenFlash, 0.03);
      this.shakeTime = 0;
      this.shakeAmp = 0;
    }
  }

  private drawGameScene(
    ctx: CanvasRenderingContext2D,
    state: GameState,
    theme: StageTheme,
    time: number,
  ): void {
    this.scene.drawWall(
      ctx,
      WORLD_WIDTH,
      state.worldH,
      state.wallTop,
      clamp(state.wallHp / Math.max(1, state.wallMaxHp), 0, 1),
      time,
      theme,
    );
    this.scene.drawTower(ctx, state.towerX, state.wallTop, time, theme);
    this.drawMotes(ctx, state.wallTop, theme, time, false);

    // Runic Sentries sit on the battlements above the wall.
    for (const sentry of state.sentries ?? []) {
      this.drawSentry(ctx, sentry, time);
    }

    for (const pool of state.firePools) {
      this.drawFirePool(ctx, pool, time);
    }
    for (const sigil of state.sigils) {
      this.drawSigil(ctx, sigil, time);
    }

    // Banners sit behind the foes so a boss entering at the top stays visible.
    this.drawBanners(ctx, state.worldH, theme);

    const sorted = state.enemies.slice().sort((a, b) => a.y - b.y);
    for (const enemy of sorted) {
      drawEnemy(ctx, enemy, { time, theme, shapeCues: this.display.shapeCues });
    }

    if (state.priorityId !== null) {
      const target = state.enemies.find((e) => e.id === state.priorityId && !e.dead);
      if (target) drawPriorityReticle(ctx, target, time, theme);
    }

    for (const projectile of state.enemyProjectiles) {
      this.drawEnemyProjectile(ctx, projectile);
    }
    for (const projectile of state.playerProjectiles) {
      this.drawPlayerProjectile(ctx, projectile, time);
    }
    for (const nova of state.novas) {
      this.drawNova(ctx, nova.x, nova.y, nova.radius, nova.maxRadius, state.wallTop, nova.kind);
    }
    for (const arc of this.arcs) {
      this.drawLightning(ctx, arc);
    }
    for (const lance of this.lances) {
      this.drawLance(ctx, lance);
    }
    for (const ring of this.rings) {
      this.drawRing(ctx, ring);
    }
    this.drawParticles(ctx);
    this.drawTexts(ctx);
    for (const cue of this.castCues) {
      const lifeFrac = clamp(cue.life / Math.max(0.01, cue.maxLife), 0, 1);
      const alpha = clamp(lifeFrac * 2.4, 0, 1);
      const pulse = 0.86 + 0.14 * Math.sin(time * 16);
      drawCastShapeCue(ctx, cue.x, cue.y, cue.kind, 26 * pulse, alpha);
    }
  }

  private drawSentry(ctx: CanvasRenderingContext2D, sentry: Sentry, time: number): void {
    const age = sentry.maxTime - sentry.time;
    const fadeIn = clamp(age / 0.24, 0, 1);
    const fadeOut = clamp(sentry.time / 0.9, 0, 1);
    const alpha = fadeIn * fadeOut;
    if (alpha <= 0.01) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.2 + sentry.seed);
    const charge = 1 - clamp(sentry.fireTimer / Math.max(0.001, sentry.fireInterval), 0, 1);
    const lifeFrac = clamp(sentry.time / Math.max(0.001, sentry.maxTime), 0, 1);

    ctx.save();
    ctx.translate(sentry.x, sentry.y);
    ctx.globalAlpha = alpha;

    // Pedestal on the battlements.
    polygonPath(ctx, [
      [-17, 4],
      [-12, -4],
      [12, -4],
      [17, 4],
    ]);
    const base = ctx.createLinearGradient(0, -6, 0, 6);
    base.addColorStop(0, '#3b4a86');
    base.addColorStop(1, '#141a3c');
    ctx.fillStyle = base;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4, 6, 22, 0.7)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = 'rgba(240, 209, 138, 0.85)';
    ctx.fillRect(-13, -5.5, 26, 2.4);

    // Life ring around the base.
    ctx.strokeStyle = rgba('#7cc4ff', 0.22);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 6, 26, 8, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba('#bfe6ff', 0.85);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(0, 6, 26, 8, 0, -Math.PI / 2, -Math.PI / 2 + TAU * lifeFrac);
    ctx.stroke();

    // Floating crystal body above the post.
    const bob = Math.sin(time * 3.1 + sentry.seed) * 2.2;
    const cy = -26 + bob;
    drawGlow(ctx, 0, cy, 40, '#7cc4ff', (0.26 + 0.14 * pulse) * (0.55 + 0.45 * charge));
    ctx.save();
    ctx.translate(0, cy + 2);
    ctx.rotate(-0.32);
    ctx.strokeStyle = rgba('#bfe6ff', 0.55 + 0.25 * pulse);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 20 + pulse * 2, 7, 0, time * 1.7 + sentry.seed, time * 1.7 + sentry.seed + Math.PI * 1.45);
    ctx.stroke();
    const orbA = time * 2.3 + sentry.seed;
    drawDiamond(ctx, Math.cos(orbA) * 21, Math.sin(orbA) * 7, 2.6, 4.2, '#e8f6ff');
    ctx.restore();

    const crystal = ctx.createLinearGradient(-10, cy - 22, 10, cy + 20);
    crystal.addColorStop(0, '#ffffff');
    crystal.addColorStop(0.35, '#bfe6ff');
    crystal.addColorStop(0.8, '#4f9be8');
    crystal.addColorStop(1, '#234a9c');
    drawDiamond(ctx, 0, cy, 10 + pulse * 1.2, 21 + pulse * 1.6, crystal, rgba('#eaf7ff', 0.85), 1.8);
    ctx.strokeStyle = rgba('#0e2c6b', 0.4);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, cy - 20);
    ctx.lineTo(0, cy + 20);
    ctx.moveTo(-9, cy);
    ctx.lineTo(9, cy);
    ctx.stroke();

    // Muzzle glint as the next shot charges up.
    if (charge > 0.55) {
      drawGlow(ctx, 0, cy - 22, 12, '#ffffff', 0.3 + 0.4 * pulse);
    }
    ctx.restore();
  }

  private drawLance(ctx: CanvasRenderingContext2D, lance: LanceFx): void {
    const alpha = clamp(lance.life / lance.maxLife, 0, 1);
    const age = 1 - alpha;
    const grow = easeOutCubic(clamp(age * 5, 0, 1));
    const bottom = lance.topY + (lance.bottomY - lance.topY) * grow;
    const height = Math.max(0, bottom - lance.topY);
    if (height <= 1) return;
    const halfW = lance.width;

    ctx.save();
    ctx.beginPath();
    ctx.rect(lance.x - halfW * 3.2, lance.topY, halfW * 6.4, height);
    ctx.clip();

    // Soft outer column.
    const glow = ctx.createLinearGradient(lance.x - halfW * 2.6, 0, lance.x + halfW * 2.6, 0);
    glow.addColorStop(0, 'rgba(124, 77, 255, 0)');
    glow.addColorStop(0.32, rgba('#7c4dff', 0.26 * alpha));
    glow.addColorStop(0.5, rgba('#d3b6ff', 0.5 * alpha));
    glow.addColorStop(0.68, rgba('#7c4dff', 0.26 * alpha));
    glow.addColorStop(1, 'rgba(124, 77, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(lance.x - halfW * 2.6, lance.topY, halfW * 5.2, height);

    // Bright inner column.
    const core = ctx.createLinearGradient(lance.x - halfW * 0.5, 0, lance.x + halfW * 0.5, 0);
    core.addColorStop(0, rgba('#b98cff', 0.15 * alpha));
    core.addColorStop(0.5, rgba('#f4ecff', 0.92 * alpha));
    core.addColorStop(1, rgba('#b98cff', 0.15 * alpha));
    ctx.fillStyle = core;
    ctx.fillRect(lance.x - halfW * 0.5, lance.topY, halfW, height);

    // Jagged energy edges and the hot core line.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const visible = (pts: Array<{ x: number; y: number }>) => pts.filter((pt) => pt.y <= bottom);
    const sideA = visible(lance.sideA);
    const sideB = visible(lance.sideB);
    const corePts = visible(lance.core);
    if (sideA.length > 1) {
      ctx.strokeStyle = rgba('#b98cff', 0.8 * alpha);
      ctx.lineWidth = 2.4;
      strokePolyline(ctx, sideA);
      strokePolyline(ctx, sideB);
    }
    if (corePts.length > 1) {
      ctx.shadowColor = '#b98cff';
      ctx.shadowBlur = 16;
      ctx.strokeStyle = rgba('#ffffff', 0.95 * alpha);
      ctx.lineWidth = 4.2;
      strokePolyline(ctx, corePts);
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba('#f4ecff', 0.9 * alpha);
      ctx.lineWidth = 1.8;
      strokePolyline(ctx, corePts);
    }
    ctx.restore();
  }

  private drawMotes(
    ctx: CanvasRenderingContext2D,
    wallTop: number,
    theme: StageTheme,
    time: number,
    menu: boolean,
  ): void {
    // Battery Saver skips the ambient drifting motes.
    if (this.display.batterySaver) return;
    const count = this.display.calm ? (menu ? 14 : 10) : menu ? 34 : 24;
    const span = Math.max(100, wallTop - 40);
    for (let i = 0; i < count; i++) {
      const bx = hash01(i * 3.7 + 1.2) * WORLD_WIDTH;
      const base = hash01(i * 5.3 + 7.1);
      const speed = 9 + hash01(i + 11) * 18;
      const y = span - ((base * span + time * speed) % span);
      const x = bx + Math.sin(time * 0.45 + i * 1.7) * 22;
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.3 + i * 2.1));
      const alpha = (menu ? 0.5 : 0.34) * twinkle;
      const radius = 1.2 + hash01(i * 9.1) * 2.2;
      ctx.fillStyle = rgba(theme.accentSoft, alpha);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
      if (i % 6 === 0) {
        drawDiamond(ctx, x, y, radius * 1.15, radius * 3.1, rgba(theme.accent, alpha * 0.95));
      }
    }
  }

  private drawPlayerProjectile(
    ctx: CanvasRenderingContext2D,
    p: PlayerProjectile,
    time: number,
  ): void {
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    if (p.kind === 'bolt') {
      for (let i = 3; i >= 0; i--) {
        const t = (i + 1) / 4;
        const bx = p.x - ux * t * 40;
        const by = p.y - uy * t * 40;
        ctx.fillStyle = rgba('#6ee7e0', 0.34 * (1 - t) + 0.08);
        ctx.beginPath();
        ctx.arc(bx, by, 6 * (1 - t * 0.72), 0, TAU);
        ctx.fill();
      }
      drawGlow(ctx, p.x, p.y, 28, '#6ee7e0', 0.52);
      ctx.fillStyle = '#eafffd';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5.4, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110,231,224,0.75)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // A little four-point sparkle orbiting the core.
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(time * 5 + p.seed);
      drawDiamond(ctx, 0, 0, 2.2, 9, 'rgba(255,255,255,0.85)');
      ctx.restore();
    } else {
      // Flame tail.
      for (let i = 4; i >= 0; i--) {
        const t = (i + 1) / 5;
        const bx = p.x - ux * t * 52;
        const by = p.y - uy * t * 52 + Math.sin(time * 16 + i + p.seed) * 3 * t;
        const radius = 11 * (1 - t * 0.68);
        ctx.fillStyle =
          i <= 1 ? rgba('#ffd166', 0.5) : i <= 3 ? rgba('#ff9d52', 0.36) : rgba('#ff5c5c', 0.24);
        ctx.beginPath();
        ctx.arc(bx, by, radius, 0, TAU);
        ctx.fill();
      }
      drawGlow(ctx, p.x, p.y, 40, '#ff9d52', 0.46);
      const core = ctx.createRadialGradient(p.x - 3, p.y - 4, 1, p.x, p.y, 12);
      core.addColorStop(0, '#fff6cf');
      core.addColorStop(0.45, '#ffbe55');
      core.addColorStop(1, '#ff6b3d');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 11, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,150,0.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  private drawEnemyProjectile(
    ctx: CanvasRenderingContext2D,
    p: { x: number; y: number; vx: number; vy: number },
  ): void {
    const len = Math.hypot(p.vx, p.vy) || 1;
    const ux = p.vx / len;
    const uy = p.vy / len;
    const nx = -uy;
    const ny = ux;

    // Fading trail.
    const tailX = p.x - ux * 34;
    const tailY = p.y - uy * 34;
    const trail = ctx.createLinearGradient(tailX, tailY, p.x, p.y);
    trail.addColorStop(0, 'rgba(140,110,255,0)');
    trail.addColorStop(1, 'rgba(170,140,255,0.75)');
    ctx.strokeStyle = trail;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    drawGlow(ctx, p.x, p.y, 22, '#9a7bff', 0.38);

    // Arrow head.
    polygonPath(ctx, [
      [p.x + ux * 11, p.y + uy * 11],
      [p.x - ux * 5 + nx * 5.5, p.y - uy * 5 + ny * 5.5],
      [p.x - ux * 1.5, p.y - uy * 1.5],
      [p.x - ux * 5 - nx * 5.5, p.y - uy * 5 - ny * 5.5],
    ]);
    ctx.fillStyle = '#d9ccff';
    ctx.fill();
    ctx.strokeStyle = '#2a1858';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Shape cue: a bold dark disc with a white ring and forward diamond, so
    // incoming shots read without relying on color alone.
    if (this.display.shapeCues) {
      const fx = p.x + ux * 3;
      const fy = p.y + uy * 3;
      ctx.save();
      ctx.fillStyle = 'rgba(4, 7, 18, 0.9)';
      ctx.beginPath();
      ctx.arc(fx, fy, 15, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(fx, fy, 15, 0, TAU);
      ctx.stroke();
      ctx.translate(fx, fy);
      ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#040712';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      polygonPath(ctx, [
        [0, -10.5],
        [7, 0],
        [0, 10.5],
        [-7, 0],
      ]);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawFirePool(ctx: CanvasRenderingContext2D, pool: FirePool, time: number): void {
    const life = clamp(pool.time / Math.max(0.001, pool.maxTime), 0, 1);
    const alpha = clamp(life * 2.2, 0, 1) * (0.72 + 0.12 * Math.sin(time * 9 + pool.id));
    ctx.save();
    const grad = ctx.createRadialGradient(pool.x, pool.y, 4, pool.x, pool.y, pool.radius);
    grad.addColorStop(0, rgba('#ffb85c', 0.34 * alpha));
    grad.addColorStop(0.62, rgba('#ff7a3d', 0.22 * alpha));
    grad.addColorStop(1, rgba('#ff5c3d', 0));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(pool.x, pool.y, pool.radius, pool.radius * 0.82, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = rgba('#ffb35c', 0.4 * alpha);
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -time * 26;
    ctx.beginPath();
    ctx.ellipse(pool.x, pool.y, pool.radius * 0.9, pool.radius * 0.72, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 5; i++) {
      const a = time * 1.3 + i * 1.35 + pool.id;
      const rr = pool.radius * (0.25 + 0.5 * hash01(i * 7.3 + pool.id));
      const ex = pool.x + Math.cos(a) * rr;
      const ey = pool.y + Math.sin(a * 1.2) * rr * 0.7 - ((time * 22 + i * 13) % 18);
      ctx.fillStyle = rgba(i % 2 === 0 ? '#ffd166' : '#ff9d52', 0.7 * alpha);
      ctx.beginPath();
      ctx.arc(ex, ey, 2 + (i % 3), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSigil(ctx: CanvasRenderingContext2D, sigil: Sigil, time: number): void {
    const armed = sigil.age >= sigil.armTime;
    const expiring = sigil.life < 3;
    const blink = expiring ? 0.45 + 0.45 * Math.sin(time * 14 + sigil.id) : 1;
    const pulse = 0.5 + 0.5 * Math.sin(time * 3.4 + sigil.id * 1.7);
    ctx.save();
    ctx.translate(sigil.x, sigil.y);
    ctx.scale(1, 0.8);
    if (sigil.triggered) {
      // Resonance echo charge: a bright ring closes in before the next blast.
      const delay = Math.max(0.2, sigil.echoDelay || 0.8);
      const charge = 1 - clamp(sigil.life / delay, 0, 1);
      drawGlow(ctx, 0, 0, sigil.radius * 0.95, '#4fd1a8', 0.26);
      ctx.strokeStyle = rgba('#eafff7', 0.9);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, sigil.radius * (0.95 - 0.5 * charge), 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba('#7df0c4', 0.8);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, sigil.radius * 0.78, 0, TAU);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (!armed) ctx.globalAlpha = 0.55;
    drawGlow(ctx, 0, 0, sigil.radius * 0.95, '#4fd1a8', (0.16 + 0.12 * pulse) * blink);
    ctx.strokeStyle = rgba('#7df0c4', (0.55 + 0.3 * pulse) * blink);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius * 0.78, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba('#b8ffe6', 0.6 * blink);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, sigil.radius * 0.62, 0, TAU);
    ctx.stroke();
    // Counter-rotating diamond and rune strokes.
    ctx.rotate(time * 0.8 + sigil.id);
    polygonPath(ctx, [
      [0, -sigil.radius * 0.5],
      [sigil.radius * 0.5, 0],
      [0, sigil.radius * 0.5],
      [-sigil.radius * 0.5, 0],
    ]);
    ctx.strokeStyle = rgba('#d9fff2', 0.82 * blink);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.rotate(-time * 1.9);
    ctx.strokeStyle = rgba('#7df0c4', 0.95 * blink);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-sigil.radius * 0.14, -sigil.radius * 0.26);
    ctx.lineTo(sigil.radius * 0.12, 0);
    ctx.lineTo(-sigil.radius * 0.14, sigil.radius * 0.26);
    ctx.stroke();
    ctx.restore();
  }

  private drawNova(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    maxRadius: number,
    wallTop: number,
    kind: 'frost' | 'dawn' = 'frost',
  ): void {
    const t = clamp(radius / Math.max(1, maxRadius), 0, 1);
    const fade = clamp(1 - t * 0.82, 0, 1) * Math.min(1, t * 16 + 0.4);
    const dawn = kind === 'dawn';
    const glow = dawn ? '#ffd98a' : '#9fe8ff';
    const outer = dawn ? '#ffcf85' : '#8fdcf5';
    const main = dawn ? '#fff1cc' : '#dcf8ff';
    const inner = dawn ? '#ffd98a' : '#9be4ff';
    const tick = dawn ? '#fff6dc' : '#e8fdff';

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WORLD_WIDTH, wallTop);
    ctx.clip();
    ctx.lineCap = 'round';

    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;

    ctx.strokeStyle = rgba(outer, 0.17 * fade);
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, radius), 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = rgba(main, 0.92 * fade);
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, radius), 0, TAU);
    ctx.stroke();

    ctx.strokeStyle = rgba(inner, 0.5 * fade);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(1, radius * 0.9), 0, TAU);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Frost crystals (or sun rays) on the leading edge, upper half only.
    const ticks = 22;
    ctx.strokeStyle = rgba(tick, 0.58 * fade);
    ctx.lineWidth = 2;
    for (let i = 0; i < ticks; i++) {
      const angle = Math.PI + (i / (ticks - 1)) * Math.PI;
      const r0 = radius + 4;
      const r1 = radius + (i % 2 === 0 ? 20 : 12) + (i % 3 === 0 ? 7 : 0);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * r0, y + Math.sin(angle) * r0);
      ctx.lineTo(x + Math.cos(angle) * r1, y + Math.sin(angle) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLightning(ctx: CanvasRenderingContext2D, arc: LightningFx): void {
    const alpha = clamp(arc.life / arc.maxLife, 0, 1);
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    ctx.strokeStyle = rgba(arc.color, 0.24 * alpha);
    ctx.lineWidth = 11;
    strokePolyline(ctx, arc.pts);

    ctx.shadowColor = arc.color;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = rgba(arc.color, 0.95 * alpha);
    ctx.lineWidth = 3.8;
    strokePolyline(ctx, arc.pts);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba('#ffffff', 0.95 * alpha);
    ctx.lineWidth = 1.5;
    strokePolyline(ctx, arc.pts);
    ctx.restore();
  }

  private drawRing(ctx: CanvasRenderingContext2D, ring: ShockRing): void {
    const p = 1 - clamp(ring.life / ring.maxLife, 0, 1);
    const eased = easeOutCubic(p);
    const radius = lerp(ring.fromR, ring.toR, eased);
    const alpha = clamp(ring.life / ring.maxLife, 0, 1);
    ctx.save();
    ctx.strokeStyle = rgba(ring.color, alpha * 0.85);
    ctx.lineWidth = Math.max(1, ring.width * (0.45 + alpha * 0.55));
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, Math.max(0.5, radius), 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const p of this.particles) {
      const frac = clamp(p.life / p.maxLife, 0, 1);
      const sx = Math.max(0.5, 1 - Math.max(0, frac - 0.55) * 0.9);

      switch (p.shape) {
        case 'dot': {
          ctx.fillStyle = rgba(p.color, 0.9 * frac);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.4, p.size * sx), 0, TAU);
          ctx.fill();
          break;
        }
        case 'spark': {
          ctx.strokeStyle = rgba(p.color, 0.9 * frac);
          ctx.lineWidth = Math.max(1, p.size * 0.8);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          break;
        }
        case 'ember': {
          const glowR = p.size * (1.9 + 0.35 * Math.sin(p.rot + p.life * 24));
          ctx.fillStyle = rgba(p.color, 0.26 * frac);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.6, glowR), 0, TAU);
          ctx.fill();
          ctx.fillStyle = rgba(p.color, 0.95 * frac);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.5, p.size * 0.62 * sx), 0, TAU);
          ctx.fill();
          ctx.fillStyle = rgba('#fff6da', 0.85 * frac * frac);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.3, p.size * 0.26 * sx), 0, TAU);
          ctx.fill();
          break;
        }
        case 'shard': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const s = p.size * (0.6 + 0.4 * frac);
          polygonPath(ctx, [
            [0, -s * 1.35],
            [s * 0.68, 0],
            [0, s * 1.35],
            [-s * 0.68, 0],
          ]);
          ctx.fillStyle = rgba(p.color, 0.92 * frac);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'ice': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const s = p.size * (0.6 + 0.4 * frac) * 1.8;
          ctx.strokeStyle = rgba('#e6fcff', 0.85 * frac);
          ctx.lineWidth = Math.max(1, p.size * 0.42);
          ctx.beginPath();
          ctx.moveTo(-s, 0);
          ctx.lineTo(s, 0);
          ctx.moveTo(0, -s);
          ctx.lineTo(0, s);
          ctx.stroke();
          ctx.fillStyle = rgba(p.color, 0.9 * frac);
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(0.5, p.size * 0.55), 0, TAU);
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'smoke': {
          ctx.fillStyle = rgba(p.color, 0.3 * frac);
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1, p.size * (1.75 - 0.85 * frac)), 0, TAU);
          ctx.fill();
          break;
        }
      }
    }
    ctx.restore();
  }

  private drawTexts(ctx: CanvasRenderingContext2D): void {
    if (this.texts.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const frac = clamp(t.life / t.maxLife, 0, 1);
      const alpha = clamp(frac / 0.36, 0, 1);
      const age = t.maxLife - t.life;
      const pop = age < 0.09 ? 1.18 - (age / 0.09) * 0.18 : 1;
      ctx.font = `${t.weight} ${t.size * pop}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.lineWidth = Math.max(3, t.size * 0.17);
      ctx.strokeStyle = `rgba(4, 6, 22, ${0.8 * alpha})`;
      ctx.strokeText(t.text, t.x, t.y, 220);
      ctx.fillStyle = rgba(t.color, alpha);
      ctx.fillText(t.text, t.x, t.y, 220);
    }
    ctx.restore();
  }

  private drawBanners(
    ctx: CanvasRenderingContext2D,
    worldH: number,
    theme: StageTheme,
  ): void {
    for (const banner of this.banners) {
      const fadeIn = clamp(banner.time / 0.28, 0, 1);
      const fadeOut = clamp((banner.duration - banner.time) / 0.45, 0, 1);
      const alpha = Math.min(fadeIn, fadeOut);
      if (alpha <= 0.01) continue;

      const boss = banner.tone === 'boss';
      const gold = boss ? '#ffb86b' : '#f0d18a';
      const y = worldH * 0.235;
      const cx = WORLD_WIDTH / 2;

      ctx.save();
      ctx.globalAlpha = alpha;

      const band = ctx.createLinearGradient(0, 0, WORLD_WIDTH, 0);
      band.addColorStop(0, 'rgba(5,8,24,0)');
      band.addColorStop(0.18, 'rgba(5,8,24,0.62)');
      band.addColorStop(0.82, 'rgba(5,8,24,0.62)');
      band.addColorStop(1, 'rgba(5,8,24,0)');
      ctx.fillStyle = band;
      ctx.fillRect(0, y - 64, WORLD_WIDTH, 134);

      const line = ctx.createLinearGradient(WORLD_WIDTH * 0.1, 0, WORLD_WIDTH * 0.9, 0);
      line.addColorStop(0, rgba(gold, 0));
      line.addColorStop(0.5, rgba(gold, 0.7));
      line.addColorStop(1, rgba(gold, 0));
      ctx.strokeStyle = line;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(WORLD_WIDTH * 0.1, y - 44);
      ctx.lineTo(WORLD_WIDTH * 0.9, y - 44);
      ctx.moveTo(WORLD_WIDTH * 0.1, y + 60);
      ctx.lineTo(WORLD_WIDTH * 0.9, y + 60);
      ctx.stroke();

      drawDiamond(ctx, cx, y - 44, 5, 7, gold);
      drawDiamond(ctx, cx - 44, y - 44, 2.6, 3.6, rgba(gold, 0.65));
      drawDiamond(ctx, cx + 44, y - 44, 2.6, 3.6, rgba(gold, 0.65));

      const titleSize = boss ? 44 : 64;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${titleSize}px "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, Georgia, serif`;
      ctx.shadowColor = 'rgba(2,4,16,0.85)';
      ctx.shadowBlur = 18;
      ctx.fillStyle = '#fbf4e2';
      ctx.fillText(banner.title, cx, y + 2, WORLD_WIDTH - 84);

      ctx.shadowBlur = 0;
      if (banner.subtitle) {
        ctx.font = '700 17px "Trebuchet MS", "Segoe UI", sans-serif';
        ctx.fillStyle = boss ? '#ffd08f' : theme.accentSoft;
        drawSpacedText(ctx, banner.subtitle.toUpperCase(), cx, y + 46, 3.4);
      }
      ctx.restore();
    }
  }

  private drawScreenOverlays(
    ctx: CanvasRenderingContext2D,
    state: GameState | null,
    worldH: number,
    _theme: StageTheme,
    time: number,
  ): void {
    if (state) {
      const hpFrac = state.wallHp / Math.max(1, state.wallMaxHp);
      if (hpFrac < 0.28 && state.phase === 'playing') {
        const pulse = 0.22 + 0.18 * Math.sin(time * 4.5);
        const low = ctx.createRadialGradient(
          WORLD_WIDTH / 2,
          worldH * 0.72,
          worldH * 0.24,
          WORLD_WIDTH / 2,
          worldH * 0.74,
          worldH * 0.78,
        );
        low.addColorStop(0, 'rgba(255,60,80,0)');
        low.addColorStop(1, rgba('#ff3155', 0.42 * pulse));
        ctx.fillStyle = low;
        ctx.fillRect(0, 0, WORLD_WIDTH, worldH);
      }
      if (this.wallFlash > 0 && !this.display.calm) {
        const flash = ctx.createRadialGradient(
          WORLD_WIDTH / 2,
          worldH * 0.72,
          worldH * 0.2,
          WORLD_WIDTH / 2,
          worldH * 0.74,
          worldH * 0.78,
        );
        flash.addColorStop(0, 'rgba(255,60,80,0)');
        flash.addColorStop(1, rgba('#ff3155', 0.45 * this.wallFlash));
        ctx.fillStyle = flash;
        ctx.fillRect(0, 0, WORLD_WIDTH, worldH);
      }
    }

    // Subtle edge vignette for depth.
    const vignette = ctx.createRadialGradient(
      WORLD_WIDTH / 2,
      worldH * 0.45,
      worldH * 0.3,
      WORLD_WIDTH / 2,
      worldH * 0.5,
      worldH * 0.74,
    );
    vignette.addColorStop(0, 'rgba(2,4,16,0)');
    vignette.addColorStop(1, 'rgba(2,4,16,0.46)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WORLD_WIDTH, worldH);

    if (!state) {
      const bottom = ctx.createLinearGradient(0, worldH * 0.52, 0, worldH);
      bottom.addColorStop(0, 'rgba(5,8,24,0)');
      bottom.addColorStop(1, 'rgba(5,8,24,0.7)');
      ctx.fillStyle = bottom;
      ctx.fillRect(0, worldH * 0.52, WORLD_WIDTH, worldH * 0.48);
    }

    if (this.screenFlash > 0 && !this.display.calm) {
      ctx.fillStyle = rgba(this.flashColor, this.screenFlash * 0.55);
      ctx.fillRect(0, 0, WORLD_WIDTH, worldH);
    }
  }
}

/** Bold, dark-backed white shape for a boss cast warning (shape-cues option). */
function drawCastShapeCue(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  kind: BossAbilityKind,
  size: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const pad = size * 0.9;
  ctx.fillStyle = 'rgba(5, 8, 20, 0.86)';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, pad, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(2.6, size * 0.24);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const s = size * 0.6;
  if (kind === 'ward') {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.66, 0, TAU);
    ctx.stroke();
  } else if (kind === 'volley') {
    polygonPath(ctx, [
      [x, y + s * 0.82],
      [x - s * 0.8, y - s * 0.56],
      [x + s * 0.8, y - s * 0.56],
    ]);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'siphon') {
    drawDiamond(ctx, x, y, s * 0.7, s * 0.92, '#ffffff', '#ffffff', Math.max(2, s * 0.18));
  } else if (kind === 'curse') {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.7, y);
    ctx.lineTo(x + s * 0.7, y);
    ctx.moveTo(x, y - s * 0.7);
    ctx.lineTo(x, y + s * 0.7);
    ctx.stroke();
  } else if (kind === 'portal') {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.78, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, s * 0.32, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.rect(x - s * 0.62, y - s * 0.62, s * 1.24, s * 1.24);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Free helpers                                                        */
/* ------------------------------------------------------------------ */

function strokePolyline(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function drawPriorityReticle(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  time: number,
  theme: StageTheme,
): void {
  const radius = enemy.radius + (enemy.isBoss ? 34 : 22);
  ctx.save();
  ctx.translate(enemy.x, enemy.y);
  ctx.rotate(time * 0.9);
  ctx.strokeStyle = rgba(theme.accentSoft, 0.95);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.shadowColor = theme.accent;
  ctx.shadowBlur = 10;
  for (let i = 0; i < 4; i++) {
    const start = i * (Math.PI / 2) + 0.24;
    ctx.beginPath();
    ctx.arc(0, 0, radius, start, start + Math.PI / 2 - 0.48);
    ctx.stroke();
  }
  ctx.restore();

  const bob = Math.sin(time * 5) * 4;
  ctx.save();
  ctx.translate(enemy.x, enemy.y - radius - 14 + bob);
  ctx.fillStyle = theme.accentSoft;
  ctx.shadowColor = theme.accent;
  ctx.shadowBlur = 9;
  polygonPath(ctx, [
    [-8, -11],
    [8, -11],
    [0, 4],
  ]);
  ctx.fill();
  ctx.restore();
}

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  spacing: number,
): void {
  const chars = Array.from(text);
  let total = 0;
  const widths = chars.map((ch) => {
    const w = ctx.measureText(ch).width;
    total += w;
    return w;
  });
  total += spacing * Math.max(0, chars.length - 1);
  let x = centerX - total / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + spacing;
  }
  ctx.textAlign = 'center';
}
