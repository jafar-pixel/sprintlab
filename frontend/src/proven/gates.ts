// PROVEN camera gates.
//
// One camera per line, looking straight across the lane at hip height and
// seeing about 5 yd either side. All gates run in this browser on one
// capture clock (each frame's capture timestamp), so differences between
// gates are split times.
//
//  · Start gate (40 yd): the clock starts on the athlete's first movement
//    at the start line, like a touch pad.
//  · Every other gate fires when the torso covers 30% of the middle line of
//    its picture, timed between frames (photo-finish style).
//  · While armed, each gate also records a short clip. After the rep the
//    PROVEN server finds the ground contacts in each clip, and the app counts
//    steps, step frequency and contact time for every split.

import { useSyncExternalStore } from 'react';
import { ArrayBufferTarget, Muxer } from 'webm-muxer';

export type ProfileId = '40yd' | 'fly30';
export interface GateProfile {
  id: ProfileId;
  name: string;
  unit: 'yd' | 'm';
  positions: number[];
  /** movement: first gate starts on first movement; break: every gate is a line break. */
  start: 'movement' | 'break';
}

export const PROFILES: Record<ProfileId, GateProfile> = {
  '40yd': { id: '40yd', name: '40 yd', unit: 'yd', positions: [0, 10, 20, 30, 40], start: 'movement' },
  fly30: { id: 'fly30', name: '30 m fly', unit: 'm', positions: [0, 10, 20, 30], start: 'break' },
};

export const toMeters = (p: GateProfile, d: number) => (p.unit === 'yd' ? d * 0.9144 : d);

export interface GateStatus {
  label: string;
  fps: number;
  level: number;
  error?: string;
  encoding?: boolean;
}

export interface GateContact { foot: 'left' | 'right'; on: number; off: number; gate: number }

export interface GateRun {
  profile: ProfileId;
  source: 'gates' | 'manual';
  /** Gate clock seconds per position (manual: seconds from the first gate). */
  times: Record<number, number>;
  fps: Record<number, number>;
  contacts: GateContact[] | null;
  stepsStatus: 'none' | 'working' | 'done' | 'error';
  stepsError?: string;
  at: string;
}

export interface GateState {
  profile: ProfileId;
  assign: Record<ProfileId, Record<number, string>>;
  running: boolean;
  armed: boolean;
  status: Record<number, GateStatus>;
  current: Record<number, number>;
  lastRun: GateRun | null;
  supported: boolean;
  canRecord: boolean;
}

// ── Detection (pure, tested) ──────────────────────────────────────────────
export const TRIGGER = 0.3;
export const MOVE_TRIGGER = 0.06;
const DIFF = 28;

export function coverage(rows: Float32Array, base: Float32Array, diff = DIFF): number {
  let n = 0;
  for (let i = 0; i < rows.length; i++) if (Math.abs(rows[i] - base[i]) > diff) n++;
  return n / rows.length;
}

export function crossingTime(tPrev: number, cPrev: number, t: number, c: number, trig = TRIGGER): number {
  if (c <= cPrev) return t;
  const k = Math.min(1, Math.max(0, (trig - cPrev) / (c - cPrev)));
  return tPrev + k * (t - tPrev);
}

export interface Split {
  from: number;
  to: number;
  s: number;
  steps: number | null;
  freq: number | null;
  contactMs: number | null;
  stepLength: number | null;
}

/** Merge contacts seen by two neighbouring gates (same foot within 40 ms). */
export function mergeContacts(cs: GateContact[]): GateContact[] {
  const sorted = [...cs].sort((a, b) => a.on - b.on);
  const out: GateContact[] = [];
  for (const c of sorted) {
    const dup = out.find((o) => o.foot === c.foot && Math.abs(o.on - c.on) < 0.04);
    if (!dup) out.push(c);
  }
  return out;
}

