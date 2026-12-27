import type { StageMotif, StageTheme, StageWeather } from '../game/types';
import {
  TAU,
  clamp,
  drawDiamond,
  drawGlow,
  ellipse,
  polygonPath,
  rgba,
  roundRectPath,
  seededRandom,
} from './draw';

interface Star {
  x: number;
  yFrac: number;
  r: number;
  phase: number;
  speed: number;
  warm: boolean;
}

/** Static celestial / architectural art, drawn with Canvas paths only. */
export class SceneRenderer {
  private stars: Star[] = [];
  private starsStage = -1;

  private ensureStars(stageIndex: number): void {
    if (stageIndex === this.starsStage) return;
    const rng = seededRandom(9173 + stageIndex * 431);
    this.stars = Array.from({ length: 86 }, () => ({
      x: 8 + rng() * 704,
      yFrac: rng() * 0.82,
      r: 0.6 + rng() * 1.75,
      phase: rng() * TAU,
      speed: 0.5 + rng() * 1.9,
      warm: rng() > 0.7,
    }));
    this.starsStage = stageIndex;
  }

  drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    worldH: number,
    wallTop: number,
    theme: StageTheme,
    time: number,
    stageIndex: number,
    weather: StageWeather = 'none',
    motif: StageMotif = 'classic',
    calm = false,
    batterySaver = false,
  ): void {
    this.ensureStars(stageIndex);

    // Sky.
    const sky = ctx.createLinearGradient(0, 0, 0, wallTop);
    sky.addColorStop(0, theme.skyTop);
    sky.addColorStop(0.56, theme.skyMid);
    sky.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, worldH);

    // Soft colour fields in the sky (skipped by Battery Saver: large blurred fills).
    if (!batterySaver) {
      drawSoftBlob(ctx, w * 0.22 + Math.sin(time * 0.035) * 36, worldH * 0.3, 330, 220, theme.haze, 0.2);
      drawSoftBlob(ctx, w * 0.84 + Math.cos(time * 0.03) * 30, worldH * 0.47, 270, 180, theme.moonGlow, 0.12);
      drawSoftBlob(ctx, w * 0.52, worldH * 0.1, 320, 150, theme.accent, 0.055);
    }

    // Stars (skipped by Battery Saver; static sky keeps the backdrop readable).
    for (const star of batterySaver ? [] : this.stars) {
      const y = star.yFrac * wallTop;
      const twinkle = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(time * star.speed + star.phase));
      const alpha = twinkle * clamp(1 - star.yFrac * 0.55, 0.25, 1);
      const color = star.warm ? '#ffe9c4' : '#e9f1ff';
      ctx.fillStyle = rgba(color, alpha);
      ctx.beginPath();
      ctx.arc(star.x, y, star.r, 0, TAU);
      ctx.fill();
      if (star.r > 1.75) {
        ctx.strokeStyle = rgba(color, alpha * 0.6);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(star.x - star.r * 3, y);
        ctx.lineTo(star.x + star.r * 3, y);
        ctx.moveTo(star.x, y - star.r * 3);
        ctx.lineTo(star.x, y + star.r * 3);
        ctx.stroke();
      }
    }

    // Faint astrolabe arcs centred behind the tower.
    const cx = w / 2;
    const cy = wallTop - 152;
    ctx.save();
    ctx.strokeStyle = rgba(theme.accent, 0.07);
    ctx.lineWidth = 1.6;
    for (const radius of [286, 366, 454]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, Math.PI, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(theme.accent, 0.09);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 15; i++) {
      const angle = Math.PI + (i / 14) * Math.PI;
      const inner = i % 2 === 0 ? 446 : 454;
      const outer = 470;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
      ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
      ctx.stroke();
    }
    ctx.restore();

    // Moon and its orbital rings.
    drawMoon(ctx, w * 0.73, worldH * 0.215, 94, theme, time);

    // High transparent cloud bands.
    if (!batterySaver) {
      drawSoftBlob(ctx, 140 + Math.sin(time * 0.06) * 40, wallTop * 0.6, 250, 46, theme.haze, 0.13);
      drawSoftBlob(ctx, 540 + Math.cos(time * 0.05) * 46, wallTop * 0.7, 290, 52, theme.haze, 0.11);
    }

    // Far ridge line and drifting light islands.
    const farPhase = 1.3 + stageIndex * 0.37;
    drawRidge(ctx, w, wallTop + 4, wallTop - 40, 200, farPhase, theme.mountainFar, theme.haze);
    if (!batterySaver) {
      drawLightIsland(ctx, 132 + Math.sin(time * 0.16) * 5, wallTop * 0.43, 1, time, theme);
      drawLightIsland(ctx, 594 + Math.cos(time * 0.13) * 6, wallTop * 0.34, 0.78, time + 4, theme);
    }

    // Near ridge and the dark ruins that stand on it.
    const nearBase = wallTop + 8;
    const nearAmp = 112;
    const nearPhase = 3.4 + stageIndex * 0.2;
    drawRidge(ctx, w, nearBase, nearBase, nearAmp, nearPhase, theme.mountainNear, theme.haze);
    drawStageMotif(ctx, motif, theme, nearBase, nearAmp, nearPhase, stageIndex, time);

    // Horizon glow and drifting mist.
    const hazeBand = ctx.createLinearGradient(0, wallTop - 170, 0, wallTop + 6);
    hazeBand.addColorStop(0, rgba(theme.mist, 0));
    hazeBand.addColorStop(0.68, rgba(theme.mist, 0.2));
    hazeBand.addColorStop(1, rgba(theme.mist, 0.44));
    ctx.fillStyle = hazeBand;
    ctx.fillRect(0, wallTop - 170, w, 176);

    if (!batterySaver) {
      drawSoftBlob(ctx, 80 + Math.sin(time * 0.11) * 60, wallTop - 24, 300, 42, theme.mist, 0.22);
      drawSoftBlob(ctx, 520 + Math.cos(time * 0.09) * 70, wallTop - 40, 320, 46, theme.mist, 0.18);
    }

    // Ambient weather sits in front of the backdrop but behind the wall.
    if (!calm && !batterySaver && weather !== 'none') {
      drawWeather(ctx, w, wallTop, theme, time, stageIndex, weather);
    }
  }

  drawWall(
    ctx: CanvasRenderingContext2D,
    w: number,
    worldH: number,
    wallTop: number,
    wallFrac: number,
    time: number,
    theme: StageTheme,
  ): void {
    const merlonH = 16;

    // Crenellations.
    for (let x = -8; x < w; x += 68) {
      const g = ctx.createLinearGradient(0, wallTop - merlonH, 0, wallTop + 12);
      g.addColorStop(0, theme.wallLight);
      g.addColorStop(1, theme.wallMid);
      roundRectPath(ctx, x, wallTop - merlonH, 46, merlonH + 14, 3);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fillRect(x + 4, wallTop - merlonH + 2.5, 38, 2.2);
      ctx.fillStyle = 'rgba(4,6,20,0.24)';
      ctx.fillRect(x + 40, wallTop - merlonH + 6, 6, merlonH + 8);
      ctx.fillStyle = 'rgba(4,6,20,0.2)';
      ctx.fillRect(x + 23, wallTop - merlonH + 9, 1.6, merlonH + 3);
    }

    // Wall face.
    const face = ctx.createLinearGradient(0, wallTop, 0, worldH);
    face.addColorStop(0, theme.wallMid);
    face.addColorStop(0.36, theme.wallMid);
    face.addColorStop(0.72, theme.wallDark);
    face.addColorStop(1, '#050816');
    ctx.fillStyle = face;
    ctx.fillRect(0, wallTop - 1, w, worldH - wallTop + 1);

    const topShadow = ctx.createLinearGradient(0, wallTop, 0, wallTop + 44);
    topShadow.addColorStop(0, 'rgba(3,5,18,0.52)');
    topShadow.addColorStop(1, 'rgba(3,5,18,0)');
    ctx.fillStyle = topShadow;
    ctx.fillRect(0, wallTop, w, 44);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, wallTop, w, worldH - wallTop);
    ctx.clip();

    const topBand = ctx.createLinearGradient(0, wallTop, 0, wallTop + 64);
    topBand.addColorStop(0, rgba(theme.wallLight, 0.42));
    topBand.addColorStop(1, rgba(theme.wallLight, 0));
    ctx.fillStyle = topBand;
    ctx.fillRect(0, wallTop, w, 64);

    // Stone courses and staggered joints.
    for (let row = 0; row < 7; row++) {
      const y = wallTop + 26 + row * 48;
      if (y > worldH) break;
      ctx.strokeStyle = 'rgba(4,6,22,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, y + 2.4);
      ctx.lineTo(w, y + 2.4);
      ctx.stroke();

      const offset = row % 2 === 0 ? 26 : 70;
      for (let x = offset; x < w; x += 88) {
        ctx.strokeStyle = 'rgba(4,6,22,0.34)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 48);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.045)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 2.2, y + 3);
        ctx.lineTo(x + 2.2, y + 46);
        ctx.stroke();
      }
    }

    // Subtle individual block tinting.
    const rng = seededRandom(4411 + Math.round(wallFrac * 1000));
    for (let i = 0; i < 16; i++) {
      const bx = rng() * w;
      const by = wallTop + 30 + rng() * Math.max(20, worldH - wallTop - 60);
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.07)';
      ctx.fillRect(bx, by, 40 + rng() * 40, 20 + rng() * 18);
    }

    // Buttresses.
    for (const px of [64, 656]) {
      const pg = ctx.createLinearGradient(px - 20, 0, px + 20, 0);
      pg.addColorStop(0, rgba(theme.wallLight, 0.42));
      pg.addColorStop(0.5, rgba(theme.wallLight, 0.14));
      pg.addColorStop(1, 'rgba(4,6,20,0.32)');
      ctx.fillStyle = pg;
      ctx.fillRect(px - 19, wallTop - 6, 38, worldH - wallTop);
      ctx.fillStyle = 'rgba(4,6,20,0.4)';
      ctx.fillRect(px + 17, wallTop - 6, 3, worldH - wallTop);
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(px - 19, wallTop - 6, 3, worldH - wallTop);

      roundRectPath(ctx, px - 27, wallTop - 16, 54, 18, 3);
      const cg = ctx.createLinearGradient(0, wallTop - 16, 0, wallTop + 2);
      cg.addColorStop(0, theme.wallLight);
      cg.addColorStop(1, theme.wallMid);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(px - 24, wallTop - 13, 48, 2.4);
      ctx.fillStyle = 'rgba(4,6,20,0.26)';
      ctx.fillRect(px + 18, wallTop - 12, 7, 11);
    }

    // Glowing ward runes set into the masonry.
    const runeXs = [166, 218, 502, 554];
    runeXs.forEach((rx, index) => {
      const pulse = 0.32 + 0.16 * Math.sin(time * 1.6 + index * 1.3);
      drawRune(ctx, rx, wallTop + 82, index, rgba(theme.accent, pulse), rgba(theme.accent, pulse * 0.35));
    });

    // Cracks grow as the wall loses health.
    const damage = clamp(1 - wallFrac, 0, 1);
    if (damage > 0.1) {
      const alpha = clamp((damage - 0.06) * 1.25, 0, 0.92);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      drawCrack(ctx, 314, wallTop + 22, 1, alpha, 0.9);
      drawCrack(ctx, 436, wallTop + 34, -1, alpha, 0.8);
      if (damage > 0.4) {
        drawCrack(ctx, 204, wallTop + 16, 1, alpha * 0.85, 0.65);
        drawCrack(ctx, 548, wallTop + 20, -1, alpha * 0.8, 0.7);
      }
    }
    ctx.restore();

    // Base darkness blending into the HUD.
    const foot = ctx.createLinearGradient(0, worldH - 160, 0, worldH);
    foot.addColorStop(0, 'rgba(3,5,16,0)');
    foot.addColorStop(1, 'rgba(3,5,16,0.62)');
    ctx.fillStyle = foot;
    ctx.fillRect(0, worldH - 160, w, 160);
  }

  drawTower(
    ctx: CanvasRenderingContext2D,
    cx: number,
    wallTop: number,
    time: number,
    theme: StageTheme,
  ): void {
    ctx.save();
    ctx.translate(cx, wallTop);

    // Grounding shadow on the wall.
    ellipse(ctx, 0, 16, 152, 21, 'rgba(3,5,18,0.48)');

    // Sweeping side supports.
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      const wg = ctx.createLinearGradient(42, 0, 136, 0);
      wg.addColorStop(0, theme.wallMid);
      wg.addColorStop(1, theme.wallDark);
      ctx.beginPath();
      ctx.moveTo(42, 2);
      ctx.lineTo(134, 8);
      ctx.quadraticCurveTo(94, -34, 66, -102);
      ctx.lineTo(40, -102);
      ctx.closePath();
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(4,6,22,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(126, 5);
      ctx.quadraticCurveTo(86, -34, 62, -96);
      ctx.strokeStyle = rgba(theme.wallLight, 0.38);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(4,6,22,0.28)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(72, -8);
      ctx.lineTo(108, -2);
      ctx.moveTo(64, -44);
      ctx.lineTo(88, -36);
      ctx.stroke();
      ctx.restore();
    }

    // Main shaft.
    const shaftPath = () => {
      ctx.beginPath();
      ctx.moveTo(-62, 6);
      ctx.lineTo(-40, -114);
      ctx.lineTo(40, -114);
      ctx.lineTo(62, 6);
      ctx.closePath();
    };
    const sg = ctx.createLinearGradient(-64, 0, 64, 0);
    sg.addColorStop(0, theme.wallDark);
    sg.addColorStop(0.3, theme.wallMid);
    sg.addColorStop(0.78, theme.wallLight);
    sg.addColorStop(1, theme.wallMid);
    shaftPath();
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.6)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.save();
    shaftPath();
    ctx.clip();
    for (const y of [-16, -42, -68, -94]) {
      ctx.strokeStyle = 'rgba(4,6,22,0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-68, y);
      ctx.lineTo(68, y);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-68, y + 2.2);
      ctx.lineTo(68, y + 2.2);
      ctx.stroke();
      const off = Math.abs(y) % 3 === 0 ? -14 : 12;
      ctx.strokeStyle = 'rgba(4,6,22,0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(off, y);
      ctx.lineTo(off, y + 26);
      ctx.stroke();
    }
    ctx.restore();

    // Warm arched windows on the shaft.
    drawArchedWindow(ctx, 0, -98, 12, 28, '#ffd58a', '#ff9f55');
    drawArchedWindow(ctx, -34, -56, 7, 17, '#ffd58a', '#ff9f55');
    drawArchedWindow(ctx, 34, -56, 7, 17, '#ffd58a', '#ff9f55');

    // Upper turret.
    const ug = ctx.createLinearGradient(-30, 0, 30, 0);
    ug.addColorStop(0, theme.wallDark);
    ug.addColorStop(0.35, theme.wallMid);
    ug.addColorStop(0.8, theme.wallLight);
    ug.addColorStop(1, theme.wallMid);
    ctx.beginPath();
    ctx.moveTo(-30, -114);
    ctx.lineTo(-26, -198);
    ctx.lineTo(26, -198);
    ctx.lineTo(30, -114);
    ctx.closePath();
    ctx.fillStyle = ug;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.6)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (const y of [-140, -170]) {
      ctx.strokeStyle = 'rgba(4,6,22,0.28)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-31, y);
      ctx.lineTo(31, y);
      ctx.stroke();
    }
    drawArchedWindow(ctx, 0, -146, 9, 20, '#fff0c2', theme.orb);
    drawArchedWindow(ctx, 0, -190, 7, 15, '#fff0c2', theme.orb);

    // Pointed spire and finial.
    const roof = ctx.createLinearGradient(-28, 0, 28, 0);
    roof.addColorStop(0, theme.wallDark);
    roof.addColorStop(0.55, theme.wallMid);
    roof.addColorStop(1, theme.wallLight);
    polygonPath(ctx, [
      [-28, -197],
      [0, -270],
      [28, -197],
    ]);
    ctx.fillStyle = roof;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.6)';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.strokeStyle = rgba(theme.wallLight, 0.6);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-24, -199);
    ctx.lineTo(0, -262);
    ctx.stroke();

    drawGlow(ctx, 0, -274, 18, theme.accent, 0.46);
    drawDiamond(ctx, 0, -274, 4.5, 7, theme.accentSoft, rgba(theme.accent, 0.7), 1);

    // Hanging banners.
    for (const side of [-1, 1]) {
      drawBanner(ctx, side * 48, -104, 19, 48, Math.sin(time * 1.5 + side) * 2.4, theme);
    }

    // Balcony ring.
    const balcony = ctx.createLinearGradient(0, -122, 0, -104);
    balcony.addColorStop(0, theme.wallLight);
    balcony.addColorStop(1, theme.wallDark);
    for (const bx of [-38, -13, 13, 38]) {
      ctx.fillStyle = theme.wallDark;
      ctx.beginPath();
      ctx.moveTo(bx - 8, -106);
      ctx.lineTo(bx + 8, -106);
      ctx.lineTo(bx + 4, -94);
      ctx.lineTo(bx - 4, -94);
      ctx.closePath();
      ctx.fill();
    }
    roundRectPath(ctx, -56, -122, 112, 15, 4);
    ctx.fillStyle = balcony;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.6)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(-50, -119, 100, 2.4);

    // Plinth steps in front of the shaft.
    const plinth = ctx.createLinearGradient(0, -8, 0, 32);
    plinth.addColorStop(0, theme.wallLight);
    plinth.addColorStop(0.55, theme.wallMid);
    plinth.addColorStop(1, theme.wallDark);
    roundRectPath(ctx, -112, -10, 224, 20, 4);
    ctx.fillStyle = plinth;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(-108, -7, 216, 2.4);
    const plinth2 = ctx.createLinearGradient(0, 6, 0, 32);
    plinth2.addColorStop(0, theme.wallMid);
    plinth2.addColorStop(1, theme.wallDark);
    roundRectPath(ctx, -134, 8, 268, 24, 4);
    ctx.fillStyle = plinth2;
    ctx.fill();
    ctx.strokeStyle = 'rgba(4,6,22,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(-130, 10.5, 260, 2.2);

    // --- The arcane crystal ------------------------------------------------
    const bob = Math.sin(time * 2.2) * 3.5;
    const ox = 0;
    const oy = -152 + bob;
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.7);

    drawGlow(ctx, ox, oy, 86 + pulse * 8, theme.orb, 0.34);

    // Curved cradle arms under the crystal.
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = rgba('#f0d18a', 0.78);
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(ox, oy, 34, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = rgba(theme.orb, 0.38);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox, oy, 41, 0.24 * Math.PI, 0.76 * Math.PI);
    ctx.stroke();
    for (const side of [-1, 1]) {
      ctx.strokeStyle = rgba(theme.wallLight, 0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox + side * 34, oy + 2);
      ctx.quadraticCurveTo(ox + side * 44, oy - 16, ox + side * 36, oy - 34);
      ctx.stroke();
    }
    ctx.restore();

    // Orbital rings around the crystal.
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(-0.36);
    ctx.strokeStyle = rgba(theme.accentSoft, 0.5);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 48, 15, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba(theme.accentSoft, 0.2);
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.ellipse(0, 0, 60, 19, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    const orbitAngle = time * 1.5;
    const gx = Math.cos(orbitAngle) * 48;
    const gy = Math.sin(orbitAngle) * 15;
    drawDiamond(ctx, gx, gy, 3.4, 5.4, theme.accentSoft);
    ctx.restore();

    // Crystal body and facets.
    const crystal = ctx.createLinearGradient(ox - 16, oy - 30, ox + 16, oy + 30);
    crystal.addColorStop(0, '#ffffff');
    crystal.addColorStop(0.3, theme.orbInner);
    crystal.addColorStop(0.72, theme.orb);
    crystal.addColorStop(1, theme.skyMid);
    drawDiamond(ctx, ox, oy, 21, 32, crystal, rgba('#ffffff', 0.72), 1.6);
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = '#ffffff';
    polygonPath(ctx, [
      [ox, oy - 32],
      [ox - 21, oy],
      [ox, oy + 4],
      [ox + 21, oy],
    ]);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba('#0a1638', 0.28);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ox, oy - 32);
    ctx.lineTo(ox, oy + 32);
    ctx.moveTo(ox - 21, oy);
    ctx.lineTo(ox + 21, oy);
    ctx.stroke();
    ellipse(ctx, ox - 5, oy - 10, 5, 10, 'rgba(255,255,255,0.35)');

    // Tiny star glints.
    const glint = 0.5 + 0.5 * Math.sin(time * 3.1 + 0.6);
    drawDiamond(ctx, ox + 30, oy - 34, 3.2 * glint, 6 * glint, '#ffffff');
    drawDiamond(ctx, ox - 34, oy - 12, 2.2 * glint, 4 * glint, rgba(theme.accentSoft, 0.8));

    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Backdrop helpers                                                    */
