// Proud Cat, Obvious Crime Scene — a wordless picture, drawn procedurally.
// Node 22 standard library only: SDF shapes rasterised per pixel, PNG encoded
// by hand (CRC32 + node:zlib). Deterministic: byte-identical on every run.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1024, H = 1024;
type RGB = [number, number, number];
const hex = (s: string): RGB => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const INK = hex("#3a2418");
const ORANGE = hex("#eda04a"), ORANGE_D = hex("#c96f26"), CREAM = hex("#fff3df");
const PINK = hex("#f2a0a8"), TERRA = hex("#c05a33"), TERRA_D = hex("#9c4525");
const SOIL = hex("#4a2f22"), SOIL_L = hex("#6b4630"), LEAF = hex("#4d9a51"), LEAF_D = hex("#35703c");
const GOLD = hex("#f6c445");

// ---------- SDF primitives (signed distance, negative inside) ----------
type SDF = (x: number, y: number) => number;
const circle = (cx: number, cy: number, r: number): SDF => (x, y) => Math.hypot(x - cx, y - cy) - r;
const ellipse = (cx: number, cy: number, rx: number, ry: number, rot = 0): SDF => (x, y) => {
  let dx = x - cx, dy = y - cy;
  if (rot) { const c = Math.cos(rot), s = Math.sin(rot); const t = dx * c + dy * s; dy = -dx * s + dy * c; dx = t; }
  const k = Math.hypot(dx / rx, dy / ry);
  return (k - 1) * Math.min(rx, ry);
};
const capsule = (ax: number, ay: number, bx: number, by: number, r: number): SDF => (x, y) => {
  const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - r;
};
const rrect = (cx: number, cy: number, hw: number, hh: number, r: number, rot = 0): SDF => (x, y) => {
  let dx = x - cx, dy = y - cy;
  if (rot) { const c = Math.cos(rot), s = Math.sin(rot); const t = dx * c + dy * s; dy = -dx * s + dy * c; dx = t; }
  const qx = Math.abs(dx) - hw + r, qy = Math.abs(dy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const poly = (pts: [number, number][]): SDF => (x, y) => {
  let d = Infinity, s = 1;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    const ex = xj - xi, ey = yj - yi, wx = x - xi, wy = y - yi;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey)));
    d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
    if ((yi > y) !== (yj > y) && x < xi + ((y - yi) / (yj - yi)) * ex) s = -s;
  }
  return s * d;
};
// pointed leaf: intersection of two offset circles, rotated
const leaf = (cx: number, cy: number, len: number, wid: number, rot: number): SDF => (x, y) => {
  const dx = x - cx, dy = y - cy, c = Math.cos(rot), s = Math.sin(rot);
  const u = dx * c + dy * s, v = -dx * s + dy * c;
  const R = (len * len / 4 + wid * wid) / (2 * wid), off = R - wid;
  return Math.max(Math.hypot(u, v - off) - R, Math.hypot(u, v + off) - R);
};
const star4 = (cx: number, cy: number, r: number): SDF => {
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 === 0 ? r : r * 0.22;
    pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]);
  }
  return poly(pts);
};
const rotPt = (cx: number, cy: number, a: number, px: number, py: number): [number, number] => {
  const c = Math.cos(a), s = Math.sin(a);
  return [cx + px * c - py * s, cy + px * s + py * c];
};

// ---------- painter ----------
interface Shape { sdf: SDF; fill: RGB | ((x: number, y: number) => RGB); ow?: number; alpha?: number }
const shapes: Shape[] = [];
const add = (sdf: SDF, fill: Shape["fill"], ow = 0, alpha = 1) => shapes.push({ sdf, fill, ow, alpha });
const stroke = (pts: [number, number][], w: number, col: RGB, ow = 0) => {
  for (let i = 0; i + 1 < pts.length; i++) {
    if (ow) add(capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w / 2 + ow), INK);
    add(capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w / 2), col);
  }
};
const arcPts = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 24): [number, number][] => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
  return pts;
};

