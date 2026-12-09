import { describe, expect, it } from 'vitest';
import { cleanTrack, plantedSteps, sprintLabSteps } from '../steps';
import { scaleFrom, stepsOf, strideOf } from '../analysis';
import type { PoseTrack } from '../pose';

/**
 * A real-looking run, static camera, side-on: 1000×1000 px, athlete 300 px tall (1.8 m → 6 mm/px).
 * Steps every 0.25 s, 1.5 m (250 px) long, 0.1 s contact with the foot fixed on the ground.
 */
function run({ fps = 60, steps = 8, stepPx = 250, contact = 0.1, stepT = 0.25, towardCamera = false } = {}): PoseTrack {
  const n = Math.round((steps + 1) * stepT * fps);
  const ground = 0.8, H = 0.3;
  const landX = (j: number) => 0.05 + (j * stepPx) / 1000; // step j lands here
  const footAt = (side: 0 | 1, t: number) => {
    // side 0 lands on even steps, side 1 on odd
    const j = Math.floor(t / stepT);
    const mine = (j % 2) === side ? j : j - 1; // my last landing
    const tl = mine * stepT;
    if (mine < 0) return { x: landX(-1 + side), y: ground };
    if (t - tl <= contact) return { x: landX(mine), y: ground }; // planted
    // swing to landing mine+2
    const u = (t - tl - contact) / (2 * stepT - contact);
    return { x: landX(mine) + (landX(mine + 2) - landX(mine)) * u, y: ground - 0.06 * Math.sin(Math.PI * u) };
  };
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps;
    const hx = towardCamera ? 0.5 : 0.05 + (t / stepT) * (stepPx / 1000) - 0.03;
    const scale = towardCamera ? 1 + t * 0.8 : 1;
    const k = new Array(99).fill(0);
    const put = (j: number, x: number, y: number) => { k[j * 3] = x; k[j * 3 + 1] = y; k[j * 3 + 2] = 0.95; };
    const top = ground - H * scale;
    put(0, hx + 0.02, top); put(11, hx, top + 0.05); put(12, hx, top + 0.05);
    put(23, hx, ground - 0.15 * scale); put(24, hx, ground - 0.15 * scale);
    const L = footAt(0, t), R = footAt(1, t);
    const fx = (p: { x: number }) => (towardCamera ? hx + ((p.x - 0.05) % 0.5 - 0.25) * 0.1 : p.x);
    put(25, (hx + fx(L)) / 2, ground - 0.08); put(26, (hx + fx(R)) / 2, ground - 0.08);
    for (const [ids, p] of [[[27, 29, 31], L], [[28, 30, 32], R]] as const) ids.forEach((id, q) => put(id, fx(p) + (q - 1) * 0.01, p.y - (q === 0 ? 0.01 : 0)));
    return { t: +t.toFixed(4), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

/** The faults seen in real phone clips. */
function messy(tr: PoseTrack): PoseTrack {
  const frames = tr.frames.map((f) => ({ ...f, k: f.k ? f.k.slice() : null }));
  for (let i = 3; i < frames.length; i += 5) frames[i].k = frames[i - 1].k!.slice(); // repeated video frames
  const swap = (k: number[]) => { for (const [a, b] of [[25, 26], [27, 28], [29, 30], [31, 32]]) for (let q = 0; q < 3; q++) [k[a * 3 + q], k[b * 3 + q]] = [k[b * 3 + q], k[a * 3 + q]]; };
  [17, 41, 42, 77].forEach((i) => frames[i]?.k && swap(frames[i].k!)); // left/right labels swapped
  if (frames[60]?.k) for (const id of [27, 28, 29, 30, 31, 32]) frames[60].k![id * 3 + 1] = 0.3; // feet above hips (glitch)
  return { ...tr, frames };
}

describe('footsteps from planted feet', () => {
  it('finds every step, alternating, with the right contact time', () => {
    const st = plantedSteps(run());
    expect(st.length).toBeGreaterThanOrEqual(7);
    for (let i = 1; i < st.length; i++) expect(st[i].side).not.toBe(st[i - 1].side);
    for (const s of st) { expect(s.contactMs).toBeGreaterThanOrEqual(80); expect(s.contactMs).toBeLessThanOrEqual(140); }
  });

  it('measures the real step length on the lane', () => {
    const tr = run();
    const sc = scaleFrom(tr, { pts: [[0.05, 0.8], [0.55, 0.8]], meters: 3 }, null)!; // 500 px = 3 m
    const s = strideOf(tr, stepsOf(tr), sc);
    // steady running (after the start): every step 1.5 m (250 px), every stride 3.0 m
    const steady = s.rows.filter((r) => r.t >= 1.0);
    for (const r of steady) { expect(r.stepM!).toBeCloseTo(1.5, 1); expect(r.strideM!).toBeCloseTo(3.0, 1); }
    expect(steady.length).toBeGreaterThanOrEqual(5);
  });

  it('cleans repeated frames, swapped legs and glitch frames — same steps as the clean clip', () => {
    const clean = sprintLabSteps(run());
    const { report } = cleanTrack(messy(run()));
    expect(report.dupes).toBeGreaterThan(0);
    expect(report.swaps).toBeGreaterThan(0);
    expect(report.rejected).toBeGreaterThan(0);
    const st = stepsOf(messy(run()));
    expect(st.length).toBe(clean.length);
    st.forEach((s, i) => { expect(Math.abs(s.t - clean[i].t)).toBeLessThan(0.04); expect(Math.abs(s.x! - clean[i].x)).toBeLessThan(0.015); });
  });

  it('standing still is not a step', () => {
    const tr = run();
    const still = { ...tr, frames: tr.frames.map((f) => ({ ...f, k: tr.frames[0].k })) };
    // identical frames are all repeats; jitter them slightly so they are real frames of a still athlete
    still.frames = still.frames.map((f, i) => ({ ...f, k: f.k!.map((v, q) => (q % 3 === 2 ? v : v + ((i * 7 + q) % 3) * 1e-4)) }));
    expect(plantedSteps(still).length).toBe(0);
  });

  it('a run toward the camera gives steps but no distances, and says why', () => {
    // Head-on: each landing is lower in the picture (closer) and the athlete grows; feet barely move sideways.
    const fps = 60, stepT = 0.3, contact = 0.12;
    const land = (j: number) => ({ x: 0.5 + (j % 2 ? 0.02 : -0.02), y: 0.55 + 0.04 * j });
    const foot = (side: 0 | 1, t: number) => {
      const j = Math.floor(t / stepT), mine = j % 2 === side ? j : j - 1, tl = mine * stepT;
      if (mine < 0) return land(side - 1);
      if (t - tl <= contact) return land(mine);
      const u = (t - tl - contact) / (2 * stepT - contact), a = land(mine), b = land(mine + 2);
      return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u - 0.04 * Math.sin(Math.PI * u) };
    };
    const frames = Array.from({ length: Math.round(8 * stepT * fps) }, (_, i) => {
      const t = i / fps, g = 0.55 + (0.04 * t) / stepT, H = 0.2 * (1 + (0.04 * t) / stepT / 0.4);
      const k = new Array(99).fill(0);
      const put = (j: number, x: number, y: number) => { k[j * 3] = x; k[j * 3 + 1] = y; k[j * 3 + 2] = 0.95; };
      put(0, 0.5, g - H); put(11, 0.49, g - H * 0.8); put(12, 0.51, g - H * 0.8); put(23, 0.49, g - H * 0.45); put(24, 0.51, g - H * 0.45);
      const L = foot(0, t), R = foot(1, t);
      put(25, L.x, g - H * 0.25); put(26, R.x, g - H * 0.25);
      for (const [ids, p] of [[[27, 29, 31], L], [[28, 30, 32], R]] as const) ids.forEach((id) => put(id, p.x, p.y));
      return { t: +t.toFixed(4), k };
    });
    const tr: PoseTrack = { fps, w: 1000, h: 1000, frames, model: 'test' };
    const st = stepsOf(tr);
    // head-on is outside SprintLab's side-on rule: whatever is counted, no length is measured
    const s = strideOf(tr, st, scaleFrom(tr, { pts: [[0.05, 0.8], [0.55, 0.8]], meters: 3 }, null));
    expect(s.measured).toBe(0);
    expect(s.rows.some((r) => /toward or away/.test(r.why ?? ''))).toBe(true);
  });
});

describe('a camera that follows and tilts', () => {
  // the camera pans with the athlete (he stays mid-picture) and tilts, so the ground drifts down the picture
  const follow = (tr: PoseTrack, tiltPerS: number): PoseTrack => ({
    ...tr,
    frames: tr.frames.map((f) => {
      if (!f.k) return f;
      const k = [...f.k];
      const hx = (k[69] + k[72]) / 2;
      for (let j = 0; j < 33; j++) { k[j * 3] = k[j * 3] - hx + 0.5; k[j * 3 + 1] = k[j * 3 + 1] - 0.1 + tiltPerS * f.t; }
      return { ...f, k };
    }),
  });
  // the test runner appears from nowhere at t = 0, so the running steps (t >= 0.5 s) are compared
  const running = (tr: PoseTrack) => sprintLabSteps(tr).filter((x) => x.t >= 0.49).map((x) => [x.t, x.side, x.contactMs]);
  it('counts the same steps, same feet, same contact times as a still camera', () => {
    const still = running(run({ steps: 10 }));
    expect(still.length).toBe(9);
    expect(running(follow(run({ steps: 10 }), 0.1))).toEqual(still);
  });
});
