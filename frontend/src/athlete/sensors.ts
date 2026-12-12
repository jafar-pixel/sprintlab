// Sensors in the athlete's hand, straight from the phone's browser:
//   • Heart rate: the standard Bluetooth Heart Rate service — chest straps (Polar, Garmin,
//     Wahoo, Coospo…), arm bands, and watches that "broadcast heart rate" (Garmin, Polar,
//     Coros, Suunto, Amazfit…). Apple Watch does not broadcast on its own.
//   • Motion: WitMotion BLE 5.0 sensors (WT9011DCL-BT50, WT901BLECL), Holyiot 9-axis pucks
//     (nRF52, BLE 5) and other BLE motion sensors, plus the phone's own motion sensor as a
//     fallback. Two at once: one on the shin, one on the lower back.
// Bluetooth from a web page works in Chrome on Android, Windows, Mac and ChromeOS, and in
// the Bluefy browser on iPhone/iPad. Safari on iPhone has no Bluetooth for web pages.

// ── pure helpers (unit tested) ────────────────────────────────────────────
export interface HrSample { t: number; bpm: number; rr?: number[] }

/** Decode one Heart Rate Measurement notification (Bluetooth SIG 0x2A37). */
export function parseHeartRate(v: DataView): { bpm: number; rr: number[] } {
  const flags = v.getUint8(0);
  let i = 1;
  const wide = flags & 0x01;
  const bpm = wide ? v.getUint16(i, true) : v.getUint8(i);
  i += wide ? 2 : 1;
  if (flags & 0x08) i += 2; // energy expended
  const rr: number[] = [];
  if (flags & 0x10) for (; i + 1 < v.byteLength; i += 2) rr.push(Math.round((v.getUint16(i, true) / 1024) * 1000));
  return { bpm, rr };
}

export const hrMaxFor = (age: number | null) => (age && age > 5 ? Math.round(208 - 0.7 * age) : 200); // Tanaka

/** Average, peak, time in 5 zones (% of max HR), and the drop 60 s after the peak (recovery). */
export function summarizeHr(s: HrSample[], hrMax: number) {
  const xs = s.filter((x) => x.bpm > 30 && x.bpm < 240);
  if (!xs.length) return null;
  const avg = Math.round(xs.reduce((a, b) => a + b.bpm, 0) / xs.length);
  let peak = xs[0];
  for (const x of xs) if (x.bpm > peak.bpm) peak = x;
  const zones = [0, 0, 0, 0, 0];
  for (let i = 1; i < xs.length; i++) {
    const dt = Math.min(5, xs[i].t - xs[i - 1].t);
    const p = xs[i].bpm / hrMax;
    zones[p < 0.6 ? 0 : p < 0.7 ? 1 : p < 0.8 ? 2 : p < 0.9 ? 3 : 4] += dt;
  }
  const after = xs.find((x) => x.t >= peak.t + 60);
  return {
    avg, max: peak.bpm, min: Math.min(...xs.map((x) => x.bpm)), hrMax,
    zones_s: zones.map((z) => Math.round(z)),
    recovery_60s: after ? peak.bpm - after.bpm : null,
    duration_s: Math.round(xs[xs.length - 1].t - xs[0].t),
  };
}

export interface AccSample { t: number; g: number } // magnitude in g

/** Foot strikes: acceleration peaks above 1.3 g at least 0.22 s apart. */
export function strikeTimes(s: AccSample[]): number[] {
  const peaks: number[] = [];
  let last = -1;
  for (let i = 1; i < s.length - 1; i++) {
    const g = s[i].g;
    if (g > 1.3 && g >= s[i - 1].g && g >= s[i + 1].g && (last < 0 || s[i].t - last > 0.22)) { peaks.push(s[i].t); last = s[i].t; }
  }
  return peaks;
}

/** Steps and cadence from acceleration magnitude. */
export function stepsFromAccel(s: AccSample[]) {
  if (s.length < 10) return { steps: 0, cadence_spm: null as number | null, peak_g: null as number | null };
  const peaks = strikeTimes(s);
  // Cadence over the active stretches only (gaps under 1.5 s between steps).
  let active = 0, n = 0;
  for (let i = 1; i < peaks.length; i++) { const d = peaks[i] - peaks[i - 1]; if (d < 1.5) { active += d; n++; } }
  return { steps: peaks.length, cadence_spm: active > 0 ? Math.round((n / active) * 60) : null, peak_g: +Math.max(...s.map((x) => x.g)).toFixed(2) };
}

