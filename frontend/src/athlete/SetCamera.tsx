// The set's camera and player, inside the training session: record or upload the set, watch it
// back with the skeleton, step frame by frame, slow it down, compare it with an earlier clip.
// Pose runs as soon as there's a clip and the AI counts the reps for the drill.
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Ref } from 'react';
import { Camera, ChevronLeft, ChevronRight, Columns2, Maximize, Pause, Play, RotateCcw, SwitchCamera, Trash2, Upload, User } from 'lucide-react';
import { detectLive, drawPose, measure, poseAt, trackClip } from './pose';
import type { PoseTrack } from './pose';
import { countVideoReps } from './videoReps';
import type { VideoReps } from './videoReps';
import type { Mode } from './trainingReps';
import { LiveTrack } from './workout/liveCount';
import type { LiveCount } from './workout/liveCount';

export interface SetClip { blob: Blob; url: string; recorded: boolean }
export interface SetAnalysis { vr: VideoReps; track: PoseTrack; measurements: Record<string, number> }

const MIME = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const pickMime = () => (typeof MediaRecorder !== 'undefined' ? MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? '' : '');
const SPEEDS = [1, 0.5, 0.25];
const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const ctl = 'h-10 min-w-10 px-2 rounded-lg grid place-items-center text-[#D6DEEB] hover:bg-[#111E33]';

export interface SetCameraHandle { record: () => void; stop: () => void }