// ---------- background: warm wall, floor, crooked picture ----------
add((x, y) => -1, (x, y) => mix(hex("#f7e8cf"), hex("#eed9b8"), y / H));
add(circle(400, 430, 330), hex("#fbeed3"));                       // soft halo behind the hero
add(rrect(512, 884, 560, 150, 0), (x, y) => mix(hex("#cf9463"), hex("#b97c4c"), (y - 734) / 290));
add(rrect(512, 742, 560, 12, 0), hex("#e8d3ae"));                 // baseboard
for (let i = 0; i < 5; i++) add(rrect(512, 800 + i * 52, 560, 2.5, 0), hex("#a96f42"), 0, 0.55);
for (let i = 0; i < 6; i++) add(rrect(90 + i * 175 + (i % 2) * 60, 826 + (i % 3) * 52, 2.5, 26, 0), hex("#a96f42"), 0, 0.4);
// crooked framed picture on the wall — collateral damage
{
  const a = 0.16, cx = 782, cy = 215;
  add(rrect(cx, cy, 108, 84, 10, a), hex("#8a5a34"), 6);
  add(rrect(cx, cy, 88, 64, 6, a), hex("#fdf6e3"));
  const [sx, sy] = rotPt(cx, cy, a, -38, -22);
  add(circle(sx, sy, 20), GOLD, 4);
  const stem: [number, number][] = [rotPt(cx, cy, a, 30, 48), rotPt(cx, cy, a, 26, 8)];
  stroke(stem, 7, LEAF_D);
  const [fx, fy] = rotPt(cx, cy, a, 26, -8);
  for (let i = 0; i < 6; i++) { const t = (i * Math.PI) / 3; add(circle(fx + 17 * Math.cos(t), fy + 17 * Math.sin(t), 13), hex("#ef7d9b")); }
  add(circle(fx, fy, 11), GOLD);
}
// rug
add(ellipse(512, 856, 430, 108), hex("#2e7f7a"), 7);
add(ellipse(512, 856, 372, 84), hex("#37938c"));
add(ellipse(512, 856, 300, 60), hex("#2e7f7a"), 0, 0.5);

// ---------- the crime scene: soil spill, paw prints, plant wreckage ----------
add(ellipse(838, 838, 150, 44), SOIL, 5);
add(ellipse(760, 818, 95, 34), SOIL_L);
add(ellipse(905, 812, 70, 26), SOIL);
const soilDots: [number, number, number][] = [[700, 862, 13], [655, 838, 9], [925, 862, 11], [870, 884, 8], [735, 892, 10], [640, 880, 7], [950, 828, 8], [800, 796, 8]];
for (const [x, y, r] of soilDots) add(circle(x, y, r), SOIL);
// paw-print trail in the soil, leading straight to the suspect
const paw = (cx: number, cy: number, s: number, rot: number, col: RGB, alpha = 1) => {
  add(ellipse(cx, cy, 15 * s, 12 * s, rot), col, 0, alpha);
  for (const [ox, oy] of [[-17, -13], [-6, -19], [6, -19], [17, -13]] as [number, number][]) {
    const [px, py] = rotPt(cx, cy, rot, ox * s, oy * s);
    add(ellipse(px, py, 6.5 * s, 8.5 * s, rot), col, 0, alpha);
  }
};
paw(664, 884, 1.0, -0.7, SOIL, 0.9);
paw(588, 912, 1.0, -1.1, SOIL, 0.75);
paw(512, 892, 1.0, -1.5, SOIL, 0.55);
// fallen plant: bent stem, leaves, one flower face-down in the dirt
stroke([[820, 760], [862, 716], [896, 700], [918, 716]], 13, LEAF_D, 4);
add(leaf(852, 700, 95, 30, -0.7), LEAF, 5);
add(leaf(888, 742, 85, 27, 0.5), LEAF_D, 5);
add(leaf(806, 726, 80, 25, -1.9), LEAF, 5);
add(leaf(700, 776, 72, 22, 2.6), LEAF_D, 5);
add(leaf(928, 786, 66, 20, 0.9), LEAF, 5);
for (let i = 0; i < 6; i++) { const t = (i * Math.PI) / 3 + 0.4; add(circle(922 + 26 * Math.cos(t), 716 + 22 * Math.sin(t), 19), hex("#ef7d9b"), 4); }
add(circle(922, 716, 16), GOLD, 4);

