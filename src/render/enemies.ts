import type { Enemy, StageTheme } from '../game/types';
import {
  TAU,
  clamp,
  drawDiamond,
  drawGlow,
  easeOutBack,
  ellipse,
  polygonPath,
  rgba,
  roundRectPath,
} from './draw';

export interface EnemyDrawContext {
  time: number;
  theme: StageTheme;
  /** Draw bold shape cues on cast telegraphs, so color is not the only signal. */
  shapeCues?: boolean;
}

/**
 * Draws one enemy. Every archetype is a procedural silhouette built from
 * paths, gradients, and small animated details. A white hit-flash swaps the
 * palette for 60ms so hits read clearly even in a crowded wave.
 */
export function drawEnemy(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  info: EnemyDrawContext,
): void {
  if (enemy.dead) return;
  const r = enemy.radius;
  const flash = enemy.hitFlash > 0;

  ctx.save();
  ctx.translate(enemy.x, enemy.y);

  const birth = clamp(enemy.age / 0.32, 0, 1);
  if (birth < 1) {
    const pop = 0.6 + 0.4 * easeOutBack(birth);
    ctx.scale(pop, pop);
  }

  // Soft drop shadow grounds the figure in the scene.
  ellipse(
    ctx,
    0,
    r * 1.02,
    r * (enemy.isBoss ? 1.08 : 0.82),
    r * 0.27,
    'rgba(3, 5, 18, 0.4)',
  );

  if (enemy.slowTime > 0) drawFrostAura(ctx, r, enemy, info.time);
  if (enemy.burnTime > 0) drawBurnAura(ctx, r, enemy, info.time, flash);

  switch (enemy.type) {
    case 'imp':
      drawImp(ctx, r, enemy, flash);
      break;
    case 'golem':
      drawGolem(ctx, r, enemy, info, flash);
      break;
    case 'archer':
      drawArcher(ctx, r, enemy, flash);
      break;
    case 'knight':
      drawKnight(ctx, r, enemy, flash);
      break;
    case 'bomber':
      drawBomber(ctx, r, enemy, flash);
      break;
    case 'healer':
      drawHealer(ctx, r, enemy, flash);
      break;
    case 'stalker':
      drawStalker(ctx, r, enemy, flash);
      break;
    case 'brood':
      drawBrood(ctx, r, enemy, flash);
      break;
    case 'wraith':
      drawWraith(ctx, r, enemy, flash);
      break;
    case 'bulwark':
      drawBulwark(ctx, r, enemy, flash);
      break;
    case 'banneret':
      drawBanneret(ctx, r, enemy, info, flash);
      break;
    case 'matron':
      drawMatron(ctx, r, enemy, flash);
      break;
    case 'boss':
      drawBoss(ctx, enemy, info, flash);
      break;
  }

  if (enemy.ward > 0) drawWardBubble(ctx, r, enemy, info.time);
  if (enemy.casting) drawCastTelegraph(ctx, r, enemy, info.time, info.shapeCues === true);

  // Small enemies get a compact health bar once they are wounded.
  if (!enemy.isBoss && enemy.hp < enemy.maxHp) {
    const w = Math.max(38, r * 1.95);
    const h = 5.5;
    const bx = -w / 2;
    const by = -r * 1.24 - 9;
    roundRectPath(ctx, bx - 1.5, by - 1.5, w + 3, h + 3, 4);
    ctx.fillStyle = 'rgba(5, 7, 22, 0.78)';
    ctx.fill();
    roundRectPath(ctx, bx, by, w, h, 2.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();
    const frac = clamp(enemy.hp / enemy.maxHp, 0, 1);
    if (frac > 0) {
      roundRectPath(ctx, bx, by, Math.max(4, w * frac), h, 2.5);
      ctx.fillStyle = enemyBarColor(enemy.type);
      ctx.fill();
    }
  }

  ctx.restore();
}

function enemyBarColor(type: Enemy['type']): string {
  switch (type) {
    case 'imp':
      return '#ff6b86';
    case 'golem':
      return '#ffbf66';
    case 'archer':
      return '#b79bff';
    case 'knight':
      return '#9db4ff';
    case 'bomber':
      return '#ff9a52';
    case 'healer':
      return '#6fe8c0';
    case 'stalker':
      return '#c58cff';
    case 'brood':
      return '#d98cff';
    case 'wraith':
      return '#8fe9df';
    case 'bulwark':
      return '#8fb8ff';
    case 'banneret':
      return '#ff7d9c';
    case 'matron':
      return '#c98aff';
    default:
      return '#ffd166';
  }
}

/* ------------------------------------------------------------------ */
/* Status auras                                                        */
/* ------------------------------------------------------------------ */

function drawFrostAura(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  time: number,
): void {
  const pulse = 0.65 + 0.35 * Math.sin(time * 5 + enemy.seed);
  const strength = clamp(enemy.slowTime / 1.5, 0.35, 1);
  ctx.save();
  ctx.strokeStyle = rgba('#bfeaff', 0.55 * pulse * strength);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.92, r * 1.04, r * 0.34, 0, 0, TAU);
  ctx.stroke();

  // Tiny ice shards around the base.
  ctx.fillStyle = rgba('#e4fbff', 0.72 * strength);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * TAU + enemy.seed;
    const x = Math.cos(angle) * r * 0.98;
    const y = r * 0.92 + Math.sin(angle) * r * 0.3;
    const s = r * (0.12 + 0.05 * Math.sin(time * 4 + i));
    polygonPath(ctx, [
      [x, y - s],
      [x + s * 0.55, y],
      [x, y + s * 0.4],
      [x - s * 0.55, y],
    ]);
    ctx.fill();
  }
  ctx.restore();
}

function drawBurnAura(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  time: number,
  flash: boolean,
): void {
  if (flash) return;
  drawGlow(ctx, 0, r * 0.2, r * 1.5, '#ff8a3d', 0.24);
  for (let i = 0; i < 3; i++) {
    const fx = (i - 1) * r * 0.44 + Math.sin(time * 11 + enemy.seed + i * 2.1) * r * 0.08;
    const flicker = 0.7 + 0.3 * Math.sin(time * 16 + i * 1.7 + enemy.seed);
    const fh = r * (0.34 + 0.14 * Math.sin(time * 9 + i + enemy.seed));
    const fy = -r * 0.78 - i * r * 0.05;
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.beginPath();
    ctx.moveTo(fx - r * 0.11, fy + fh);
    ctx.quadraticCurveTo(fx - r * 0.2 * flicker, fy + fh * 0.3, fx, fy);
    ctx.quadraticCurveTo(fx + r * 0.2 * flicker, fy + fh * 0.3, fx + r * 0.11, fy + fh);
    ctx.closePath();
    ctx.fillStyle = i === 1 ? '#ffd36b' : '#ff9a43';
    ctx.fill();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Swarm Imp                                                           */
/* ------------------------------------------------------------------ */

function drawImp(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 9 + enemy.seed) * r * 0.08;
  const flap = Math.sin(enemy.age * 17 + enemy.seed) * 0.32;
  const c = flash
    ? {
        bodyLight: '#ffffff',
        body: '#ffffff',
        bodyDark: '#f1edff',
        wing: '#ffffff',
        horn: '#ffffff',
        eye: '#fff8e6',
        belly: '#ffffff',
        mouth: '#d8d2ee',
        outline: 'rgba(20, 10, 35, 0.62)',
      }
    : {
        bodyLight: '#ff838c',
        body: '#e0476b',
        bodyDark: '#8a2048',
        wing: '#7a1c48',
        horn: '#f2d7b6',
        eye: '#ffe38a',
        belly: '#ffb2aa',
        mouth: '#360d24',
        outline: '#2a0a20',
      };

  ctx.save();
  ctx.translate(0, bob);

  // Tail.
  ctx.strokeStyle = c.bodyDark;
  ctx.lineWidth = r * 0.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.42, r * 0.34);
  ctx.quadraticCurveTo(
    r * 1.14,
    r * (0.46 + Math.sin(enemy.age * 7 + enemy.seed) * 0.14),
    r * 0.96,
    -r * 0.12,
  );
  ctx.stroke();
  drawDiamond(ctx, r * 0.95, -r * 0.2, r * 0.17, r * 0.21, c.body, c.outline, 1.4);

  // Bat wings.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(r * 0.34, -r * 0.12);
    ctx.quadraticCurveTo(r * 0.88, -r * (1.0 + flap * 0.5), r * 1.4, -r * (0.28 + flap * 0.35));
    ctx.quadraticCurveTo(r * 1.04, -r * 0.24, r * 0.64, r * 0.2);
    ctx.closePath();
    ctx.fillStyle = c.wing;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (!flash) {
      ctx.beginPath();
      ctx.moveTo(r * 0.48, -r * 0.08);
      ctx.quadraticCurveTo(r * 0.84, -r * 0.44, r * 1.16, -r * 0.32);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Body.
  const bodyGradient = ctx.createLinearGradient(0, -r * 0.8, 0, r * 0.85);
  bodyGradient.addColorStop(0, c.bodyLight);
  bodyGradient.addColorStop(0.55, c.body);
  bodyGradient.addColorStop(1, c.bodyDark);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.05, r * 0.68, r * 0.8, 0, 0, TAU);
  ctx.fillStyle = bodyGradient;
  ctx.fill();
  ctx.lineWidth = r * 0.12;
  ctx.strokeStyle = c.outline;
  ctx.stroke();

  // Belly.
  ctx.beginPath();
  ctx.ellipse(0, r * 0.27, r * 0.37, r * 0.36, 0, 0, TAU);
  ctx.fillStyle = rgba(c.belly, 0.5);
  ctx.fill();

  // Horns.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(r * 0.22, -r * 0.58);
    ctx.quadraticCurveTo(r * 0.54, -r * 0.86, r * 0.66, -r * 1.2);
    ctx.quadraticCurveTo(r * 0.34, -r * 0.94, r * 0.08, -r * 0.7);
    ctx.closePath();
    ctx.fillStyle = c.horn;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // Eyes.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.25, -r * 0.14);
    ctx.rotate(side * 0.32);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = r * 0.55;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.17, r * 0.12, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.045, r * 0.11, 0, 0, TAU);
    ctx.fillStyle = c.outline;
    ctx.fill();
    ctx.restore();
  }

  // Grin and fangs.
  ctx.beginPath();
  ctx.arc(0, r * 0.24, r * 0.2, 0.15, Math.PI - 0.15);
  ctx.strokeStyle = c.mouth;
  ctx.lineWidth = r * 0.08;
  ctx.lineCap = 'round';
  ctx.stroke();
  if (!flash) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.12, r * 0.28);
      ctx.lineTo(side * r * 0.07, r * 0.44);
      ctx.lineTo(side * r * 0.02, r * 0.29);
      ctx.closePath();
      ctx.fillStyle = '#fff3dc';
      ctx.fill();
    }
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Stone Golem                                                         */
/* ------------------------------------------------------------------ */

