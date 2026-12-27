// Generates the PWA icons with zero dependencies. Each icon is drawn as a
// small signed-distance scene, supersampled, then encoded as a PNG.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');
mkdirSync(outDir, { recursive: true });

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (edge0, edge1, x) => {
  const t = clamp((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function sdBox(px, py, cx, cy, hw, hh, r = 0) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function sdDiamond(px, py, cx, cy, r) {
  return Math.abs(px - cx) + Math.abs(py - cy) - r;
}
function sdStar4(px, py, cx, cy, r, inner = 0.26) {
  // Four-pointed sparkle built from two rotated diamonds.
  const d1 = sdDiamond(px, py, cx, cy, r);
  const rx = px - cx;
  const ry = py - cy;
  const d2 = sdDiamond(rx * 0.7071 + ry * 0.7071, -rx * 0.7071 + ry * 0.7071, 0, 0, r * inner * 2.2);
  return Math.min(d1, d2);
}
function sdRing(px, py, cx, cy, r, w) {
  return Math.abs(Math.hypot(px - cx, py - cy) - r) - w;
}

// Scene coordinates: 0..1000 in both axes. Drawn back-to-front.
function shadeScene(px, py, opts) {
  const { rounded, safe } = opts;
  // Normalized art coordinates. Maskable icons scale the art down into the safe zone.
  const scale = safe ? 0.74 : 1;
  const ax = 500 + (px - 500) / scale;
  const ay = 520 + (py - 520) / scale;

  // Rounded-square alpha clip for "any" icons.
  let alpha = 1;
  if (rounded) {
    const d = sdBox(px, py, 500, 500, 500, 500, 110);
    alpha = clamp(0.5 - d / 2.2);
  }

  const c = [0, 0, 0];
  const add = (color, a) => {
    if (a <= 0) return;
    c[0] = mix(c[0], color[0], a);
    c[1] = mix(c[1], color[1], a);
    c[2] = mix(c[2], color[2], a);
  };

  // Deep indigo night.
  const top = hex('#111a48');
  const bottom = hex('#050816');
  const bgT = clamp(py / 1000);
  add([mix(top[0], bottom[0], bgT), mix(top[1], bottom[1], bgT), mix(top[2], bottom[2], bgT)], 1);

  // Soft radial halo behind the tower.
  const halo = Math.hypot(ax - 500, ay - 455);
  add(hex('#2b63a8'), 0.55 * smooth(430, 40, halo));
  add(hex('#6ee7e0'), 0.16 * smooth(260, 20, halo));

  // Star specks.
  const stars = [
    [190, 190, 11], [805, 255, 9], [265, 340, 5], [742, 140, 4],
    [150, 490, 5], [862, 500, 6], [300, 130, 3], [680, 410, 4],
  ];
  for (const [sx, sy, sr] of stars) {
    const d = sdStar4(ax, ay, sx, sy, sr);
    add(hex('#fff1cf'), 0.85 * clamp(0.5 - d / 2));
  }

  // Orbital rings — the "arcane observatory" motif.
  let ringD = sdRing(ax, ay, 500, 448, 250, 5);
  // Slight ellipse feel using vertical squash around the ring.
  const ex = ax - 500;
  const ey = (ay - 448) / 0.83;
  const ell = Math.abs(Math.hypot(ex, ey) - 300) - 4;
  add(hex('#d9b36a'), 0.75 * clamp(0.5 - Math.min(ringD, ell) / 2.6));
  const ell2 = Math.abs(Math.hypot(ex, ey) - 332) - 1.6;
  add(hex('#d9b36a'), 0.38 * clamp(0.5 - ell2 / 2));
  ringD = 0;

  // Mountains / distant spires.
  const ridge = 690 + 38 * Math.sin(ax * 0.012 + 1.3) + 18 * Math.sin(ax * 0.029);
  add(hex('#0a1230'), smooth(ridge - 4, ridge + 4, ay));
  // Near ridge.
  const ridge2 = 770 + 20 * Math.sin(ax * 0.021 + 0.5);
  add(hex('#060b20'), smooth(ridge2 - 4, ridge2 + 4, ay));

  // The tower silhouette.
  const silhouette = hex('#070b1e');
  const rim = hex('#ffcf7a');

  // Stepped plinth.
  add(silhouette, clamp(0.5 - sdBox(ax, ay, 500, 808, 238, 36, 8) / 2.5));
  // Main keep.
  add(silhouette, clamp(0.5 - sdBox(ax, ay, 500, 675, 128, 118, 10) / 2.5));
  // Upper tower.
  add(silhouette, clamp(0.5 - sdBox(ax, ay, 500, 520, 88, 78, 8) / 2.5));
  // Crown / spire roof (triangle).
  const roof = Math.max(Math.abs(ax - 500) * 1.28 + (ay - 360) * 0.96 - 128, 360 - ay, ay - 470);
  add(silhouette, clamp(0.5 - roof / 2.2));
  // Side turrets.
  for (const side of [-1, 1]) {
    const tx = 500 + side * 196;
    add(silhouette, clamp(0.5 - sdBox(ax, ay, tx, 755, 48, 72, 8) / 2.5));
    const troof = Math.max(Math.abs(ax - tx) * 1.15 + (ay - 648) * 0.95 - 58, 648 - ay, ay - 695);
    add(silhouette, clamp(0.5 - troof / 2.2));
  }

  // Battlements on the keep.
  for (let i = -2; i <= 2; i++) {
    const bx = 500 + i * 54;
    add(silhouette, clamp(0.5 - sdBox(ax, ay, bx, 540, 20, 26, 3) / 2.2));
  }
  // Battlements on side turrets.
  for (const side of [-1, 1]) {
    const tx = 500 + side * 196;
    add(silhouette, clamp(0.5 - sdBox(ax, ay, tx - 26, 676, 14, 18, 3) / 2.2));
    add(silhouette, clamp(0.5 - sdBox(ax, ay, tx + 26, 676, 14, 18, 3) / 2.2));
    add(silhouette, clamp(0.5 - sdBox(ax, ay, tx, 676, 14, 18, 3) / 2.2));
  }

  // Golden rim light along the roof edges.
  const roofEdge = Math.abs(Math.abs(ax - 500) * 1.28 + (ay - 360) * 0.96 - 128);
  add(rim, 0.75 * smooth(7, 1, roofEdge) * smooth(360, 380, ay) * smooth(478, 450, ay));

  // Gate arch.
  const gate = sdBox(ax, ay, 500, 746, 44, 64, 22);
  add(hex('#0d1740'), clamp(0.5 - gate / 2));
  // Gate glow.
  add(hex('#6ee7e0'), 0.5 * clamp(0.5 - (gate + 6) / 5) * smooth(830, 720, ay));

  // The arcane crystal floating in front of the tower crown.
  const crystal = sdDiamond(ax, ay, 500, 448, 78);
  const crystalGlow = smooth(175, 10, Math.hypot(ax - 500, ay - 448));
  add(hex('#6ee7e0'), 0.42 * crystalGlow);
  add(hex('#bff8f3'), clamp(0.5 - crystal / 2));
  const crystalInner = sdDiamond(ax, ay, 500, 448, 46);
  add(hex('#ffffff'), 0.85 * clamp(0.5 - crystalInner / 2.5));
  // Facet line down the crystal.
  const facet = smooth(3.2, 0.5, Math.abs(ax - 500)) * smooth(70, 0, Math.abs(ay - 448));
  add(hex('#2b8d9a'), 0.5 * facet);

  // Hanging banners on the keep.
  for (const side of [-1, 1]) {
    const bx = 500 + side * 82;
    const banner = sdBox(ax, ay, bx, 622, 20, 46, 2);
    add(hex('#9f3247'), 0.95 * clamp(0.5 - banner / 2.2));
    add(rim, 0.85 * clamp(0.5 - sdBox(ax, ay, bx, 594, 22, 4, 1) / 2));
    add(hex('#ffcf7a'), 0.85 * clamp(0.5 - sdDiamond(ax, ay, bx, 628, 10) / 2));
  }

  // Window slits glowing warm.
  for (const [wx, wy, wr] of [[500, 640, 13], [430, 706, 9], [570, 706, 9], [304, 750, 10], [696, 750, 10]]) {
    const wd = sdBox(ax, ay, wx, wy, wr * 0.55, wr * 1.5, wr * 0.5);
    add(hex('#ffd27d'), clamp(0.5 - wd / 2.2));
  }

  // Ground fog at the base.
  const fog = smooth(770, 900, ay);
  add(hex('#0a1434'), 0.55 * fog);

  // Subtle vignette.
  const vig = smooth(420, 760, Math.hypot(px - 500, py - 480));
  add([2, 4, 14], 0.45 * vig);

  return [clamp(c[0], 0, 255), clamp(c[1], 0, 255), clamp(c[2], 0, 255), clamp(alpha, 0, 1)];
}

function renderIcon(size, opts) {
  // Low-res icons get 2x supersampling; the 512 icons are already smooth enough at 1x.
  const ss = size <= 256 ? 2 : 1;
  const w = size;
  const out = Buffer.alloc(w * w * 4);
  for (let y = 0; y < w; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let oy = 0; oy < ss; oy++) {
        for (let ox = 0; ox < ss; ox++) {
          const px = ((x * ss + ox + 0.5) / (w * ss)) * 1000;
          const py = ((y * ss + oy + 0.5) / (w * ss)) * 1000;
          const [cr, cg, cb, ca] = shadeScene(px, py, opts);
          r += cr * ca; g += cg * ca; b += cb * ca; a += ca;
        }
      }
      const n = ss * ss;
      const oa = a / n;
      const i = (y * w + x) * 4;
      out[i] = oa > 0 ? Math.round(clamp(r / n / oa, 0, 255)) : 0;
      out[i + 1] = oa > 0 ? Math.round(clamp(g / n / oa, 0, 255)) : 0;
      out[i + 2] = oa > 0 ? Math.round(clamp(b / n / oa, 0, 255)) : 0;
      out[i + 3] = Math.round(clamp(oa, 0, 1) * 255);
    }
  }
  return encodePng(w, w, out);
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}
function encodePng(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

const jobs = [
  ['icon-192.png', 192, { rounded: true, safe: false }],
  ['icon-512.png', 512, { rounded: true, safe: false }],
  ['icon-maskable-512.png', 512, { rounded: false, safe: true }],
  ['apple-touch-icon.png', 180, { rounded: false, safe: false }],
];
for (const [name, size, opts] of jobs) {
  const png = renderIcon(size, opts);
  writeFileSync(resolve(outDir, name), png);
  console.log(`wrote icons/${name} (${png.length} bytes)`);
}

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <radialGradient id="g" cx="50%" cy="38%" r="70%">
      <stop offset="0" stop-color="#21437d"/><stop offset="1" stop-color="#070b1e"/>
    </radialGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#g)"/>
  <circle cx="32" cy="28" r="18" fill="none" stroke="#d9b36a" stroke-width="1.4" opacity=".8"/>
  <path d="M19 53V35h5v-4h5v4h6v-4h5v4h5v18z" fill="#050916"/>
  <path d="M32 10l12 18-12 18-12-18z" fill="#6ee7e0"/>
  <path d="M32 19l6 9-6 9-6-9z" fill="#fff"/>
</svg>
`;
writeFileSync(resolve(root, 'public/favicon.svg'), favicon);
console.log('wrote favicon.svg');