export function splits(run: GateRun | null): Split[] {
  if (!run) return [];
  const p = PROFILES[run.profile];
  const contacts = run.contacts ? mergeContacts(run.contacts) : null;
  const out: Split[] = [];
  for (let i = 1; i < p.positions.length; i++) {
    const a = run.times[p.positions[i - 1]];
    const b = run.times[p.positions[i]];
    if (a == null || b == null || b <= a) continue;
    const s = b - a;
    let steps: number | null = null;
    let freq: number | null = null;
    let contactMs: number | null = null;
    let stepLength: number | null = null;
    if (contacts && run.source === 'gates') {
      const inSeg = contacts.filter((c) => c.on >= a && c.on < b);
      steps = inSeg.length;
      if (steps > 0) {
        freq = steps / s;
        contactMs = (inSeg.reduce((m, c) => m + (c.off - c.on), 0) / steps) * 1000;
        stepLength = toMeters(p, p.positions[i] - p.positions[i - 1]) / steps;
      }
    }
    out.push({ from: p.positions[i - 1], to: p.positions[i], s, steps, freq, contactMs, stepLength });
  }
  return out;
}

// ── Store ─────────────────────────────────────────────────────────────────
const KEY = 'proven.gates.v2';
function loadAssign(): GateState['assign'] {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (a && a['40yd'] && a.fly30) return a;
  } catch {
    /* ignore */
  }
  return { '40yd': {}, fly30: {} };
}

const w = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : {};
let state: GateState = {
  profile: '40yd',
  assign: loadAssign(),
  running: false,
  armed: false,
  status: {},
  current: {},
  lastRun: null,
  supported: 'MediaStreamTrackProcessor' in w,
  canRecord: 'VideoEncoder' in w,
};
const listeners = new Set<() => void>();
const emit = (p: Partial<GateState>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
const setStatus = (pos: number, s: Partial<GateStatus>) =>
  emit({ status: { ...state.status, [pos]: { ...{ label: '', fps: 0, level: 0 }, ...state.status[pos], ...s } } });

// ── Clip recorder per gate (WebCodecs VP8 → WebM) ─────────────────────────
interface Chunk { data: Uint8Array; type: 'key' | 'delta'; ts: number }
class ClipRecorder {
  private enc: VideoEncoder | null = null;
  chunks: Chunk[] = [];
  meta: EncodedVideoChunkMetadata | undefined;
  w = 0;
  h = 0;
  private lastKey = 0;
  dropped = 0;

  start(width: number, height: number, fps: number) {
    this.stop();
    this.w = width;
    this.h = height;
    this.chunks = [];
    this.meta = undefined;
    this.dropped = 0;
    this.enc = new VideoEncoder({
      output: (chunk, meta) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        if (meta?.decoderConfig && !this.meta) this.meta = meta;
        this.chunks.push({ data, type: chunk.type as 'key' | 'delta', ts: chunk.timestamp });
      },
      error: () => { this.enc = null; },
    });
    this.enc.configure({
      codec: 'vp8', width, height, bitrate: 6_000_000, framerate: Math.max(30, fps || 120),
      latencyMode: 'realtime', hardwareAcceleration: 'no-preference',
    });
    this.lastKey = 0;
  }

  add(frame: VideoFrame) {
    if (!this.enc || this.enc.state !== 'configured') return;
    if (this.enc.encodeQueueSize > 24) { this.dropped++; return; } // CPU behind: skip, keep timing
    const key = frame.timestamp - this.lastKey > 500_000;
    if (key) this.lastKey = frame.timestamp;
    this.enc.encode(frame, { keyFrame: key });
  }

  /** Keep only the last `sec` seconds (whole groups from a keyframe). */
  trim(sec: number) {
    if (!this.chunks.length) return;
    const lastTs = this.chunks[this.chunks.length - 1].ts;
    let cut = 0;
    for (let i = 0; i < this.chunks.length; i++) {
      if (this.chunks[i].type === 'key' && this.chunks[i].ts < lastTs - sec * 1e6) cut = i;
    }
    if (cut > 0) this.chunks = this.chunks.slice(cut);
  }

  async clip(fromUs: number, toUs: number): Promise<{ blob: Blob; t0: number } | null> {
    if (this.enc) await this.enc.flush().catch(() => {});
    let i0 = 0;
    for (let i = 0; i < this.chunks.length; i++) if (this.chunks[i].type === 'key' && this.chunks[i].ts <= fromUs) i0 = i;
    const sel = this.chunks.slice(i0).filter((c) => c.ts <= toUs);
    if (sel.length < 5) return null;
    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: 'V_VP8', width: this.w, height: this.h },
      firstTimestampBehavior: 'offset',
    });
    sel.forEach((c, k) => muxer.addVideoChunkRaw(c.data, c.type, c.ts, k === 0 ? this.meta : undefined));
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: 'video/webm' }), t0: sel[0].ts / 1e6 };
  }

  stop() {
    try { this.enc?.close(); } catch { /* closed */ }
    this.enc = null;
  }
}