function drawGolem(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  info: EnemyDrawContext,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 3.2 + enemy.seed) * r * 0.035;
  const step = Math.sin(enemy.age * 3.6 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0ecff',
        core: '#fff4d6',
        eye: '#ffffff',
        outline: 'rgba(20, 16, 40, 0.62)',
        rune: '#ffffff',
      }
    : {
        light: '#c2bbd2',
        mid: '#8580a0',
        dark: '#4d4a6c',
        core: '#ffb65c',
        eye: '#ffe6a8',
        outline: '#1b1934',
        rune: info.theme.accent,
      };

  ctx.save();
  ctx.translate(0, bob);

  // Legs.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.32 + step * side * r * 0.03, 0);
    const legGradient = ctx.createLinearGradient(0, r * 0.5, 0, r * 1.05);
    legGradient.addColorStop(0, c.mid);
    legGradient.addColorStop(1, c.dark);
    roundRectPath(ctx, -r * 0.25, r * 0.52, r * 0.5, r * 0.5, r * 0.13);
    ctx.fillStyle = legGradient;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = rgba(c.light, 0.4);
    ctx.fillRect(-r * 0.19, r * 0.58, r * 0.38, r * 0.08);
    ctx.restore();
  }

  // Arms and fists.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.82, -r * 0.22);
    ctx.rotate(side * (0.12 + step * 0.07));
    const armGradient = ctx.createLinearGradient(0, 0, 0, r * 0.95);
    armGradient.addColorStop(0, c.mid);
    armGradient.addColorStop(1, c.dark);
    roundRectPath(ctx, -r * 0.24, 0, r * 0.48, r * 0.64, r * 0.2);
    ctx.fillStyle = armGradient;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    // Fist.
    const fistGradient = ctx.createLinearGradient(0, r * 0.35, 0, r * 1.0);
    fistGradient.addColorStop(0, c.light);
    fistGradient.addColorStop(0.45, c.mid);
    fistGradient.addColorStop(1, c.dark);
    ctx.beginPath();
    ctx.ellipse(0, r * 0.68, r * 0.34, r * 0.3, 0, 0, TAU);
    ctx.fillStyle = fistGradient;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    if (!flash) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.16, r * 0.64);
      ctx.lineTo(-r * 0.14, r * 0.82);
      ctx.moveTo(r * 0.04, r * 0.68);
      ctx.lineTo(r * 0.06, r * 0.86);
      ctx.strokeStyle = rgba(c.outline, 0.55);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Torso.
  const torsoGradient = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.75);
  torsoGradient.addColorStop(0, c.light);
  torsoGradient.addColorStop(0.45, c.mid);
  torsoGradient.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.62, -r * 0.35);
  ctx.lineTo(-r * 0.8, -r * 0.05);
  ctx.lineTo(-r * 0.55, r * 0.72);
  ctx.lineTo(r * 0.55, r * 0.72);
  ctx.lineTo(r * 0.8, -r * 0.05);
  ctx.lineTo(r * 0.62, -r * 0.35);
  ctx.lineTo(r * 0.34, -r * 0.58);
  ctx.lineTo(-r * 0.34, -r * 0.58);
  ctx.closePath();
  ctx.fillStyle = torsoGradient;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Cut-stone facets.
  if (!flash) {
    polygonPath(ctx, [
      [-r * 0.56, -r * 0.22],
      [-r * 0.3, -r * 0.44],
      [-r * 0.16, r * 0.08],
      [-r * 0.42, r * 0.38],
    ]);
    ctx.fillStyle = rgba(c.light, 0.24);
    ctx.fill();
    polygonPath(ctx, [
      [r * 0.4, -r * 0.3],
      [r * 0.62, -r * 0.02],
      [r * 0.44, r * 0.5],
      [r * 0.22, r * 0.1],
    ]);
    ctx.fillStyle = rgba(c.dark, 0.35);
    ctx.fill();
  }

  // Boulder shoulders.
  for (const side of [-1, 1]) {
    const cx = side * r * 0.78;
    const cy = -r * 0.32;
    const shoulderGradient = ctx.createLinearGradient(cx - r * 0.3, cy - r * 0.35, cx + r * 0.2, cy + r * 0.35);
    shoulderGradient.addColorStop(0, c.light);
    shoulderGradient.addColorStop(0.55, c.mid);
    shoulderGradient.addColorStop(1, c.dark);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.4, r * 0.36, side * 0.1, 0, TAU);
    ctx.fillStyle = shoulderGradient;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    if (!flash) {
      ctx.beginPath();
      ctx.ellipse(cx - side * r * 0.08, cy - r * 0.1, r * 0.22, r * 0.11, side * 0.3, Math.PI * 1.05, Math.PI * 1.95);
      ctx.strokeStyle = rgba('#ffffff', 0.24);
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }

  // Arcane rune set into the left shoulder.
  if (!flash) {
    ctx.save();
    ctx.shadowColor = c.rune;
    ctx.shadowBlur = 10;
    drawDiamond(ctx, -r * 0.78, -r * 0.34, r * 0.11, r * 0.15, rgba(c.rune, 0.85), rgba('#ffffff', 0.6), 1.2);
    ctx.restore();
  }

  // Head.
  const headGradient = ctx.createLinearGradient(0, -r * 0.95, 0, -r * 0.48);
  headGradient.addColorStop(0, c.light);
  headGradient.addColorStop(1, c.mid);
  roundRectPath(ctx, -r * 0.3, -r * 0.94, r * 0.6, r * 0.42, r * 0.12);
  ctx.fillStyle = headGradient;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.fillStyle = rgba(c.dark, 0.65);
  ctx.fillRect(-r * 0.27, -r * 0.84, r * 0.54, r * 0.08);
  for (const side of [-1, 1]) {
    ctx.save();
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    roundRectPath(ctx, side * r * 0.15 - r * 0.1, -r * 0.72, r * 0.2, r * 0.09, r * 0.04);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
  }

  // Molten cracks.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (!flash) {
    ctx.shadowColor = c.core;
    ctx.shadowBlur = 10;
  }
  ctx.strokeStyle = c.core;
  ctx.lineWidth = r * 0.085;
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, -r * 0.15);
  ctx.lineTo(-r * 0.1, 0);
  ctx.lineTo(-r * 0.18, r * 0.18);
  ctx.lineTo(r * 0.02, r * 0.3);
  ctx.lineTo(-r * 0.04, r * 0.52);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(r * 0.34, -r * 0.25);
  ctx.lineTo(r * 0.16, -r * 0.05);
  ctx.lineTo(r * 0.3, r * 0.12);
  ctx.lineTo(r * 0.2, r * 0.34);
  ctx.stroke();
  if (!flash) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba('#fff3d0', 0.8);
    ctx.lineWidth = r * 0.026;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, -r * 0.15);
    ctx.lineTo(-r * 0.1, 0);
    ctx.lineTo(-r * 0.18, r * 0.18);
    ctx.lineTo(r * 0.02, r * 0.3);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Shadow Archer                                                       */
/* ------------------------------------------------------------------ */

function drawArcher(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 4.5 + enemy.seed) * r * 0.06;
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0ecff',
        trim: '#ffffff',
        eye: '#ffffff',
        bow: '#ffffff',
        bowGlow: '#ffffff',
        string: 'rgba(255, 255, 255, 0.9)',
        outline: 'rgba(20, 15, 45, 0.62)',
        hollow: '#e9e4f7',
      }
    : {
        light: '#7a61c7',
        mid: '#4c368c',
        dark: '#271d55',
        trim: '#c3b0ff',
        eye: '#8ef7ff',
        bow: '#d9ccff',
        bowGlow: '#8a71ff',
        string: 'rgba(230, 220, 255, 0.7)',
        outline: '#140f30',
        hollow: '#0f0b28',
      };

  ctx.save();
  ctx.translate(0, bob);

  // Quiver peeking over the left shoulder.
  ctx.save();
  ctx.translate(-r * 0.44, r * 0.02);
  ctx.rotate(0.42);
  roundRectPath(ctx, -r * 0.15, -r * 0.55, r * 0.3, r * 1.05, r * 0.08);
  ctx.fillStyle = c.dark;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(i * r * 0.08, -r * 0.52);
    ctx.lineTo(i * r * 0.1, -r * 0.84);
    ctx.strokeStyle = c.bow;
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
    polygonPath(ctx, [
      [i * r * 0.1 - r * 0.07, -r * 0.82],
      [i * r * 0.1 + r * 0.07, -r * 0.82],
      [i * r * 0.1, -r * 0.98],
    ]);
    ctx.fillStyle = c.trim;
    ctx.fill();
  }
  ctx.restore();

  // Tattered cloak body.
  const cloak = ctx.createLinearGradient(0, -r, 0, r);
  cloak.addColorStop(0, c.light);
  cloak.addColorStop(0.5, c.mid);
  cloak.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.0);
  ctx.bezierCurveTo(r * 0.46, -r * 0.9, r * 0.58, -r * 0.42, r * 0.5, -r * 0.06);
  ctx.lineTo(r * 0.8, r * 0.82);
  ctx.lineTo(r * 0.55, r * 0.68);
  ctx.lineTo(r * 0.42, r * 0.94);
  ctx.lineTo(r * 0.2, r * 0.7);
  ctx.lineTo(0, r * 0.9);
  ctx.lineTo(-r * 0.2, r * 0.7);
  ctx.lineTo(-r * 0.42, r * 0.94);
  ctx.lineTo(-r * 0.55, r * 0.68);
  ctx.lineTo(-r * 0.8, r * 0.82);
  ctx.lineTo(-r * 0.5, -r * 0.06);
  ctx.bezierCurveTo(-r * 0.58, -r * 0.42, -r * 0.46, -r * 0.9, 0, -r * 1.0);
  ctx.closePath();
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (!flash) {
    // Cloth folds.
    ctx.strokeStyle = rgba(c.dark, 0.6);
    ctx.lineWidth = r * 0.075;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, -r * 0.1);
    ctx.quadraticCurveTo(-r * 0.3, r * 0.3, -r * 0.42, r * 0.7);
    ctx.moveTo(r * 0.18, -r * 0.08);
    ctx.quadraticCurveTo(r * 0.34, r * 0.34, r * 0.44, r * 0.72);
    ctx.stroke();

    // Trim embroidery.
    ctx.strokeStyle = rgba(c.trim, 0.55);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.62, r * 0.62);
    ctx.lineTo(-r * 0.42, r * 0.8);
    ctx.lineTo(-r * 0.24, r * 0.56);
    ctx.lineTo(0, r * 0.75);
    ctx.lineTo(r * 0.24, r * 0.56);
    ctx.lineTo(r * 0.42, r * 0.8);
    ctx.lineTo(r * 0.62, r * 0.62);
    ctx.stroke();

    // Sash.
    ctx.beginPath();
    ctx.moveTo(-r * 0.42, -r * 0.16);
    ctx.lineTo(r * 0.44, r * 0.16);
    ctx.lineTo(r * 0.38, r * 0.32);
    ctx.lineTo(-r * 0.48, 0);
    ctx.closePath();
    ctx.fillStyle = rgba(c.trim, 0.24);
    ctx.fill();
  }

  // Hood opening and eyes.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.38, r * 0.35, r * 0.38, 0, 0, TAU);
  ctx.fillStyle = c.hollow;
  ctx.fill();
  ctx.strokeStyle = rgba(c.trim, 0.65);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.14, -r * 0.38);
    ctx.rotate(side * 0.25);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 10;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.09, r * 0.055, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
  }

  // Sleeves reaching for the bow.
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = r * 0.17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, -r * 0.04);
  ctx.lineTo(-r * 0.15, r * 0.42);
  ctx.moveTo(r * 0.4, -r * 0.04);
  ctx.lineTo(r * 0.15, r * 0.42);
  ctx.stroke();
  ellipse(ctx, -r * 0.15, r * 0.43, r * 0.09, r * 0.09, c.mid, c.outline, 1.6);
  ellipse(ctx, r * 0.15, r * 0.43, r * 0.09, r * 0.09, c.mid, c.outline, 1.6);

  // Spectral bow, string, and nocked arrow.
  ctx.save();
  ctx.translate(0, r * 0.26);
  if (!flash) {
    ctx.shadowColor = c.bowGlow;
    ctx.shadowBlur = 12;
  }
  ctx.strokeStyle = c.bow;
  ctx.lineWidth = r * 0.14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.58, 0);
  ctx.quadraticCurveTo(0, r * 0.86, r * 0.58, 0);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = c.string;
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(-r * 0.58, 0);
  ctx.lineTo(0, r * 0.32);
  ctx.lineTo(r * 0.58, 0);
  ctx.stroke();

  ctx.strokeStyle = c.bow;
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.moveTo(0, r * 0.3);
  ctx.lineTo(0, r * 0.98);
  ctx.stroke();
  polygonPath(ctx, [
    [-r * 0.12, r * 0.88],
    [r * 0.12, r * 0.88],
    [0, r * 1.16],
  ]);
  ctx.fillStyle = c.eye;
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Stage Boss (mini-boss and final boss share this archetype)          */
/* ------------------------------------------------------------------ */