/* ------------------------------------------------------------------ */

function drawSoftBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.5, rgba(color, alpha * 0.55));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function drawMoon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  theme: StageTheme,
  time: number,
): void {
  const halo = ctx.createRadialGradient(x, y, radius * 0.55, x, y, radius * 3.1);
  halo.addColorStop(0, rgba(theme.moonGlow, 0.26));
  halo.addColorStop(0.45, rgba(theme.moonGlow, 0.1));
  halo.addColorStop(1, rgba(theme.moonGlow, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, radius * 3.1, 0, TAU);
  ctx.fill();

  // Orbital rings behind the disc.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.36);
  ctx.strokeStyle = 'rgba(238,213,154,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 2.08, radius * 0.7, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = rgba(theme.accentSoft, 0.16);
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 11]);
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 2.44, radius * 0.84, 0, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  const angle = time * 0.09;
  const px = Math.cos(angle) * radius * 2.08;
  const py = Math.sin(angle) * radius * 0.7;
  drawDiamond(ctx, px, py, 3.4, 5.2, 'rgba(255,244,214,0.9)');
  ctx.restore();

  // Disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.clip();
  const mg = ctx.createRadialGradient(
    x - radius * 0.34,
    y - radius * 0.38,
    radius * 0.06,
    x,
    y,
    radius * 1.16,
  );
  mg.addColorStop(0, '#ffffff');
  mg.addColorStop(0.3, theme.moon);
  mg.addColorStop(0.76, theme.moon);
  mg.addColorStop(1, theme.moonGlow);
  ctx.fillStyle = mg;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

  const craters: Array<[number, number, number]> = [
    [-0.32, -0.2, 0.16],
    [0.22, -0.34, 0.1],
    [0.36, 0.18, 0.2],
    [-0.12, 0.36, 0.12],
    [-0.46, 0.28, 0.08],
    [0.05, 0.08, 0.07],
    [-0.05, -0.52, 0.06],
  ];
  for (const [cx, cy, cr] of craters) {
    ellipse(
      ctx,
      x + cx * radius,
      y + cy * radius,
      cr * radius,
      cr * radius * 0.92,
      rgba(theme.skyMid, 0.14),
    );
  }
  // Terminator shadow.
  const shade = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.58, 'rgba(4,6,24,0.04)');
  shade.addColorStop(1, 'rgba(4,6,24,0.46)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(x, y, radius - 0.8, 0, TAU);
  ctx.stroke();

  // Front half of the main orbit for depth.
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.36);
  ctx.strokeStyle = 'rgba(238,213,154,0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 2.08, radius * 0.7, 0, 0.08, Math.PI - 0.08);
  ctx.stroke();
  ctx.restore();
}

