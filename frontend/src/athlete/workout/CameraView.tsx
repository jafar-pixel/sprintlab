// Full-screen camera for one set: the live picture fills its box, a countdown gives the athlete time
// to get in place, then it records and (for counted work) counts each rep from pose as it happens.
// stop() ends the recording and hands back the clip with the live pose track.
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import { SwitchCamera } from 'lucide-react';
import { detectLive, drawPose, hipOfK, liveAthlete } from '../pose';
import type { PoseTrack } from '../pose';
import type { Mode } from '../trainingReps';
import { LiveTrack } from './liveCount';
import type { LiveCount } from './liveCount';

const MIME = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const pickMime = () => (typeof MediaRecorder !== 'undefined' ? MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? '' : '');

export interface CameraClip { blob: Blob; url: string; track: PoseTrack | null }
export interface CameraHandle { stop: () => Promise<CameraClip | null> }

/** Seconds between opening the camera and recording: time to put the phone down and step back. */
export const COUNTDOWN_S = 10;

export function CameraView({ mode, exercise, count, onLive, onRecording, onError, onCountdown, onSeen, ref }: {
  mode: Mode | null;
  /** the exercise, for movements the mode alone doesn't tell apart (calf raises) */
  exercise?: string;
  /** count reps live (lifts, contacts); off for runs and holds */
  count: boolean;
  onLive?: (c: LiveCount) => void;
  onRecording?: (startedAt: number) => void;
  onError?: (msg: string) => void;
  onCountdown?: (s: number) => void;
  /** whether the camera can see the athlete's body (for framing the shot) */
  onSeen?: (seen: boolean) => void;
  ref?: Ref<CameraHandle>;
}) {
  const vid = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const lt = useRef<LiveTrack | null>(null);
  const liveOn = useRef(false);
  const cb = useRef({ onLive, onRecording, onError, onCountdown, onSeen, mode, exercise });
  useEffect(() => { cb.current = { onLive, onRecording, onError, onCountdown, onSeen, mode, exercise }; });
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [left, setLeft] = useState<number | null>(COUNTDOWN_S);
  const [ok, setOk] = useState<boolean | null>(null);
  const [poseErr, setPoseErr] = useState<string | null>(null);
  const stopped = useRef<((c: CameraClip | null) => void) | null>(null);

  const stopStream = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };

  // Pose from the moment the camera opens (to check the framing); the track starts with the recording.
  const recT0 = useRef<number | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const lastK = useRef<{ k: number[] | null; prev: { x: number; y: number } | null }>({ k: null, prev: null });
  function liveLoop() {
    if (liveOn.current) return;
    liveOn.current = true;
    let lastCount = 0, last = 0, busy = false, best = 0, seenRun = 0, seenNow: boolean | null = null, fails = 0;
    const tick = () => {
      if (!liveOn.current) return;
      const now = performance.now(), v = vid.current;
      if (!busy && now - last >= 66 && v && v.videoWidth) {
        busy = true; last = now;
        void detectLive(v).then((people) => {
          if (fails) { fails = 0; setPoseErr(null); }
          // Framing: the body is seen when hips, knees and ankles are found (3 frames in a row either way).
          const body = people.some((k) => [23, 24, 25, 26, 27, 28].filter((i) => k[i * 3 + 2] > 0.5).length >= 4);
          const k = liveAthlete(people, lastK.current.prev);
          lastK.current = { k, prev: k ? hipOfK(k) : lastK.current.prev };
          seenRun = body === (seenRun > 0) ? seenRun + (body ? 1 : -1) : body ? 1 : -1;
          if (Math.abs(seenRun) >= 3 && seenNow !== body) { seenNow = body; setOk(body); cb.current.onSeen?.(body); }
          const t0 = recT0.current;
          if (t0 == null) return;
          if (!lt.current) lt.current = new LiveTrack(v.videoWidth || 1280, v.videoHeight || 720);
          lt.current.add((now - t0) / 1000, people);
          if (count && now - lastCount >= 250) {
            lastCount = now;
            const c = lt.current.count(cb.current.mode, cb.current.exercise);
            if (c.reps > best) { best = c.reps; cb.current.onLive?.(c); }
          }
        }).catch((e) => { if (++fails === 10) setPoseErr((e as Error).message || 'unknown error'); }).finally(() => { busy = false; });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function startRec() {
    const s = stream.current; if (!s) return;
    const mime = pickMime(); chunks.current = [];
    const r = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000 });
    r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    r.onstop = () => {
      const blob = new Blob(chunks.current, { type: r.mimeType || mime || 'video/webm' });
      stopStream();
      stopped.current?.(blob.size ? { blob, url: URL.createObjectURL(blob), track: lt.current?.track() ?? null } : null);
      stopped.current = null;
    };
    r.start(500); rec.current = r;
    recT0.current = performance.now();
    liveLoop();
    cb.current.onRecording?.(Date.now());
  }

  async function open(f: 'user' | 'environment') {
    stopStream();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: f, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } });
      stream.current = s;
      // Start the pose loop right away: on iPhone the play() promise can stay pending while the picture runs.
      liveLoop();
      if (vid.current) { vid.current.srcObject = s; void vid.current.play().catch(() => undefined); }
    } catch (e) { cb.current.onError?.(`The camera isn't available: ${(e as Error).message}`); }
  }

  useEffect(() => {
    void open(facing);
    return () => { liveOn.current = false; if (rec.current?.state === 'recording') { rec.current.onstop = null; rec.current.stop(); } stopStream(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown, then record.
  useEffect(() => {
    if (left == null) return;
    cb.current.onCountdown?.(left);
    const id = setTimeout(() => {
      if (left <= 1) { setLeft(null); cb.current.onCountdown?.(0); startRec(); } else setLeft(left - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps

  // The skeleton the AI sees, drawn over the live picture.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const v = vid.current, c = cv.current;
      if (v && c && v.videoWidth) {
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, c.width, c.height);
        const k = lastK.current.k;
        if (k) drawPose(ctx, k, c.width, c.height);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  useImperativeHandle(ref, () => ({
    stop: () => new Promise<CameraClip | null>((res) => {
      liveOn.current = false;
      const r = rec.current;
      if (!r || r.state !== 'recording') { stopStream(); res(null); return; }
      stopped.current = res; r.stop();
    }),
  }));

  return (
    <div className="absolute inset-0 bg-black">
      <video ref={vid} autoPlay muted playsInline className="absolute inset-0 w-full h-full object-cover" style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
      <canvas ref={cv} aria-hidden="true" className="absolute inset-0 w-full h-full object-cover pointer-events-none" style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
      {poseErr && <div className="absolute inset-x-4 bottom-[190px] z-10 rounded-2xl bg-black/80 border border-[#FF7A1A]/60 px-4 py-3 text-[14px] text-white">Pose tracking didn't start on this phone ({poseErr}). Keep going: you'll confirm the reps after the set.</div>}
      {left != null && left > 0 && (
        <div className="absolute inset-0 bg-black/45 grid place-items-center">
          <div className="flex flex-col items-center gap-3 text-center px-6">
            <div className="font-black text-[120px] leading-none text-white tabular-nums">{left}</div>
            <div className="text-[16px] font-semibold text-[#E6ECF5]">Put the phone down, side view, and step into place</div>
            {ok != null && <div className={`px-3.5 py-2 rounded-full text-[14px] font-bold ${ok ? 'bg-[#3DDC97] text-[#04140c]' : 'bg-[#FF7A1A] text-[#050B16]'}`}>{ok ? 'The camera can see you' : 'Step back: hips to feet in view'}</div>}
            <button type="button" onClick={() => { const f = facing === 'user' ? 'environment' : 'user'; setFacing(f); void open(f); }}
              className="mt-2 h-11 px-4 rounded-full bg-black/60 border border-white/30 text-white text-[14px] font-semibold flex items-center gap-2"><SwitchCamera className="w-4 h-4" />Switch camera</button>
          </div>
        </div>
      )}
    </div>
  );
}
