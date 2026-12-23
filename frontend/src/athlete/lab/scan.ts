// Body scan engine: the hologram body from the Bio-Diagnostic masks (public/bio). Loads the muscle
// data and masks once, then paints a side onto canvases: limiter muscles orange, strengths green,
// the selected muscle purple, a drill's muscles by role. All glow.
export type Side = 'front' | 'right' | 'back' | 'left';
export const SIDES: Side[] = ['front', 'right', 'back', 'left'];

export interface ScanMuscle { k: string; n: string; sci: string; g: string; v: Partial<Record<Side, { cx: number; cy: number }>> }
export interface ScanExercise { n: string; c: string; m: [number, number][] }
export interface ScanData { dims: Record<Side, [number, number]>; groups: string[]; muscles: ScanMuscle[]; exercises: ScanExercise[] }

/** What a muscle shows: 0 selected, 1 primary, 2 secondary, 3 stabilizer, W limiter, G strength. */
export type Lit = 0 | 1 | 2 | 3 | 'W' | 'G';

// Everyday names first; the anatomical name stays in the detail line.
export const COMMON: Record<string, string> = {
  sternocleidomastoid: 'Neck', omohyoid: 'Throat', deltoids: 'Shoulders', infraspinatus: 'Rotator cuff', trapezius_upper: 'Traps', trapezius_lower: 'Lower traps',
  teres_major: 'Upper back', latissimus_dorsi: 'Lats', pectoralis_major: 'Chest', biceps_brachii: 'Biceps', brachialis: 'Upper arm', triceps_brachii: 'Triceps',
  brachioradialis: 'Forearm', extensor_carpi_radialis: 'Wrist extensors', flexor_carpi_radialis: 'Wrist flexors', flexor_carpi_ulnaris: 'Inner forearm',
  rectus_abdominis: 'Abs', external_obliques: 'Obliques', serratus_anterior: 'Side ribs', thoracolumbar_fascia: 'Lower back', gluteus_maximus: 'Glutes',
  gluteus_medius: 'Side glute', tensor_fasciae_latae: 'Hip / IT band', sartorius: 'Inner hip flexor', adductor_longus_pectineus: 'Groin', adductor_magnus: 'Inner thigh',
  rectus_femoris: 'Quad / hip flexor', vastus_lateralis: 'Outer quad', vastus_medialis: 'Inner quad', biceps_femoris: 'Outer hamstring', semitendinosus: 'Inner hamstring',
  gastrocnemius: 'Calf', soleus: 'Lower calf', extensor_digitorum_longus: 'Shin',
};
export const ROLE_WORD: Record<number, string> = { 1: 'Primary', 2: 'Secondary', 3: 'Stabilizer' };

const COL: Record<number, string> = { 0: '#7A00FF', 1: '#00E5FF', 2: '#4D8DFF', 3: '#7E93C9' };
const STRONG = ['#00D45A', '#00C853', '#00E060', '#00B84D', '#00CF57', '#00DB5E', '#00C050'];
const WEAK = ['#FF4D00', '#FF5A00', '#F24400', '#FF6200', '#E84000'];
const SELC = ['#7A00FF', '#8400FF', '#7000F0', '#8A10FF'];
const shade = (pal: string[], i: number) => pal[(i * 3) % pal.length];
export const LABEL_COLOR = (r: Lit | undefined) => (r === 0 ? '#B46BFF' : r === 'G' ? '#2BEA7A' : r === 'W' ? '#FF7A1F' : '#00E5FF');

export interface SideAssets { w: number; h: number; body: HTMLImageElement; lines: HTMLImageElement; imgs: Map<number, HTMLImageElement>; hit: Int16Array }

const BASE = '/bio/';
let dataP: Promise<ScanData> | null = null;
const sideP = new Map<Side, Promise<SideAssets>>();

export function loadScanData(): Promise<ScanData> {
  if (!dataP) {
    dataP = fetch(`${BASE}data.json`).then((r) => { if (!r.ok) throw new Error('Body scan data did not load.'); return r.json(); })
      .then((d: ScanData) => { d.muscles.forEach((m) => { m.sci = m.n; m.n = COMMON[m.k] ?? m.n; }); return d; });
    dataP.catch(() => { dataP = null; });
  }
  return dataP;
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(`Missing ${src}`)); i.src = src; });