function drawBoss(
  ctx: CanvasRenderingContext2D,
  enemy: Enemy,
  info: EnemyDrawContext,
  flash: boolean,
): void {
  const s = enemy.radius / 62;
  const mini = enemy.bossTier === 'mini';
  const accent = info.theme.accent;

  const c = flash
    ? {
        armorLight: '#ffffff',
        armor: '#ffffff',
        armorDark: '#f0ecff',
        trim: '#ffffff',
        cape: '#ffffff',
        capeLight: '#ffffff',
        capeDark: '#ece7fb',
        glow: '#ffffff',
        glowCore: '#ffffff',
        weapon: '#ffffff',
        weaponDark: '#ece7fb',
        horn: '#ffffff',
        eye: '#ffffff',
        outline: 'rgba(10, 8, 25, 0.6)',
      }
    : mini
      ? {
          armorLight: '#8986e6',
          armor: '#4c488f',
          armorDark: '#242150',
          trim: '#cbc4ff',
          cape: '#2c2466',
          capeLight: '#3a3084',
          capeDark: '#141034',
          glow: accent,
          glowCore: '#e9fffb',
          weapon: '#c3bff2',
          weaponDark: '#6863ad',
          horn: '#e1d9f7',
          eye: '#f2fdff',
          outline: '#0b0920',
        }
      : {
          armorLight: '#973955',
          armor: '#581b35',
          armorDark: '#2b0d21',
          trim: '#f0c97a',
          cape: '#39122c',
          capeLight: '#521a39',
          capeDark: '#18081b',
          glow: accent,
          glowCore: '#fff7e6',
          weapon: '#d7c4e0',
          weaponDark: '#6e527c',
          horn: '#e8ce96',
          eye: '#ffe6a8',
          outline: '#0c0616',
        };

  // Floor aura and drifting embers stay still while the body breathes.
  if (!flash) {
    drawGlow(ctx, 0, 86, 170, c.glow, 0.2);
    ellipse(ctx, 0, 96, 94, 22, rgba(c.glow, 0.14));
    for (let i = 0; i < 6; i++) {
      const phase = (enemy.age * 0.42 + i / 6 + enemy.seed * 0.07) % 1;
      const ex = Math.sin(i * 2.4 + enemy.seed) * 78 + Math.sin(enemy.age * 2 + i) * 9;
      const ey = 94 - phase * 150;
      const alpha = 0.6 * (1 - phase);
      ellipse(ctx, ex, ey, 2.8 * (1 - phase * 0.5), 3.6 * (1 - phase * 0.5), rgba(c.glow, alpha));
    }
  }

  const bob = Math.sin(enemy.age * 2.1 + enemy.seed) * 4;
  const breathe = 1 + Math.sin(enemy.age * 3 + enemy.seed) * 0.012;

  ctx.save();
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.translate(0, bob);
  ctx.scale(breathe, breathe);

  const outline = c.outline;

  /* Back spikes ---------------------------------------------------- */
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const spikes: Array<[[number, number], [number, number], [number, number]]> = [
      [
        [50, -54],
        [108, -96],
        [76, -38],
      ],
      [
        [62, -32],
        [122, -46],
        [82, -10],
      ],
      [
        [46, -70],
        [86, -122],
        [64, -64],
      ],
    ];
    for (const pts of spikes) {
      polygonPath(ctx, pts);
      ctx.fillStyle = c.armorDark;
      ctx.fill();
      ctx.strokeStyle = outline;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* Cape ----------------------------------------------------------- */
  const capeGradient = ctx.createLinearGradient(0, -46, 0, 112);
  capeGradient.addColorStop(0, c.capeLight);
  capeGradient.addColorStop(0.45, c.cape);
  capeGradient.addColorStop(1, c.capeDark);
  ctx.beginPath();
  ctx.moveTo(-52, -42);
  ctx.quadraticCurveTo(-86, -10, -90, 44);
  ctx.lineTo(-82, 86);
  ctx.lineTo(-64, 74);
  ctx.lineTo(-54, 104);
  ctx.lineTo(-34, 84);
  ctx.lineTo(-20, 112);
  ctx.lineTo(0, 88);
  ctx.lineTo(20, 112);
  ctx.lineTo(34, 84);
  ctx.lineTo(54, 104);
  ctx.lineTo(64, 74);
  ctx.lineTo(82, 86);
  ctx.lineTo(90, 44);
  ctx.quadraticCurveTo(86, -10, 52, -42);
  ctx.closePath();
  ctx.fillStyle = capeGradient;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.stroke();
  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.28);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-72, 62);
    ctx.quadraticCurveTo(0, 86, 72, 62);
    ctx.stroke();
  }

  /* Legs and sabatons ---------------------------------------------- */
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 26, 0);
    const legGradient = ctx.createLinearGradient(-20, 42, 20, 104);
    legGradient.addColorStop(0, c.armorLight);
    legGradient.addColorStop(0.45, c.armor);
    legGradient.addColorStop(1, c.armorDark);
    roundRectPath(ctx, -20, 42, 40, 58, 10);
    ctx.fillStyle = legGradient;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();
    // Knee guard.
    polygonPath(ctx, [
      [-24, 46],
      [24, 46],
      [15, 26],
      [-15, 26],
    ]);
    ctx.fillStyle = c.armorLight;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = rgba(c.trim, 0.75);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-13, 58);
    ctx.lineTo(13, 58);
    ctx.moveTo(-12, 74);
    ctx.lineTo(12, 74);
    ctx.stroke();
    // Sabaton.
    polygonPath(ctx, [
      [-22, 92],
      [-12, 108],
      [15, 108],
      [22, 92],
    ]);
    ctx.fillStyle = c.armorDark;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();
  }

  /* Tassets (armored skirt) ---------------------------------------- */
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const plateGradient = ctx.createLinearGradient(30, 24, 72, 76);
    plateGradient.addColorStop(0, c.armor);
    plateGradient.addColorStop(1, c.armorDark);
    polygonPath(ctx, [
      [30, 28],
      [50, 24],
      [70, 62],
      [50, 76],
      [32, 58],
    ]);
    ctx.fillStyle = plateGradient;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = rgba(c.trim, 0.7);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(38, 38);
    ctx.lineTo(52, 66);
    ctx.stroke();
    ctx.restore();
  }
  const tassetGradient = ctx.createLinearGradient(0, 28, 0, 88);
  tassetGradient.addColorStop(0, c.armor);
  tassetGradient.addColorStop(1, c.armorDark);
  polygonPath(ctx, [
    [-22, 30],
    [22, 30],
    [28, 72],
    [0, 88],
    [-28, 72],
  ]);
  ctx.fillStyle = tassetGradient;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.stroke();
  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.8);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-20, 68);
    ctx.lineTo(0, 80);
    ctx.lineTo(20, 68);
    ctx.stroke();
    drawDiamond(ctx, 0, 56, 6, 8, c.trim);
  }

  /* Torso ---------------------------------------------------------- */
  const torsoGradient = ctx.createLinearGradient(0, -58, 0, 54);
  torsoGradient.addColorStop(0, c.armorLight);
  torsoGradient.addColorStop(0.42, c.armor);
  torsoGradient.addColorStop(1, c.armorDark);
  ctx.beginPath();
  ctx.moveTo(-56, -44);
  ctx.quadraticCurveTo(-22, -58, 0, -52);
  ctx.quadraticCurveTo(22, -58, 56, -44);
  ctx.quadraticCurveTo(72, -12, 64, 16);
  ctx.quadraticCurveTo(52, 40, 38, 52);
  ctx.lineTo(-38, 52);
  ctx.quadraticCurveTo(-52, 40, -64, 16);
  ctx.quadraticCurveTo(-72, -12, -56, -44);
  ctx.closePath();
  ctx.fillStyle = torsoGradient;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4.2;
  ctx.stroke();

  // Inner breastplate.
  ctx.beginPath();
  ctx.moveTo(-34, -34);
  ctx.lineTo(0, -42);
  ctx.lineTo(34, -34);
  ctx.lineTo(40, 10);
  ctx.lineTo(26, 40);
  ctx.lineTo(-26, 40);
  ctx.lineTo(-40, 10);
  ctx.closePath();
  ctx.fillStyle = rgba(c.armorDark, 0.4);
  ctx.fill();
  ctx.strokeStyle = rgba(c.trim, 0.4);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  for (const y of [26, 37]) {
    ctx.beginPath();
    ctx.moveTo(-30, y);
    ctx.lineTo(30, y);
    ctx.strokeStyle = rgba(outline, 0.55);
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  if (!flash) {
    for (const side of [-1, 1]) {
      ellipse(ctx, side * 30, 6, 3, 3, c.trim);
    }
  }

  // Pulsing chest core.
  const pulse = 1 + Math.sin(enemy.age * 4.2 + enemy.seed) * 0.08;
  if (!flash) drawGlow(ctx, 0, -2, 60 * pulse, c.glow, 0.42);
  drawDiamond(ctx, 0, -2, 26 * pulse, 30 * pulse, c.armorDark, c.trim, 3.5);
  const coreGradient = ctx.createRadialGradient(-4, -10, 2, 0, -2, 22 * pulse);
  coreGradient.addColorStop(0, c.glowCore);
  coreGradient.addColorStop(0.55, c.glow);
  coreGradient.addColorStop(1, flash ? '#ffffff' : c.armorDark);
  drawDiamond(ctx, 0, -2, 15 * pulse, 20 * pulse, coreGradient, rgba(c.glowCore, 0.7), 1.8);
  if (!flash) {
    ctx.beginPath();
    ctx.ellipse(0, -2, 3.2, 10, 0, 0, TAU);
    ctx.fillStyle = rgba(outline, 0.68);
    ctx.fill();
  }

  /* Greatsword (held in the right hand, angled upward) -------------- */
  ctx.save();
  ctx.translate(82, 36);
  ctx.rotate(0.24);
  const bladeGradient = ctx.createLinearGradient(-12, 0, 14, 0);
  bladeGradient.addColorStop(0, c.weapon);
  bladeGradient.addColorStop(0.55, c.weapon);
  bladeGradient.addColorStop(1, c.weaponDark);
  polygonPath(ctx, [
    [0, -148],
    [13, -118],
    [10, -18],
    [-10, -18],
    [-13, -118],
  ]);
  ctx.fillStyle = bladeGradient;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3.6;
  ctx.stroke();
  if (!flash) {
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = c.glow;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(0, -116);
    ctx.lineTo(0, -28);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }
  roundRectPath(ctx, -29, -25, 58, 13, 5);
  ctx.fillStyle = c.trim;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3;
  ctx.stroke();
  roundRectPath(ctx, -6, -13, 12, 28, 4);
  ctx.fillStyle = c.armorDark;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3;
  ctx.stroke();
  ellipse(ctx, 0, 19, 7, 7, c.trim, outline, 3);
  ctx.restore();

  /* Arms and gauntlets --------------------------------------------- */
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const armGradient = ctx.createLinearGradient(56, -10, 92, 58);
    armGradient.addColorStop(0, c.armor);
    armGradient.addColorStop(1, c.armorDark);
    ctx.beginPath();
    ctx.moveTo(66, -12);
    ctx.quadraticCurveTo(88, 10, 84, 34);
    ctx.lineTo(64, 38);
    ctx.quadraticCurveTo(70, 10, 54, -6);
    ctx.closePath();
    ctx.fillStyle = armGradient;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();

    const gauntletGradient = ctx.createLinearGradient(60, 30, 102, 66);
    gauntletGradient.addColorStop(0, c.armorLight);
    gauntletGradient.addColorStop(0.5, c.armor);
    gauntletGradient.addColorStop(1, c.armorDark);
    roundRectPath(ctx, 60, 30, 42, 36, 12);
    ctx.fillStyle = gauntletGradient;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();

    roundRectPath(ctx, 64, 48, 34, 15, 6);
    ctx.fillStyle = c.armorDark;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = rgba(c.trim, 0.75);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(70, 56);
    ctx.lineTo(92, 56);
    ctx.stroke();
    ellipse(ctx, 80, 68, 20, 15, c.armorDark, outline, 3.4);
    ctx.restore();
  }

  /* Pauldrons ------------------------------------------------------ */
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    // Horn spikes rise behind the plates.
    polygonPath(ctx, [
      [68, -52],
      [84, -98],
      [94, -48],
    ]);
    ctx.fillStyle = c.horn;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.6;
    ctx.stroke();
    polygonPath(ctx, [
      [88, -44],
      [118, -74],
      [106, -30],
    ]);
    ctx.fillStyle = c.horn;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.6;
    ctx.stroke();

    const pauldronGradient = ctx.createLinearGradient(44, -64, 112, 8);
    pauldronGradient.addColorStop(0, c.armorLight);
    pauldronGradient.addColorStop(0.55, c.armor);
    pauldronGradient.addColorStop(1, c.armorDark);
    ctx.beginPath();
    ctx.moveTo(44, -52);
    ctx.quadraticCurveTo(76, -70, 106, -44);
    ctx.quadraticCurveTo(118, -18, 94, -1);
    ctx.quadraticCurveTo(64, -4, 46, -24);
    ctx.closePath();
    ctx.fillStyle = pauldronGradient;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4.2;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(54, -14);
    ctx.quadraticCurveTo(84, -4, 104, -22);
    ctx.lineTo(106, -10);
    ctx.quadraticCurveTo(82, 12, 58, 4);
    ctx.closePath();
    ctx.fillStyle = c.armorDark;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 3.6;
    ctx.stroke();

    if (!flash) {
      ctx.beginPath();
      ctx.moveTo(50, -32);
      ctx.quadraticCurveTo(76, -16, 102, -30);
      ctx.strokeStyle = rgba(c.trim, 0.82);
      ctx.lineWidth = 3;
      ctx.stroke();
      ellipse(ctx, 76, -36, 4, 4, c.trim);
    }
    ctx.restore();
  }

  /* Collar and head ------------------------------------------------ */
  polygonPath(ctx, [
    [-46, -42],
    [-58, -84],
    [-28, -56],
    [-10, -46],
    [10, -46],
    [28, -56],
    [58, -84],
    [46, -42],
  ]);
  ctx.fillStyle = c.cape;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.save();
  ctx.translate(0, -66);

  // Neck guard.
  roundRectPath(ctx, -18, 8, 36, 18, 6);
  ctx.fillStyle = c.armorDark;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // Horns sweep out behind the helm.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.beginPath();
    ctx.moveTo(16, -20);
    ctx.bezierCurveTo(42, -26, 54, -48, 52, -74);
    ctx.bezierCurveTo(44, -50, 28, -38, 10, -32);
    ctx.closePath();
    ctx.fillStyle = c.horn;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4;
    ctx.stroke();
    if (!flash) {
      ctx.beginPath();
      ctx.moveTo(20, -26);
      ctx.quadraticCurveTo(40, -34, 48, -58);
      ctx.strokeStyle = rgba(outline, 0.35);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Center crest.
  polygonPath(ctx, [
    [-6, -30],
    [0, -54],
    [6, -30],
  ]);
  ctx.fillStyle = c.trim;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Helm dome.
  const helmGradient = ctx.createLinearGradient(0, -32, 0, 18);
  helmGradient.addColorStop(0, c.armorLight);
  helmGradient.addColorStop(0.55, c.armor);
  helmGradient.addColorStop(1, c.armorDark);
  ctx.beginPath();
  ctx.moveTo(-24, 16);
  ctx.lineTo(-26, -4);
  ctx.quadraticCurveTo(-24, -28, 0, -32);
  ctx.quadraticCurveTo(24, -28, 26, -4);
  ctx.lineTo(24, 16);
  ctx.closePath();
  ctx.fillStyle = helmGradient;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 4;
  ctx.stroke();

  // Visor plate.
  roundRectPath(ctx, -17, -6, 34, 20, 7);
  ctx.fillStyle = c.armorDark;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Eyes.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 8.5, 2);
    ctx.rotate(side * 0.22);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 10;
    }
    roundRectPath(ctx, -5.5, -2.2, 11, 4.4, 2);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
  }

  if (!flash) {
    // Brow trim and forehead jewel.
    ctx.beginPath();
    ctx.moveTo(-25, -7);
    ctx.quadraticCurveTo(0, -19, 25, -7);
    ctx.strokeStyle = rgba(c.trim, 0.85);
    ctx.lineWidth = 3.2;
    ctx.stroke();
    drawDiamond(ctx, 0, -19, 4.2, 6, c.trim);
  }

  ctx.restore(); // head

  ctx.restore(); // body bob + scale
}