export function SetCamera({ mode, clip, onClip, onAnalysis, onCompare, heightM = null, onLive, onRecording, ref }: {
  mode: Mode | null; clip: SetClip | null; onClip: (c: SetClip | null) => void; onAnalysis: (a: SetAnalysis | null) => void;
  onCompare?: (c: SetClip, track: PoseTrack | null) => void; heightM?: number | null;
  /** the live rep count while recording (the voice counts from this) */
  onLive?: (c: LiveCount, track: PoseTrack) => void;
  onRecording?: (on: boolean) => void;
  /** record(): open the camera and start recording (the next set, hands-free); stop(): the set is done */
  ref?: Ref<SetCameraHandle>;
}) {
  const live = useRef<HTMLVideoElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const [cam, setCam] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [vr, setVr] = useState<VideoReps | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [skeleton, setSkeleton] = useState(true);

  const liveOn = useRef(false);
  const modeRef = useRef(mode);
  const onLiveRef = useRef(onLive);
  useEffect(() => { modeRef.current = mode; onLiveRef.current = onLive; });
  const stopCam = () => { stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null; setCam(false); };
  useEffect(() => () => { liveOn.current = false; stopCam(); }, []);
  useEffect(() => {
    if (!recording) return;
    const t0 = Date.now(); const id = setInterval(() => setSecs((Date.now() - t0) / 1000), 100);
    return () => clearInterval(id);
  }, [recording]);

  // Pose + AI rep count for every new clip.
  useEffect(() => {
    setTrack(null); setVr(null); setT(0); setPlaying(false);
    if (!clip) { onAnalysis(null); return; }
    let on = true;
    setProgress(0);
    trackClip(clip.blob, (p) => on && setProgress(p))
      .then((tr) => {
        if (!on) return;
        const r = countVideoReps(tr, mode);
        setTrack(tr); setVr(r);
        onAnalysis({ vr: r, track: tr, measurements: { ...measure(tr, heightM), ai_reps: r.reps } });
      })
      .catch((e) => on && setErr(`The AI couldn't read this clip: ${(e as Error).message}`))
      .finally(() => on && setProgress(null));
    return () => { on = false; };
  }, [clip]); // eslint-disable-line react-hooks/exhaustive-deps

  // Skeleton over the playing clip.
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const v = vid.current, c = cv.current;
      if (v && c && v.videoWidth) {
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, c.width, c.height);
        const k = skeleton && track ? poseAt(track, v.currentTime) : null;
        if (k) drawPose(ctx, k, c.width, c.height, track, v.currentTime);
        setT(v.currentTime);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [track, skeleton]);

  // Live pose while recording: about 15 frames a second, counted twice a second.
  function liveLoop() {
    const v = live.current; if (!v) return;
    const lt = new LiveTrack(v.videoWidth || 1280, v.videoHeight || 720);
    const t0 = performance.now(); let lastCount = 0, last = 0, busy = false, best = -1;
    liveOn.current = true;
    const tick = () => {
      if (!liveOn.current) return;
      const now = performance.now();
      if (!busy && now - last >= 66 && live.current) {
        busy = true; last = now;
        void detectLive(live.current).then((people) => {
          lt.add((now - t0) / 1000, people);
          if (now - lastCount >= 500) {
            lastCount = now;
            const c = lt.count(modeRef.current);
            if (c.reps > best) { best = c.reps; onLiveRef.current?.(c, lt.track()); }
          }
        }).catch(() => undefined).finally(() => { busy = false; });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  function startRec() {
    if (!stream.current) return;
    const mime = pickMime(); chunks.current = [];
    const r = new MediaRecorder(stream.current, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000 });
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => { const blob = new Blob(chunks.current, { type: r.mimeType || mime || 'video/webm' }); stopCam(); onClip({ blob, url: URL.createObjectURL(blob), recorded: true }); };
    r.start(500); rec.current = r; setSecs(0); setRecording(true);
    if (onLiveRef.current) liveLoop();
  }
  function stopRec() { liveOn.current = false; if (rec.current?.state === 'recording') rec.current.stop(); setRecording(false); }
  async function openCam(f = facing, thenRecord = false) {
    setErr(null); stopCam();
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: f, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } } });
      stream.current = s; setCam(true);
      requestAnimationFrame(() => { if (live.current) { live.current.srcObject = s; void live.current.play().catch(() => {}).then(() => { if (thenRecord) startRec(); }); } });
    } catch (e) { setErr(`Camera not available: ${(e as Error).message}. Upload a clip instead.`); }
  }
  const recRef = useRef(false);
  useImperativeHandle(ref, () => ({
    record: () => { if (!recRef.current) void openCam(facing, true); },
    stop: () => { if (recRef.current) stopRec(); },
  }));
  useEffect(() => { recRef.current = recording; onRecording?.(recording); }, [recording]); // eslint-disable-line react-hooks/exhaustive-deps
  function pick(f: File | undefined) { if (!f) return; stopCam(); onClip({ blob: f, url: URL.createObjectURL(f), recorded: false }); }
  const step = (d: number) => { const v = vid.current; if (!v) return; v.pause(); setPlaying(false); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + d / (track?.fps || 30))); };
  const toggle = () => { const v = vid.current; if (!v) return; if (v.paused) { void v.play(); setPlaying(true); } else { v.pause(); setPlaying(false); } };

  return (
    <div className="flex flex-col gap-2">
      <div ref={box} className="relative w-full aspect-video rounded-2xl overflow-hidden bg-black border border-[#1C2A42]">
        {!clip && !cam && (
          <div className="absolute inset-0 grid place-items-center">
            <div className="flex flex-col items-center gap-3 px-4 text-center">
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => void openCam()} className="h-11 px-5 rounded-xl bg-[#FF7A1A] text-black font-black flex items-center gap-2"><Camera className="w-5 h-5" />Record set</button>
                <button type="button" onClick={() => file.current?.click()} className="h-11 px-5 rounded-xl border border-[#2A3A56] text-white font-semibold flex items-center gap-2"><Upload className="w-5 h-5" />Upload</button>
              </div>
            </div>
          </div>
        )}
        {cam && <video ref={live} muted playsInline className="absolute inset-0 w-full h-full object-contain" />}
        {cam && (
          <div className="absolute inset-x-0 bottom-0 p-3 flex items-center gap-3 bg-gradient-to-t from-black/80 to-transparent">
            {!recording && <button type="button" onClick={() => { const f = facing === 'environment' ? 'user' : 'environment'; setFacing(f); void openCam(f); }} aria-label="Switch camera" className="w-11 h-11 rounded-full bg-black/60 grid place-items-center"><SwitchCamera className="w-5 h-5" /></button>}
            <button type="button" onClick={recording ? stopRec : startRec} aria-label={recording ? 'Stop' : 'Record'} className="mx-auto w-16 h-16 rounded-full border-4 border-white grid place-items-center">
              <span className={recording ? 'w-6 h-6 rounded bg-[#FF2D3D]' : 'w-11 h-11 rounded-full bg-[#FF2D3D]'} />
            </button>
            <span className="w-11 text-right text-[13px] font-bold tabular-nums">{recording ? fmt(secs) : ''}</span>
            {!recording && <button type="button" onClick={stopCam} className="absolute top-3 right-3 h-8 px-3 rounded-lg bg-black/60 text-[12px]">Cancel</button>}
          </div>
        )}
        {clip && (
          <>
            <video ref={vid} src={clip.url} playsInline muted className="absolute inset-0 w-full h-full object-contain" onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)} onEnded={() => setPlaying(false)} onClick={toggle} />
            <canvas ref={cv} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />
            {progress != null && <div className="absolute top-3 left-3 rounded-lg bg-black/70 px-3 py-1.5 text-[12px]">AI reading the clip… {Math.round(progress * 100)}%</div>}
            {vr && (vr.tracked_pct >= 50
              ? <div className="absolute top-3 left-3 rounded-lg bg-black/75 border border-[#2BFF88]/50 px-3 py-1.5 text-[13px] font-bold text-[#2BFF88]">AI count: {vr.reps} {vr.unit === 's' ? 'seconds' : vr.unit}</div>
              : <div className="absolute top-3 left-3 right-3 rounded-lg bg-black/75 border border-[#FF9A4A]/50 px-3 py-1.5 text-[13px] text-[#FF9A4A]">The AI couldn't see the whole athlete in this clip. Film from the side, whole body in frame, or count the set yourself.</div>)}
          </>
        )}
      </div>
      <input ref={file} type="file" accept="video/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

      {clip && (
        <div className="rounded-xl border border-[#1C2A42] bg-[#0D1728] px-2 py-1.5 flex flex-col gap-1">
          <input type="range" min={0} max={dur || 0} step={0.01} value={Math.min(t, dur || 0)} onChange={(e) => { const v = vid.current; if (v) v.currentTime = Number(e.target.value); }} className="proven-scrub w-full" />
          <div className="flex items-center gap-0.5 flex-wrap">
            <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className={ctl}>{playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}</button>
            <button type="button" onClick={() => step(-1)} aria-label="Back one frame" className={ctl}><ChevronLeft className="w-5 h-5" /></button>
            <button type="button" onClick={() => step(1)} aria-label="Forward one frame" className={ctl}><ChevronRight className="w-5 h-5" /></button>
            <span className="text-[12px] tabular-nums text-[#8A9AB5] px-1">{fmt(t)} / {fmt(dur)}</span>
            <button type="button" onClick={() => { const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(n); if (vid.current) vid.current.playbackRate = n; }} className={`${ctl} text-[13px] font-bold`}>{speed}×</button>
            <button type="button" onClick={() => setSkeleton((x) => !x)} aria-label="Skeleton" className={`${ctl} ${skeleton ? 'text-[#FF9A4A]' : ''}`}><User className="w-5 h-5" /></button>
            {onCompare && <button type="button" onClick={() => onCompare(clip, track)} className="h-10 px-2 rounded-lg flex items-center gap-1.5 text-[13px] font-semibold text-[#D6DEEB] hover:bg-[#111E33]"><Columns2 className="w-5 h-5" />Compare</button>}
            <span className="ml-auto" />
            <button type="button" onClick={() => void box.current?.requestFullscreen?.()} aria-label="Full screen" className={ctl}><Maximize className="w-5 h-5" /></button>
            <button type="button" onClick={() => { onClip(null); void openCam(); }} aria-label="Record again" className={ctl}><RotateCcw className="w-5 h-5" /></button>
            <button type="button" onClick={() => onClip(null)} aria-label="Remove clip" className={ctl}><Trash2 className="w-5 h-5" /></button>
          </div>
          {vr && <div className="px-1 pb-0.5 text-[11px] text-[#8A9AB5]">Counted from {vr.signal} · athlete tracked in {vr.tracked_pct}% of frames</div>}
        </div>
      )}
      {err && <div className="text-[12px] text-orange-400">{err}</div>}
    </div>
  );
}