export function loadSide(side: Side): Promise<SideAssets> {
  let p = sideP.get(side);
  if (!p) {
    p = (async () => {
      const d = await loadScanData();
      const [w, h] = d.dims[side];
      const [body, lines] = await Promise.all([loadImg(`${BASE}masks/${side}_body.png`), loadImg(`${BASE}masks/${side}_lines.png`)]);
      const idx = d.muscles.map((_, i) => i).filter((i) => d.muscles[i].v[side]);
      const imgs = new Map<number, HTMLImageElement>();
      await Promise.all(idx.map(async (i) => { imgs.set(i, await loadImg(`${BASE}masks/${side}_${d.muscles[i].k}.png`)); }));
      // Hit map: larger muscles first so small ones win overlaps.
      const hit = new Int16Array(w * h).fill(-1);
      const t = document.createElement('canvas'); t.width = w; t.height = h;
      const tx = t.getContext('2d', { willReadFrequently: true })!;
      const px = new Map<number, Uint8ClampedArray>();
      for (const i of idx) { tx.clearRect(0, 0, w, h); tx.drawImage(imgs.get(i)!, 0, 0); px.set(i, tx.getImageData(0, 0, w, h).data); }
      const area = (a: Uint8ClampedArray) => { let n = 0; for (let p = 3; p < a.length; p += 4) if (a[p] > 127) n++; return n; };
      for (const i of [...idx].sort((a, b) => area(px.get(b)!) - area(px.get(a)!))) {
        const a = px.get(i)!; for (let p = 0; p < w * h; p++) if (a[p * 4 + 3] > 127) hit[p] = i;
      }
      return { w, h, body, lines, imgs, hit };
    })();
    p.catch(() => sideP.delete(side));
    sideP.set(side, p);
  }
  return p;
}

const tinted = new Map<string, HTMLCanvasElement>();
function tint(img: HTMLImageElement, color: string) {
  const k = img.src + color; const hit = tinted.get(k); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  tinted.set(k, c); return c;
}
// Outline of a muscle mask: the mask grown by w px, minus the mask itself.
const ringed = new Map<string, HTMLCanvasElement>();
function ring(img: HTMLImageElement, color: string, w: number) {
  const k = img.src + color + w; const hit = ringed.get(k); if (hit) return hit;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d')!;
  for (let a = 0; a < 16; a++) { const t = (a / 16) * Math.PI * 2; x.drawImage(img, Math.cos(t) * w, Math.sin(t) * w); }
  x.globalCompositeOperation = 'destination-out'; x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  ringed.set(k, c); return c;
}
function paintMuscle(x: CanvasRenderingContext2D, v: SideAssets, img: HTMLImageElement, color: string, fill: number, w: number, glow = 0) {
  if (glow) { x.save(); x.shadowColor = color; x.shadowBlur = glow; x.globalAlpha = 0.9; x.drawImage(tint(img, color), 0, 0); x.restore(); }
  x.globalAlpha = fill; x.drawImage(tint(img, color), 0, 0); x.globalAlpha = 1;
  const t = document.createElement('canvas'); t.width = v.w; t.height = v.h; const tx = t.getContext('2d')!;
  tx.drawImage(tint(v.lines, '#e9fdff'), 0, 0); tx.globalCompositeOperation = 'destination-in'; tx.drawImage(img, 0, 0);
  x.globalAlpha = 0.9; x.drawImage(t, 0, 0); x.globalAlpha = 1;
  if (glow) { x.save(); x.shadowColor = color; x.shadowBlur = glow * 0.6; x.drawImage(ring(img, color, w), 0, 0); x.restore(); }
  x.drawImage(ring(img, color, w), 0, 0);
}

