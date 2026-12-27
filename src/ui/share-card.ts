/**
 * Shareable run-summary image. Draws a 1080x1350 PNG with Canvas 2D only.
 * No external images, fonts, or assets are used.
 */

import type { RunCardDamage, RunCardSnapshot, RunCardSpell } from '../game/types';

export type ShareCardSpell = RunCardSpell;

export type ShareCardDamage = RunCardDamage;

/** Run summary snapshot plus the optional frame color of the equipped Bastion style. */
export interface ShareCardData extends RunCardSnapshot {
  frameColor?: string;
}

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

const W = SHARE_CARD_WIDTH;
const H = SHARE_CARD_HEIGHT;
const M = 64;
const CW = W - M * 2;
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

const GOLD = '#e7c780';
const GOLD_BRIGHT = '#ffd166';
const TEXT = '#f8f0df';
const MUTED = '#aab3d6';
const DIM = '#7f8ab0';

type Rgb = [number, number, number];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function hexToRgb(hex: string): Rgb {
  const value = typeof hex === 'string' ? hex.trim() : '';
  const short = /^#([0-9a-f]{3})$/i.exec(value);
  if (short) {
    const h = short[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
  }
  const long = /^#([0-9a-f]{6})$/i.exec(value);
  if (long) {
    const h = long[1];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  return [231, 199, 128];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.min(1, Math.max(0, alpha))})`;
}

function rgbaRgb(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${Math.min(1, Math.max(0, alpha))})`;
}

function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toLocaleString('en-US');
}

function formatPercent(share: number): string {
  const safe = Number.isFinite(share) ? clamp01(share) : 0;
  return `${Math.round(safe * 100)}%`;
}