// ---------- overturned terracotta pot (on its side, mouth to the right) ----------
{
  const cx = 712, cy = 742, a = 1.15; // local "up" (rim) tips toward the right, soil spilling out
  const P = (px: number, py: number) => rotPt(cx, cy, a, px, py);
  add(poly([P(-88, -96), P(88, -96), P(62, 96), P(-62, 96)]), TERRA, 7);
  add(poly([P(-88, -96), P(-30, -96), P(-24, 96), P(-62, 96)]), TERRA_D, 0, 0.45); // shaded side
  add(poly([P(-102, -96), P(102, -96), P(102, -52), P(-102, -52)]), TERRA_D, 7);   // rim band
  const [mx, my] = P(0, -96);
  add(ellipse(mx, my, 98, 27, a), SOIL, 6);                                         // dark mouth full of soil
  add(ellipse(mx + 10, my + 4, 60, 16, a), SOIL_L);
  const [bx, by] = P(0, 96);
  add(ellipse(bx, by, 60, 18, a), TERRA_D, 6);                                      // base
  // crack lines on the pot body
  stroke([P(30, -40), P(48, 0), P(36, 42)], 5, TERRA_D);
  stroke([P(48, 0), P(72, 18)], 5, TERRA_D);
}

// ---------- the cat: sitting tall, chest out, chin up ----------
const CX = 392;
// tail curled around the front, cream tip
const tailPts = arcPts(CX + 30, 742, 218, 96, -0.35, Math.PI * 0.92, 36);
stroke(tailPts, 52, ORANGE, 7);
for (const t of [0.18, 0.38, 0.58]) {
  const i = Math.floor(t * (tailPts.length - 1));
  stroke([tailPts[i], tailPts[i + 2]], 52, ORANGE_D, 0);
  // repaint inner so stripes read as bands, edges keep the outline
  stroke([tailPts[i], tailPts[i + 2]], 40, ORANGE_D, 0);
}
add(circle(tailPts[tailPts.length - 1][0], tailPts[tailPts.length - 1][1], 26), CREAM, 6);
// haunches + body
add(ellipse(CX - 148, 716, 92, 108, 0.25), ORANGE, 7);
add(ellipse(CX + 148, 716, 92, 108, -0.25), ORANGE, 7);
add(ellipse(CX, 626, 168, 196), ORANGE, 7);
add(ellipse(CX, 664, 104, 142), CREAM);                       // proud chest / belly
for (const s of [-1, 1]) for (let i = 0; i < 3; i++)          // flank stripes, kept inside the body
  stroke([[CX + s * 146, 548 + i * 58], [CX + s * 118, 562 + i * 58]], 11, ORANGE_D);
// standing front leg (left) + paw
stroke([[CX - 62, 640], [CX - 62, 806]], 56, ORANGE, 7);
add(ellipse(CX - 62, 820, 44, 26), CREAM, 6);
for (const dx of [-16, 0, 16]) stroke([[CX - 62 + dx, 806], [CX - 62 + dx, 828]], 5, INK);
// trophy paw: right leg draped possessively over the fallen pot
stroke([[CX + 112, 648], [528, 688], [618, 722]], 54, ORANGE, 7);
add(ellipse(640, 728, 46, 30, 0.35), CREAM, 6);
for (const dx of [-18, 0, 18]) stroke([[640 + dx, 712], [646 + dx, 736]], 5, INK);
add(ellipse(628, 740, 20, 11, 0.4), SOIL, 0, 0.85);           // soil on the guilty paw
// ears
for (const s of [-1, 1]) {
  add(poly([[CX + s * 52, 268], [CX + s * 138, 148], [CX + s * 158, 300]]), ORANGE, 7);
  add(poly([[CX + s * 82, 262], [CX + s * 128, 186], [CX + s * 138, 282]]), PINK);
}
// head, held high
add(circle(CX, 372, 152), ORANGE, 7);
add(ellipse(CX, 440, 96, 66), CREAM);                         // muzzle / chin
for (let i = -1; i <= 1; i++)                                 // forehead stripes
  stroke([[CX + i * 44, 238], [CX + i * 48, 282]], 13, ORANGE_D);