/** Paint one side: base (hologram), highlight (limiters, strengths, roles) and selection layers. */
export function paintSide(v: SideAssets, lit: Map<number, Lit>, base: HTMLCanvasElement, high: HTMLCanvasElement, sel: HTMLCanvasElement, hover = -1) {
  for (const c of [base, high, sel]) { c.width = v.w; c.height = v.h; }
  const bx = base.getContext('2d')!, hx = high.getContext('2d')!, sx = sel.getContext('2d')!;
  bx.drawImage(tint(v.body, '#06122e'), 0, 0);
  bx.drawImage(tint(v.lines, '#1f63ff'), 0, 0);
  bx.globalAlpha = 0.45; for (const img of v.imgs.values()) bx.drawImage(ring(img, '#2f74ff', 1.2), 0, 0); bx.globalAlpha = 1;
  for (const [i, img] of v.imgs) { const r = lit.get(i); if (r === 'G') paintMuscle(hx, v, img, shade(STRONG, i), 0.9, 3, 20); else if (r === 'W') paintMuscle(hx, v, img, shade(WEAK, i), 0.92, 3.2, 22); }
  for (const [i, img] of v.imgs) { const r = lit.get(i); if (r === 2 || r === 3) paintMuscle(bx, v, img, COL[r], r === 2 ? 0.42 : 0.34, 1.6); }
  for (const [i, img] of v.imgs) { if (lit.get(i) === 1) paintMuscle(hx, v, img, COL[1], 0.45, 2, 12); }
  hx.globalAlpha = 0.35; hx.drawImage(tint(v.lines, '#cfe2ff'), 0, 0); hx.globalAlpha = 1;
  for (const [i, img] of v.imgs) { if (lit.get(i) === 0) paintMuscle(sx, v, img, shade(SELC, i), 0.92, 3.4, 24); }
  const hv = v.imgs.get(hover);
  if (hv) { sx.globalAlpha = 0.22; sx.drawImage(tint(hv, '#ffffff'), 0, 0); sx.globalAlpha = 1; sx.drawImage(ring(hv, '#ffffff', 1.6), 0, 0); }
}

/** Which muscle is under a point (0..1 of the canvas box), with a small search radius. */
export function hitAt(v: SideAssets, fx: number, fy: number): number {
  const x = Math.floor(fx * v.w), y = Math.floor(fy * v.h);
  for (const [dx, dy] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]]) {
    const xx = x + dx, yy = y + dy;
    if (xx >= 0 && yy >= 0 && xx < v.w && yy < v.h) { const m = v.hit[yy * v.w + xx]; if (m >= 0) return m; }
  }
  return -1;
}

const cenCache = new Map<string, [number, number] | null>();
/** Centre of a muscle on one half of the figure; null if it has (almost) no pixels there. */
export function centreHalf(side: Side, v: SideAssets, i: number, half: 'L' | 'R'): [number, number] | null {
  const k = `${side}${i}${half}`; if (cenCache.has(k)) return cenCache.get(k)!;
  let sx = 0, sy = 0, n = 0;
  for (let p = 0; p < v.hit.length; p++) if (v.hit[p] === i) { const x = p % v.w; if (half === 'L' ? x < v.w / 2 : x >= v.w / 2) { sx += x; sy += (p / v.w) | 0; n++; } }
  const c: [number, number] | null = n > 40 ? [sx / n, sy / n] : null;
  cenCache.set(k, c); return c;
}

/** The side that best shows a set of muscles (most mapped area), for turning the body to them. */
export function bestSide(d: ScanData, ids: number[]): Side {
  let best: Side = 'front', score = -1;
  for (const s of SIDES) { const n = ids.filter((i) => d.muscles[i]?.v[s]).length; if (n > score) { score = n; best = s; } }
  // Hamstrings, glutes, calves and lower back read best from behind.
  const backFirst = ['biceps_femoris', 'semitendinosus', 'gluteus_maximus', 'gastrocnemius', 'soleus', 'thoracolumbar_fascia', 'latissimus_dorsi'];
  const back = ids.filter((i) => backFirst.includes(d.muscles[i]?.k) && d.muscles[i]?.v.back).length;
  return ids.length > 0 && back * 2 >= ids.length ? 'back' : best;
}
