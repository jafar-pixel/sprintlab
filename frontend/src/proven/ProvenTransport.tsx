// PROVEN control bar: Play/Pause, Stop, Trim & crop, and the camera recorder.
// Everything else (calibration, pose, lines, measuring) is run by the AI Flow.
//
// Recorder: a large live view over the video for framing, a choice of
// camera and mode (high frame rate or HD), and after recording the clip is
// re-timed on the PROVEN server to a constant frame rate (browser
// recordings have none, which would make every measured time wrong), then
// loaded so the AI starts on it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Play, Pause, Square, Circle, Video, VideoOff, Scissors, Loader2 } from 'lucide-react';
import { useSession } from './session';
import { BODY_STEPS } from './bodySteps';

interface Props {
  isPlaying: boolean;
  setIsPlaying: (v: boolean) => void;
  onStop: () => void;
  onRecorded: (file: File) => void;
  hasVideo: boolean;
  onTrimCrop: () => void;
  trimCropOpen: boolean;
  /** Play / Stop buttons (off when the frame controls next to it already play the clip). */
  showPlayback?: boolean;
  /** Before a clip is loaded: offer Upload next to Camera. */
  onUpload?: () => void;
}

type CamState = 'off' | 'opening' | 'live' | 'recording' | 'processing';

type Mode = 'speed' | 'hd' | 'fhd';
const MODES: Record<Mode, { label: string; video: MediaTrackConstraints }> = {
  // High frame rate first: contact times need it. Lower resolution lets
  // most cameras reach their fastest mode.
  speed: { label: 'Max fps', video: { frameRate: { ideal: 240 }, width: { ideal: 640 }, height: { ideal: 480 } } },
  hd: { label: 'HD 720p', video: { frameRate: { ideal: 120 }, width: { ideal: 1280 }, height: { ideal: 720 } } },
  fhd: { label: 'HD 1080p', video: { frameRate: { ideal: 60 }, width: { ideal: 1920 }, height: { ideal: 1080 } } },
};

const MAX_SECONDS = 60;
const GUIDED_MAX_SECONDS = 180;

// Guided Body Check: voice + beeps (the coach and athlete hear the calls; the clip stays raw).
let audio: AudioContext | null = null;
const beep = (f = 880, ms = 140) => {
  try {
    audio = audio || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.3, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + ms / 1000);
    o.start(); o.stop(audio.currentTime + ms / 1000);
  } catch { /* no audio */ }
};
const say = (t: string) => { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(t)); } catch { /* no voice */ } };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
interface Cue { step: number; title: string; how: string; count: number; go: boolean; rep?: string }
const BACKEND = (import.meta as unknown as { env: { VITE_POSE_BACKEND_URL?: string } }).env?.VITE_POSE_BACKEND_URL ?? 'http://localhost:8000';

function pickMime(): string {
  const options = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1', 'video/mp4'];
  for (const m of options) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Camera blocked. Allow camera access for this page in Chrome (lock icon by the address).';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Plug it in and press Camera again.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Camera is busy in another app. Close it there and try again.';
  if (!navigator.mediaDevices?.getUserMedia) return 'Camera needs the secure (https) PROVEN address.';
  return e instanceof Error ? e.message : 'Camera not available';
}

const btn =
  'flex items-center gap-1.5 h-9 px-3.5 rounded-md border text-[13px] font-semibold tracking-wide transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
const SELECT = 'h-8 px-2 rounded-sm bg-zinc-950 border border-zinc-700 text-xs text-zinc-200';

