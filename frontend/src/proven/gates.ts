// PROVEN camera gates: one camera per yard line (10, 20, 30, 40 yd), each
// looking straight across the lane. A gate fires when the athlete's torso
// breaks a thin vertical line in the middle of its picture, like a
// photo-finish camera. All gates run in this browser on one capture clock
// (each camera frame's capture timestamp), so differences between gates
// are split times.
//
// 0–10 yd comes from Cam A's video (first movement → hips at 10), so no
// start gate is needed: 10–20, 20–30, 30–40 come from gate differences.

import { useSyncExternalStore } from 'react';

export const GATE_LINES = [10, 20, 30, 40] as const;
export type GateLine = (typeof GATE_LINES)[number];

export interface GateStatus {
  deviceId: string;
  label: string;
  fps: number;
  /** Share of the line covered right now (0–1), for the live meter. */
  level: number;
  error?: string;
}

export interface GateRun {
  source: 'gates' | 'manual';
  /** Crossing time per line, seconds on the gate clock (manual: from 10 yd). */
  times: Partial<Record<GateLine, number>>;
  fps: Partial<Record<GateLine, number>>;
  at: string;
}

export interface GateState {
  assign: Partial<Record<GateLine, string>>; // line → camera deviceId
  running: boolean;
  armed: boolean;
  status: Partial<Record<GateLine, GateStatus>>;
  current: Partial<Record<GateLine, number>>; // crossings this rep
  lastRun: GateRun | null;
  supported: boolean;
}

// ── Detection (pure, tested) ──────────────────────────────────────────────
export const TRIGGER = 0.3; // share of the line that must change
const DIFF = 28; // luma difference that counts as "changed"

/** Share of rows whose luma differs from the empty-lane baseline. */
export function coverage(rows: Float32Array, base: Float32Array): number {
  let n = 0;
  for (let i = 0; i < rows.length; i++) if (Math.abs(rows[i] - base[i]) > DIFF) n++;
  return n / rows.length;
}

/** Sub-frame crossing time between two frames, where coverage passes TRIGGER. */
export function crossingTime(tPrev: number, cPrev: number, t: number, c: number): number {
  if (c <= cPrev) return t;
  const k = Math.min(1, Math.max(0, (TRIGGER - cPrev) / (c - cPrev)));
  return tPrev + k * (t - tPrev);
}

export function splits(run: GateRun | null): { from: number; to: number; s: number }[] {
  if (!run) return [];
  const out: { from: number; to: number; s: number }[] = [];
  for (let i = 1; i < GATE_LINES.length; i++) {
    const a = run.times[GATE_LINES[i - 1]];
    const b = run.times[GATE_LINES[i]];
    if (a != null && b != null && b > a) out.push({ from: GATE_LINES[i - 1], to: GATE_LINES[i], s: b - a });
  }
  return out;
}

// ── Store ─────────────────────────────────────────────────────────────────
const KEY = 'proven.gates.v1';
function loadAssign(): GateState['assign'] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
}

const hasProcessor = typeof window !== 'undefined' && 'MediaStreamTrackProcessor' in window;

let state: GateState = {
  assign: loadAssign(),
  running: false,
  armed: false,
  status: {},
  current: {},
  lastRun: null,
  supported: hasProcessor,
};
const listeners = new Set<() => void>();
const emit = (p: Partial<GateState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};

// ── Camera loops ──────────────────────────────────────────────────────────
interface Loop {
  stop: () => void;
}
const loops = new Map<GateLine, Loop>();
let armedAt = 0;

const W = 4; // px sampled across the line
const H = 64; // rows down the torso band

