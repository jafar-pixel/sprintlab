// Reps from the training sensors, found on their own for every drill. Each drill in the
// library is read by the detector that measures what matters for it:
//   sprint        accelerations, starts, sleds, hills, max velocity — steps, step rate, impact, trunk lean
//   rhythm        skips, marches, dribbles, wickets, wall drills, ladders — contacts, rate, evenness
//   plyo          jumps, hops, bounds, pogos, depth jumps — height, flight, ground contact, RSI
//   landing       drop-and-stick, snap-downs, landing-to-reload — landing impact, time to stick
//   agility       cuts, shuffles, 5-10-5, L-drill — time, cuts, sharpest turn
//   lift          squats, hinges, presses, pulls, Olympic, accessories — rep time, drive (bar-speed proxy)
//   hold          planks, isometrics, bridges, hangs — hold time, steadiness
//   carry         farmer's walks, sled drags, band walks — time, steps, pace
//   throw         med-ball throws — release power
//   conditioning  shuttles, tempo, 200–800 m, repeat sprints — time per run, steps, heart rate
// Warm-up and mobility drills track heart rate only. Each rep is compared with the best rep of
// its set; a drop past the line for that kind of work means quality is gone and the set ends.
import { strikeTimes, type AccSample, type BackSample, type HrSample } from './sensors';

export type Mode = 'sprint' | 'rhythm' | 'plyo' | 'landing' | 'agility' | 'lift' | 'hold' | 'carry' | 'throw' | 'conditioning';
export const MODES: { key: Mode; name: string; sensor: string }[] = [
  { key: 'sprint', name: 'Sprint', sensor: 'shin' },
  { key: 'rhythm', name: 'Rhythm drills', sensor: 'shin' },
  { key: 'plyo', name: 'Jumps & plyos', sensor: 'lower back or shin' },
  { key: 'landing', name: 'Landings', sensor: 'lower back' },
  { key: 'agility', name: 'Agility', sensor: 'shin, and lower back for cuts' },
  { key: 'lift', name: 'Lifts', sensor: 'lower back, or strapped to the bar' },
  { key: 'hold', name: 'Holds', sensor: 'on the body part that holds the position' },
  { key: 'carry', name: 'Carries & walks', sensor: 'shin' },
  { key: 'throw', name: 'Throws', sensor: 'lower back' },
  { key: 'conditioning', name: 'Conditioning', sensor: 'shin, with the heart-rate strap' },
];
/** Quality drop (from the best rep of the set) that ends a set. */
export const TIRED_PCT: Record<Mode, number> = { sprint: 6, rhythm: 8, plyo: 10, landing: 25, agility: 5, lift: 20, hold: 20, carry: 10, throw: 10, conditioning: 5 };

/** The detector for a drill, from its name and library category (null = warm-up / mobility). */
export function modeOfDrill(name: string | null | undefined, cat: string | null | undefined): Mode | null {
  const n = (name ?? '').toLowerCase(), c = (cat ?? '').toLowerCase();
  const holdRx = /\bhold\b|isometric|\biso\b|plank|bar hang|supermen/;
  const carryRx = /farmer|sled drag|monster walk|lateral walk|band.*walk/;
  if (c.startsWith('warm') || c.startsWith('mobility')) return null;
  if (c.startsWith('plyo')) {
    if (/drop-and-stick|snap-down|landing-to-reload/.test(n)) return 'landing';
    if (/med-ball/.test(n)) return 'throw';
    return 'plyo';
  }
  if (c.startsWith('agility')) return 'agility';
  if (c.startsWith('speed')) return 'rhythm'; // ladders
  if (c.startsWith('mechanics')) return holdRx.test(n) ? 'hold' : /bound/.test(n) ? 'plyo' : 'rhythm';
  if (c.startsWith('conditioning')) return carryRx.test(n) ? 'carry' : 'conditioning';
  if (/^(strength|squat|press|pull|olympic|accessory|core)/.test(c)) {
    if (holdRx.test(n)) return 'hold';
    if (carryRx.test(n)) return 'carry';
    if (/jump/.test(n)) return 'plyo';
    return 'lift';
  }
  if (c.startsWith('sprint') || c.startsWith('acceleration')) {
    if (/wicket|skip|march|high knees|butt kick|wall dri|fence lean/.test(n)) return 'rhythm';
    return 'sprint';
  }
  return n || c ? 'sprint' : null;
}
/** Category only (when the drill name is not known). */
export const modeOfCategory = (cat: string | null | undefined) => modeOfDrill('', cat);