/* ------------------------------------------------------------------ */
/* Moonward Knight (stage 2: silver shield vs bolts and frost)         */
/* ------------------------------------------------------------------ */

function drawKnight(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const step = Math.sin(enemy.age * 5.2 + enemy.seed);
  const c = flash
    ? {
        armorLight: '#ffffff',
        armor: '#ffffff',
        armorDark: '#f0ecff',
        cape: '#ffffff',
        capeLight: '#ffffff',
        capeDark: '#ece7fb',
        shield: '#ffffff',
        shieldDark: '#f0ecff',
        trim: '#ffffff',
        visor: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        outline: 'rgba(16, 20, 46, 0.62)',
      }
    : {
        armorLight: '#e4ebff',
        armor: '#a9b8e6',
        armorDark: '#55639a',
        cape: '#2f3d7a',
        capeLight: '#41549c',
        capeDark: '#1a2248',
        shield: '#cfdcff',
        shieldDark: '#7c90cc',
        trim: '#f3e3b8',
        visor: '#101735',
        eye: '#c8f3ff',
        glow: '#8fb8ff',
        outline: '#111938',
      };

  ctx.save();
  ctx.translate(0, step * r * 0.03);

  // Cape.
  const capeGrad = ctx.createLinearGradient(0, -r * 0.6, 0, r);
  capeGrad.addColorStop(0, c.capeLight);
  capeGrad.addColorStop(0.5, c.cape);
  capeGrad.addColorStop(1, c.capeDark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.46, -r * 0.5);
  ctx.quadraticCurveTo(-r * 0.86, r * 0.1, -r * 0.78, r * 0.86);
  ctx.lineTo(-r * 0.44, r * 0.72);
  ctx.lineTo(-r * 0.2, r * 0.92);
  ctx.lineTo(0, r * 0.74);
  ctx.lineTo(r * 0.2, r * 0.92);
  ctx.lineTo(r * 0.44, r * 0.72);
  ctx.lineTo(r * 0.78, r * 0.86);
  ctx.quadraticCurveTo(r * 0.86, r * 0.1, r * 0.46, -r * 0.5);
  ctx.closePath();
  ctx.fillStyle = capeGrad;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Armoured legs.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.27, 0);
    const leg = ctx.createLinearGradient(0, r * 0.45, 0, r * 1.02);
    leg.addColorStop(0, c.armor);
    leg.addColorStop(1, c.armorDark);
    roundRectPath(ctx, -r * 0.2, r * 0.45, r * 0.4, r * 0.6, r * 0.1);
    ctx.fillStyle = leg;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    if (!flash) {
      ctx.fillStyle = rgba(c.armorLight, 0.45);
      ctx.fillRect(-r * 0.14, r * 0.52, r * 0.28, r * 0.08);
    }
    ctx.restore();
  }

  // Longsword held upright on the right.
  ctx.save();
  ctx.translate(r * 0.72, -r * 0.22);
  ctx.rotate(0.2);
  const blade = ctx.createLinearGradient(-r * 0.1, 0, r * 0.12, 0);
  blade.addColorStop(0, flash ? '#ffffff' : '#f6f9ff');
  blade.addColorStop(0.5, c.armorLight);
  blade.addColorStop(1, c.armorDark);
  polygonPath(ctx, [
    [0, -r * 1.05],
    [r * 0.1, -r * 0.84],
    [r * 0.08, r * 0.2],
    [-r * 0.08, r * 0.2],
    [-r * 0.1, -r * 0.84],
  ]);
  ctx.fillStyle = blade;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2;
  ctx.stroke();
  roundRectPath(ctx, -r * 0.22, r * 0.16, r * 0.44, r * 0.1, r * 0.04);
  ctx.fillStyle = c.trim;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  roundRectPath(ctx, -r * 0.06, r * 0.24, r * 0.12, r * 0.26, r * 0.04);
  ctx.fillStyle = c.armorDark;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.stroke();
  ctx.restore();

  // Torso.
  const torso = ctx.createLinearGradient(0, -r * 0.6, 0, r * 0.7);
  torso.addColorStop(0, c.armorLight);
  torso.addColorStop(0.5, c.armor);
  torso.addColorStop(1, c.armorDark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.42);
  ctx.lineTo(0, -r * 0.56);
  ctx.lineTo(r * 0.5, -r * 0.42);
  ctx.lineTo(r * 0.56, r * 0.06);
  ctx.lineTo(r * 0.38, r * 0.62);
  ctx.lineTo(-r * 0.38, r * 0.62);
  ctx.lineTo(-r * 0.56, r * 0.06);
  ctx.closePath();
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.7);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, r * 0.06);
    ctx.lineTo(r * 0.36, r * 0.06);
    ctx.stroke();
  }

  // Silver shield in front.
  ctx.save();
  ctx.translate(-r * 0.12, r * 0.14);
  const sh = ctx.createLinearGradient(-r * 0.4, -r * 0.4, r * 0.36, r * 0.6);
  sh.addColorStop(0, c.shield);
  sh.addColorStop(0.6, c.shieldDark);
  sh.addColorStop(1, c.armorDark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.46, -r * 0.42);
  ctx.quadraticCurveTo(0, -r * 0.56, r * 0.46, -r * 0.42);
  ctx.lineTo(r * 0.46, r * 0.12);
  ctx.quadraticCurveTo(r * 0.42, r * 0.52, 0, r * 0.74);
  ctx.quadraticCurveTo(-r * 0.42, r * 0.52, -r * 0.46, r * 0.12);
  ctx.closePath();
  ctx.fillStyle = sh;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.strokeStyle = rgba(c.trim, 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r * 0.34, -r * 0.3);
  ctx.quadraticCurveTo(0, -r * 0.41, r * 0.34, -r * 0.3);
  ctx.lineTo(r * 0.34, r * 0.08);
  ctx.quadraticCurveTo(r * 0.31, r * 0.4, 0, r * 0.58);
  ctx.quadraticCurveTo(-r * 0.31, r * 0.4, -r * 0.34, r * 0.08);
  ctx.closePath();
  ctx.stroke();
  drawDiamond(ctx, 0, r * 0.08, r * 0.13, r * 0.19, c.trim, c.outline, 1.4);
  if (!flash) {
    ctx.beginPath();
    ctx.moveTo(r * 0.24, -r * 0.26);
    ctx.lineTo(r * 0.24, r * 0.02);
    ctx.strokeStyle = rgba('#ffffff', 0.55);
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();

  // Helm, visor, plume, and eyes.
  ctx.save();
  ctx.translate(0, -r * 0.66);
  const helm = ctx.createLinearGradient(0, -r * 0.38, 0, r * 0.3);
  helm.addColorStop(0, c.armorLight);
  helm.addColorStop(0.55, c.armor);
  helm.addColorStop(1, c.armorDark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, r * 0.24);
  ctx.lineTo(-r * 0.32, -r * 0.04);
  ctx.quadraticCurveTo(-r * 0.28, -r * 0.36, 0, -r * 0.4);
  ctx.quadraticCurveTo(r * 0.28, -r * 0.36, r * 0.32, -r * 0.04);
  ctx.lineTo(r * 0.3, r * 0.24);
  ctx.closePath();
  ctx.fillStyle = helm;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  roundRectPath(ctx, -r * 0.22, -r * 0.1, r * 0.44, r * 0.2, r * 0.06);
  ctx.fillStyle = c.visor;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  for (const side of [-1, 1]) {
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    roundRectPath(ctx, side * r * 0.11 - r * 0.075, -r * 0.045, r * 0.15, r * 0.07, r * 0.03);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.38);
  ctx.quadraticCurveTo(r * 0.1, -r * 0.86, r * 0.02, -r * 0.98);
  ctx.quadraticCurveTo(r * 0.24, -r * 0.66, r * 0.14, -r * 0.36);
  ctx.closePath();
  ctx.fillStyle = c.capeLight;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  if (!flash) drawGlow(ctx, -r * 0.12, r * 0.2, r * 0.95, c.glow, 0.14);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Cinder Husk (stage 3: fast bomber that bursts on the wall)          */
/* ------------------------------------------------------------------ */

function drawBomber(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const pulse = 0.5 + 0.5 * Math.sin(enemy.age * 12 + enemy.seed);
  const bob = Math.sin(enemy.age * 22 + enemy.seed) * r * 0.08;
  const c = flash
    ? {
        bodyLight: '#ffffff',
        body: '#ffffff',
        dark: '#f3ecff',
        flame: '#ffffff',
        core: '#fff7e0',
        eye: '#ffffff',
        outline: 'rgba(20, 10, 30, 0.6)',
      }
    : {
        bodyLight: '#ffe29a',
        body: '#ff8a3d',
        dark: '#8a2c1c',
        flame: '#ff6b3d',
        core: '#fff3c4',
        eye: '#fff6cf',
        outline: '#2a0d12',
      };

  ctx.save();
  ctx.translate(0, bob);
  if (!flash) drawGlow(ctx, 0, 0, r * 1.9, '#ff8a3d', 0.2 + 0.14 * pulse);

  // Flame plume.
  for (let i = 0; i < 2; i++) {
    const fx = (i === 0 ? -1 : 1) * r * 0.2;
    const fh = r * (0.62 + 0.2 * Math.sin(enemy.age * 14 + i * 2 + enemy.seed));
    ctx.beginPath();
    ctx.moveTo(fx - r * 0.16, -r * 0.55);
    ctx.quadraticCurveTo(fx - r * 0.3, -r * 0.55 - fh * 0.6, fx + r * 0.06 * (i === 0 ? -1 : 1), -r * 0.6 - fh);
    ctx.quadraticCurveTo(fx + r * 0.34, -r * 0.55 - fh * 0.5, fx + r * 0.16, -r * 0.55);
    ctx.closePath();
    ctx.fillStyle = i === 0 ? c.flame : c.bodyLight;
    ctx.fill();
  }

  // Round ember body with a hot core.
  const body = ctx.createRadialGradient(-r * 0.12, -r * 0.1, r * 0.08, 0, 0, r * 0.86);
  body.addColorStop(0, c.core);
  body.addColorStop(0.45, c.bodyLight);
  body.addColorStop(0.8, c.body);
  body.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.72, r * 0.78, 0, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  if (!flash) {
    ctx.strokeStyle = rgba(c.core, 0.9);
    ctx.lineWidth = r * 0.07;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.36, -r * 0.18);
    ctx.lineTo(-r * 0.2, -r * 0.04);
    ctx.lineTo(-r * 0.3, r * 0.16);
    ctx.moveTo(r * 0.34, -r * 0.2);
    ctx.lineTo(r * 0.2, 0);
    ctx.lineTo(r * 0.3, r * 0.18);
    ctx.stroke();
  }

  // Slanted eyes.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.24, -r * 0.12);
    ctx.rotate(side * 0.32);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.12, r * 0.075, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.035, r * 0.07, 0, 0, TAU);
    ctx.fillStyle = c.outline;
    ctx.fill();
    ctx.restore();
  }

  // Stubby running legs.
  for (const side of [-1, 1]) {
    const kick = Math.sin(enemy.age * 22 + (side > 0 ? 0 : Math.PI) + enemy.seed) * r * 0.08;
    ctx.beginPath();
    ctx.ellipse(side * r * 0.3, r * 0.74 + kick, r * 0.2, r * 0.12, 0, 0, TAU);
    ctx.fillStyle = c.dark;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Tide Acolyte (stage 4: back-line healer)                            */
/* ------------------------------------------------------------------ */

function drawHealer(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 3.4 + enemy.seed) * r * 0.07;
  const pulse = 0.6 + 0.4 * Math.sin(enemy.age * 4.2 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0ecff',
        trim: '#ffffff',
        orb: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        hollow: '#ece7fb',
        outline: 'rgba(12, 34, 48, 0.6)',
      }
    : {
        light: '#a8f6e6',
        mid: '#3fb3a4',
        dark: '#1a565a',
        trim: '#e2fff7',
        orb: '#8effe8',
        eye: '#e8fffa',
        glow: '#6fe8c6',
        hollow: '#0c2c36',
        outline: '#0a2230',
      };

  ctx.save();
  ctx.translate(0, bob);
  if (!flash) drawGlow(ctx, 0, r * 0.1, r * 1.6, c.glow, 0.16 + 0.1 * pulse);

  // Bell-shaped robe.
  const robe = ctx.createLinearGradient(0, -r * 0.7, 0, r);
  robe.addColorStop(0, c.light);
  robe.addColorStop(0.45, c.mid);
  robe.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92);
  ctx.bezierCurveTo(r * 0.42, -r * 0.86, r * 0.52, -r * 0.2, r * 0.7, r * 0.9);
  ctx.lineTo(r * 0.3, r * 0.78);
  ctx.lineTo(r * 0.08, r * 0.96);
  ctx.lineTo(-r * 0.2, r * 0.78);
  ctx.lineTo(-r * 0.44, r * 0.94);
  ctx.lineTo(-r * 0.7, r * 0.9);
  ctx.bezierCurveTo(-r * 0.52, -r * 0.2, -r * 0.42, -r * 0.86, 0, -r * 0.92);
  ctx.closePath();
  ctx.fillStyle = robe;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.55);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-r * 0.3, r * 0.62);
    ctx.quadraticCurveTo(0, r * 0.76, r * 0.3, r * 0.62);
    ctx.moveTo(0, -r * 0.3);
    ctx.lineTo(0, r * 0.5);
    ctx.stroke();
  }

  // Staff with a glowing tide orb.
  ctx.strokeStyle = c.dark;
  ctx.lineWidth = r * 0.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.56, r * 0.78);
  ctx.lineTo(r * 0.62, -r * 0.55);
  ctx.stroke();
  if (!flash) drawGlow(ctx, r * 0.64, -r * 0.72, r * 0.62, c.orb, 0.5);
  ellipse(ctx, r * 0.64, -r * 0.72, r * 0.17, r * 0.17, c.orb, c.outline, 1.8);

  // Hood and eyes.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.46, r * 0.34, r * 0.38, 0, 0, TAU);
  ctx.fillStyle = c.hollow;
  ctx.fill();
  ctx.strokeStyle = rgba(c.trim, 0.7);
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const side of [-1, 1]) {
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 9;
    }
    ctx.beginPath();
    ctx.ellipse(side * r * 0.12, -r * 0.46, r * 0.075, r * 0.05, side * 0.2, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Orbiting droplets.
  if (!flash) {
    for (let i = 0; i < 3; i++) {
      const a = enemy.age * 1.6 + (i / 3) * TAU;
      drawDiamond(
        ctx,
        Math.cos(a) * r * 0.86,
        -r * 0.1 + Math.sin(a) * r * 0.26,
        r * 0.07,
        r * 0.11,
        rgba(c.orb, 0.6 + 0.3 * pulse),
      );
    }
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Rift Stalker (stage 5: blinks forward through the rift)             */
/* ------------------------------------------------------------------ */

function drawStalker(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const sway = Math.sin(enemy.age * 7 + enemy.seed) * r * 0.05;
  const flicker = 0.75 + 0.25 * Math.sin(enemy.age * 13 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0ecfb',
        blade: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        hollow: '#ece7fb',
        outline: 'rgba(18, 11, 42, 0.6)',
      }
    : {
        light: '#d3b6ff',
        mid: '#7c52dc',
        dark: '#34206e',
        blade: '#efe4ff',
        eye: '#ffe38a',
        glow: '#b98cff',
        hollow: '#160c34',
        outline: '#120b2a',
      };

  ctx.save();
  ctx.translate(0, sway);
  if (!flash) drawGlow(ctx, 0, r * 0.1, r * 1.5, c.glow, 0.18 * flicker);

  // Speed streaks.
  if (!flash) {
    ctx.strokeStyle = rgba(c.glow, 0.4);
    ctx.lineWidth = r * 0.08;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.42, -r * 0.5);
      ctx.quadraticCurveTo(side * r * 0.66, r * 0.1, side * r * 0.5, r * 0.8);
      ctx.stroke();
    }
  }

  // Twin rift blades.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.translate(r * 0.56, r * 0.16);
    ctx.rotate(-0.5 + Math.sin(enemy.age * 6 + enemy.seed) * 0.08);
    polygonPath(ctx, [
      [0, -r * 0.92],
      [r * 0.13, -r * 0.5],
      [r * 0.08, r * 0.32],
      [-r * 0.05, r * 0.44],
      [-r * 0.1, -r * 0.5],
    ]);
    ctx.fillStyle = c.blade;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // Cloak.
  const cloak = ctx.createLinearGradient(0, -r, 0, r);
  cloak.addColorStop(0, c.light);
  cloak.addColorStop(0.5, c.mid);
  cloak.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.0);
  ctx.bezierCurveTo(r * 0.4, -r * 0.9, r * 0.48, -r * 0.4, r * 0.4, r * 0.02);
  ctx.lineTo(r * 0.6, r * 0.86);
  ctx.lineTo(r * 0.3, r * 0.66);
  ctx.lineTo(0, r * 0.96);
  ctx.lineTo(-r * 0.3, r * 0.66);
  ctx.lineTo(-r * 0.6, r * 0.86);
  ctx.lineTo(-r * 0.4, r * 0.02);
  ctx.bezierCurveTo(-r * 0.48, -r * 0.4, -r * 0.4, -r * 0.9, 0, -r * 1.0);
  ctx.closePath();
  ctx.fillStyle = cloak;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Hood and eyes.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.42, r * 0.3, r * 0.34, 0, 0, TAU);
  ctx.fillStyle = c.hollow;
  ctx.fill();
  ctx.strokeStyle = rgba(c.light, 0.55);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.12, -r * 0.42);
    ctx.rotate(side * 0.3);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 9;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.085, r * 0.05, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // Rift crack on the chest.
  if (!flash) {
    ctx.strokeStyle = rgba(c.blade, 0.8 * flicker);
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, r * 0.08);
    ctx.lineTo(r * 0.04, r * 0.26);
    ctx.lineTo(-r * 0.04, r * 0.46);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Rift Brood (splits into Swarm Imps when slain)                      */