/** One rep: a run of at least 4 foot strikes with no gap over 1.5 s. */
export interface Rep {
  n: number; set: number; start: number; end: number;
  steps: number; step_rate: number | null; peak_g: number | null;
  lean_deg: number | null; hr_start: number | null; hr_peak: number | null;
  /** step rate below the best rep of the set, in % */
  drop_pct: number | null; tired: boolean;
}
/** Step rate this far below the set's best rep means sprint quality is gone. */
export const TIRED_DROP_PCT = 6;

export function findReps(shin: AccSample[], back: BackSample[], hr: HrSample[], setStarts: number[] = []): Rep[] {
  const src: AccSample[] = shin.length >= 10 ? shin : back;
  const strikes = strikeTimes(src);
  const runs: number[][] = [];
  for (const t of strikes) {
    const cur = runs[runs.length - 1];
    if (cur && t - cur[cur.length - 1] <= 1.5) cur.push(t); else runs.push([t]);
  }
  const still = back.slice(0, 40).filter((x) => x.pitch != null && Math.abs(x.g - 1) < 0.08);
  const base = still.length >= 5 ? still.reduce((a, b) => a + b.pitch!, 0) / still.length : null;
  const setOf = (t: number) => setStarts.filter((x) => x <= t).length + 1;
  const reps: Rep[] = runs.filter((r) => r.length >= 4).map((r, i) => {
    const start = r[0], end = r[r.length - 1];
    const inWin = src.filter((x) => x.t >= start - 0.1 && x.t <= end + 0.1);
    const lean = base == null ? [] : back.filter((x) => x.t >= start && x.t <= end && x.pitch != null && Math.abs(x.g - 1) > 0.15).map((x) => x.pitch! - base);
    const before = hr.filter((x) => x.t <= start);
    const during = hr.filter((x) => x.t >= start && x.t <= end + 10);
    return {
      n: i + 1, set: setOf(start), start, end, steps: r.length,
      step_rate: end > start ? Math.round(((r.length - 1) / (end - start)) * 60) : null,
      peak_g: inWin.length ? +Math.max(...inWin.map((x) => x.g)).toFixed(1) : null,
      lean_deg: lean.length ? Math.round(Math.abs(lean.reduce((a, b) => a + b, 0) / lean.length)) : null,
      hr_start: before.length ? before[before.length - 1].bpm : null,
      hr_peak: during.length ? Math.max(...during.map((x) => x.bpm)) : null,
      drop_pct: null, tired: false,
    };
  });
  // Fatigue: each rep against the best rep before it in the same set.
  const best = new Map<number, number>();
  for (const rp of reps) {
    if (rp.step_rate == null) continue;
    const b = best.get(rp.set);
    if (b != null) { rp.drop_pct = Math.max(0, Math.round(((b - rp.step_rate) / b) * 100)); rp.tired = rp.drop_pct >= TIRED_DROP_PCT; }
    if (b == null || rp.step_rate > b) best.set(rp.set, rp.step_rate);
  }
  return reps;
}

/** Rest by heart rate: ready when the heart rate is back under the target. */
export function restState(hr: HrSample[], lastEnd: number, now: number, targetBpm: number) {
  const bpm = hr.length ? hr[hr.length - 1].bpm : null;
  return { resting_s: Math.max(0, Math.round(now - lastEnd)), bpm, target: targetBpm, ready: bpm == null ? null : bpm <= targetBpm };
}

// ── devices ────────────────────────────────────────────────────────────────
type BT = { requestDevice(o: unknown): Promise<BTDevice> };
type BTDevice = { name?: string; gatt?: { connect(): Promise<BTServer>; connected: boolean; disconnect(): void }; addEventListener(e: string, f: () => void): void };
type BTServer = { getPrimaryService(s: string | number): Promise<BTService>; getPrimaryServices(): Promise<BTService[]> };
type BTService = { uuid: string; getCharacteristic(c: string | number): Promise<BTChar>; getCharacteristics(): Promise<BTChar[]> };
type BTChar = { uuid: string; properties: { notify: boolean; read: boolean; write?: boolean; writeWithoutResponse?: boolean }; startNotifications(): Promise<BTChar>; writeValue?(d: BufferSource): Promise<void>; writeValueWithoutResponse?(d: BufferSource): Promise<void>; addEventListener(e: string, f: (ev: Event) => void): void; readValue(): Promise<DataView>; value?: DataView };