function ridgeHeight(x: number, baseY: number, amp: number, phase: number): number {
  return (
    baseY -
    amp *
      (0.52 * Math.abs(Math.sin(x * 0.0085 + phase)) +
        0.3 * Math.abs(Math.sin(x * 0.021 + phase * 2.1)) +
        0.16 * Math.abs(Math.sin(x * 0.041 + phase * 0.7)))
  );
}

function drawRidge(
  ctx: CanvasRenderingContext2D,
  w: number,
  baseY: number,
  peakBase: number,
  amp: number,
  phase: number,
  color: string,
  haze: string,
): void {
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  for (let x = 0; x <= w; x += 10) {
    ctx.lineTo(x, ridgeHeight(x, peakBase, amp, phase));
  }
  ctx.lineTo(w, baseY);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, peakBase - amp, 0, baseY);
  g.addColorStop(0, color);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.fill();

  ctx.strokeStyle = rgba(haze, 0.16);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 10) {
    const y = ridgeHeight(x, peakBase, amp, phase);
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawRidgeRuins(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  phase: number,
  ridgeBase: number,
  ridgeAmp: number,
): void {
  const towers: Array<{ x: number; height: number; width: number; broken: boolean }> = [
    { x: 116, height: 88, width: 26, broken: true },
    { x: 616, height: 72, width: 30, broken: false },
  ];
  ctx.save();
  for (const tower of towers) {
    const half = tower.width / 2;
    // Sit the ruin on the lower of its two ridge edges, sunk slightly into the
    // hill, so no corner hangs in the air on a slope.
    const ridgeY = Math.max(
      ridgeHeight(tower.x - half - 4, ridgeBase, ridgeAmp, phase),
      ridgeHeight(tower.x + half + 4, ridgeBase, ridgeAmp, phase),
    );
    const baseY = ridgeY + 6;
    const topY = baseY - tower.height;
    ctx.fillStyle = theme.mountainNear;

    // Rock skirt: widens from the ruin down into the ridge fill, so the
    // building always reads as part of the dark hill it stands on.
    // The ridge fill ends at ridgeBase, so the skirt merges with it there.
    const skirtBottom = ridgeBase;
    const skirt = Math.max(0, skirtBottom - baseY);
    const flare = Math.min(16, 5 + skirt * 0.22);
    polygonPath(ctx, [
      [tower.x - half, baseY - 6],
      [tower.x - half - flare * 0.5, baseY + skirt * 0.3],
      [tower.x - half - flare, skirtBottom],
      [tower.x + half + flare, skirtBottom],
      [tower.x + half + flare * 0.45, baseY + skirt * 0.35],
      [tower.x + half, baseY - 6],
    ]);
    ctx.fill();

    ctx.fillRect(tower.x - half, topY, tower.width, tower.height);

    if (tower.broken) {
      // Broken crown.
      ctx.beginPath();
      ctx.moveTo(tower.x - tower.width / 2, topY);
      ctx.lineTo(tower.x - tower.width / 2, topY - 10);
      ctx.lineTo(tower.x - tower.width * 0.25, topY - 10);
      ctx.lineTo(tower.x - tower.width * 0.25, topY - 3);
      ctx.lineTo(tower.x + tower.width * 0.1, topY - 3);
      ctx.lineTo(tower.x + tower.width * 0.1, topY);
      ctx.closePath();
      ctx.fill();
    } else {
      polygonPath(ctx, [
        [tower.x - tower.width / 2 - 4, topY],
        [tower.x, topY - 36],
        [tower.x + tower.width / 2 + 4, topY],
      ]);
      ctx.fill();
    }
    // Warm windows.
    ctx.fillStyle = rgba('#ffd792', 0.55);
    ctx.fillRect(tower.x - 2.5, topY + 20, 5, 9);
    ctx.fillRect(tower.x - 10, topY + 48, 4, 7);
    ctx.fillRect(tower.x + 5, topY + 50, 4, 7);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Stage motifs (background silhouette families)                       */
/* ------------------------------------------------------------------ */

/** Y of the ridge line under a structure of half-width `half`. */
function ridgeGroundY(
  x: number,
  half: number,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
): number {
  return (
    Math.max(
      ridgeHeight(x - half - 4, ridgeBase, ridgeAmp, phase),
      ridgeHeight(x + half + 4, ridgeBase, ridgeAmp, phase),
    ) + 6
  );
}

/** Rock skirt that merges a structure into the dark near ridge. */
function motifSkirt(
  ctx: CanvasRenderingContext2D,
  x: number,
  half: number,
  baseY: number,
  ridgeBase: number,
): void {
  const skirt = Math.max(0, ridgeBase - baseY);
  if (skirt <= 0) return;
  const flare = Math.min(18, 5 + skirt * 0.24);
  polygonPath(ctx, [
    [x - half, baseY - 4],
    [x - half - flare * 0.4, baseY + skirt * 0.35],
    [x - half - flare, ridgeBase],
    [x + half + flare, ridgeBase],
    [x + half + flare * 0.4, baseY + skirt * 0.35],
    [x + half, baseY - 4],
  ]);
  ctx.fill();
}

function drawStageMotif(
  ctx: CanvasRenderingContext2D,
  motif: StageMotif,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  stageIndex: number,
  time: number,
): void {
  if (motif === 'classic') {
    drawRidgeRuins(ctx, theme, phase, ridgeBase, ridgeAmp);
    return;
  }
  const rng = seededRandom(5100 + stageIndex * 97);
  ctx.save();
  switch (motif) {
    case 'arches':
      drawArchRuins(ctx, theme, ridgeBase, ridgeAmp, phase, rng, time);
      break;
    case 'spires':
      drawSpireRuins(ctx, theme, ridgeBase, ridgeAmp, phase, rng, time);
      break;
    case 'pillars':
      drawPillarRuins(ctx, theme, ridgeBase, ridgeAmp, phase, rng);
      break;
    case 'crystals':
      drawCrystalGroves(ctx, theme, ridgeBase, ridgeAmp, phase, rng, time);
      break;
    case 'statues':
      drawStatueGuards(ctx, theme, ridgeBase, ridgeAmp, phase, rng, time);
      break;
  }
  ctx.restore();
}

function drawArchRuins(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  rng: () => number,
  time: number,
): void {
  const dark = theme.mountainNear;
  const sites = [
    { x: 104 + rng() * 16, w: 58, h: 92 + rng() * 18, broken: false },
    { x: 594 + rng() * 16, w: 74, h: 78 + rng() * 18, broken: true },
    { x: 196 + rng() * 10, w: 34, h: 48 + rng() * 12, broken: true },
  ];
  const pulse = 0.5 + 0.2 * Math.sin(time * 1.3);
  for (const site of sites) {
    const half = site.w / 2;
    const baseY = ridgeGroundY(site.x, half, ridgeBase, ridgeAmp, phase);
    const topY = baseY - site.h;
    const springY = topY + site.h * 0.36;
    const pier = Math.max(6, site.w * 0.2);

    ctx.fillStyle = dark;
    motifSkirt(ctx, site.x, half, baseY, ridgeBase);

    // Piers.
    ctx.fillRect(site.x - half, springY, pier, baseY - springY + 4);
    ctx.fillRect(site.x + half - pier, springY, pier, baseY - springY + 4);
    // Pointed arch, intact or snapped off.
    ctx.beginPath();
    ctx.moveTo(site.x - half - 2, springY + 2);
    if (site.broken) {
      ctx.quadraticCurveTo(site.x - half * 0.78, topY + 2, site.x - half * 0.2, topY);
      ctx.lineTo(site.x - half * 0.06, topY + site.h * 0.18);
      ctx.lineTo(site.x - half * 0.3, topY + site.h * 0.14);
      ctx.lineTo(site.x - half * 0.3, topY + site.h * 0.3);
    } else {
      ctx.quadraticCurveTo(site.x - half * 0.82, topY - 4, site.x, topY - 8);
      ctx.quadraticCurveTo(site.x + half * 0.82, topY - 4, site.x + half + 2, springY + 2);
      ctx.lineTo(site.x + half - pier, springY + 2);
      ctx.quadraticCurveTo(site.x + half * 0.6, topY + site.h * 0.16, site.x, topY + site.h * 0.12);
      ctx.quadraticCurveTo(site.x - half * 0.6, topY + site.h * 0.16, site.x - half + pier, springY + 2);
    }
    ctx.closePath();
    ctx.fill();

    // Soft rim light on the arch edge.
    ctx.strokeStyle = rgba(theme.mountainFar, 0.8);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(site.x + half - pier, springY);
    if (!site.broken) {
      ctx.quadraticCurveTo(site.x + half * 0.6, topY + site.h * 0.16, site.x, topY + site.h * 0.12);
      ctx.stroke();
    }

    if (!site.broken) {
      // Glowing lancet window inside the arch.
      const gw = site.w * 0.24;
      const gh = site.h * 0.3;
      ctx.save();
      ctx.shadowColor = theme.accent;
      ctx.shadowBlur = 12;
      roundRectPath(ctx, site.x - gw / 2, topY + site.h * 0.44, gw, gh, gw / 2);
      ctx.fillStyle = rgba(theme.accent, pulse);
      ctx.fill();
      ctx.restore();
    } else {
      // One small lit window in the broken wall.
      ctx.fillStyle = rgba(theme.accentSoft, 0.35 + pulse * 0.3);
      ctx.fillRect(site.x - pier * 0.25, springY + 12, 3, 8);
    }
  }
}

function drawSpireRuins(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  rng: () => number,
  time: number,
): void {
  const dark = theme.mountainNear;
  const clusters = [
    { x: 112, spread: 46, scale: 1 },
    { x: 606, spread: 54, scale: 0.92 },
  ];
  for (const cluster of clusters) {
    for (let i = 0; i < 3; i++) {
      const cx = cluster.x + (i - 1) * cluster.spread * 0.62 + (rng() - 0.5) * 10;
      const height = (i === 1 ? 132 : 58 + rng() * 26) * cluster.scale;
      const half = (i === 1 ? 16 : 11) + rng() * 3;
      const baseY = ridgeGroundY(cx, half, ridgeBase, ridgeAmp, phase);
      const lean = (i - 1) * 8 + (rng() - 0.5) * 6;
      ctx.fillStyle = dark;
      motifSkirt(ctx, cx, half, baseY, ridgeBase);
      polygonPath(ctx, [
        [cx - half, baseY + 2],
        [cx - half * 0.46 + lean * 0.3, baseY - height * 0.66],
        [cx + lean, baseY - height],
        [cx + half * 0.5 + lean * 0.4, baseY - height * 0.6],
        [cx + half, baseY + 2],
      ]);
      ctx.fill();
      ctx.strokeStyle = rgba(theme.mountainFar, 0.75);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + half * 0.5 + lean * 0.4, baseY - height * 0.6);
      ctx.lineTo(cx + lean, baseY - height);
      ctx.stroke();
      if (i === 1) {
        const beacon = 0.28 + 0.1 * Math.sin(time * 1.9 + cluster.x);
        const tipY = baseY - height;
        drawGlow(ctx, cx + lean, tipY - 2, 18, theme.accent, beacon);
        drawDiamond(ctx, cx + lean, tipY - 4, 2.6, 4.4, rgba(theme.accentSoft, 0.88));
      }
    }
  }
}

function drawPillarRuins(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  rng: () => number,
): void {
  const dark = theme.mountainNear;
  const groups = [
    [92, 132, 172],
    [560, 600, 642],
  ];
  for (const group of groups) {
    for (let i = 0; i < group.length; i++) {
      const cx = group[i] + (rng() - 0.5) * 8;
      const half = 8;
      const height = i === 0 ? 48 + rng() * 10 : i === 1 ? 76 + rng() * 14 : 40 + rng() * 12;
      const baseY = ridgeGroundY(cx, half, ridgeBase, ridgeAmp, phase);
      const topY = baseY - height;
      ctx.fillStyle = dark;
      motifSkirt(ctx, cx, half + 2, baseY, ridgeBase);
      // Plinth.
      ctx.fillRect(cx - half - 5, baseY - 8, half * 2 + 10, 10);
      // Shaft.
      ctx.fillRect(cx - half, topY, half * 2, height - 6);
      if (height > 64) {
        // Intact capital.
        ctx.fillRect(cx - half - 4, topY - 5, half * 2 + 8, 7);
        ctx.fillRect(cx - half - 6, topY - 10, half * 2 + 12, 5);
      } else {
        // Broken crown.
        ctx.beginPath();
        ctx.moveTo(cx - half, topY + 1);
        ctx.lineTo(cx - half * 0.5, topY - 5);
        ctx.lineTo(cx + half * 0.1, topY - 1);
        ctx.lineTo(cx + half * 0.6, topY - 6);
        ctx.lineTo(cx + half, topY + 1);
        ctx.closePath();
        ctx.fill();
      }
      // Fluting lines.
      ctx.fillStyle = rgba(theme.mountainFar, 0.7);
      for (const fx of [-4, 0, 4]) {
        ctx.fillRect(cx + fx - 0.8, topY + 4, 1.6, Math.max(6, height - 16));
      }
    }
  }
  // Fallen column drum on the ridge between the groups.
  const fx = 250 + rng() * 14;
  const fy = ridgeGroundY(fx, 24, ridgeBase, ridgeAmp, phase);
  ctx.save();
  ctx.translate(fx, fy - 5);
  ctx.rotate(-0.06);
  ctx.fillStyle = dark;
  ctx.fillRect(-26, -7, 52, 12);
  ctx.fillRect(-30, -8, 6, 14);
  ctx.fillRect(24, -8, 6, 14);
  ctx.fillStyle = rgba(theme.mountainFar, 0.7);
  ctx.fillRect(-20, -4, 40, 1.6);
  ctx.restore();
}

function drawCrystalGroves(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  rng: () => number,
  time: number,
): void {
  const clusters = [
    { x: 106, spread: 54, height: 1 },
    { x: 610, spread: 62, height: 0.92 },
  ];
  for (const cluster of clusters) {
    for (let i = 0; i < 5; i++) {
      const t = i / 4;
      const cx = cluster.x + (t - 0.5) * cluster.spread + (rng() - 0.5) * 10;
      const half = 8 + rng() * 6;
      const height = (28 + rng() * 46 + (i === 2 ? 30 : 0)) * cluster.height;
      const baseY = ridgeGroundY(cx, half, ridgeBase, ridgeAmp, phase);
      const lean = (t - 0.5) * 26 + (rng() - 0.5) * 8;
      const tipX = cx + lean;
      const tipY = baseY - height;
      const grad = ctx.createLinearGradient(cx, baseY, tipX, tipY);
      grad.addColorStop(0, theme.mountainNear);
      grad.addColorStop(0.55, theme.mountainFar);
      grad.addColorStop(1, rgba(theme.accent, 0.72));
      polygonPath(ctx, [
        [cx - half, baseY + 3],
        [cx - half * 0.7 + lean * 0.35, baseY - height * 0.5],
        [tipX, tipY],
        [cx + half * 0.8 + lean * 0.4, baseY - height * 0.42],
        [cx + half, baseY + 3],
      ]);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = rgba(theme.accentSoft, 0.3);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      // Bright facet line with a slow shimmer.
      const shimmer = 0.34 + 0.16 * Math.sin(time * 1.7 + i * 1.3);
      ctx.strokeStyle = rgba(theme.accentSoft, shimmer);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + half * 0.18, baseY + 1);
      ctx.lineTo(tipX, tipY + 4);
      ctx.stroke();
      if (i === 2) {
        drawGlow(ctx, tipX, tipY + 5, 24, theme.accent, 0.22 + 0.08 * Math.sin(time * 2 + cluster.x));
      }
    }
  }
}

function drawStatueGuards(
  ctx: CanvasRenderingContext2D,
  theme: StageTheme,
  ridgeBase: number,
  ridgeAmp: number,
  phase: number,
  rng: () => number,
  time: number,
): void {
  const dark = theme.mountainNear;
  const guards = [
    { x: 112 + rng() * 10, scale: 1, broken: false, side: 1 },
    { x: 606 + rng() * 10, scale: 0.94, broken: true, side: -1 },
  ];
  for (const g of guards) {
    const s = g.scale;
    const half = 28 * s;
    const baseY = ridgeGroundY(g.x, half, ridgeBase, ridgeAmp, phase);
    ctx.fillStyle = dark;
    motifSkirt(ctx, g.x, half, baseY, ridgeBase);
    // Pedestal.
    ctx.fillRect(g.x - half, baseY - 20 * s, half * 2, 24 * s);
    ctx.fillRect(g.x - half - 4 * s, baseY - 27 * s, half * 2 + 8 * s, 8 * s);
    // Robed body.
    const bodyBottom = baseY - 27 * s;
    const bodyTop = bodyBottom - 62 * s;
    ctx.beginPath();
    ctx.moveTo(g.x - 13 * s, bodyBottom);
    ctx.lineTo(g.x - 16 * s, bodyTop + 22 * s);
    ctx.quadraticCurveTo(g.x - 15 * s, bodyTop + 2 * s, g.x - 7 * s, bodyTop - 2 * s);
    ctx.lineTo(g.x + 7 * s, bodyTop - 2 * s);
    ctx.quadraticCurveTo(g.x + 15 * s, bodyTop + 2 * s, g.x + 16 * s, bodyTop + 22 * s);
    ctx.lineTo(g.x + 13 * s, bodyBottom);
    ctx.closePath();
    ctx.fill();
    // Hooded head.
    ctx.beginPath();
    ctx.ellipse(g.x, bodyTop - 9 * s, 8.5 * s, 10 * s, 0, 0, TAU);
    ctx.fill();
    if (!g.broken) {
      // Crowned hood peak.
      polygonPath(ctx, [
        [g.x - 8 * s, bodyTop - 15 * s],
        [g.x, bodyTop - 31 * s],
        [g.x + 8 * s, bodyTop - 15 * s],
      ]);
      ctx.fill();
    }
    // Great blade held point-down on the outer side.
    const bx = g.x + g.side * 23 * s;
    const bladeLen = g.broken ? 30 : 74;
    polygonPath(ctx, [
      [bx, bodyTop - 8 * s],
      [bx + g.side * 5 * s, bodyTop + 4 * s],
      [bx + g.side * 3.4 * s, bodyTop + bladeLen * s * 0.82],
      [bx, bodyTop + bladeLen * s],
      [bx - g.side * 3.4 * s, bodyTop + bladeLen * s * 0.82],
      [bx - g.side * 1.4 * s, bodyTop + 4 * s],
    ]);
    ctx.fill();
    // Crossguard and the arm that holds the hilt.
    ctx.fillRect(bx - 10 * s, bodyTop + 6 * s, 20 * s, 4.5 * s);
    ctx.fillRect(g.side > 0 ? g.x + 8 * s : g.x - 24 * s, bodyTop + 14 * s, 16 * s, 7 * s);
    // Rim light along the inner edge.
    ctx.strokeStyle = rgba(theme.mountainFar, 0.78);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(g.x - g.side * 14.5 * s, bodyBottom - 4);
    ctx.lineTo(g.x - g.side * 13.5 * s, bodyTop + 20 * s);
    ctx.stroke();
    if (!g.broken) {
      drawGlow(ctx, g.x, bodyTop - 9 * s, 13 * s, theme.accent, 0.28 + 0.1 * Math.sin(time * 2.1));
      ctx.fillStyle = rgba(theme.accentSoft, 0.85);
      ctx.fillRect(g.x - 4.6 * s, bodyTop - 10.4 * s, 3 * s, 2.4 * s);
      ctx.fillRect(g.x + 1.6 * s, bodyTop - 10.4 * s, 3 * s, 2.4 * s);
    } else {
      // Faint glow at the snapped collar where the statue has cracked.
      ctx.fillStyle = rgba(theme.accent, 0.35 + 0.12 * Math.sin(time * 1.6));
      ctx.fillRect(g.x - 5 * s, bodyTop - 2 * s, 10 * s, 2.4 * s);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Ambient weather                                                     */
/* ------------------------------------------------------------------ */

function weatherHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawWeather(
  ctx: CanvasRenderingContext2D,
  w: number,
  wallTop: number,
  theme: StageTheme,
  time: number,
  stageIndex: number,
  weather: StageWeather,
): void {
  const seed = stageIndex * 17.13 + 3.7;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, wallTop + 4);
  ctx.clip();

  if (weather === 'rain') {
    ctx.lineCap = 'round';
    for (let i = 0; i < 56; i++) {
      const h1 = weatherHash(seed + i * 1.37);
      const h2 = weatherHash(seed + i * 2.71 + 5.3);
      const h3 = weatherHash(seed + i * 4.19 + 9.7);
      const span = w + 160;
      const x = (((h1 * span - time * (170 + h3 * 130)) % span) + span) % span - 80;
      const y = ((h2 * wallTop + time * (520 + h3 * 240)) % (wallTop + 60)) - 30;
      const len = 14 + h3 * 18;
      ctx.strokeStyle = rgba(i % 4 === 0 ? theme.accentSoft : theme.haze, 0.12 + h2 * 0.16);
      ctx.lineWidth = 1 + h3 * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.24, y + len);
      ctx.stroke();
    }
  } else if (weather === 'snow') {
    for (let i = 0; i < 46; i++) {
      const h1 = weatherHash(seed + i * 1.91);
      const h2 = weatherHash(seed + i * 3.13 + 4.1);
      const h3 = weatherHash(seed + i * 5.43 + 8.7);
      const x = (h1 * w + Math.sin(time * (0.5 + h3 * 0.5) + i * 1.7) * 26 + w) % w;
      const y = ((h2 * wallTop + time * (26 + h3 * 38)) % (wallTop + 20)) - 10;
      const radius = 1.3 + h3 * 1.7;
      ctx.fillStyle = rgba(i % 5 === 0 ? theme.accentSoft : '#f2f7ff', 0.3 + h2 * 0.4);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    }
  } else if (weather === 'ash') {
    for (let i = 0; i < 48; i++) {
      const h1 = weatherHash(seed + i * 1.61);
      const h2 = weatherHash(seed + i * 2.87 + 3.9);
      const h3 = weatherHash(seed + i * 4.73 + 7.1);
      const x = (h1 * w + Math.sin(time * (0.35 + h3 * 0.4) + i * 2.3) * 34 + w) % w;
      const y = ((h2 * wallTop + time * (16 + h3 * 30)) % (wallTop + 20)) - 10;
      const radius = 1 + h3 * 1.5;
      ctx.fillStyle =
        i % 7 === 0
          ? rgba('#ffb35c', 0.35 + h2 * 0.3)
          : rgba(i % 3 === 0 ? theme.haze : '#cfc6c0', 0.16 + h2 * 0.24);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    }
  } else if (weather === 'embers') {
    for (let i = 0; i < 38; i++) {
      const h1 = weatherHash(seed + i * 1.83);
      const h2 = weatherHash(seed + i * 3.29 + 2.7);
      const h3 = weatherHash(seed + i * 5.11 + 6.3);
      const x = (h1 * w + Math.sin(time * (0.7 + h3 * 0.6) + i * 1.9) * 22 + w) % w;
      const y = wallTop - ((h2 * wallTop + time * (24 + h3 * 42)) % (wallTop + 20)) + 10;
      const radius = 1.1 + h3 * 1.6;
      const twinkle = 0.45 + 0.4 * Math.sin(time * (2 + h3 * 3) + i * 2.4);
      if (i % 2 === 0) {
        drawGlow(ctx, x, y, radius * 5, i % 3 === 0 ? '#ffd166' : theme.accent, 0.16 * twinkle);
      }
      ctx.fillStyle = rgba(i % 3 === 0 ? '#ffe6a8' : theme.accentSoft, 0.5 + 0.35 * twinkle);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
    }
  } else if (weather === 'motes') {
    for (let i = 0; i < 36; i++) {
      const h1 = weatherHash(seed + i * 1.53);
      const h2 = weatherHash(seed + i * 3.41 + 5.7);
      const h3 = weatherHash(seed + i * 5.87 + 9.1);
      const x = (h1 * w + Math.sin(time * (0.18 + h3 * 0.22) + i * 1.3) * 44 + w) % w;
      const y = h2 * wallTop + Math.sin(time * (0.3 + h3 * 0.3) + i * 2.1) * 18;
      const radius = 1.2 + h3 * 2.4;
      const twinkle = 0.35 + 0.35 * Math.sin(time * (0.9 + h3) + i * 2.7);
      if (i % 2 === 0) drawGlow(ctx, x, y, radius * 4.5, theme.accent, 0.1 + 0.08 * twinkle);
      ctx.fillStyle = rgba(i % 6 === 0 ? theme.accent : theme.accentSoft, 0.18 + 0.24 * Math.max(0, twinkle));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
      if (i % 9 === 0) drawDiamond(ctx, x, y, radius * 1.1, radius * 3, rgba(theme.accentSoft, 0.22));
    }
  }
  ctx.restore();
}

function drawLightIsland(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  time: number,
  theme: StageTheme,
): void {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 0.4) * 3);
  ctx.scale(scale, scale);
  const g = ctx.createLinearGradient(0, -18, 0, 26);
  g.addColorStop(0, theme.mountainFar);
  g.addColorStop(1, theme.mountainNear);
  ctx.fillStyle = g;
  polygonPath(ctx, [
    [-42, -6],
    [-22, -16],
    [16, -14],
    [46, -4],
    [26, 8],
    [8, 28],
    [-4, 12],
    [-24, 10],
  ]);
  ctx.fill();
  // Little shrine silhouette.
  ctx.fillStyle = theme.mountainNear;
  ctx.fillRect(-14, -34, 16, 22);
  polygonPath(ctx, [
    [-19, -34],
    [-6, -52],
    [7, -34],
  ]);
  ctx.fill();
  drawGlow(ctx, -6, -24, 18, theme.accent, 0.35);
  ctx.fillStyle = rgba(theme.accent, 0.9);
  ctx.fillRect(-8, -28, 4, 8);
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Wall and tower details                                              */
/* ------------------------------------------------------------------ */

function drawRune(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  index: number,
  color: string,
  glowColor: string,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = 10;
  switch (index % 4) {
    case 0:
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.15);
      ctx.lineTo(s * 0.8, 0);
      ctx.lineTo(0, s * 1.15);
      ctx.lineTo(-s * 0.8, 0);
      ctx.closePath();
      ctx.moveTo(0, -s * 0.5);
      ctx.lineTo(0, s * 0.5);
      ctx.stroke();
      break;
    case 1:
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.85, 0, TAU);
      ctx.moveTo(-s * 0.42, s * 0.25);
      ctx.lineTo(0, -s * 0.45);
      ctx.lineTo(s * 0.42, s * 0.25);
      ctx.stroke();
      break;
    case 2:
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.9, s * 0.75);
      ctx.lineTo(-s * 0.9, s * 0.75);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, s * 0.12, 2.2, 0, TAU);
      ctx.fill();
      break;
    default:
      ctx.beginPath();
      ctx.moveTo(-s * 0.9, -s * 0.8);
      ctx.lineTo(0, -s * 0.2);
      ctx.lineTo(s * 0.9, -s * 0.8);
      ctx.moveTo(-s * 0.9, s * 0.2);
      ctx.lineTo(0, s * 0.8);
      ctx.lineTo(s * 0.9, s * 0.2);
      ctx.stroke();
      break;
  }
  ctx.restore();
}