/* ------------------------------------------------------------------ */

function drawBrood(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 6.4 + enemy.seed) * r * 0.06;
  const breathe = 0.5 + 0.5 * Math.sin(enemy.age * 4.2 + enemy.seed * 1.3);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f2edff',
        pod: '#ffffff',
        podHot: '#ffffff',
        seam: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        claw: '#ffffff',
        outline: 'rgba(24, 10, 44, 0.6)',
      }
    : {
        light: '#d98cff',
        mid: '#8a3fc2',
        dark: '#3d1760',
        pod: '#ffd166',
        podHot: '#fff3c4',
        seam: '#7df0c4',
        eye: '#ffe38a',
        glow: '#c86bff',
        claw: '#2a0f45',
        outline: '#1b082e',
      };

  ctx.save();
  ctx.translate(0, bob);
  if (!flash) drawGlow(ctx, 0, r * 0.05, r * 1.55, c.glow, 0.16 + 0.08 * breathe);

  // Stubby claw legs splayed around the sac.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const lift = Math.sin(enemy.age * 7 + enemy.seed + i * 2.1 + (side > 0 ? 1 : 0)) * r * 0.06;
      const x0 = side * r * (0.56 + i * 0.14);
      const y0 = r * (0.44 + i * 0.16);
      ctx.beginPath();
      ctx.moveTo(x0 - side * r * 0.12, y0 - r * 0.18);
      ctx.quadraticCurveTo(x0 + side * r * 0.24, y0 - r * 0.02 + lift, x0 + side * r * 0.2, y0 + r * 0.3 + lift);
      ctx.strokeStyle = c.claw;
      ctx.lineWidth = r * 0.15;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = rgba(c.light, 0.3);
      ctx.lineWidth = r * 0.05;
      ctx.stroke();
    }
  }

  // Swollen sac body.
  const bodyGrad = ctx.createRadialGradient(-r * 0.26, -r * 0.36, r * 0.1, 0, r * 0.08, r * 1.06);
  bodyGrad.addColorStop(0, c.light);
  bodyGrad.addColorStop(0.52, c.mid);
  bodyGrad.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.06, r * 0.86 + breathe * r * 0.03, r * 0.82 - breathe * r * 0.02, 0, 0, TAU);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.12;
  ctx.stroke();

  // Top glossy highlight.
  if (!flash) {
    ctx.beginPath();
    ctx.ellipse(-r * 0.26, -r * 0.36, r * 0.3, r * 0.15, -0.5, 0, TAU);
    ctx.fillStyle = rgba('#ffffff', 0.18);
    ctx.fill();
  }

  // Glowing brood pods pushing through the sac.
  const pods: Array<[number, number, number]> = [
    [-r * 0.3, r * 0.14, 0.2],
    [r * 0.26, -r * 0.06, 0.17],
    [r * 0.1, r * 0.46, 0.15],
  ];
  pods.forEach(([px, py, pr], i) => {
    const swell = 1 + 0.12 * Math.sin(enemy.age * 5.6 + enemy.seed + i * 2.3);
    const rad = r * pr * swell;
    if (!flash) drawGlow(ctx, px, py, rad * 2.5, c.pod, 0.26 + 0.12 * breathe);
    const pg = ctx.createRadialGradient(px - rad * 0.3, py - rad * 0.35, rad * 0.1, px, py, rad * 1.1);
    pg.addColorStop(0, c.podHot);
    pg.addColorStop(0.55, c.pod);
    pg.addColorStop(1, flash ? c.pod : rgba('#b25a1e', 0.92));
    ctx.beginPath();
    ctx.arc(px, py, rad, 0, TAU);
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
  });

  // Splitting seams that pulse as the brood nears its burst.
  if (!flash) {
    ctx.strokeStyle = rgba(c.seam, 0.5 + 0.35 * breathe);
    ctx.lineWidth = r * 0.07;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.08, -r * 0.66);
    ctx.lineTo(r * 0.06, -r * 0.34);
    ctx.lineTo(-r * 0.1, -r * 0.04);
    ctx.lineTo(r * 0.04, r * 0.28);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.52, r * 0.02);
    ctx.lineTo(r * 0.3, r * 0.14);
    ctx.lineTo(r * 0.44, r * 0.36);
    ctx.strokeStyle = rgba(c.seam, 0.32 + 0.25 * breathe);
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
  }

  // Small staring eyes near the front of the sac.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.2, -r * 0.2);
    ctx.rotate(side * 0.28);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = r * 0.5;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.1, r * 0.07, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.032, r * 0.065, 0, 0, TAU);
    ctx.fillStyle = c.outline;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Rift Wraith (drains life when it strikes the wall)                  */