/* ------------------------------------------------------------------ */
/* Path + text helpers                                                 */
/* ------------------------------------------------------------------ */

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  stroke: string,
  lineWidth: number,
): void {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

/** Shortens text with an ellipsis so it never draws wider than maxWidth. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${chars.slice(0, mid).join('').trimEnd()}…`;
    if (ctx.measureText(candidate).width <= maxWidth) low = mid;
    else high = mid - 1;
  }
  return low <= 0 ? '…' : `${chars.slice(0, low).join('').trimEnd()}…`;
}

/** Draws text with extra letter spacing using the current font and fillStyle. */
function drawTracked(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tracking: number,
  align: 'left' | 'center' | 'right',
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, chars.length - 1);
  let cursor = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + tracking;
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Background + frame                                                  */
/* ------------------------------------------------------------------ */

function outcomeRgb(data: ShareCardData): Rgb {
  if (data.endless) return [162, 138, 255];
  return data.outcome === 'victory' ? [231, 199, 128] : [255, 120, 145];
}

/** Frame accent of the equipped Bastion style, or the classic gold. */
function frameColor(data: ShareCardData): string {
  const value = typeof data.frameColor === 'string' ? data.frameColor.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : GOLD;
}

function drawBackground(ctx: CanvasRenderingContext2D, data: ShareCardData): void {
  const rgb = outcomeRgb(data);
  const frame = frameColor(data);

  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, '#0c1339');
  base.addColorStop(0.45, '#0d1540');
  base.addColorStop(1, '#050817');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Soft glow behind the emblem and title.
  const glow = ctx.createRadialGradient(W / 2, 250, 0, W / 2, 250, 720);
  glow.addColorStop(0, rgbaRgb(rgb, 0.26));
  glow.addColorStop(0.55, rgbaRgb(rgb, 0.07));
  glow.addColorStop(1, rgbaRgb(rgb, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 900);

  // Lower accent glow so the bottom panels do not sit on flat color.
  const lower = ctx.createRadialGradient(140, 1150, 0, 140, 1150, 680);
  lower.addColorStop(0, 'rgba(92,82,220,0.20)');
  lower.addColorStop(1, 'rgba(92,82,220,0)');
  ctx.fillStyle = lower;
  ctx.fillRect(0, 500, W, H - 500);

  if (data.endless) {
    const teal = ctx.createRadialGradient(930, 1030, 0, 930, 1030, 520);
    teal.addColorStop(0, 'rgba(110,231,224,0.13)');
    teal.addColorStop(1, 'rgba(110,231,224,0)');
    ctx.fillStyle = teal;
    ctx.fillRect(380, 500, W - 380, H - 500);
  }

  // Sparse, deterministic star field.
  let seed = 0x2f6e2b1;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 56; i++) {
    const starX = next() * W;
    const starY = 36 + next() * 860;
    const radius = 0.9 + next() * 1.8;
    const alpha = 0.05 + next() * 0.14;
    ctx.fillStyle = i % 4 === 0 ? `rgba(231,199,128,${alpha.toFixed(3)})` : `rgba(226,232,255,${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(starX, starY, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Frames (tinted by the equipped Bastion style).
  strokeRoundRect(ctx, 22, 22, W - 44, H - 44, 44, rgba(frame, 0.36), 3);
  strokeRoundRect(ctx, 34, 34, W - 68, H - 68, 34, rgba(frame, 0.12), 1.5);

  // Corner accents.
  ctx.save();
  ctx.strokeStyle = rgba(frame, 0.7);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  const corners: Array<[number, number, number, number]> = [
    [54, 104, 54, 60],
    [54, 54, 98, 54],
    [W - 54, 104, W - 54, 60],
    [W - 54, 54, W - 98, 54],
  ];
  for (const [x1, y1, x2, y2] of corners) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, data: ShareCardData): void {
  const rgb = outcomeRgb(data);
  ctx.save();

  // Halo.
  const halo = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 2.5);
  halo.addColorStop(0, rgbaRgb(rgb, 0.3));
  halo.addColorStop(1, rgbaRgb(rgb, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 2.5, 0, Math.PI * 2);
  ctx.fill();

  // Outer thin ring.
  ctx.strokeStyle = rgbaRgb(rgb, 0.28);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
  ctx.stroke();

  // Main disc.
  const disc = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  disc.addColorStop(0, rgbaRgb(rgb, 0.34));
  disc.addColorStop(1, 'rgba(10,14,38,0.96)');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgbaRgb(rgb, 0.86);
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (data.endless) {
    const runeGradient = ctx.createLinearGradient(cx - 22, cy - 22, cx + 22, cy + 22);
    runeGradient.addColorStop(0, '#9be7ff');
    runeGradient.addColorStop(1, '#c7a6ff');
    ctx.strokeStyle = runeGradient;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 23);
    ctx.lineTo(cx + 21, cy);
    ctx.lineTo(cx, cy + 23);
    ctx.lineTo(cx - 21, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#7ce7e0';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx, cy + 9);
    ctx.lineTo(cx - 8, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffe6a8';
    for (const [dx, dy] of [
      [0, -23],
      [21, 0],
      [0, 23],
      [-21, 0],
    ] as Array<[number, number]>) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (data.outcome === 'victory') {
    // Crown.
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.beginPath();
    ctx.moveTo(cx - 21, cy + 11);
    ctx.lineTo(cx - 25, cy - 13);
    ctx.lineTo(cx - 9, cy - 1);
    ctx.lineTo(cx, cy - 19);
    ctx.lineTo(cx + 9, cy - 1);
    ctx.lineTo(cx + 25, cy - 13);
    ctx.lineTo(cx + 21, cy + 11);
    ctx.closePath();
    ctx.fill();
    fillRoundRect(ctx, cx - 22, cy + 11, 44, 8, 3.5, '#e2b45c');
    ctx.fillStyle = '#fff0c4';
    for (const [dx, dy] of [
      [-25, -13],
      [0, -19],
      [25, -13],
    ] as Array<[number, number]>) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Broken shield.
    ctx.fillStyle = rgba('#ff98a8', 0.2);
    ctx.strokeStyle = '#ff9cab';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 22);
    ctx.lineTo(cx + 20, cy - 14);
    ctx.lineTo(cx + 20, cy + 2);
    ctx.quadraticCurveTo(cx + 18, cy + 16, cx, cy + 24);
    ctx.quadraticCurveTo(cx - 18, cy + 16, cx - 20, cy + 2);
    ctx.lineTo(cx - 20, cy - 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#ffd0d8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - 16);
    ctx.lineTo(cx - 4, cy - 5);
    ctx.lineTo(cx + 5, cy + 1);
    ctx.lineTo(cx - 2, cy + 15);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

interface Chip {
  text: string;
  color: string;
  isOath: boolean;
}

interface ChipPlacement {
  chip: Chip;
  x: number;
  width: number;
}

function layoutChips(
  ctx: CanvasRenderingContext2D,
  chips: Chip[],
  maxWidth: number,
  gap: number,
): ChipPlacement[][] {
  if (chips.length === 0) return [];
  ctx.save();
  ctx.font = `700 22px ${SANS}`;
  const widths = chips.map((chip) => {
    const textW = ctx.measureText(chip.text).width;
    return 18 * 2 + (chip.isOath ? 20 : 0) + Math.min(textW, maxWidth - 56);
  });
  ctx.restore();

  const rows: Array<Array<{ chip: Chip; width: number }>> = [];
  let row: Array<{ chip: Chip; width: number }> = [];
  let rowWidth = 0;
  for (let i = 0; i < chips.length; i++) {
    const width = Math.min(widths[i], maxWidth);
    const needed = row.length === 0 ? width : rowWidth + gap + width;
    if (row.length > 0 && needed > maxWidth) {
      rows.push(row);
      row = [];
      rowWidth = 0;
    }
    rowWidth = row.length === 0 ? width : rowWidth + gap + width;
    row.push({ chip: chips[i], width });
  }
  if (row.length > 0) rows.push(row);

  const placed: ChipPlacement[][] = [];
  for (const currentRow of rows) {
    const total = currentRow.reduce((sum, item) => sum + item.width, 0) + gap * (currentRow.length - 1);
    let cursor = (W - total) / 2;
    const out: ChipPlacement[] = [];
    for (const item of currentRow) {
      out.push({ chip: item.chip, x: cursor, width: item.width });
      cursor += item.width + gap;
    }
    placed.push(out);
  }
  return placed;
}

const CHIP_HEIGHT = 40;
const CHIP_GAP = 10;
const CHIP_INNER_GAP = 12;

function drawChips(
  ctx: CanvasRenderingContext2D,
  rows: ChipPlacement[][],
  top: number,
): number {
  if (rows.length === 0) return 0;
  ctx.save();
  ctx.font = `700 22px ${SANS}`;
  ctx.textBaseline = 'middle';
  rows.forEach((row, rowIndex) => {
    const y = top + rowIndex * (CHIP_HEIGHT + CHIP_GAP);
    for (const { chip, x, width } of row) {
      if (chip.isOath) {
        fillRoundRect(ctx, x, y, width, CHIP_HEIGHT, CHIP_HEIGHT / 2, rgba(chip.color, 0.18));
        strokeRoundRect(ctx, x, y, width, CHIP_HEIGHT, CHIP_HEIGHT / 2, rgba(chip.color, 0.82), 2);
        ctx.fillStyle = chip.color;
        ctx.beginPath();
        ctx.arc(x + 22, y + CHIP_HEIGHT / 2, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = TEXT;
        ctx.textAlign = 'left';
        ctx.fillText(fitText(ctx, chip.text, width - 56), x + 38, y + CHIP_HEIGHT / 2 + 1);
      } else {
        fillRoundRect(ctx, x, y, width, CHIP_HEIGHT, CHIP_HEIGHT / 2, rgba(GOLD, 0.13));
        strokeRoundRect(ctx, x, y, width, CHIP_HEIGHT, CHIP_HEIGHT / 2, rgba(GOLD, 0.46), 2);
        ctx.fillStyle = GOLD_BRIGHT;
        ctx.textAlign = 'center';
        ctx.fillText(fitText(ctx, chip.text, width - 36), x + width / 2, y + CHIP_HEIGHT / 2 + 1);
      }
    }
  });
  ctx.restore();
  return rows.length * CHIP_HEIGHT + (rows.length - 1) * CHIP_GAP;
}

function drawStats(
  ctx: CanvasRenderingContext2D,
  stats: Array<{ label: string; value: string }>,
  top: number,
): number {
  const items = stats.slice(0, 4);
  if (items.length === 0) return 0;
  const gap = 16;
  const tileW = (CW - gap * (items.length - 1)) / items.length;
  const tileH = 116;
  items.forEach((item, index) => {
    const x = M + index * (tileW + gap);
    const y = top;
    const fill = ctx.createLinearGradient(0, y, 0, y + tileH);
    fill.addColorStop(0, 'rgba(20,28,66,0.84)');
    fill.addColorStop(1, 'rgba(7,11,30,0.9)');
    fillRoundRect(ctx, x, y, tileW, tileH, 24, fill);
    strokeRoundRect(ctx, x, y, tileW, tileH, 24, 'rgba(255,255,255,0.10)', 2);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRectPath(ctx, x + 14, y + 2, tileW - 28, 3, 1.5);
    ctx.fill();

    ctx.fillStyle = '#8e99c2';
    ctx.font = `800 17px ${SANS}`;
    drawTracked(ctx, item.label.toUpperCase(), x + tileW / 2, y + 44, 1.3, 'center');

    ctx.fillStyle = '#f7f0e2';
    ctx.font = `800 42px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(fitText(ctx, item.value, tileW - 24), x + tileW / 2, y + 96);
  });
  return tileH;
}