// ── Gate loops ────────────────────────────────────────────────────────────
interface Loop { stop: () => void; rec: ClipRecorder }
const loops = new Map<number, Loop>();
let armedAt = 0;

const LW = 4;
const LH = 64;
const MW = 24; // start gate: movement grid
const MH = 32;

function startGate(pos: number, deviceId: string, isStart: boolean) {
  let stopped = false;
  let stream: MediaStream | null = null;
  const canvas = new OffscreenCanvas(isStart ? MW : LW, isStart ? MH : LH);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const n = isStart ? MW * MH : LH;
  const base = new Float32Array(n);
  const vals = new Float32Array(n);
  let haveBase = 0;
  let prev: { t: number; c: number } | null = null;
  let fired = false;
  let still = 0; // start gate: frames the athlete has been set
  let frames = 0;
  let fpsT0 = 0;
  let lastEmit = 0;
  let wasArmed = false;
  const rec = new ClipRecorder();

  const run = async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { deviceId: { exact: deviceId }, frameRate: { ideal: 240 }, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      const track = stream.getVideoTracks()[0];
      const caps = track.getCapabilities?.();
      if (caps?.frameRate?.max) await track.applyConstraints({ frameRate: { ideal: caps.frameRate.max } }).catch(() => {});
      const set = track.getSettings();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const reader: ReadableStreamDefaultReader<VideoFrame> = new (window as any).MediaStreamTrackProcessor({ track }).readable.getReader();
      setStatus(pos, { label: track.label || 'Camera', fps: 0, level: 0, error: undefined });
      while (!stopped) {
        const { value: frame, done } = await reader.read();
        if (done || !frame) break;
        const t = frame.timestamp / 1e6;
        const fw = frame.displayWidth;
        const fh = frame.displayHeight;

        // record while armed
        if (state.armed && !wasArmed && state.canRecord) rec.start(fw, fh, set.frameRate ?? 120);
        if (state.armed && state.canRecord) {
          rec.add(frame);
          if (!fired && isStart) rec.trim(3); // waiting in the set position: keep the last 3 s
        }
        wasArmed = state.armed;

        if (isStart) ctx.drawImage(frame, fw * 0.25, fh * 0.15, fw * 0.5, fh * 0.75, 0, 0, MW, MH);
        else ctx.drawImage(frame, fw / 2 - LW / 2, fh * 0.25, LW, fh * 0.5, 0, 0, LW, LH);
        frame.close();
        const px = ctx.getImageData(0, 0, isStart ? MW : LW, isStart ? MH : LH).data;
        if (isStart) {
          for (let i = 0; i < n; i++) vals[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        } else {
          for (let r = 0; r < LH; r++) {
            let s = 0;
            for (let c = 0; c < LW; c++) {
              const i = (r * LW + c) * 4;
              s += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
            }
            vals[r] = s / LW;
          }
        }
        if (haveBase < 10) {
          for (let i = 0; i < n; i++) base[i] = haveBase ? base[i] * 0.8 + vals[i] * 0.2 : vals[i];
          haveBase++;
          prev = null;
          continue;
        }
        const c = coverage(vals, base);
        const armedNow = state.armed && t * 1000 >= armedAt;
        if (isStart) {
          // Baseline = the athlete set in position. Follow it while still.
          if (c < MOVE_TRIGGER / 2) {
            for (let i = 0; i < n; i++) base[i] = base[i] * 0.85 + vals[i] * 0.15;
            still++;
          } else if (c < MOVE_TRIGGER) still++;
          if (armedNow && !fired && prev && still > 15 && c >= MOVE_TRIGGER) {
            fired = true;
            emit({ current: { ...state.current, [pos]: crossingTime(prev.t, prev.c, t, c, MOVE_TRIGGER) } });
            maybeFinish();
          }
          if (c >= MOVE_TRIGGER && !armedNow) still = 0;
        } else {
          if (c < 0.1) for (let i = 0; i < n; i++) base[i] = base[i] * 0.97 + vals[i] * 0.03;
          if (armedNow && !fired && prev && c >= TRIGGER) {
            fired = true;
            emit({ current: { ...state.current, [pos]: crossingTime(prev.t, prev.c, t, c) } });
            maybeFinish();
          }
        }
        if (!state.armed) fired = false;
        prev = { t, c };

        frames++;
        const now = performance.now();
        if (!fpsT0) fpsT0 = now;
        if (now - lastEmit > 120) {
          lastEmit = now;
          const fps = now - fpsT0 > 500 ? (frames * 1000) / (now - fpsT0) : 0;
          if (now - fpsT0 > 2000) { frames = 0; fpsT0 = now; }
          setStatus(pos, { fps: fps || state.status[pos]?.fps || 0, level: isStart ? (c / MOVE_TRIGGER) * TRIGGER : c, encoding: state.armed && state.canRecord });
        }
      }
    } catch (e) {
      setStatus(pos, { error: e instanceof Error ? e.message : 'camera error' });
    } finally {
      stream?.getTracks().forEach((tr) => tr.stop());
    }
  };
  void run();
  loops.set(pos, { rec, stop: () => { stopped = true; rec.stop(); stream?.getTracks().forEach((tr) => tr.stop()); } });
}