/* ------------------------------------------------------------------ */

function drawWraith(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const float = Math.sin(enemy.age * 3.3 + enemy.seed) * r * 0.07;
  const pulse = 0.5 + 0.5 * Math.sin(enemy.age * 4.6 + enemy.seed * 1.7);
  const sway = Math.sin(enemy.age * 3.9 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0fbff',
        hood: '#ffffff',
        tatter: '#ffffff',
        core: '#ffffff',
        coreHot: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        outline: 'rgba(8, 22, 34, 0.6)',
      }
    : {
        light: '#c9f4ee',
        mid: '#5fbfbf',
        dark: '#1d4b63',
        hood: '#081c2b',
        tatter: '#133c50',
        core: '#ffe9a8',
        coreHot: '#fffbe8',
        eye: '#ffe9a8',
        glow: '#7fe6d8',
        outline: '#061420',
      };

  ctx.save();
  ctx.translate(0, float);
  if (!flash) drawGlow(ctx, 0, r * 0.12, r * 1.6, c.glow, 0.15 + 0.07 * pulse);

  // Wispy tattered lower body.
  const tatterGrad = ctx.createLinearGradient(0, -r * 0.2, 0, r * 1.02);
  tatterGrad.addColorStop(0, c.mid);
  tatterGrad.addColorStop(0.62, c.tatter);
  tatterGrad.addColorStop(1, rgba(c.dark, 0.55));
  ctx.beginPath();
  ctx.moveTo(-r * 0.58, -r * 0.22);
  ctx.quadraticCurveTo(-r * 0.78, r * 0.3, -r * 0.5, r * 0.78 + sway * r * 0.05);
  ctx.lineTo(-r * 0.34, r * 0.56 - sway * r * 0.05);
  ctx.lineTo(-r * 0.16, r * 0.92 + sway * r * 0.06);
  ctx.lineTo(0, r * 0.6);
  ctx.lineTo(r * 0.18, r * 0.96 - sway * r * 0.06);
  ctx.lineTo(r * 0.36, r * 0.58 + sway * r * 0.05);
  ctx.lineTo(r * 0.52, r * 0.8 - sway * r * 0.04);
  ctx.quadraticCurveTo(r * 0.78, r * 0.3, r * 0.58, -r * 0.22);
  ctx.closePath();
  ctx.fillStyle = tatterGrad;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.1;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Faint trailing wisps under the tatters.
  if (!flash) {
    ctx.strokeStyle = rgba(c.light, 0.26 + 0.1 * pulse);
    ctx.lineWidth = r * 0.06;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.34, r * 0.78);
      ctx.quadraticCurveTo(
        side * r * (0.46 + 0.05 * sway),
        r * 1.02,
        side * r * 0.28,
        r * 1.18 + pulse * r * 0.06,
      );
      ctx.stroke();
    }
  }

  // Tattered sleeves reaching toward the wall.
  for (const side of [-1, 1]) {
    const reach = Math.sin(enemy.age * 4.3 + enemy.seed + side) * r * 0.06;
    ctx.beginPath();
    ctx.moveTo(side * r * 0.4, -r * 0.14);
    ctx.quadraticCurveTo(side * r * 0.86, r * 0.06 + reach, side * r * 0.8, r * 0.56 + reach);
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.22;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = c.mid;
    ctx.lineWidth = r * 0.13;
    ctx.stroke();
    if (!flash) {
      // Pale claw tips.
      ctx.strokeStyle = rgba(c.light, 0.85);
      ctx.lineWidth = r * 0.055;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.8, r * 0.5 + reach);
        ctx.lineTo(side * r * 0.8 + i * r * 0.11, r * 0.76 + reach + Math.abs(i) * r * 0.04);
        ctx.stroke();
      }
    }
  }

  // Hooded cloak and shoulders.
  const cloakGrad = ctx.createLinearGradient(0, -r * 1.05, 0, r * 0.12);
  cloakGrad.addColorStop(0, c.light);
  cloakGrad.addColorStop(0.45, c.mid);
  cloakGrad.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(-r * 0.58, -r * 0.08);
  ctx.quadraticCurveTo(-r * 0.62, -r * 0.56, -r * 0.3, -r * 0.86);
  ctx.quadraticCurveTo(-r * 0.12, -r * 1.06, r * 0.04, -r * 1.1);
  ctx.quadraticCurveTo(r * 0.16, -r * 0.96, r * 0.3, -r * 0.86);
  ctx.quadraticCurveTo(r * 0.62, -r * 0.56, r * 0.58, -r * 0.08);
  ctx.quadraticCurveTo(r * 0.3, r * 0.08, 0, r * 0.16);
  ctx.quadraticCurveTo(-r * 0.3, r * 0.08, -r * 0.58, -r * 0.08);
  ctx.closePath();
  ctx.fillStyle = cloakGrad;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.11;
  ctx.stroke();

  // Deep hollow of the hood.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.46, r * 0.33, r * 0.37, 0, 0, TAU);
  ctx.fillStyle = c.hood;
  ctx.fill();
  ctx.strokeStyle = rgba(c.light, flash ? 0.4 : 0.5);
  ctx.lineWidth = r * 0.055;
  ctx.stroke();

  // Pale eyes inside the hood.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.12, -r * 0.48);
    ctx.rotate(side * 0.34);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = r * 0.45;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.075, r * 0.045, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // Glowing life core in the chest.
  const coreR = r * (0.2 + 0.03 * pulse);
  if (!flash) {
    drawGlow(ctx, 0, r * 0.02, coreR * 3.2, c.core, 0.4 + 0.16 * pulse);
    const coreGrad = ctx.createRadialGradient(-coreR * 0.25, r * 0.02 - coreR * 0.3, coreR * 0.1, 0, r * 0.02, coreR);
    coreGrad.addColorStop(0, c.coreHot);
    coreGrad.addColorStop(0.55, c.core);
    coreGrad.addColorStop(1, rgba('#ffb85c', 0.85));
    ctx.beginPath();
    ctx.arc(0, r * 0.02, coreR, 0, TAU);
    ctx.fillStyle = coreGrad;
    ctx.fill();
    ctx.strokeStyle = rgba(c.outline, 0.6);
    ctx.lineWidth = r * 0.045;
    ctx.stroke();

    // Thin drain threads running from the core toward the claws.
    ctx.strokeStyle = rgba(c.glow, 0.28 + 0.14 * pulse);
    ctx.lineWidth = r * 0.035;
    ctx.setLineDash([r * 0.12, r * 0.14]);
    ctx.lineDashOffset = -enemy.age * r * 0.6;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.16, r * 0.08);
      ctx.quadraticCurveTo(side * r * 0.6, r * 0.28, side * r * 0.78, r * 0.52);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else {
    ctx.beginPath();
    ctx.arc(0, r * 0.02, coreR, 0, TAU);
    ctx.fillStyle = c.core;
    ctx.fill();
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Rift Bulwark (stage 9+: a living ram behind a rune tower shield)    */
/* ------------------------------------------------------------------ */

function drawBulwark(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const stomp = Math.sin(enemy.age * 2.7 + enemy.seed) * r * 0.05;
  const pulse = 0.5 + 0.5 * Math.sin(enemy.age * 3.8 + enemy.seed * 1.4);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f0f4ff',
        trim: '#ffffff',
        shield: '#ffffff',
        shieldHot: '#ffffff',
        shieldDark: '#eef2ff',
        rune: '#ffffff',
        eye: '#fff8e6',
        glow: '#ffffff',
        outline: 'rgba(12, 20, 48, 0.6)',
      }
    : {
        light: '#a9c4ff',
        mid: '#4f6ec2',
        dark: '#1f2c5e',
        trim: '#f2c46b',
        shield: '#7f9bff',
        shieldHot: '#dbe8ff',
        shieldDark: '#2f3f86',
        rune: '#ffe9a8',
        eye: '#ffe38a',
        glow: '#7f9bff',
        outline: '#0c1430',
      };

  ctx.save();
  ctx.translate(0, stomp);
  if (!flash) drawGlow(ctx, 0, r * 0.15, r * 1.75, c.glow, 0.15 + 0.07 * pulse);

  // Stubby armored legs with gold hooves.
  for (const side of [-1, 1]) {
    roundRectPath(ctx, side * r * 0.52 - r * 0.2, r * 0.5, r * 0.4, r * 0.42, r * 0.12);
    ctx.fillStyle = c.dark;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.08;
    ctx.stroke();
    roundRectPath(ctx, side * r * 0.52 - r * 0.25, r * 0.84, r * 0.5, r * 0.17, r * 0.08);
    ctx.fillStyle = c.trim;
    ctx.fill();
    ctx.stroke();
  }

  // Ram horns curling out behind the shoulders.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * r * 0.4, -r * 0.48);
    ctx.bezierCurveTo(side * r * 1.04, -r * 0.78, side * r * 1.14, -r * 0.16, side * r * 0.72, r * 0.02);
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.25;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = c.trim;
    ctx.lineWidth = r * 0.13;
    ctx.stroke();
  }

  // Hunched, heavy torso.
  const body = ctx.createRadialGradient(-r * 0.24, -r * 0.42, r * 0.1, 0, r * 0.05, r * 1.02);
  body.addColorStop(0, c.light);
  body.addColorStop(0.5, c.mid);
  body.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.02, r * 0.84, r * 0.72, 0, 0, TAU);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.11;
  ctx.stroke();

  // Plated brow and narrowed glowing eyes above the shield rim.
  ellipse(ctx, 0, -r * 0.36, r * 0.46, r * 0.3, c.dark, c.outline, r * 0.07);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.18, -r * 0.35);
    ctx.rotate(side * 0.32);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.09, r * 0.048, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  // Tower shield held in front: a broad rune slab with gold rim.
  const sTop = -r * 0.18;
  const sBot = r * 1.02;
  const sHalf = r * 0.9;
  const slab: Array<[number, number]> = [
    [-sHalf, sTop + r * 0.16],
    [0, sTop - r * 0.12],
    [sHalf, sTop + r * 0.16],
    [sHalf * 0.88, sBot - r * 0.22],
    [0, sBot],
    [-sHalf * 0.88, sBot - r * 0.22],
  ];
  const shield = ctx.createLinearGradient(0, sTop, 0, sBot);
  shield.addColorStop(0, c.shieldHot);
  shield.addColorStop(0.35, c.shield);
  shield.addColorStop(1, c.shieldDark);
  polygonPath(ctx, slab);
  ctx.fillStyle = shield;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.12;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = c.trim;
  ctx.lineWidth = r * 0.055;
  ctx.stroke();

  if (!flash) {
    // Cross band across the shield face.
    ctx.strokeStyle = rgba(c.outline, 0.45);
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    ctx.moveTo(-sHalf * 0.8, r * 0.3);
    ctx.lineTo(sHalf * 0.8, r * 0.3);
    ctx.stroke();
    // Rivets.
    const rivets: Array<[number, number]> = [
      [-sHalf * 0.76, sTop + r * 0.3],
      [sHalf * 0.76, sTop + r * 0.3],
      [-sHalf * 0.68, sBot - r * 0.32],
      [sHalf * 0.68, sBot - r * 0.32],
    ];
    for (const [px, py] of rivets) {
      ctx.beginPath();
      ctx.arc(px, py, r * 0.055, 0, TAU);
      ctx.fillStyle = rgba(c.trim, 0.92);
      ctx.fill();
    }
  }

  // Glowing rune: diamond with flanking chevrons.
  const ry0 = r * 0.42;
  if (!flash) drawGlow(ctx, 0, ry0, r * 0.56, c.rune, 0.32 + 0.16 * pulse);
  drawDiamond(
    ctx,
    0,
    ry0,
    r * 0.16,
    r * 0.24,
    flash ? '#ffffff' : rgba(c.rune, 0.82 + 0.18 * pulse),
    c.outline,
    r * 0.045,
  );
  ctx.strokeStyle = flash ? '#ffffff' : rgba(c.shieldHot, 0.9);
  ctx.lineWidth = r * 0.06;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.34, ry0 - r * 0.02);
  ctx.lineTo(-r * 0.18, ry0 + r * 0.14);
  ctx.moveTo(r * 0.34, ry0 - r * 0.02);
  ctx.lineTo(r * 0.18, ry0 + r * 0.14);
  ctx.stroke();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Dread Banneret (stage 15+: back-line banner that wards its allies)  */