export interface Col { key: string; label: string; unit?: string }
export const COLUMNS: Record<Mode, Col[]> = {
  sprint: [{ key: 'steps', label: 'Steps' }, { key: 'step_rate', label: 'Steps/min' }, { key: 'peak_g', label: 'Impact', unit: 'g' }, { key: 'lean_deg', label: 'Trunk lean', unit: '°' }],
  rhythm: [{ key: 'contacts', label: 'Contacts' }, { key: 'rate', label: 'Per min' }, { key: 'even_pct', label: 'Evenness', unit: '%' }, { key: 'peak_g', label: 'Impact', unit: 'g' }],
  plyo: [{ key: 'height_cm', label: 'Height', unit: 'cm' }, { key: 'flight_ms', label: 'Flight', unit: 'ms' }, { key: 'contact_ms', label: 'Contact', unit: 'ms' }, { key: 'rsi', label: 'RSI' }],
  landing: [{ key: 'impact_g', label: 'Landing', unit: 'g' }, { key: 'stick_ms', label: 'Time to stick', unit: 'ms' }],
  agility: [{ key: 'time_s', label: 'Time', unit: 's' }, { key: 'turns', label: 'Cuts' }, { key: 'turn_rate', label: 'Sharpest', unit: '°/s' }, { key: 'steps', label: 'Steps' }],
  lift: [{ key: 'rep_s', label: 'Rep time', unit: 's' }, { key: 'drive_g', label: 'Drive', unit: 'g' }],
  hold: [{ key: 'hold_s', label: 'Hold', unit: 's' }, { key: 'angle_deg', label: 'Position', unit: '°' }, { key: 'steady_pct', label: 'Steadiness', unit: '%' }],
  carry: [{ key: 'time_s', label: 'Time', unit: 's' }, { key: 'steps', label: 'Steps' }, { key: 'rate', label: 'Steps/min' }],
  throw: [{ key: 'peak_g', label: 'Release', unit: 'g' }, { key: 'turn_rate', label: 'Rotation', unit: '°/s' }],
  conditioning: [{ key: 'time_s', label: 'Time', unit: 's' }, { key: 'steps', label: 'Steps' }, { key: 'step_rate', label: 'Steps/min' }],
};
/** What each kind of work is judged on (higher is better). */
const SCORE: Record<Mode, (m: Record<string, number | null>) => number | null> = {
  sprint: (m) => m.step_rate,
  rhythm: (m) => m.even_pct,
  plyo: (m) => m.rsi ?? m.height_cm,
  landing: (m) => (m.stick_ms ? 1 / m.stick_ms : null),
  agility: (m) => (m.time_s ? 1 / m.time_s : null),
  lift: (m) => m.drive_g,
  hold: (m) => m.hold_s,
  carry: (m) => m.rate,
  throw: (m) => m.peak_g,
  conditioning: (m) => (m.time_s ? 1 / m.time_s : null),
};
/** The measure a "down X%" message names. */
export const SCORE_NAME: Record<Mode, string> = {
  sprint: 'Step rate', rhythm: 'Rhythm evenness', plyo: 'Reactive strength', landing: 'Landing control', agility: 'Time', lift: 'Drive (bar speed)',
  hold: 'Hold time', carry: 'Pace', throw: 'Release power', conditioning: 'Pace',
};

export interface Rep {
  n: number; set: number; mode: Mode; start: number; end: number;
  metrics: Record<string, number | null>;
  hr_start: number | null; hr_peak: number | null;
  /** quality below the best rep of the set, in % */
  drop_pct: number | null; tired: boolean;
  /** kept for sprint history lines */
  step_rate?: number | null;
}

interface Raw { mode: Mode; start: number; end: number; metrics: Record<string, number | null> }
type Src = AccSample[];
const r1 = (x: number, d = 0) => +x.toFixed(d);
const win = <T extends { t: number }>(xs: T[], a: number, b: number) => xs.filter((x) => x.t >= a && x.t <= b);
const maxOf = (xs: number[]) => (xs.length ? Math.max(...xs) : null);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => { const m = mean(xs); return Math.sqrt(mean(xs.map((x) => (x - m) ** 2))); };
function runsOf(strikes: number[], gap: number) {
  const runs: number[][] = [];
  for (const t of strikes) { const cur = runs[runs.length - 1]; if (cur && t - cur[cur.length - 1] <= gap) cur.push(t); else runs.push([t]); }
  return runs;
}
/** How the sensor sat while the athlete stood still at the start. */
function standingPitch(xs: { g: number; pitch?: number }[]) {
  const still = xs.slice(0, 40).filter((x) => x.pitch != null && Math.abs(x.g - 1) < 0.08);
  return still.length >= 5 ? mean(still.map((x) => x.pitch!)) : null;
}
/** Single big spikes at least `gap` s apart. */
function spikes(src: Src, thr: number, gap: number) {
  const out: AccSample[] = [];
  for (let i = 1; i < src.length - 1; i++) {
    const x = src[i];
    if (x.g > thr && x.g >= src[i - 1].g && x.g >= src[i + 1].g) {
      const p = out[out.length - 1];
      if (p && x.t - p.t < gap) { if (x.g > p.g) out[out.length - 1] = x; } else out.push(x);
    }
  }
  return out;
}

