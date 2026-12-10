// Guided recorder: full screen, landscape (tablet first), best frame rate the camera gives.
// Before every movement the AI checks the athlete is in view; the countdown only starts
// once they are. Every countdown says what it is for. Pause at any time to talk to the
// athlete: the clip pauses too, and Resume picks up at the movement you were on.
import { useCallback, useEffect, useRef, useState } from 'react';
import { watch } from './liveDetect';
import type { Seen } from './liveDetect';

export interface Segment { label: string; say: string; how?: string; prep: number; secs: number; reps?: number }

type Phase = 'frame' | 'detect' | 'pre' | 'prep' | 'go' | 'free' | 'paused' | 'done';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const speak = (on: boolean, text: string) => {
  if (!on || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
};
let actx: AudioContext | null = null;
const beep = (f = 880, ms = 140) => {
  try {
    actx ??= new AudioContext();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = f; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.2, actx.currentTime);
    o.start(); o.stop(actx.currentTime + ms / 1000);
  } catch { /* no audio */ }
};
function pickType(): { mime: string; ext: string } {
  for (const [m, e] of [['video/mp4;codecs=avc1', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9', 'webm'], ['video/webm', 'webm']])
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e };
  return { mime: '', ext: 'webm' };
}

export function Recorder({ title, athlete, script, goLine, maxSecs, whole, fileName, onDone, onCancel }: {
  title: string;
  athlete: string;
  /** Timed movements in one clip (Body Check). Without a script: one attempt on the coach's command. */
  script?: Segment[];
  goLine?: string;
  maxSecs: number;
  /** Head to feet must be in view (Body Check, jumps); otherwise just the athlete. */
  whole: boolean;
  fileName: string;
  onDone: (file: File) => void;
  onCancel: () => void;
}) {
  const [source, setSource] = useState<'choose' | 'camera'>('choose');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const run = useRef(0);
  const paused = useRef(false);
  const override = useRef(false);
  const okSince = useRef<number | null>(null);
  const [seen, setSeen] = useState<Seen>({ state: 'loading' });
  const [phase, setPhase] = useState<Phase>('frame');
  const [before, setBefore] = useState<Phase>('frame');
  const [count, setCount] = useState(0);
  const [seg, setSeg] = useState(-1);
  const [rep, setRep] = useState<string | null>(null);
  const [voice, setVoice] = useState(() => localStorage.getItem('proven.voice') !== 'off');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState('');
  const [upright, setUpright] = useState(() => window.innerHeight > window.innerWidth);

  useEffect(() => {
    const on = () => setUpright(window.innerHeight > window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  // Camera + the live AI check.
  useEffect(() => {
    if (source !== 'camera') return;
    setError(null);
    let live = true;
    let unwatch = () => {};
    void (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 120 } } });
        if (!live) { s.getTracks().forEach((t) => t.stop()); return; }
        const tr = s.getVideoTracks()[0];
        const caps = tr.getCapabilities?.() as MediaTrackCapabilities | undefined;
        if (caps?.frameRate?.max) await tr.applyConstraints({ frameRate: { ideal: caps.frameRate.max } }).catch(() => {});
        const st = tr.getSettings();
        setInfo(`${st.width}×${st.height} · ${Math.round(st.frameRate ?? 30)} fps`);
        streamRef.current = s;
        const v = videoRef.current!;
        v.srcObject = s; await v.play().catch(() => {});
        unwatch = watch(v, whole, (x) => {
          if (x.state === 'ok') okSince.current ??= Date.now(); else okSince.current = null;
          setSeen(x);
        });
      } catch (e) {
        setError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Camera blocked. Allow the camera for this site in the browser settings.' : 'No camera available.');
      }
    })();
    return () => { live = false; run.current = 0; unwatch(); streamRef.current?.getTracks().forEach((t) => t.stop()); window.speechSynthesis?.cancel(); };
  }, [whole, source]);

  const recPause = () => { try { if (recRef.current?.state === 'recording') recRef.current.pause(); } catch { /* not supported */ } };
  const recResume = () => { try { if (recRef.current?.state === 'paused') recRef.current.resume(); } catch { /* not supported */ } };

  const finish = useCallback(() => {
    run.current = 0;
    const r = recRef.current;
    if (r && r.state !== 'inactive') r.stop();
  }, []);

  /** Hold here until the athlete has been in view for a second (or the coach starts anyway). */
  const gate = async (live: () => boolean) => {
    override.current = false;
    setPhase('detect');
    recPause();
    while (live()) {
      if (override.current || (okSince.current && Date.now() - okSince.current > 1000)) break;
      await wait(150);
    }
    recResume();
    return live();
  };

  /** Count down `n` seconds; false = stopped, 'paused' = the coach paused (redo this movement). */
  const countdown = async (n: number, live: () => boolean, onSec?: (k: number) => void): Promise<boolean | 'paused'> => {
    for (let k = n; k > 0; k--) {
      if (!live()) return false;
      if (paused.current) return 'paused';
      setCount(k); onSec?.(k);
      await wait(1000);
    }
    if (paused.current) return 'paused';
    return live();
  };
  const holdWhilePaused = async (live: () => boolean) => { while (paused.current && live()) await wait(200); return live(); };

  const start = useCallback(async () => {
    const s = streamRef.current;
    if (!s) return;
    localStorage.setItem('proven.voice', voice ? 'on' : 'off');
    const id = Date.now(); run.current = id;
    const live = () => run.current === id;
    const { mime, ext } = pickType();
    chunks.current = [];
    setPhase('pre');
    for (let k = 3; k > 0; k--) { if (!live()) return; setCount(k); beep(660); await wait(1000); }
    const rec = new MediaRecorder(s, mime ? { mimeType: mime, videoBitsPerSecond: 12_000_000 } : undefined);
    rec.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
    rec.onstop = () => {
      setPhase('done');
      const blob = new Blob(chunks.current, { type: mime || 'video/webm' });
      onDone(new File([blob], `${fileName}.${ext}`, { type: blob.type }));
    };
    rec.start(500);
    recRef.current = rec;

    if (script?.length) {
      let i = 0;
      while (i < script.length && live()) {
        const m = script[i];
        setSeg(i); setRep(null);
        if (!(await gate(live))) return;
        setPhase('prep'); speak(voice, m.say);
        const a = await countdown(m.prep, live, (k) => { if (k <= 3) beep(880); });
        if (a === 'paused') { if (!(await holdWhilePaused(live))) return; continue; }
        if (!a) return;
        setPhase('go'); beep(1320, 300);
        const per = m.reps ? m.secs / m.reps : 0;
        const b = await countdown(m.secs, live, (k) => { if (m.reps) setRep(`Rep ${Math.min(m.reps, Math.floor((m.secs - k) / per) + 1)} of ${m.reps}`); });
        if (b === 'paused') { if (!(await holdWhilePaused(live))) return; continue; } // redo this movement
        if (!b) return;
        beep(440, 400);
        i++;
      }
      await wait(600);
      if (live()) finish();
    } else {
      if (!(await gate(live))) return;
      setPhase('free'); speak(voice, goLine ?? 'Go'); beep(1320, 300);
      for (let t = 0; t < maxSecs; t++) { if (!live()) return; if (paused.current && !(await holdWhilePaused(live))) return; setCount(t); await wait(1000); }
      if (live()) finish();
    }
  }, [voice, script, goLine, maxSecs, fileName, onDone, finish]); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = () => { paused.current = true; setBefore(phase); setPhase('paused'); recPause(); window.speechSynthesis?.cancel(); };
  const resume = () => { paused.current = false; recResume(); setPhase(before === 'free' ? 'free' : 'detect'); };

  const m = seg >= 0 && script ? script[seg] : null;
  const running = phase !== 'frame' && phase !== 'done';
  const who = athlete || 'the athlete';
  const pill =
    seen.state === 'ok' ? { t: `✓ ${athlete || 'Athlete'} detected`, c: 'bg-emerald-600' }
      : seen.state === 'partial' ? { t: `Move so the ${seen.missing} ${seen.missing.includes(' and ') || seen.missing.endsWith('s') ? 'are' : 'is'} in view`, c: 'bg-amber-600' }
        : seen.state === 'loading' ? { t: 'Starting the AI check…', c: 'bg-zinc-700' }
          : { t: `Looking for ${who}…`, c: 'bg-red-700' };

  if (source === 'choose') return (
    <div className="fixed inset-0 z-[60] bg-[#0D1728] text-white flex flex-col items-center justify-center gap-5 p-6">
      <h2 className="text-2xl font-bold">{title}</h2>
      <p>Choose how to capture this assessment attempt.</p>
      <label className="cursor-pointer rounded-xl bg-orange-600 px-8 py-4 font-bold">Upload existing video
        <input type="file" accept="video/*" className="sr-only" onChange={e=>{const file=e.target.files?.[0];if(file)onDone(file);}} />
      </label>
      <button type="button" className="rounded-xl bg-[#243347] px-8 py-4 font-bold" onClick={()=>setSource('camera')}>Record live video</button>
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  );
  return (
    <div className="fixed inset-0 z-[60] bg-black text-white flex flex-col">
      <video ref={videoRef} muted playsInline className="absolute inset-0 w-full h-full object-contain" />
      {(phase === 'frame' || phase === 'detect') && <div className={`absolute inset-x-[8%] top-[8%] bottom-[10%] border-2 border-dashed rounded-2xl pointer-events-none ${seen.state === 'ok' ? 'border-emerald-400' : 'border-white/40'}`} />}

      <div className="relative flex items-center gap-3 px-4 py-2 bg-black/60">
        <button type="button" onClick={() => { finish(); onCancel(); }} className="text-[#FF9A4A] text-[16px] font-semibold">✕ Cancel</button>
        <span className="flex-1 text-center text-[14px] text-zinc-300 truncate">{title}</span>
        <span className="text-[12px] text-zinc-400">{info}</span>
      </div>

      <div className="relative flex-1 flex flex-col items-center justify-start p-4 text-center">
        {error && <div className="rounded-xl bg-red-950/90 px-4 py-3 text-[16px]">{error}<button type="button" className="block mx-auto mt-3 underline" onClick={()=>setSource('choose')}>Choose upload instead</button></div>}
        {!error && phase === 'frame' && upright && (
          <div className="rounded-2xl bg-black/80 px-6 py-5 max-w-sm mt-[20vh]">
            <div className="text-[44px]">⟲</div>
            <div className="text-[22px] font-black">Turn the {window.innerWidth >= 700 ? 'tablet' : 'phone'} sideways</div>
            <div className="text-[15px] text-zinc-300 mt-1">Landscape gives the side-on view the analysis needs.</div>
          </div>
        )}
        {phase === 'pre' && <Card tone="neutral" kicker="Camera starts in" big={count} foot="Step away from the camera" />}
        {phase === 'detect' && (
          <Card tone={seen.state === 'ok' ? 'good' : 'warn'} kicker={m ? `Next · ${seg + 1} of ${script!.length}` : 'Before the attempt'} title={m ? m.label : 'Athlete in position'}
            line={seen.state === 'ok' ? 'Detected. Starting…' : `Waiting until ${who} is fully in view`}
            action={<button type="button" onClick={() => { override.current = true; }} className="mt-3 text-[14px] underline text-zinc-300">Start anyway</button>} />
        )}
        {phase === 'prep' && m && <Card tone="warn" kicker={`Get ready · ${seg + 1} of ${script!.length}`} title={m.label} line={`“${m.say}”`} big={count} foot="seconds to get in position" />}
        {phase === 'go' && m && <Card tone="go" kicker={`● Recording · ${m.reps ? 'go' : 'hold'}`} title={m.label} line={rep ?? m.how} big={count} foot="seconds left" />}
        {phase === 'free' && <Card tone="rec" kicker={`● Recording · ${count}s`} title={goLine ?? 'Go'} foot={`Press Stop when the athlete finishes. Stops by itself at ${maxSecs}s.`} />}
        {phase === 'paused' && (
          <Card tone="neutral" kicker="Paused" title="Talk to the athlete" line={m ? `Resume picks up at: ${m.label} (${seg + 1} of ${script!.length}). The AI checks they are in view first.` : 'Resume when ready.'}
            action={<button type="button" onClick={resume} className="mt-3 h-14 px-8 rounded-full bg-emerald-500 text-black text-[18px] font-black">▶ Resume</button>} />
        )}
        {phase === 'done' && <Card tone="neutral" title="Saving the clip…" />}
      </div>

      <div className="relative flex items-center gap-3 px-4 py-3 bg-black/70">
        <span className={`px-3 py-1.5 rounded-full text-[14px] font-bold ${pill.c}`}>{pill.t}</span>
        {phase === 'frame' ? (
          <>
            <label className="flex items-center gap-2 text-[14px] text-zinc-300 ml-2">
              <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} className="w-5 h-5" /> Speak the cues
            </label>
            <span className="flex-1" />
            <button type="button" disabled={!!error || upright} onClick={() => void start()} className="h-14 px-8 rounded-full bg-red-600 text-white text-[18px] font-black disabled:opacity-40">● Record</button>
          </>
        ) : running ? (
          <>
            <span className="flex-1" />
            {phase !== 'paused' && phase !== 'pre' && <button type="button" onClick={pause} className="h-14 px-6 rounded-full bg-zinc-800 border border-zinc-500 text-white text-[17px] font-bold">❚❚ Pause</button>}
            <button type="button" onClick={finish} className="h-14 px-6 rounded-full bg-white text-black text-[17px] font-black">■ {script ? 'Finish' : 'Stop'}</button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Card({ tone, kicker, title, line, big, foot, action }: { tone: 'neutral' | 'warn' | 'go' | 'rec' | 'good'; kicker?: string; title?: string; line?: string; big?: number; foot?: string; action?: React.ReactNode }) {
  const c = { neutral: 'bg-black/75', warn: 'bg-black/75 border-2 border-amber-400', good: 'bg-emerald-950/80 border-2 border-emerald-400', go: 'bg-emerald-950/80 border-2 border-emerald-400', rec: 'bg-red-950/75 border-2 border-red-500' }[tone];
  const k = { neutral: 'text-zinc-300', warn: 'text-amber-300', good: 'text-emerald-300', go: 'text-emerald-300', rec: 'text-red-300' }[tone];
  return (
    <div className={`rounded-2xl px-7 py-4 max-w-2xl ${c}`}>
      {kicker && <div className={`text-[14px] tracking-widest uppercase ${k}`}>{kicker}</div>}
      {title && <div className="text-[34px] font-black leading-tight">{title}</div>}
      {line && <div className="text-[19px] text-zinc-100 mt-1">{line}</div>}
      {big != null && <div className={`text-[72px] font-black leading-none mt-1 ${tone === 'warn' ? 'text-amber-300' : ''}`}>{big}</div>}
      {foot && <div className="text-[13px] text-zinc-400">{foot}</div>}
      {action}
    </div>
  );
}