export const bluetooth = (): BT | null => ((navigator as unknown as { bluetooth?: BT }).bluetooth ?? null);
export const canBluetooth = () => !!bluetooth();

export async function connectHeartRate(onSample: (bpm: number, rr: number[]) => void, onGone: () => void) {
  const bt = bluetooth();
  if (!bt) throw new Error('This browser cannot reach Bluetooth. Use Chrome on Android, or the Bluefy browser on iPhone.');
  const dev = await bt.requestDevice({ filters: [{ services: ['heart_rate'] }], optionalServices: ['battery_service'] });
  dev.addEventListener('gattserverdisconnected', onGone);
  const server = await dev.gatt!.connect();
  const ch = await (await server.getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
  ch.addEventListener('characteristicvaluechanged', (e) => {
    const v = (e.target as unknown as BTChar).value;
    if (v) { const r = parseHeartRate(v); onSample(r.bpm, r.rr); }
  });
  await ch.startNotifications();
  return { name: dev.name ?? 'Heart rate', disconnect: () => dev.gatt?.connected && dev.gatt.disconnect() };
}

// Holyiot pucks are Nordic nRF52 boards; their firmware streams on a vendor service.
// We ask for the usual ones (Nordic UART, the common 0xFFF0/0xFFE0 vendor services) and
// subscribe to every notifying characteristic. Each packet is decoded as little-endian
// int16 accel x,y,z (+ gyro, mag); the raw bytes are kept so the exact Holyiot format
// can be locked in once a unit is on the bench.
const IMU_SERVICES = ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', 0xffe5, 0xfff0, 0xffe0, 0xfee7, 0x1800, 'battery_service'];

export interface ImuSample { g: number; ax: number; ay: number; az: number; gx?: number; gy?: number; gz?: number; roll?: number; pitch?: number; yaw?: number }

/** WitMotion BLE 5.0 data frames: 0x55 0x61, then int16 LE accel x,y,z (±16 g), gyro x,y,z
 *  (±2000 °/s) and angle roll, pitch, yaw (±180°). One notification can hold several frames. */
export function decodeWitMotion(v: DataView): ImuSample[] {
  const out: ImuSample[] = [];
  for (let i = 0; i + 20 <= v.byteLength; ) {
    if (v.getUint8(i) !== 0x55 || v.getUint8(i + 1) !== 0x61) { i++; continue; }
    const r = (k: number, full: number) => (v.getInt16(i + 2 + k * 2, true) / 32768) * full;
    const ax = r(0, 16), ay = r(1, 16), az = r(2, 16);
    out.push({ g: Math.hypot(ax, ay, az), ax, ay, az, gx: r(3, 2000), gy: r(4, 2000), gz: r(5, 2000), roll: r(6, 180), pitch: r(7, 180), yaw: r(8, 180) });
    i += 20;
  }
  return out;
}
const isWitMotion = (v: DataView) => v.byteLength >= 20 && v.getUint8(0) === 0x55 && v.getUint8(1) === 0x61;
/** WitMotion commands: unlock, output 200 Hz (register 0x03 = 0x0B), save. */
const WIT_200HZ = [[0xff, 0xaa, 0x69, 0x88, 0xb5], [0xff, 0xaa, 0x03, 0x0b, 0x00], [0xff, 0xaa, 0x00, 0x00, 0x00]];

export function decodeImu(v: DataView, accelScale = 1 / 4096): ImuSample | null {
  if (v.byteLength < 6) return null;
  const ax = v.getInt16(0, true) * accelScale, ay = v.getInt16(2, true) * accelScale, az = v.getInt16(4, true) * accelScale;
  const g = Math.hypot(ax, ay, az);
  return Number.isFinite(g) && g < 32 ? { g, ax, ay, az } : null;
}

export async function connectMotion(onSample: (s: ImuSample, raw: DataView) => void, onGone: () => void) {
  const bt = bluetooth();
  if (!bt) throw new Error('This browser cannot reach Bluetooth. Use Chrome on Android, or the Bluefy browser on iPhone.');
  const dev = await bt.requestDevice({ acceptAllDevices: true, optionalServices: IMU_SERVICES });
  dev.addEventListener('gattserverdisconnected', onGone);
  const server = await dev.gatt!.connect();
  const found: string[] = [];
  let writer: BTChar | null = null;
  let kind: 'witmotion' | 'generic' = 'generic';
  for (const s of await server.getPrimaryServices()) {
    for (const c of await s.getCharacteristics().catch(() => [] as BTChar[])) {
      found.push(`${s.uuid}/${c.uuid}${c.properties.notify ? ' (notify)' : ''}`);
      if (s.uuid.startsWith('0000ffe5') && (c.properties.write || c.properties.writeWithoutResponse)) writer = c;
      if (!c.properties.notify) continue;
      c.addEventListener('characteristicvaluechanged', (e) => {
        const v = (e.target as unknown as BTChar).value;
        if (!v) return;
        if (isWitMotion(v)) { kind = 'witmotion'; for (const x of decodeWitMotion(v)) onSample(x, v); return; }
        const d = decodeImu(v);
        if (d) onSample(d, v);
      });
      await c.startNotifications().catch(() => {});
    }
  }
  // WitMotion ships at 10 Hz; ask for 200 Hz, its fastest output.
  if (writer) {
    kind = 'witmotion';
    for (const cmd of WIT_200HZ) {
      const b = new Uint8Array(cmd);
      await (writer.writeValueWithoutResponse ? writer.writeValueWithoutResponse(b) : writer.writeValue?.(b))?.catch(() => {});
      await new Promise((r) => setTimeout(r, 120));
    }
  }
  return { name: dev.name ?? 'Motion sensor', kind: () => kind, channels: found, disconnect: () => dev.gatt?.connected && dev.gatt.disconnect() };
}

/** The phone's own motion sensor (works on iPhone and Android; iPhone asks permission). */
export async function startPhoneMotion(onSample: (g: number) => void) {
  const DM = (window as unknown as { DeviceMotionEvent?: { requestPermission?: () => Promise<string> } }).DeviceMotionEvent;
  if (!DM) throw new Error('This phone has no motion sensor access in the browser.');
  if (typeof DM.requestPermission === 'function') {
    const ok = await DM.requestPermission();
    if (ok !== 'granted') throw new Error('Motion permission was not given.');
  }
  const h = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (a && a.x != null && a.y != null && a.z != null) onSample(Math.hypot(a.x, a.y, a.z) / 9.81);
  };
  window.addEventListener('devicemotion', h);
  return () => window.removeEventListener('devicemotion', h);
}