// ── sprint ──────────────────────────────────────────────────────────────────
function sprints(src: Src, back: BackSample[], base: number | null): Raw[] {
  return runsOf(strikeTimes(src), 1.5).filter((r) => r.length >= 4).map((r) => {
    const start = r[0], end = r[r.length - 1];
    const lean = base == null ? [] : win(back, start, end).filter((x) => x.pitch != null && Math.abs(x.g - 1) > 0.15).map((x) => x.pitch! - base);
    return { mode: 'sprint', start, end, metrics: {
      steps: r.length,
      step_rate: end > start ? Math.round(((r.length - 1) / (end - start)) * 60) : null,
      peak_g: (() => { const m = maxOf(win(src, start - 0.1, end + 0.1).map((x) => x.g)); return m == null ? null : r1(m, 1); })(),
      lean_deg: lean.length ? Math.round(Math.abs(mean(lean))) : null,
    } };
  });
}

// ── rhythm: contacts with gentler impacts (skips, marches, dribbles), and how even they are ──
function rhythm(src: Src): Raw[] {
  return runsOf(strikeTimes(src, 1.15, 0.15), 1.2).filter((r) => r.length >= 6).map((r) => {
    const start = r[0], end = r[r.length - 1];
    const gaps = r.slice(1).map((t, i) => t - r[i]);
    const cv = sd(gaps) / mean(gaps);
    return { mode: 'rhythm', start, end, metrics: {
      contacts: r.length,
      rate: Math.round(((r.length - 1) / (end - start)) * 60),
      even_pct: Math.max(0, Math.round(100 * (1 - cv))),
      peak_g: (() => { const m = maxOf(win(src, start - 0.1, end + 0.1).map((x) => x.g)); return m == null ? null : r1(m, 1); })(),
    } };
  });
}

// ── plyo: flight = the body in free fall (under 0.4 g) for 80 ms or more ──────
export function flights(src: Src): { off: number; land: number }[] {
  const out: { off: number; land: number }[] = [];
  let a: number | null = null;
  for (const x of src) {
    if (x.g < 0.4) { if (a == null) a = x.t; }
    else if (a != null) { if (x.t - a >= 0.08 && x.t - a <= 1.2) out.push({ off: a, land: x.t }); a = null; }
  }
  return out;
}
function jumps(src: Src): Raw[] {
  const fl = flights(src);
  return fl.map((f, i) => {
    const flight = f.land - f.off;
    const prev = fl[i - 1];
    const contact = prev && f.off - prev.land < 1 ? f.off - prev.land : null; // ground time before this jump, inside a series
    const h = (9.81 * flight * flight) / 8; // metres
    return { mode: 'plyo', start: f.off, end: f.land, metrics: {
      flight_ms: Math.round(flight * 1000), height_cm: r1(h * 100, 1),
      contact_ms: contact != null ? Math.round(contact * 1000) : null,
      rsi: contact ? r1(h / contact, 2) : null,
    } };
  });
}

// ── landing: the landing spike, then the time until the body is quiet (stuck) ─
export function stickTime(src: Src, at: number): number | null {
  const after = src.filter((x) => x.t > at && x.t < at + 3);
  for (let i = 0; i < after.length; i++) {
    const w = after.filter((x) => x.t >= after[i].t && x.t <= after[i].t + 0.3);
    if (w.length >= 5 && after[i].t + 0.3 <= after[after.length - 1].t && w.every((x) => Math.abs(x.g - 1) < 0.1)) return after[i].t - at;
  }
  return null;
}
function landings(src: Src): Raw[] {
  return spikes(src, 2.5, 1.5).map((p) => {
    const st = stickTime(src, p.t);
    return { mode: 'landing', start: p.t - 0.3, end: p.t + (st ?? 0.5), metrics: { impact_g: r1(p.g, 1), stick_ms: st != null ? Math.round(st * 1000) : null } };
  });
}