function startGate(line: GateLine, deviceId: string) {
  let stopped = false;
  let stream: MediaStream | null = null;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const base = new Float32Array(H);
  const rows = new Float32Array(H);
  let haveBase = 0;
  let prev: { t: number; c: number } | null = null;
  let fired = false;
  let frames = 0;
  let fpsT0 = 0;
  let lastLevelEmit = 0;

  const run = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { deviceId: { exact: deviceId }, frameRate: { ideal: 240 }, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.();
      if (caps?.frameRate?.max) await track.applyConstraints({ frameRate: { ideal: caps.frameRate.max } }).catch(() => {});
      const label = track.label || `Camera`;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const Processor = (window as any).MediaStreamTrackProcessor;
      const reader: ReadableStreamDefaultReader<VideoFrame> = new Processor({ track }).readable.getReader();
      emit({ status: { ...state.status, [line]: { deviceId, label, fps: 0, level: 0 } } });
      while (!stopped) {
        const { value: frame, done } = await reader.read();
        if (done || !frame) break;
        const t = frame.timestamp / 1e6; // capture clock, seconds
        const fw = frame.displayWidth;
        const fh = frame.displayHeight;
        ctx.drawImage(frame, fw / 2 - W / 2, fh * 0.25, W, fh * 0.5, 0, 0, W, H);
        frame.close();
        const px = ctx.getImageData(0, 0, W, H).data;
        for (let r = 0; r < H; r++) {
          let s = 0;
          for (let c = 0; c < W; c++) {
            const i = (r * W + c) * 4;
            s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          }
          rows[r] = s / W;
        }
        if (haveBase < 10) {
          for (let r = 0; r < H; r++) base[r] = haveBase ? base[r] * 0.8 + rows[r] * 0.2 : rows[r];
          haveBase++;
          prev = null;
          continue;
        }
        const c = coverage(rows, base);
        // Empty lane: follow slow light changes.
        if (c < 0.1) for (let r = 0; r < H; r++) base[r] = base[r] * 0.97 + rows[r] * 0.03;

        if (state.armed && t * 1000 >= armedAt && !fired && prev && c >= TRIGGER) {
          fired = true;
          const tc = crossingTime(prev.t, prev.c, t, c);
          const current = { ...state.current, [line]: tc };
          emit({ current });
          maybeFinish();
        }
        if (!state.armed) fired = false;
        prev = { t, c };

        frames++;
        const now = performance.now();
        if (!fpsT0) fpsT0 = now;
        if (now - lastLevelEmit > 120) {
          lastLevelEmit = now;
          const fps = now - fpsT0 > 500 ? (frames * 1000) / (now - fpsT0) : 0;
          if (now - fpsT0 > 2000) { frames = 0; fpsT0 = now; }
          const st = state.status[line];
          emit({ status: { ...state.status, [line]: { deviceId, label, fps: fps || st?.fps || 0, level: c } } });
        }
      }
    } catch (e) {
      emit({
        status: {
          ...state.status,
          [line]: { deviceId, label: '', fps: 0, level: 0, error: e instanceof Error ? e.message : 'camera error' },
        },
      });
    } finally {
      stream?.getTracks().forEach((tr) => tr.stop());
    }
  };
  void run();
  loops.set(line, { stop: () => { stopped = true; stream?.getTracks().forEach((tr) => tr.stop()); } });
}

function maybeFinish() {
  const lines = GATE_LINES.filter((l) => state.assign[l]);
  const done = lines.every((l) => state.current[l] != null);
  if (done && lines.length >= 2) {
    const fps: GateRun['fps'] = {};
    for (const l of lines) fps[l] = Math.round(state.status[l]?.fps ?? 0);
    emit({ armed: false, lastRun: { source: 'gates', times: { ...state.current }, fps, at: new Date().toISOString() } });
  }
}