/* ------------------------------------------------------------------ */

function drawBanneret(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  info: EnemyDrawContext,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 3.2 + enemy.seed) * r * 0.06;
  const sway = Math.sin(enemy.age * 4.1 + enemy.seed * 1.7);
  const flare = 0.5 + 0.5 * Math.sin(info.time * 3.4 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#fff0f4',
        trim: '#ffffff',
        field: '#ffffff',
        fieldHot: '#ffffff',
        rune: '#ffffff',
        pole: '#ffffff',
        hollow: '#f4ecff',
        eye: '#fff8e6',
        glow: '#ffffff',
        outline: 'rgba(36, 10, 26, 0.6)',
      }
    : {
        light: '#ff9bb4',
        mid: '#c73b66',
        dark: '#5c1436',
        trim: '#ffd9a0',
        field: '#7a1c48',
        fieldHot: '#d04a78',
        rune: '#ffe9a8',
        pole: '#e9d6b0',
        hollow: '#2a0b1c',
        eye: '#ffe9a8',
        glow: '#ff6b8f',
        outline: '#240a1a',
      };

  ctx.save();
  ctx.translate(0, bob);
  if (!flash) drawGlow(ctx, 0, -r * 0.2, r * 1.7, c.glow, 0.16 + 0.08 * flare);

  // Tall banner pole.
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.38, r * 0.98);
  ctx.lineTo(r * 0.3, -r * 1.5);
  ctx.stroke();
  ctx.strokeStyle = c.pole;
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(r * 0.38, r * 0.98);
  ctx.lineTo(r * 0.3, -r * 1.5);
  ctx.stroke();

  // Tattered war banner streaming to the left of the pole.
  const topY = -r * 1.42;
  const botY = -r * 0.62;
  const tipX = -r * 1.08 + sway * r * 0.12;
  const cloth = ctx.createLinearGradient(r * 0.3, topY, tipX, botY);
  cloth.addColorStop(0, c.fieldHot);
  cloth.addColorStop(0.5, c.field);
  cloth.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(r * 0.3, topY);
  ctx.bezierCurveTo(-r * 0.1, topY - r * 0.12 + sway * r * 0.05, -r * 0.62, topY + r * 0.1, tipX, topY + r * 0.22 + sway * r * 0.08);
  ctx.lineTo(tipX + r * 0.12, topY + r * 0.42 + sway * r * 0.05);
  ctx.lineTo(tipX - r * 0.04, botY - r * 0.06 + sway * r * 0.08);
  ctx.lineTo(-r * 0.42, botY + r * 0.06 - sway * r * 0.04);
  ctx.lineTo(-r * 0.14, botY - r * 0.02);
  ctx.lineTo(r * 0.04, botY + r * 0.12);
  ctx.lineTo(r * 0.3, botY);
  ctx.closePath();
  ctx.fillStyle = cloth;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.09;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Gold hem line and glowing rune emblem on the cloth.
  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.65);
    ctx.lineWidth = r * 0.045;
    ctx.beginPath();
    ctx.moveTo(r * 0.2, topY + r * 0.14);
    ctx.bezierCurveTo(-r * 0.14, topY + r * 0.06, -r * 0.56, topY + r * 0.26, tipX + r * 0.08, topY + r * 0.36 + sway * r * 0.06);
    ctx.stroke();
  }
  const ex = -r * 0.36;
  const ey = (topY + botY) / 2 + r * 0.1;
  if (!flash) drawGlow(ctx, ex, ey, r * 0.62, c.rune, 0.36 + 0.18 * flare);
  drawDiamond(ctx, ex, ey, r * 0.16, r * 0.23, flash ? '#ffffff' : c.rune, c.outline, r * 0.05);
  ctx.beginPath();
  ctx.arc(ex, ey, r * 0.055, 0, TAU);
  ctx.fillStyle = flash ? '#ffffff' : c.outline;
  ctx.fill();

  // Spearhead finial and tassel.
  drawDiamond(ctx, r * 0.3, -r * 1.56, r * 0.11, r * 0.2, c.trim, c.outline, r * 0.05);
  ctx.strokeStyle = flash ? '#ffffff' : rgba(c.trim, 0.85);
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(r * 0.32, -r * 1.32);
  ctx.quadraticCurveTo(r * 0.48 + sway * r * 0.1, -r * 1.16, r * 0.4, -r * 1.0);
  ctx.stroke();

  // Slim robed standard-bearer standing beneath the banner.
  const robe = ctx.createLinearGradient(0, -r * 0.72, 0, r * 1.0);
  robe.addColorStop(0, c.light);
  robe.addColorStop(0.45, c.mid);
  robe.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.74);
  ctx.bezierCurveTo(r * 0.36, -r * 0.58, r * 0.42, -r * 0.06, r * 0.44, r * 0.72);
  ctx.lineTo(r * 0.26, r * 0.58);
  ctx.lineTo(r * 0.12, r * 0.98);
  ctx.lineTo(-r * 0.04, r * 0.68);
  ctx.lineTo(-r * 0.2, r * 0.96);
  ctx.lineTo(-r * 0.3, r * 0.62);
  ctx.lineTo(-r * 0.46, r * 0.86);
  ctx.bezierCurveTo(-r * 0.42, -r * 0.06, -r * 0.36, -r * 0.58, 0, -r * 0.74);
  ctx.closePath();
  ctx.fillStyle = robe;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.09;
  ctx.stroke();

  // Sash and rune stripe on the robe.
  if (!flash) {
    ctx.strokeStyle = rgba(c.trim, 0.8);
    ctx.lineWidth = r * 0.055;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.48);
    ctx.lineTo(0, r * 0.52);
    ctx.moveTo(-r * 0.24, r * 0.2);
    ctx.lineTo(r * 0.24, r * 0.2);
    ctx.stroke();
  }

  // Pointed hood and glowing eyes.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.46, r * 0.27, r * 0.31, 0, 0, TAU);
  ctx.fillStyle = c.hollow;
  ctx.fill();
  ctx.strokeStyle = rgba(c.trim, 0.7);
  ctx.lineWidth = r * 0.06;
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * r * 0.1, -r * 0.46);
    ctx.rotate(side * 0.28);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.07, r * 0.045, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  // Arm gripping the pole.
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.moveTo(r * 0.16, -r * 0.16);
  ctx.lineTo(r * 0.36, r * 0.12);
  ctx.stroke();
  ctx.strokeStyle = c.mid;
  ctx.lineWidth = r * 0.09;
  ctx.stroke();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Rift Matron (stage 21+: floating brood mother that births imps)     */
/* ------------------------------------------------------------------ */