function drawDamagePanel(
  ctx: CanvasRenderingContext2D,
  data: ShareCardData,
  top: number,
): number {
  const items = data.damage.slice(0, 4);
  const innerX = M + 24;
  const innerW = CW - 48;
  const rowsTop = top + 62;
  const rowStep = 36;
  const rowsHeight = items.length > 0 ? items.length * rowStep - 2 : 30;
  const dividerY = rowsTop + rowsHeight + 8;
  const footerBaseline = dividerY + 26;
  const height = footerBaseline + 16 - top;

  fillRoundRect(ctx, M, top, CW, height, 26, 'rgba(7,11,30,0.74)');
  strokeRoundRect(ctx, M, top, CW, height, 26, 'rgba(255,255,255,0.12)', 2);

  // Header.
  ctx.fillStyle = '#cfd5ec';
  ctx.font = `800 21px ${SANS}`;
  drawTracked(ctx, 'DAMAGE THIS RUN', innerX, top + 40, 1.6, 'left');
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.font = `800 22px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`${formatNumber(data.dps)} DPS`, innerX + innerW, top + 40);

  if (items.length === 0) {
    ctx.fillStyle = '#8e99c2';
    ctx.font = `500 24px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('No damage recorded', innerX, rowsTop + 20);
  } else {
    items.forEach((item, index) => {
      const rowTop = rowsTop + index * rowStep;
      const valueText = `${formatNumber(item.damage)} · ${formatPercent(item.share)}`;
      ctx.font = `700 22px ${SANS}`;
      ctx.fillStyle = '#b9c3df';
      ctx.textAlign = 'right';
      const valueW = ctx.measureText(valueText).width;
      ctx.fillText(fitText(ctx, valueText, innerW * 0.52), innerX + innerW, rowTop + 15);

      ctx.font = `700 23px ${SANS}`;
      ctx.fillStyle = '#f4edda';
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, item.name, Math.max(40, innerW - valueW - 18)), innerX, rowTop + 15);

      // Bar track + fill.
      const barY = rowTop + 22;
      const barH = 9;
      fillRoundRect(ctx, innerX, barY, innerW, barH, barH / 2, 'rgba(255,255,255,0.08)');
      const share = clamp01(item.share);
      const fillW = share > 0 ? Math.max(7, innerW * share) : 0;
      if (fillW > 0) {
        fillRoundRect(ctx, innerX, barY, Math.min(innerW, fillW), barH, barH / 2, item.color || GOLD);
      }
    });
  }

  // Divider + footer.
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(innerX, dividerY, innerW, 1.5);
  ctx.font = `700 22px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#cfd5ec';
  ctx.fillText(fitText(ctx, `Total ${formatNumber(data.totalDamage)}`, innerW * 0.6), innerX, footerBaseline);
  ctx.textAlign = 'right';
  ctx.fillStyle = MUTED;
  ctx.fillText(`${formatNumber(data.dps)} / s`, innerX + innerW, footerBaseline);

  return height;
}

function drawBuild(ctx: CanvasRenderingContext2D, spells: ShareCardSpell[], top: number): number {
  const items = spells.slice(0, 4);
  if (items.length === 0) return 0;

  ctx.save();
  ctx.fillStyle = '#8e99c2';
  ctx.font = `800 19px ${SANS}`;
  drawTracked(ctx, 'BUILD', M + 2, top + 16, 1.6, 'left');

  const pillFont = `700 22px ${SANS}`;
  ctx.font = pillFont;
  const pillH = 40;
  const padX = 16;
  const dotBlock = 20;
  const gap = 10;
  const rowStep = 48;
  const pills = items.map((spell) => {
    const label = `${spell.name} Lv ${spell.level}`;
    const textW = ctx.measureText(label).width;
    return { spell, label, width: Math.min(CW, padX * 2 + dotBlock + textW) };
  });

  interface PillRow {
    items: Array<{ spell: ShareCardSpell; label: string; width: number }>;
    width: number;
  }
  const allRows: PillRow[] = [];
  let row: PillRow = { items: [], width: 0 };
  for (const pill of pills) {
    const needed = row.items.length === 0 ? pill.width : row.width + gap + pill.width;
    if (row.items.length > 0 && needed > CW) {
      allRows.push(row);
      row = { items: [], width: 0 };
    }
    row.width = row.items.length === 0 ? pill.width : row.width + gap + pill.width;
    row.items.push(pill);
  }
  if (row.items.length > 0) allRows.push(row);
  const visibleRows = allRows.slice(0, 2);

  const pillsTop = top + 28;
  ctx.textBaseline = 'middle';
  visibleRows.forEach((currentRow, rowIndex) => {
    const y = pillsTop + rowIndex * rowStep;
    let x = M + 2;
    for (const pill of currentRow.items) {
      const color = pill.spell.color || GOLD;
      fillRoundRect(ctx, x, y, pill.width, pillH, pillH / 2, rgba(color, 0.14));
      strokeRoundRect(ctx, x, y, pill.width, pillH, pillH / 2, rgba(color, 0.62), 2);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x + padX + 5, y + pillH / 2, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = pillFont;
      ctx.fillStyle = '#f4edda';
      ctx.textAlign = 'left';
      ctx.fillText(fitText(ctx, pill.label, pill.width - padX * 2 - dotBlock), x + padX + dotBlock, y + pillH / 2 + 1);
      x += pill.width + gap;
    }
  });
  ctx.restore();
  return 28 + visibleRows.length * pillH + (visibleRows.length - 1) * (rowStep - pillH);
}

function drawReward(ctx: CanvasRenderingContext2D, shardsGained: number, top: number): number {
  const height = 86;
  const fill = ctx.createLinearGradient(0, top, 0, top + height);
  fill.addColorStop(0, 'rgba(231,199,128,0.18)');
  fill.addColorStop(1, 'rgba(7,19,32,0.56)');
  fillRoundRect(ctx, M, top, CW, height, 24, fill);
  strokeRoundRect(ctx, M, top, CW, height, 24, rgba(GOLD, 0.32), 2);

  ctx.save();
  ctx.font = `700 40px ${SERIF}`;
  ctx.textBaseline = 'alphabetic';
  const label = `+${formatNumber(shardsGained)} Arcane Shards`;
  const textW = Math.min(ctx.measureText(label).width, CW - 110);
  const total = 24 + 14 + textW;
  const startX = (W - total) / 2;
  const centerY = top + height / 2;

  // Four-point sparkle.
  ctx.fillStyle = GOLD_BRIGHT;
  ctx.beginPath();
  ctx.moveTo(startX + 12, centerY - 13);
  ctx.quadraticCurveTo(startX + 14, centerY - 2, startX + 24, centerY);
  ctx.quadraticCurveTo(startX + 14, centerY + 2, startX + 12, centerY + 13);
  ctx.quadraticCurveTo(startX + 10, centerY + 2, startX, centerY);
  ctx.quadraticCurveTo(startX + 10, centerY - 2, startX + 12, centerY - 13);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = GOLD_BRIGHT;
  ctx.textAlign = 'left';
  ctx.fillText(fitText(ctx, label, CW - 110), startX + 38, centerY + 14);
  ctx.restore();
  return height;
}

/* ------------------------------------------------------------------ */
/* Main draw                                                           */
/* ------------------------------------------------------------------ */

function drawShareCard(ctx: CanvasRenderingContext2D, data: ShareCardData): void {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  drawBackground(ctx, data);

  // Header.
  const frame = frameColor(data);
  ctx.fillStyle = frame;
  ctx.font = `800 22px ${SANS}`;
  drawTracked(ctx, 'ARCANE BASTION', W / 2, 84, 8, 'center');
  const divider = ctx.createLinearGradient(150, 0, W - 150, 0);
  divider.addColorStop(0, rgba(frame, 0));
  divider.addColorStop(0.5, rgba(frame, 0.65));
  divider.addColorStop(1, rgba(frame, 0));
  ctx.fillStyle = divider;
  ctx.fillRect(150, 102, W - 300, 2);

  // Emblem.
  drawEmblem(ctx, W / 2, 166, 40, data);

  // Kicker.
  ctx.save();
  ctx.font = `italic 500 29px ${SERIF}`;
  ctx.fillStyle = '#c5c9e4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const kicker = data.threatLabel ? `${data.stageLabel} · ${data.threatLabel}` : data.stageLabel;
  ctx.fillText(fitText(ctx, kicker, 880), W / 2, 240);
  ctx.restore();

  // Title.
  const titleColor = data.outcome === 'victory' ? '#fbf4e3' : '#f7e9e6';
  let titleSize = 68;
  ctx.font = `700 ${titleSize}px ${SERIF}`;
  while (titleSize > 44 && ctx.measureText(data.title).width > 900) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px ${SERIF}`;
  }
  ctx.save();
  ctx.fillStyle = titleColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillText(fitText(ctx, data.title, 920), W / 2, 312);
  ctx.restore();

  let y = 312 + 20;

  // Chips: Oath + badges.
  const chips: Chip[] = [];
  if (data.oathName) {
    chips.push({ text: data.oathName, color: data.oathColor || GOLD, isOath: true });
  }
  for (const badge of data.badges) {
    if (badge.trim()) chips.push({ text: badge, color: GOLD_BRIGHT, isOath: false });
  }
  if (chips.length > 0) {
    const chipRows = layoutChips(ctx, chips, CW - 16, CHIP_INNER_GAP);
    y += 26;
    y += drawChips(ctx, chipRows, y);
    y += 26;
  } else {
    y += 30;
  }

  // Stats row.
  y += drawStats(ctx, data.stats, y);
  y += 24;

  // Damage panel.
  y += drawDamagePanel(ctx, data, y);
  y += 24;

  // Build pills.
  const buildHeight = drawBuild(ctx, data.spells, y);
  if (buildHeight > 0) y += buildHeight + 24;

  // Shard reward.
  y += drawReward(ctx, data.shardsGained, y);

  // Footer.
  const footerBaseline = Math.max(y + 44, 1250);
  ctx.save();
  ctx.fillStyle = DIM;
  ctx.font = `500 22px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(fitText(ctx, data.footer, CW - 24), W / 2, Math.min(footerBaseline, 1300));
  ctx.restore();

  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/** Renders the run summary card to a PNG blob, or null when canvas is unavailable. */
export async function renderShareCardPng(data: ShareCardData): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawShareCard(ctx, data);
  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/** Wraps a PNG blob as a File for navigator.share. */
export function shareCardFile(blob: Blob, filename = 'arcane-bastion-run.png'): File {
  return new File([blob], filename, { type: 'image/png' });
}