export const gates = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  assign(line: GateLine, deviceId: string) {
    const assign = { ...state.assign, [line]: deviceId || undefined };
    localStorage.setItem(KEY, JSON.stringify(assign));
    emit({ assign });
    if (state.running) gates.start();
  },
  start() {
    gates.stopCameras();
    for (const l of GATE_LINES) {
      const id = state.assign[l];
      if (id) startGate(l, id);
    }
    emit({ running: true, status: {} });
  },
  stopCameras() {
    loops.forEach((lp) => lp.stop());
    loops.clear();
    emit({ running: false, armed: false, status: {} });
  },
  /** Ready for the next rep: clears this rep's crossings. */
  arm() {
    armedAt = performance.now() + 300;
    emit({ armed: true, current: {} });
  },
  disarm() {
    emit({ armed: false });
  },
  /** Stop waiting for the last gates and keep what fired. */
  finishNow() {
    const n = Object.keys(state.current).length;
    if (n >= 2) {
      const fps: GateRun['fps'] = {};
      for (const l of GATE_LINES) if (state.current[l] != null) fps[l] = Math.round(state.status[l]?.fps ?? 0);
      emit({ armed: false, lastRun: { source: 'gates', times: { ...state.current }, fps, at: new Date().toISOString() } });
    } else emit({ armed: false });
  },
  /** Times typed in from another timing system: split seconds per segment. */
  manual(s1020: number | null, s2030: number | null, s3040: number | null) {
    const times: GateRun['times'] = { 10: 0 };
    if (s1020 != null) times[20] = s1020;
    if (s1020 != null && s2030 != null) times[30] = s1020 + s2030;
    if (s1020 != null && s2030 != null && s3040 != null) times[40] = s1020 + s2030 + s3040;
    emit({ lastRun: { source: 'manual', times, fps: {}, at: new Date().toISOString() } });
  },
  clearRun: () => emit({ lastRun: null, current: {} }),
};

export function useGates(): GateState {
  return useSyncExternalStore(gates.subscribe, gates.get, gates.get);
}

// ── 40-yd report ──────────────────────────────────────────────────────────
const YD = 0.9144;

/** Split metrics for the 40: 0–10 from video, the rest from the gates. */
export function fortyMetrics(t010: number | null, run: GateRun | null) {
  const metrics: { label: string; value: string; note?: string }[] = [];
  const data: Record<string, number | null> = {};
  const sp = splits(run);
  if (!run || !sp.length) return { metrics, data };
  const src = run.source === 'gates' ? 'camera gates' : 'entered times';
  const speed = (s: number) => (10 * YD) / s;
  let best: { from: number; to: number; v: number } | null = null;
  for (const x of sp) {
    const v = speed(x.s);
    metrics.push({ label: `${x.from}–${x.to} yd`, value: `${x.s.toFixed(2)} s`, note: `${v.toFixed(2)} m/s · ${(v * 2.23694).toFixed(1)} mph · ${src}` });
    data[`split${x.from}_${x.to}`] = +x.s.toFixed(3);
    if (!best || v > best.v) best = { from: x.from, to: x.to, v };
  }
  const t = run.times;
  if (t[10] != null && t[30] != null) {
    metrics.push({ label: '10–30 yd (flying 20)', value: `${(t[30] - t[10]).toFixed(2)} s`, note: src });
    data.fly20 = +(t[30] - t[10]).toFixed(3);
  }
  if (t010 != null) {
    let cum = t010;
    const cums: string[] = [`10: ${cum.toFixed(2)}`];
    for (const x of sp) {
      cum += x.s;
      cums.push(`${x.to}: ${cum.toFixed(2)}`);
    }
    if (t[10] != null && t[40] != null) {
      const total = t010 + (t[40] - t[10]);
      metrics.push({ label: '40 yd time', value: `${total.toFixed(2)} s`, note: '0–10 from video + 10–40 from ' + src });
      data.forty = +total.toFixed(3);
    }
    metrics.push({ label: 'Cumulative', value: cums.join(' · '), note: 'seconds at each yard line' });
  }
  if (best) {
    metrics.push({ label: 'Fastest segment', value: `${best.from}–${best.to} yd`, note: `${best.v.toFixed(2)} m/s` });
    data.topSpeed = +best.v.toFixed(2);
  }
  return { metrics, data };
}
