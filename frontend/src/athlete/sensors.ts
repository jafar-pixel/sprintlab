// Sensors in the athlete's hand, straight from the phone's browser:
//   • Heart rate: the standard Bluetooth Heart Rate service — chest straps (Polar, Garmin,
//     Wahoo, Coospo…), arm bands, and watches that "broadcast heart rate" (Garmin, Polar,
//     Coros, Suunto, Amazfit…). Apple Watch does not broadcast on its own.
//   • Motion: Holyiot 9-axis pucks (nRF52, BLE 5) and other BLE motion sensors, plus the
//     phone's own motion sensor as a fallback.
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

/** Steps and cadence from acceleration magnitude: peaks above 1.3 g at least 0.22 s apart. */
export function stepsFromAccel(s: AccSample[]) {
  if (s.length < 10) return { steps: 0, cadence_spm: null as number | null, peak_g: null as number | null };
  const peaks: number[] = [];
  let last = -1;
  for (let i = 1; i < s.length - 1; i++) {
    const g = s[i].g;
    if (g > 1.3 && g >= s[i - 1].g && g >= s[i + 1].g && (last < 0 || s[i].t - last > 0.22)) { peaks.push(s[i].t); last = s[i].t; }
  }
  // Cadence over the active stretches only (gaps under 1.5 s between steps).
  let active = 0, n = 0;
  for (let i = 1; i < peaks.length; i++) { const d = peaks[i] - peaks[i - 1]; if (d < 1.5) { active += d; n++; } }
  return { steps: peaks.length, cadence_spm: active > 0 ? Math.round((n / active) * 60) : null, peak_g: +Math.max(...s.map((x) => x.g)).toFixed(2) };
}

// ── devices ────────────────────────────────────────────────────────────────
type BT = { requestDevice(o: unknown): Promise<BTDevice> };
type BTDevice = { name?: string; gatt?: { connect(): Promise<BTServer>; connected: boolean; disconnect(): void }; addEventListener(e: string, f: () => void): void };
type BTServer = { getPrimaryService(s: string | number): Promise<BTService>; getPrimaryServices(): Promise<BTService[]> };
type BTService = { uuid: string; getCharacteristic(c: string | number): Promise<BTChar>; getCharacteristics(): Promise<BTChar[]> };
type BTChar = { uuid: string; properties: { notify: boolean; read: boolean }; startNotifications(): Promise<BTChar>; addEventListener(e: string, f: (ev: Event) => void): void; readValue(): Promise<DataView>; value?: DataView };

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
const IMU_SERVICES = ['6e400001-b5a3-f393-e0a9-e50e24dcca9e', 0xfff0, 0xffe0, 0xfee7, 0x1800, 'battery_service'];

export function decodeImu(v: DataView, accelScale = 1 / 4096): { g: number; ax: number; ay: number; az: number } | null {
  if (v.byteLength < 6) return null;
  const ax = v.getInt16(0, true) * accelScale, ay = v.getInt16(2, true) * accelScale, az = v.getInt16(4, true) * accelScale;
  const g = Math.hypot(ax, ay, az);
  return Number.isFinite(g) && g < 32 ? { g, ax, ay, az } : null;
}

export async function connectMotion(onPacket: (raw: DataView, decoded: ReturnType<typeof decodeImu>) => void, onGone: () => void) {
  const bt = bluetooth();
  if (!bt) throw new Error('This browser cannot reach Bluetooth. Use Chrome on Android, or the Bluefy browser on iPhone.');
  const dev = await bt.requestDevice({ acceptAllDevices: true, optionalServices: IMU_SERVICES });
  dev.addEventListener('gattserverdisconnected', onGone);
  const server = await dev.gatt!.connect();
  const found: string[] = [];
  for (const s of await server.getPrimaryServices()) {
    for (const c of await s.getCharacteristics().catch(() => [] as BTChar[])) {
      found.push(`${s.uuid}/${c.uuid}${c.properties.notify ? ' (notify)' : ''}`);
      if (!c.properties.notify) continue;
      c.addEventListener('characteristicvaluechanged', (e) => {
        const v = (e.target as unknown as BTChar).value;
        if (v) onPacket(v, decodeImu(v));
      });
      await c.startNotifications().catch(() => {});
    }
  }
  return { name: dev.name ?? 'Motion sensor', channels: found, disconnect: () => dev.gatt?.connected && dev.gatt.disconnect() };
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

export interface SensorSummary {
  hr: ReturnType<typeof summarizeHr>; motion: ReturnType<typeof stepsFromAccel> | null;
  devices: string[]; hr_samples: [number, number][]; // [seconds, bpm] once per second
}