export function ProvenTransport({ isPlaying, setIsPlaying, onStop, onRecorded, hasVideo, onTrimCrop, trimCropOpen, showPlayback = true, onUpload }: Props) {
  const [cam, setCam] = useState<CamState>('off');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem('proven.camera') ?? '');
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('proven.cameraMode') as Mode) || 'speed');
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [live, setLive] = useState<{ w: number; h: number; fps: number } | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const startedAt = useRef(0);
  // Guided Body Check when the assessment is on the Body Check test.
  const sess = useSession();
  const guided = sess.stage === 'testing' && sess.plan[sess.current] === 'body';
  const [cue, setCue] = useState<Cue | null>(null);
  const guideRun = useRef(0);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
  }, []);

  useEffect(() => () => stopStream(), [stopStream]);

  // Attach the stream once the preview element exists.
  useEffect(() => {
    const v = previewRef.current;
    if ((cam === 'live' || cam === 'recording') && v && streamRef.current && v.srcObject !== streamRef.current) {
      v.srcObject = streamRef.current;
      v.play().catch(() => {});
    }
  }, [cam]);

  useEffect(() => {
    if (cam !== 'recording') return;
    const t = setInterval(() => {
      const s = (Date.now() - startedAt.current) / 1000;
      setElapsed(s);
      if (s >= (guideRun.current ? GUIDED_MAX_SECONDS : MAX_SECONDS)) recRef.current?.state === 'recording' && recRef.current.stop();
    }, 200);
    return () => clearInterval(t);
  }, [cam]);

  // Cameras plugged in or out while open.
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const onChange = async () => setDevices((await md.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
    md.addEventListener('devicechange', onChange);
    return () => md.removeEventListener('devicechange', onChange);
  }, []);

  const openCamera = useCallback(async (id: string | undefined, m: Mode) => {
    setError(null);
    setNote(null);
    setCam('opening');
    stopStream();
    const tryOpen = (withId: boolean) =>
      navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...MODES[m].video, ...(withId && id ? { deviceId: { exact: id } } : {}) },
      });
    try {
      let stream: MediaStream;
      try {
        stream = await tryOpen(true);
      } catch (e) {
        // The saved camera is unplugged: fall back to any camera.
        if (id && e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'OverconstrainedError')) stream = await tryOpen(false);
        else throw e;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      // Push to the camera's fastest rate at this size if it reports one.
      const caps = track.getCapabilities?.() as MediaTrackCapabilities | undefined;
      if (m === 'speed' && caps?.frameRate?.max) {
        await track.applyConstraints({ ...MODES[m].video, frameRate: { ideal: caps.frameRate.max } }).catch(() => {});
      }
      const s = track.getSettings();
      setLive({ w: s.width ?? 0, h: s.height ?? 0, fps: Math.round(s.frameRate ?? 0) });
      if (s.deviceId) {
        setDeviceId(s.deviceId);
        localStorage.setItem('proven.camera', s.deviceId);
      }
      setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'));
      if ((s.frameRate ?? 0) < 59) setNote(`This camera gives ${Math.round(s.frameRate ?? 0)} fps here. Contact times need 120+; try Max fps or another camera.`);
      setCam('live');
    } catch (e) {
      setError(cameraError(e));
      stopStream();
      setCam('off');
    }
  }, [stopStream]);

  const finish = useCallback(async (raw: Blob, type: string, fps: number) => {
    setCam('processing');
    stopStream();
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const ext = type.includes('mp4') ? 'mp4' : 'webm';
    const rawFile = new File([raw], `rec-${stamp}.${ext}`, { type });
    try {
      const fd = new FormData();
      fd.append('file', rawFile);
      const res = await fetch(`${BACKEND}/proven/normalize?camera_fps=${fps || ''}`, { method: 'POST', body: fd });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `server ${res.status}`);
      const blob = await res.blob();
      const outFps = res.headers.get('X-Proven-Fps');
      setNote(outFps ? `Recorded at ${Number(outFps).toFixed(0)} fps.` : null);
      onRecorded(new File([blob], `rec-${stamp}.mp4`, { type: 'video/mp4' }));
    } catch (e) {
      // Still give the coach the clip, but say the timing is not trustworthy.
      setError(`Could not re-time the recording (${e instanceof Error ? e.message : 'error'}). Loaded as recorded: check times against the gates.`);
      onRecorded(rawFile);
    }
    setCam('off');
  }, [onRecorded, stopStream]);

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    const mime = pickMime();
    chunks.current = [];
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 20_000_000 } : undefined);
    } catch (e) {
      setError(`Recording not supported here: ${e instanceof Error ? e.message : ''}`);
      return;
    }
    const fps = live?.fps ?? 0;
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.current.push(ev.data); };
    rec.onerror = () => setError('Recording stopped by the camera.');
    rec.onstop = () => {
      const type = rec.mimeType || mime || 'video/webm';
      const blob = new Blob(chunks.current, { type });
      chunks.current = [];
      if (blob.size < 1000) {
        setError('Nothing was recorded. Try again.');
        stopStream();
        setCam('off');
        return;
      }
      void finish(blob, type, fps);
    };
    recRef.current = rec;
    startedAt.current = Date.now();
    setElapsed(0);
    setError(null);
    rec.start(500);
    setCam('recording');
  }, [finish, live, stopStream]);

  const stopRecording = useCallback(() => {
    guideRun.current = 0; setCue(null); try { speechSynthesis.cancel(); } catch { /* */ }
    if (recRef.current?.state === 'recording') recRef.current.stop();
    recRef.current = null;
  }, []);

  /** Record the whole Body Check as one clip: a call and countdown before each movement,
   *  the timed movement, then stop by itself. */
  const recordGuided = useCallback(async () => {
    beep(1, 1); say('');
    const run = Date.now(); guideRun.current = run;
    startRecording();
    const live = () => guideRun.current === run;
    const count = async (n: number, base: Omit<Cue, 'count' | 'go'>, go: boolean, onSec?: (t: number) => string | undefined) => {
      for (let k = n; k > 0; k--) {
        if (!live()) return false;
        setCue({ ...base, count: k, go, rep: onSec?.(n - k) });
        if (k <= 3) beep(go ? 660 : 880);
        await wait(1000);
      }
      return live();
    };
    setCue({ step: 0, title: 'Get in place', how: 'Between the cones, side-on to the camera.', count: 5, go: false });
    say('Recording. Athlete, get in place between the cones.');
    if (!(await count(5, { step: 0, title: 'Get in place', how: 'Between the cones, side-on to the camera.' }, false))) return;
    for (let i = 0; i < BODY_STEPS.length; i++) {
      const m = BODY_STEPS[i];
      const base = { step: i + 1, title: m.name, how: m.how };
      say(m.say);
      if (!(await count(m.prep, base, false))) return;
      beep(1320, 300); say('Go');
      const per = m.reps ? m.secs / m.reps : 0;
      const ok = await count(m.secs, base, true, m.reps ? (t) => {
        const r = Math.min(m.reps!, Math.floor(t / per) + 1);
        if (t % per === 0) say(r === 1 ? 'Down' : `Rep ${r}. Down`);
        return `Rep ${r} of ${m.reps}`;
      } : undefined);
      if (!ok) return;
      beep(440, 400);
    }
    if (!live()) return;
    say('Done. Great work.');
    setCue({ step: 7, title: 'Body Check recorded', how: 'Preparing the clip for the Bio Scan…', count: 0, go: true });
    await wait(1200);
    if (live()) stopRecording();
  }, [startRecording, stopRecording]);

  const closeCamera = useCallback(() => {
    stopStream();
    setCam('off');
  }, [stopStream]);

  const camOpen = cam === 'live' || cam === 'recording';

  return (
    <div className="flex items-center gap-2 flex-nowrap shrink-0">
      {/* Large live view over the video, for framing the shot */}
      {camOpen && (
        <div className="absolute left-4 right-4 bottom-full mb-2 z-30 flex justify-center pointer-events-none">
          <div className="relative pointer-events-auto border border-zinc-700 bg-black" style={{ height: 'min(60vh, 540px)', aspectRatio: live && live.h ? `${live.w} / ${live.h}` : '16 / 9' }}>
            <video ref={previewRef} muted playsInline className="w-full h-full object-contain" />
            {/* framing guides: middle line and a ground band */}
            <div className="absolute inset-y-0 left-1/2 w-px bg-proven/50" />
            <div className="absolute inset-x-0 bottom-[8%] h-px bg-proven-cyan/40" />
            <div className="absolute top-2 left-2 flex items-center gap-2">
              {cam === 'recording' ? (
                <span className="flex items-center gap-1.5 px-2 py-0.5 bg-red-600 text-white text-[11px] font-metric">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" /> REC {elapsed.toFixed(1)}s
                </span>
              ) : (
                <span className="px-2 py-0.5 bg-black/70 text-[10px] font-label tracking-widest text-zinc-300">LIVE</span>
              )}
              {live && (
                <span className="px-2 py-0.5 bg-black/70 text-[10px] font-metric text-proven-cyan">
                  {live.w}×{live.h} · {live.fps} fps
                </span>
              )}
            </div>
            {cue && cam === 'recording' ? (
              <>
                <div className="absolute top-2 right-2 px-2 py-0.5 bg-black/70 text-[12px] font-metric text-white">
                  {cue.step > 0 && cue.step <= BODY_STEPS.length ? `${cue.step} / ${BODY_STEPS.length}` : ''}
                </div>
                {cue.count > 0 && (
                  <div className={`absolute inset-0 grid place-items-center font-metric font-extrabold leading-none ${cue.go ? 'text-emerald-400' : 'text-proven-orange'}`}
                    style={{ fontSize: 'min(28vh, 220px)', textShadow: '0 2px 18px rgba(0,0,0,.85)' }}>
                    {cue.count}
                  </div>
                )}
                <div className="absolute bottom-2 left-2 right-2 rounded-md bg-black/80 border border-zinc-700 px-3 py-2">
                  <div className="text-[11px] font-label tracking-widest text-zinc-400">{cue.go ? (cue.count ? 'GO' : 'DONE') : cue.step ? 'NEXT' : 'GET READY'}</div>
                  <div className="text-[18px] font-bold text-white leading-tight">{cue.title}{cue.rep && <span className="ml-2 text-proven-cyan text-[15px]">{cue.rep}</span>}</div>
                  <div className="text-[13px] text-zinc-300">{cue.how}</div>
                </div>
              </>
            ) : (
              <span className="absolute bottom-2 left-2 right-2 text-center text-[12px] text-zinc-300 bg-black/60 px-2 py-0.5">
                {guided ? 'Whole body and both cones in view, side-on. Then press Record Body Check.' : 'Whole body in frame, side-on, feet above the bottom line.'}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Playback */}
      {showPlayback && hasVideo && <>
      <button
        className={`${btn} border-zinc-600 hover:border-proven`}
        disabled={!hasVideo || cam !== 'off'}
        onClick={() => setIsPlaying(!isPlaying)}
      >
        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <button className={`${btn} border-zinc-600 hover:border-proven`} disabled={!hasVideo || cam !== 'off'} onClick={onStop}>
        <Square className="w-3.5 h-3.5" /> Stop
      </button>
      </>}
      {hasVideo && <button
        className={`${btn} ${trimCropOpen ? 'border-proven text-proven' : 'border-zinc-600 hover:border-proven'}`}
        disabled={!hasVideo || cam !== 'off'}
        onClick={onTrimCrop}
        title="Cut the clip to the run before analysis"
      >
        <Scissors className="w-3.5 h-3.5" /> Trim &amp; crop
      </button>}
      {!hasVideo && onUpload && cam === 'off' && (
        <button className={`${btn} border-proven bg-proven text-white hover:bg-proven/90`} onClick={onUpload}>
          Upload video
        </button>
      )}

      {/* Camera */}
      {cam === 'off' && (
        <button className={`${btn} border-red-500/70 text-red-400 hover:bg-red-500/10`} onClick={() => openCamera(deviceId || undefined, mode)}>
          <Video className="w-3.5 h-3.5" /> Camera
        </button>
      )}
      {cam === 'opening' && (
        <span className="flex items-center gap-1.5 text-xs text-zinc-400"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Opening camera…</span>
      )}
      {cam === 'live' && (
        <>
          <button className={`${btn} border-red-500 bg-red-600 text-white hover:bg-red-500`} onClick={() => (guided ? void recordGuided() : startRecording())}>
            <Circle className="w-3.5 h-3.5 fill-current" /> {guided ? 'Record Body Check' : 'Record'}
          </button>
          <button className={`${btn} border-zinc-600`} onClick={closeCamera}>
            <VideoOff className="w-3.5 h-3.5" /> Close
          </button>
          {devices.length > 1 && (
            <select value={deviceId} onChange={(e) => openCamera(e.target.value, mode)} className={SELECT} title="Camera">
              {devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>
              ))}
            </select>
          )}
          <select
            value={mode}
            onChange={(e) => {
              const m = e.target.value as Mode;
              setMode(m);
              localStorage.setItem('proven.cameraMode', m);
              void openCamera(deviceId || undefined, m);
            }}
            className={SELECT}
            title="Camera mode"
          >
            {(Object.keys(MODES) as Mode[]).map((m) => <option key={m} value={m}>{MODES[m].label}</option>)}
          </select>
        </>
      )}
      {cam === 'recording' && (
        <button className={`${btn} border-red-500 bg-red-600 text-white hover:bg-red-500`} onClick={stopRecording}>
          <Square className="w-3.5 h-3.5 fill-current" /> Stop recording · <span className="font-metric">{elapsed.toFixed(1)}s</span>
        </button>
      )}
      {cam === 'processing' && (
        <span className="flex items-center gap-1.5 text-xs text-proven-cyan"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Preparing clip for analysis…</span>
      )}

      {error && <span className="text-[11px] text-red-400 max-w-[28rem]">{error}</span>}
      {!error && note && <span className="text-[11px] text-zinc-500 max-w-[28rem]">{note}</span>}
    </div>
  );
}