add(ellipse(CX + 112, 466, 22, 12, 0.5), SOIL, 0, 0.55);      // dirt smudge on the cheek — evidence
add(ellipse(CX + 92, 482, 13, 8, 0.3), SOIL, 0, 0.45);
add(ellipse(CX - 118, 442, 26, 15, -0.3), hex("#f6b8a0"), 0, 0.8); // blush
// serene closed eyes, arched in contentment
for (const s of [-1, 1])
  stroke(arcPts(CX + s * 62, 392, 34, 26, Math.PI * 1.08, Math.PI * 1.92, 20), 11, INK);
// raised smug brows
for (const s of [-1, 1])
  stroke(arcPts(CX + s * 62, 356, 36, 20, Math.PI * 1.15, Math.PI * 1.85, 16), 7, ORANGE_D);
// nose + tiny self-satisfied smirk, kicked to one side
add(poly([[CX - 15, 428], [CX + 15, 428], [CX, 446]]), hex("#e56b7f"), 4);
stroke(arcPts(CX + 16, 452, 30, 20, Math.PI * 0.05, Math.PI * 0.75, 18), 8, INK);
stroke(arcPts(CX - 14, 452, 22, 15, Math.PI * 0.35, Math.PI * 0.95, 14), 8, INK);
// whiskers
for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
  stroke([[CX + s * 74, 436 + i * 16], [CX + s * 176, 420 + i * 24]], 5, INK);
// sparkles of innocence around the head
add(star4(196, 238, 30), GOLD, 4);
add(star4(592, 206, 24), GOLD, 4);
add(star4(150, 420, 20), GOLD, 4);
add(star4(636, 392, 17), GOLD, 4);

// ---------- rasterise with distance-based anti-aliasing ----------
// Shape by shape over a coarse-scanned bounding box, so the whole picture
// renders in a couple of seconds instead of testing every shape per pixel.
const buf = new Float32Array(W * H * 3);
for (const sh of shapes) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y += 8) for (let x = 0; x < W; x += 8)
    if (sh.sdf(x, y) < sh.ow + 12) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) continue;
  x0 = Math.max(0, x0 - 24); y0 = Math.max(0, y0 - 24);
  x1 = Math.min(W - 1, x1 + 24); y1 = Math.min(H - 1, y1 + 24);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const d = sh.sdf(x + 0.5, y + 0.5);
    let cov = 0, col: RGB | null = null;
    if (sh.ow > 0 && d > -sh.ow) { cov = Math.max(0, Math.min(1, sh.ow - Math.abs(d + sh.ow / 2) + 0.5)); col = INK; }
    if (d <= 0) { const c = Math.max(0, Math.min(1, 0.5 - d)); if (c >= cov) { cov = c; col = typeof sh.fill === "function" ? sh.fill(x, y) : sh.fill; } }
    if (col && cov > 0) {
      const a = cov * (sh.alpha ?? 1), i = (y * W + x) * 3;
      buf[i] += (col[0] - buf[i]) * a; buf[i + 1] += (col[1] - buf[i + 1]) * a; buf[i + 2] += (col[2] - buf[i + 2]) * a;
    }
  }
}

// ---------- PNG encoder ----------
const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = (data: Buffer): number => { let c = 0xffffffff; for (const byte of data) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type: string, data: Buffer): Buffer => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, o = y * (1 + W * 3) + 1 + x * 3;
    raw[o] = Math.round(buf[i]); raw[o + 1] = Math.round(buf[i + 1]); raw[o + 2] = Math.round(buf[i + 2]);
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit truecolour
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
try { mkdirSync(outDir, { recursive: true }); writeFileSync(`${outDir}/entry.png`, png); }
catch { writeFileSync("entry.png", png); }
console.log(`entry.png ${W}x${H} ${png.length} bytes`);