// ── agility: a run with heading changes of 60° or more within a second ────────
function unwrap(xs: number[]) { const o = [...xs]; for (let i = 1; i < o.length; i++) { let d = o[i] - o[i - 1]; while (d > 180) d -= 360; while (d < -180) d += 360; o[i] = o[i - 1] + d; } return o; }
export function countTurns(back: BackSample[]): { turns: number; rate: number | null } {
  const ys = back.filter((x) => x.yaw != null);
  if (ys.length < 5) return { turns: 0, rate: null };
  const u = unwrap(ys.map((x) => x.yaw!));
  let turns = 0, j = 0, lastTurn = -Infinity;
  for (let i = 0; i < ys.length; i++) {
    while (ys[i].t - ys[j].t > 1) j++;
    if (Math.abs(u[i] - u[j]) >= 60 && ys[i].t - lastTurn > 0.6) { turns++; lastTurn = ys[i].t; j = i; }
  }
  const gz = back.map((x) => x.gz).filter((x): x is number => x != null);
  return { turns, rate: gz.length ? Math.round(Math.max(...gz.map(Math.abs))) : null };
}
function agility(src: Src, back: BackSample[]): Raw[] {
  return runsOf(strikeTimes(src), 1.2).filter((r) => r.length >= 4).map((r) => {
    const start = r[0], end = r[r.length - 1];
    const t = countTurns(win(back, start, end));
    return { mode: 'agility', start, end, metrics: { time_s: r1(end - start, 2), turns: t.turns, turn_rate: t.rate, steps: r.length } };
  });
}

// ── lifts: each drive phase (smoothed load over 1.15 g), at least 0.8 s apart ─
function smooth(xs: Src, w = 0.1) {
  const out: AccSample[] = []; let j = 0, sum = 0;
  for (let i = 0; i < xs.length; i++) { sum += xs[i].g; while (xs[i].t - xs[j].t > w) { sum -= xs[j].g; j++; } out.push({ t: xs[i].t, g: sum / (i - j + 1) }); }
  return out;
}
function lifts(src: Src): Raw[] {
  const peaks = spikes(smooth(src), 1.15, 0.8);
  return peaks.map((p, i) => {
    const prev = peaks[i - 1];
    const rep = prev && p.t - prev.t < 6 ? p.t - prev.t : null;
    return { mode: 'lift', start: prev && rep ? prev.t : p.t - 0.5, end: p.t + 0.3, metrics: { rep_s: rep != null ? r1(rep, 1) : null, drive_g: r1(p.g - 1, 2) } };
  });
}

// ── holds: 3 s or more still, with the sensor 25° or more off how it sat standing ──
function holds(src: Src): Raw[] {
  const base = standingPitch(src);
  if (base == null) return [];
  const out: Raw[] = [];
  let seg: AccSample[] = [];
  const close = () => {
    if (seg.length && seg[seg.length - 1].t - seg[0].t >= 3) {
      const shake = sd(seg.map((x) => x.g));
      out.push({ mode: 'hold', start: seg[0].t, end: seg[seg.length - 1].t, metrics: {
        hold_s: r1(seg[seg.length - 1].t - seg[0].t, 1),
        angle_deg: Math.round(Math.abs(mean(seg.map((x) => x.pitch! - base)))),
        steady_pct: Math.max(0, Math.round(100 - shake * 1000)),
      } });
    }
    seg = [];
  };
  for (const x of src) {
    const held = x.pitch != null && Math.abs(x.g - 1) < 0.12 && Math.abs(x.pitch - base) >= 25;
    if (held) seg.push(x); else close();
  }
  close();
  return out;
}

// ── carries and walks: walking steps under load ───────────────────────────────
function carries(src: Src): Raw[] {
  return runsOf(strikeTimes(src, 1.12, 0.3), 1.5).filter((r) => r.length >= 6).map((r) => {
    const start = r[0], end = r[r.length - 1];
    return { mode: 'carry', start, end, metrics: { time_s: r1(end - start, 1), steps: r.length, rate: Math.round(((r.length - 1) / (end - start)) * 60) } };
  });
}

// ── throws: the release spike, and how fast the trunk turned into it ─────────
function throws(src: Src, back: BackSample[]): Raw[] {
  return spikes(src, 2.5, 2).map((p) => {
    const gz = win(back, p.t - 0.3, p.t + 0.1).map((x) => x.gz).filter((x): x is number => x != null);
    return { mode: 'throw', start: p.t - 0.4, end: p.t + 0.2, metrics: { peak_g: r1(p.g, 1), turn_rate: gz.length ? Math.round(Math.max(...gz.map(Math.abs))) : null } };
  });
}