/** Lower-back sensor: peak load, and trunk lean while moving measured from how the sensor sat
 *  while the athlete stood still at the start (so strap orientation does not matter). */
export interface BackSample { t: number; g: number; pitch?: number }
export function summarizeBack(s: BackSample[]) {
  if (s.length < 10) return null;
  const still = s.slice(0, 40).filter((x) => x.pitch != null && Math.abs(x.g - 1) < 0.08);
  const base = still.length >= 5 ? still.reduce((a, b) => a + b.pitch!, 0) / still.length : null;
  const moving = s.filter((x) => x.pitch != null && Math.abs(x.g - 1) > 0.15);
  const lean = base != null && moving.length ? moving.reduce((a, b) => a + (b.pitch! - base), 0) / moving.length : null;
  return { peak_g: +Math.max(...s.map((x) => x.g)).toFixed(2), trunk_lean_deg: lean == null ? null : Math.round(Math.abs(lean)) };
}

export interface SensorSummary {
  hr: ReturnType<typeof summarizeHr>; motion: (ReturnType<typeof stepsFromAccel> & { reps?: Rep[] }) | null;
  /** lower-back sensor, when one is worn */
  back?: ReturnType<typeof summarizeBack>;
  devices: string[]; hr_samples: [number, number][]; // [seconds, bpm] once per second
}
