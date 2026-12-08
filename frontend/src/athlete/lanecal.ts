// A true lane calibration: the coach taps every cone on the running line and enters its real distance.
// The camera's view of a straight line on the ground follows a perspective curve:
//     metres = (a·x + b) / (c·x + 1)          (x = position in the picture, ground coordinates)
// With 2 cones that's a straight scale; with 3+ cones the perspective is fitted, and every cone is
// checked against a fit made WITHOUT it (leave-one-out) — that error is the honest accuracy.

export interface Mark { x: number; y: number; m: number }
export interface LaneFit {
  n: number;
  kind: 'scale' | 'perspective';
  toM: (x: number) => number;   // picture x (0-1) → metres from the start
  toX: (m: number) => number;   // metres → picture x
  yAt: (x: number) => number;   // the running line's height in the picture
  rmsCm: number;                // how well the fit passes through the cones
  checkCm: number | null;       // worst leave-one-out error (null with only 2 cones)
  grade: 'excellent' | 'good' | 'check' | 'unchecked';
  residuals: { m: number; errCm: number }[];
}

type Coef = { a: number; b: number; c: number };
const evalM = (k: Coef, x: number) => (k.a * x + k.b) / (k.c * x + 1);

function solve3(A: number[][], r: number[]): number[] | null {
  // Gaussian elimination for a 3×3 system
  const M = A.map((row, i) => [...row, r[i]]);
  for (let i = 0; i < 3; i++) {
    let p = i; for (let j = i + 1; j < 3; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
    if (Math.abs(M[p][i]) < 1e-12) return null;
    [M[i], M[p]] = [M[p], M[i]];
    for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let k = i; k < 4; k++) M[j][k] -= f * M[i][k]; }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}

function fitCoef(ms: Mark[]): Coef | null {
  if (ms.length < 2) return null;
  if (ms.length === 2) {
    const [p, q] = ms;
    if (Math.abs(q.x - p.x) < 1e-6) return null;
    const a = (q.m - p.m) / (q.x - p.x);
    return { a, b: p.m - a * p.x, c: 0 };
  }
  // least squares on a·x + b − c·x·m = m
  const AtA = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], Atr = [0, 0, 0];
  for (const p of ms) {
    const row = [p.x, 1, -p.x * p.m];
    for (let i = 0; i < 3; i++) { Atr[i] += row[i] * p.m; for (let j = 0; j < 3; j++) AtA[i][j] += row[i] * row[j]; }
  }
  const s = solve3(AtA, Atr);
  if (!s) return fitCoef([ms[0], ms[ms.length - 1]]);
  const k = { a: s[0], b: s[1], c: s[2] };
  // the curve must not blow up inside the picture (denominator crossing zero = nonsense fit)
  for (let x = -0.2; x <= 1.2; x += 0.05) if (k.c * x + 1 <= 0.05) return fitCoef([ms[0], ms[ms.length - 1]]);
  return k;
}

export function fitLane(marks: Mark[]): LaneFit | null {
  const ms = [...marks].filter((p) => Number.isFinite(p.x) && Number.isFinite(p.m)).sort((p, q) => p.x - q.x);
  const k = fitCoef(ms);
  if (!k) return null;
  const toM = (x: number) => evalM(k, x);
  const toX = (m: number) => { const d = k.a - m * k.c; return Math.abs(d) < 1e-12 ? NaN : (m - k.b) / d; };
  // running line through the cones (straight line in the picture)
  const n = ms.length, mx = ms.reduce((s, p) => s + p.x, 0) / n, my = ms.reduce((s, p) => s + p.y, 0) / n;
  const sxx = ms.reduce((s, p) => s + (p.x - mx) ** 2, 0), sxy = ms.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const slope = sxx > 1e-9 ? sxy / sxx : 0;
  const yAt = (x: number) => my + slope * (x - mx);
  const residuals = ms.map((p) => ({ m: p.m, errCm: Math.round((toM(p.x) - p.m) * 1000) / 10 }));
  const rmsCm = Math.round(Math.sqrt(residuals.reduce((s, r) => s + r.errCm ** 2, 0) / n) * 10) / 10;
  let checkCm: number | null = null;
  if (n >= 3) {
    checkCm = 0;
    for (let i = 0; i < n; i++) {
      const rest = ms.filter((_, j) => j !== i);
      const kk = fitCoef(rest);
      if (!kk) continue;
      checkCm = Math.max(checkCm, Math.abs(evalM(kk, ms[i].x) - ms[i].m) * 100);
    }
    checkCm = Math.round(checkCm * 10) / 10;
  }
  const grade: LaneFit['grade'] = checkCm == null ? 'unchecked' : checkCm <= 5 ? 'excellent' : checkCm <= 15 ? 'good' : 'check';
  return { n, kind: k.c === 0 ? 'scale' : 'perspective', toM, toX, yAt, rmsCm, checkCm, grade, residuals };
}

export const GRADE_TEXT: Record<LaneFit['grade'], string> = {
  excellent: 'Excellent — every cone within 5 cm',
  good: 'Good — every cone within 15 cm',
  check: 'Check the cones — one is off by more than 15 cm (wrong distance typed, cone moved, or not on the running line)',
  unchecked: 'Add a cone in the middle to check the calibration',
};