// ── conditioning: each run of 10 steps or more (short stops allowed) ──────────
function conditioning(src: Src): Raw[] {
  return runsOf(strikeTimes(src), 2).filter((r) => r.length >= 10).map((r) => {
    const start = r[0], end = r[r.length - 1];
    return { mode: 'conditioning', start, end, metrics: { time_s: r1(end - start, 1), steps: r.length, step_rate: Math.round(((r.length - 1) / (end - start)) * 60) } };
  });
}

/** Which kind of work was going on at time t (the last switch at or before t). */
export interface ModeAt { t: number; mode: Mode | null }
const modeAt = (timeline: ModeAt[], t: number) => { let m: Mode | null = timeline[0]?.mode ?? 'sprint'; for (const x of timeline) if (x.t <= t) m = x.mode; return m; };

export function findReps(shin: AccSample[], back: BackSample[], hr: HrSample[], setStarts: number[] = [], timeline: ModeAt[] = [{ t: 0, mode: 'sprint' }]): Rep[] {
  const hasShin = shin.length >= 10, hasBack = back.length >= 10;
  const base = standingPitch(back);
  // each stretch of the session is read with the detector for the work done in it
  const cuts = [...timeline.map((x) => x.t), Infinity];
  const raw: Raw[] = [];
  timeline.forEach((seg, i) => {
    const a = seg.t, b = cuts[i + 1];
    if (!seg.mode) return;
    const sh = win(shin, a, b), bk = win(back, a, b);
    const pick = (prefer: 'shin' | 'back') => (prefer === 'shin' ? (hasShin ? sh : bk) : (hasBack ? bk : sh));
    const found: Raw[] = (() => {
      switch (seg.mode) {
        case 'sprint': return sprints(pick('shin'), bk, base);
        case 'rhythm': return rhythm(pick('shin'));
        case 'plyo': return jumps(pick('back'));
        case 'landing': return landings(pick('back'));
        case 'agility': return agility(pick('shin'), bk);
        case 'lift': return lifts(pick('back'));
        case 'hold': return [...holds(bk), ...holds(sh)].sort((x, y) => x.start - y.start).filter((r, k, xs) => !k || r.start > xs[k - 1].end);
        case 'carry': return carries(pick('shin'));
        case 'throw': return throws(pick('back'), bk);
        case 'conditioning': return conditioning(pick('shin'));
      }
    })();
    raw.push(...found.filter((r) => modeAt(timeline, r.start) === seg.mode));
  });
  raw.sort((x, y) => x.start - y.start);
  const setOf = (t: number) => setStarts.filter((x) => x <= t).length + 1;
  const reps: Rep[] = raw.map((r, i) => {
    const before = hr.filter((x) => x.t <= r.start);
    const during = win(hr, r.start, r.end + 10);
    return { n: i + 1, set: setOf(r.start), mode: r.mode, start: r.start, end: r.end, metrics: r.metrics,
      hr_start: before.length ? before[before.length - 1].bpm : null,
      hr_peak: during.length ? Math.max(...during.map((x) => x.bpm)) : null,
      drop_pct: null, tired: false, step_rate: r.mode === 'sprint' ? r.metrics.step_rate : undefined };
  });
  // Quality: each rep against the best rep before it in the same set and kind of work.
  const best = new Map<string, number>();
  for (const rp of reps) {
    const sc = SCORE[rp.mode](rp.metrics);
    if (sc == null) continue;
    const k = `${rp.set}:${rp.mode}`, b = best.get(k);
    if (b != null) { rp.drop_pct = Math.max(0, Math.round(((b - sc) / b) * 100)); rp.tired = rp.drop_pct >= TIRED_PCT[rp.mode]; }
    if (b == null || sc > b) best.set(k, sc);
  }
  return reps;
}

const DOSE_BY_MODE: Record<Mode, string> = {
  sprint: '4 × 20 m', rhythm: '3 × 20 m', plyo: '3 × 10', landing: '3 × 5', agility: '4 × each way',
  lift: '3 × 6', hold: '3 × 30 s', carry: '3 × 20 m', throw: '3 × 5', conditioning: '4 × 30 s',
};
/** Starting dose for a drill the coach added without one. */
export function defaultDose(name: string | null | undefined, cat?: string | null): string {
  const m = modeOfDrill(name, cat ?? null);
  return m ? DOSE_BY_MODE[m] : /warm-?up|mobility/i.test(name ?? '') ? '10 min' : '2 × 10';
}