function drawCrack(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dir: number,
  alpha: number,
  length: number,
): void {
  const seg = 26 * length;
  ctx.strokeStyle = rgba('#040716', 0.8 * alpha);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - dir * seg * 0.35, y + seg * 0.55);
  ctx.lineTo(x + dir * seg * 0.12, y + seg);
  ctx.lineTo(x - dir * seg * 0.3, y + seg * 1.45);
  ctx.lineTo(x - dir * seg * 0.05, y + seg * 1.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - dir * seg * 0.35, y + seg * 0.55);
  ctx.lineTo(x - dir * seg * 0.9, y + seg * 0.95);
  ctx.lineTo(x - dir * seg * 1.05, y + seg * 1.4);
  ctx.stroke();

  ctx.strokeStyle = rgba('#ffffff', 0.1 * alpha);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x + 2.5, y + 2);
  ctx.lineTo(x - dir * seg * 0.35 + 2.5, y + seg * 0.55 + 2);
  ctx.lineTo(x + dir * seg * 0.12 + 2.5, y + seg + 2);
  ctx.stroke();
}

function drawArchedWindow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  w: number,
  h: number,
  light: string,
  glow: string,
): void {
  roundRectPath(ctx, cx - w / 2 - 1.6, topY - 1.6, w + 3.2, h + 3.2, w / 2 + 1.6);
  ctx.fillStyle = 'rgba(8,8,24,0.82)';
  ctx.fill();

  const g = ctx.createLinearGradient(0, topY, 0, topY + h);
  g.addColorStop(0, light);
  g.addColorStop(1, glow);
  ctx.save();
  ctx.shadowColor = glow;
  ctx.shadowBlur = 12;
  roundRectPath(ctx, cx - w / 2, topY, w, h, w / 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(20,16,40,0.5)';
  ctx.fillRect(cx - 0.8, topY + 2, 1.6, h - 4);
  ctx.fillRect(cx - w / 2 + 1.5, topY + h * 0.55, w - 3, 1.4);
}

function drawBanner(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  w: number,
  h: number,
  sway: number,
  theme?: StageTheme,
): void {
  const topColor = theme?.bannerTop ?? '#932f4b';
  const bottomColor = theme?.bannerBottom ?? '#451226';
  const trimColor = theme?.bannerTrim ?? '#f0d18a';
  const g = ctx.createLinearGradient(0, topY, 0, topY + h);
  g.addColorStop(0, topColor);
  g.addColorStop(1, bottomColor);
  ctx.beginPath();
  ctx.moveTo(x - w / 2, topY);
  ctx.lineTo(x + w / 2, topY);
  ctx.lineTo(x + w / 2, topY + h - 11);
  ctx.lineTo(x + sway, topY + h + 3);
  ctx.lineTo(x - w / 2, topY + h - 11);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(4,6,20,0.62)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.fillStyle = rgba(trimColor, 0.9);
  ctx.fillRect(x - w / 2 - 1.5, topY, w + 3, 4);
  // Fold shadow.
  ctx.fillStyle = 'rgba(4,6,20,0.18)';
  ctx.fillRect(x - 1, topY + 4, 3, h - 16);
  // Gold emblem.
  drawDiamond(ctx, x + sway * 0.35, topY + h * 0.46, 4.2, 6, trimColor);
}