function assigned(): number[] {
  const p = PROFILES[state.profile];
  return p.positions.filter((x) => state.assign[state.profile][x]);
}

function maybeFinish(force = false) {
  const lines = assigned();
  const done = lines.every((l) => state.current[l] != null);
  const n = Object.keys(state.current).length;
  if ((done && lines.length >= 2) || (force && n >= 2)) {
    const fps: Record<number, number> = {};
    for (const l of lines) if (state.current[l] != null) fps[l] = Math.round(state.status[l]?.fps ?? 0);
    const run: GateRun = {
      profile: state.profile, source: 'gates', times: { ...state.current }, fps, contacts: null,
      stepsStatus: state.canRecord ? 'working' : 'none', at: new Date().toISOString(),
    };
    emit({ armed: false, lastRun: run });
    if (state.canRecord) setTimeout(() => void countSteps(run), 600); // let each gate record past its line
  } else if (force) emit({ armed: false });
}

const BACKEND = (import.meta as unknown as { env: { VITE_POSE_BACKEND_URL?: string } }).env?.VITE_POSE_BACKEND_URL ?? 'http://localhost:8000';

/** Each gate's clip covers the athlete between its neighbours' crossings. */
async function countSteps(run: GateRun) {
  const p = PROFILES[run.profile];
  const pos = p.positions.filter((x) => run.times[x] != null);
  const all: GateContact[] = [];
  try {
    for (let i = 0; i < pos.length; i++) {
      const lp = loops.get(pos[i]);
      if (!lp) continue;
      const from = (run.times[pos[Math.max(0, i - 1)]] - 0.35) * 1e6;
      const to = (run.times[pos[Math.min(pos.length - 1, i + 1)]] + 0.35) * 1e6;
      const clip = await lp.rec.clip(from, to);
      if (!clip) continue;
      const fd = new FormData();
      fd.append('file', new File([clip.blob], `gate-${pos[i]}.webm`, { type: 'video/webm' }));
      const res = await fetch(`${BACKEND}/proven/gatesteps`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error(`server ${res.status}`);
      const out = (await res.json()) as { contacts: { foot: 'left' | 'right'; on: number; off: number }[] };
      for (const c of out.contacts) all.push({ foot: c.foot, on: clip.t0 + c.on, off: clip.t0 + c.off, gate: pos[i] });
    }
    if (state.lastRun?.at === run.at) emit({ lastRun: { ...run, contacts: all, stepsStatus: 'done' } });
  } catch (e) {
    if (state.lastRun?.at === run.at) emit({ lastRun: { ...run, stepsStatus: 'error', stepsError: e instanceof Error ? e.message : 'error' } });
  }
}

export const gates = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setProfile(profile: ProfileId) {
    if (profile === state.profile) return;
    const wasRunning = state.running;
    gates.stopCameras();
    emit({ profile, lastRun: null, current: {} });
    if (wasRunning) gates.start();
  },
  assign(pos: number, deviceId: string) {
    const prof = { ...state.assign[state.profile] };
    if (deviceId) prof[pos] = deviceId;
    else delete prof[pos];
    const assign = { ...state.assign, [state.profile]: prof };
    localStorage.setItem(KEY, JSON.stringify(assign));
    emit({ assign });
    if (state.running) gates.start();
  },
  start() {
    gates.stopCameras();
    const p = PROFILES[state.profile];
    for (const pos of p.positions) {
      const id = state.assign[state.profile][pos];
      if (id) startGate(pos, id, p.start === 'movement' && pos === p.positions[0]);
    }
    emit({ running: true, status: {} });
  },
  stopCameras() {
    loops.forEach((lp) => lp.stop());
    loops.clear();
    emit({ running: false, armed: false, status: {} });
  },
  arm() {
    armedAt = performance.now() + 300;
    emit({ armed: true, current: {} });
  },
  finishNow: () => maybeFinish(true),
  /** Times typed in from another timing system: one split per segment. */
  manual(segs: (number | null)[]) {
    const p = PROFILES[state.profile];
    const times: Record<number, number> = { [p.positions[0]]: 0 };
    let t = 0;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (s == null) break;
      t += s;
      times[p.positions[i + 1]] = t;
    }
    emit({ lastRun: { profile: state.profile, source: 'manual', times, fps: {}, contacts: null, stepsStatus: 'none', at: new Date().toISOString() } });
  },
  clearRun: () => emit({ lastRun: null, current: {} }),
};