function drawMatron(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  flash: boolean,
): void {
  const bob = Math.sin(enemy.age * 2.9 + enemy.seed) * r * 0.09;
  const pulse = 0.5 + 0.5 * Math.sin(enemy.age * 3.6 + enemy.seed * 1.3);
  const sway = Math.sin(enemy.age * 2.3 + enemy.seed);
  const c = flash
    ? {
        light: '#ffffff',
        mid: '#ffffff',
        dark: '#f5efff',
        mantle: '#ffffff',
        sac: '#ffffff',
        sacHot: '#ffffff',
        seam: '#ffffff',
        crown: '#ffffff',
        eye: '#fff8e6',
        hollow: '#f2ecff',
        glow: '#ffffff',
        outline: 'rgba(23, 7, 38, 0.6)',
      }
    : {
        light: '#e0b0ff',
        mid: '#9a55d6',
        dark: '#421a70',
        mantle: '#2b114c',
        sac: '#ffd166',
        sacHot: '#fff6cf',
        seam: '#7df0c4',
        crown: '#f6e3ff',
        eye: '#ffe38a',
        hollow: '#1c0a30',
        glow: '#c56bff',
        outline: '#170726',
      };

  ctx.save();
  ctx.translate(0, bob);
  if (!flash) drawGlow(ctx, 0, r * 0.18, r * 1.8, c.glow, 0.16 + 0.08 * pulse);

  // Wide draped mantle spreading behind the body.
  for (const side of [-1, 1]) {
    const lift = Math.sin(enemy.age * 3.1 + enemy.seed + side * 1.4) * r * 0.1;
    const drape = ctx.createLinearGradient(side * r * 1.1, -r * 0.2, 0, r * 0.8);
    drape.addColorStop(0, c.mid);
    drape.addColorStop(0.55, c.mantle);
    drape.addColorStop(1, c.dark);
    ctx.beginPath();
    ctx.moveTo(side * r * 0.18, -r * 0.5);
    ctx.bezierCurveTo(side * r * 0.62, -r * 0.86, side * r * 1.16, -r * 0.54 + lift, side * r * 1.22, r * 0.06 + lift);
    ctx.quadraticCurveTo(side * r * 1.06, r * 0.48 + lift, side * r * 0.92, r * 0.58);
    ctx.quadraticCurveTo(side * r * 0.84, r * 0.84, side * r * 0.64, r * 0.72);
    ctx.quadraticCurveTo(side * r * 0.56, r * 0.96, side * r * 0.34, r * 0.74);
    ctx.quadraticCurveTo(side * r * 0.22, r * 0.62, side * r * 0.16, r * 0.3);
    ctx.closePath();
    ctx.fillStyle = drape;
    ctx.fill();
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.1;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (!flash) {
      ctx.strokeStyle = rgba(c.seam, 0.4 + 0.2 * pulse);
      ctx.lineWidth = r * 0.045;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(side * r * 0.3, -r * 0.28);
      ctx.quadraticCurveTo(side * r * 0.68, -r * 0.2 + lift, side * r * 0.94, r * 0.14 + lift);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(side * r * 0.34, r * 0.1);
      ctx.quadraticCurveTo(side * r * 0.58, r * 0.24, side * r * 0.74, r * 0.54);
      ctx.stroke();
    }
  }

  // Torso column.
  const torso = ctx.createLinearGradient(0, -r * 0.7, 0, r * 0.7);
  torso.addColorStop(0, c.light);
  torso.addColorStop(0.5, c.mid);
  torso.addColorStop(1, c.dark);
  ctx.beginPath();
  ctx.ellipse(0, r * 0.02, r * 0.4, r * 0.66, 0, 0, TAU);
  ctx.fillStyle = torso;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.09;
  ctx.stroke();

  // Swollen, glowing egg sac low in front.
  const scy = r * 0.34;
  const srx = r * 0.48;
  const sry = r * 0.42;
  if (!flash) drawGlow(ctx, 0, scy, r * 0.86, c.sac, 0.26 + 0.14 * pulse);
  const sacGrad = ctx.createRadialGradient(-r * 0.14, scy - r * 0.16, r * 0.05, 0, scy, r * 0.56);
  sacGrad.addColorStop(0, c.sacHot);
  sacGrad.addColorStop(0.5, c.sac);
  sacGrad.addColorStop(1, flash ? c.sac : rgba('#b25a1e', 0.94));
  ctx.beginPath();
  ctx.ellipse(0, scy, srx, sry, 0, 0, TAU);
  ctx.fillStyle = sacGrad;
  ctx.fill();
  ctx.strokeStyle = c.outline;
  ctx.lineWidth = r * 0.085;
  ctx.stroke();

  // Egg pods swelling inside the sac.
  const eggs: Array<[number, number, number]> = [
    [-r * 0.2, scy - r * 0.1, 0.13],
    [r * 0.16, scy - r * 0.14, 0.115],
    [r * 0.02, scy + r * 0.16, 0.145],
    [r * 0.27, scy + r * 0.1, 0.095],
  ];
  eggs.forEach(([ex, ey, er], i) => {
    const swell = 1 + 0.1 * Math.sin(enemy.age * 4.4 + enemy.seed + i * 1.9);
    const rad = r * er * swell;
    ctx.beginPath();
    ctx.arc(ex, ey, rad, 0, TAU);
    ctx.fillStyle = flash ? '#ffffff' : rgba('#8a3a2a', 0.6);
    ctx.fill();
    ctx.strokeStyle = flash ? c.outline : rgba(c.seam, 0.82);
    ctx.lineWidth = r * 0.035;
    ctx.stroke();
    if (!flash) {
      ctx.beginPath();
      ctx.arc(ex - rad * 0.28, ey - rad * 0.3, rad * 0.26, 0, TAU);
      ctx.fillStyle = rgba('#fff6cf', 0.75);
      ctx.fill();
    }
  });

  // Dripping spawn spout under the sac.
  ctx.strokeStyle = flash ? '#ffffff' : rgba(c.seam, 0.78);
  ctx.lineWidth = r * 0.05;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, scy + sry - r * 0.02);
  ctx.lineTo(0, scy + sry + r * 0.16 + pulse * r * 0.04);
  ctx.stroke();
  drawDiamond(
    ctx,
    0,
    scy + sry + r * 0.2 + pulse * r * 0.04,
    r * 0.06,
    r * 0.1,
    flash ? '#ffffff' : rgba(c.sacHot, 0.92),
  );

  // Hooded mask, crown antennae, and glowing eyes.
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.56, r * 0.27, r * 0.25, 0, 0, TAU);
  ctx.fillStyle = c.hollow;
  ctx.fill();
  ctx.strokeStyle = rgba(c.crown, 0.65);
  ctx.lineWidth = r * 0.06;
  ctx.stroke();
  for (const side of [-1, 1]) {
    const tipX = side * r * 0.3 + sway * r * 0.08;
    ctx.strokeStyle = c.outline;
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.moveTo(side * r * 0.14, -r * 0.74);
    ctx.quadraticCurveTo(side * r * 0.36, -r * 1.06, tipX, -r * 1.24);
    ctx.stroke();
    ctx.strokeStyle = c.crown;
    ctx.lineWidth = r * 0.05;
    ctx.stroke();
    drawDiamond(ctx, tipX, -r * 1.28, r * 0.065, r * 0.1, flash ? '#ffffff' : c.seam);

    ctx.save();
    ctx.translate(side * r * 0.1, -r * 0.56);
    ctx.rotate(side * 0.28);
    if (!flash) {
      ctx.shadowColor = c.eye;
      ctx.shadowBlur = 8;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.08, r * 0.05, 0, 0, TAU);
    ctx.fillStyle = c.eye;
    ctx.fill();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  // Trailing tendrils below the sac.
  if (!flash) {
    ctx.strokeStyle = rgba(c.light, 0.5);
    ctx.lineWidth = r * 0.05;
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * r * 0.32, scy + r * 0.34);
      ctx.quadraticCurveTo(
        side * r * (0.46 + 0.05 * sway),
        scy + r * 0.54,
        side * r * 0.26,
        scy + r * 0.66 + pulse * r * 0.05,
      );
      ctx.stroke();
    }
  }

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Boss ward bubble and ability wind-up ring                           */
/* ------------------------------------------------------------------ */

function drawWardBubble(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  time: number,
): void {
  const pulse = 0.72 + 0.28 * Math.sin(time * 5 + enemy.seed);
  const frac = clamp(enemy.ward / Math.max(1, enemy.wardMax), 0, 1);
  const radius = r * 1.46;
  ctx.save();
  drawGlow(ctx, 0, -r * 0.05, radius * 1.25, '#9fd8ff', 0.14 + 0.12 * frac);
  ctx.fillStyle = rgba('#9fd8ff', 0.07 + 0.09 * frac);
  ctx.beginPath();
  ctx.arc(0, -r * 0.05, radius, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = rgba('#bfe6ff', (0.4 + 0.4 * frac) * pulse);
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(0, -r * 0.05, radius, 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = time * 0.6 + (i / 6) * TAU;
    drawDiamond(
      ctx,
      Math.cos(a) * radius,
      -r * 0.05 + Math.sin(a) * radius,
      3.6,
      5.6,
      rgba('#e8f7ff', 0.82 * pulse),
    );
  }
  ctx.restore();
}

function drawCastTelegraph(
  ctx: CanvasRenderingContext2D,
  r: number,
  enemy: Enemy,
  time: number,
  shapeCues = false,
): void {
  const cast = enemy.casting;
  if (!cast) return;
  const prog = 1 - clamp(cast.remaining / Math.max(0.01, cast.total), 0, 1);
  const color =
    cast.kind === 'ward'
      ? '#9fd8ff'
      : cast.kind === 'volley'
        ? '#c9a7ff'
        : cast.kind === 'siphon'
          ? '#ff6bd6'
          : cast.kind === 'curse'
            ? '#9dff5c'
            : cast.kind === 'portal'
              ? '#39d7ff'
              : '#ff9d52';
  const radius = r * (1.52 - prog * 0.34);
  const pulse = 0.65 + 0.35 * Math.sin(time * 24);
  ctx.save();
  drawGlow(ctx, 0, 0, radius * 1.35, color, 0.16 + 0.2 * prog);
  ctx.strokeStyle = rgba(color, 0.4 + 0.45 * pulse);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.9);
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 10, -Math.PI / 2, -Math.PI / 2 + TAU * prog);
  ctx.stroke();

  // Shape cue: a bold, dark-backed white glyph above the ring, so the
  // warning reads without relying on color alone. Each cast kind gets its
  // own silhouette (triangle, square, diamond, cross, ring, double ring).
  if (shapeCues) {
    const gy = -r * 1.72;
    const size = clamp(r * 0.34, 9, 16);
    ctx.fillStyle = 'rgba(5, 8, 20, 0.86)';
    ctx.beginPath();
    ctx.arc(0, gy, size * 1.62, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(2.4, size * 0.26);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const s = size;
    if (cast.kind === 'ward') {
      // Ring.
      ctx.beginPath();
      ctx.arc(0, gy, s * 0.58, 0, TAU);
      ctx.stroke();
    } else if (cast.kind === 'volley') {
      // Triangle pointing down.
      polygonPath(ctx, [
        [0, gy + s * 0.74],
        [-s * 0.74, gy - s * 0.5],
        [s * 0.74, gy - s * 0.5],
      ]);
      ctx.fill();
      ctx.stroke();
    } else if (cast.kind === 'siphon') {
      // Diamond.
      drawDiamond(ctx, 0, gy, s * 0.66, s * 0.86, '#ffffff', '#ffffff', Math.max(2, s * 0.18));
    } else if (cast.kind === 'curse') {
      // Cross.
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, gy);
      ctx.lineTo(s * 0.62, gy);
      ctx.moveTo(0, gy - s * 0.62);
      ctx.lineTo(0, gy + s * 0.62);
      ctx.stroke();
    } else if (cast.kind === 'portal') {
      // Double ring.
      ctx.beginPath();
      ctx.arc(0, gy, s * 0.72, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, gy, s * 0.32, 0, TAU);
      ctx.fill();
    } else {
      // Square.
      roundRectPath(ctx, -s * 0.58, gy - s * 0.58, s * 1.16, s * 1.16, s * 0.16);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Utility for the scene: boss sprite color hint for stage accents. */
export function bossAccent(theme: StageTheme): string {
  return theme.accent;
}