export function useGates(): GateState {
  return useSyncExternalStore(gates.subscribe, gates.get, gates.get);
}

// ── Report metrics ────────────────────────────────────────────────────────
export function gateMetrics(run: GateRun | null) {
  const metrics: { label: string; value: string; note?: string }[] = [];
  const data: Record<string, number | null> = {};
  const sp = splits(run);
  if (!run || !sp.length) return { metrics, data, splits: sp };
  const p = PROFILES[run.profile];
  const src = run.source === 'gates' ? 'camera gates' : 'entered times';
  const t = run.times;
  const first = p.positions[0];
  const last = p.positions[p.positions.length - 1];
  if (t[first] != null && t[last] != null) {
    const total = t[last] - t[first];
    metrics.push({
      label: run.profile === '40yd' ? '40 yd time' : '30 m fly time',
      value: `${total.toFixed(2)} s`,
      note: run.profile === '40yd' ? `first movement to the 40 · ${src}` : `${(30 / total).toFixed(2)} m/s average · ${src}`,
    });
    data.total = +total.toFixed(3);
  }
  let best: Split | null = null;
  for (const x of sp) {
    if (!best || x.s < best.s) best = x;
    data[`split${x.from}_${x.to}`] = +x.s.toFixed(3);
    data[`steps${x.from}_${x.to}`] = x.steps;
    data[`freq${x.from}_${x.to}`] = x.freq != null ? +x.freq.toFixed(2) : null;
  }
  if (run.profile === '40yd' && t[10] != null && t[30] != null) {
    metrics.push({ label: '10–30 yd (flying 20)', value: `${(t[30] - t[10]).toFixed(2)} s`, note: src });
    data.fly20 = +(t[30] - t[10]).toFixed(3);
  }
  if (best) {
    const v = toMeters(p, best.to - best.from) / best.s;
    metrics.push({ label: 'Top speed', value: `${v.toFixed(2)} m/s`, note: `${(v * 2.23694).toFixed(1)} mph · ${best.from}–${best.to} ${p.unit}` });
    data.topSpeed = +v.toFixed(2);
  }
  if (sp.some((x) => x.steps != null)) {
    const steps = sp.reduce((m, x) => m + (x.steps ?? 0), 0);
    metrics.push({ label: 'Total steps', value: String(steps), note: 'all splits, from the gate clips' });
    data.totalSteps = steps;
  }
  return { metrics, data, splits: sp };
}
