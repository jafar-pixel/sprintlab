// Video Studio compare tool (a pop-up, not a page): this clip next to an earlier clip of the same
// drill, played together, slowed down or stepped. Screenshots go to the coach or the phone.
import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Pause, Play, Send, Upload, X } from 'lucide-react';
import { sb } from '../proven/cloud';
import { videoUrl } from './api';
import type { Me, Video } from './api';
import { drawPose, poseAt } from './pose';
import type { PoseTrack } from './pose';

const SPEEDS = [1, 0.5, 0.25];
const ctl = 'h-10 min-w-10 px-2 rounded-lg grid place-items-center text-[#D6DEEB] hover:bg-[#111E33]';

export function CompareStudio({ me, athleteId, drill, left, leftTrack, clips, onClose }: {
  me: Me; athleteId: string; drill: string; left: { url: string; label: string }; leftTrack: PoseTrack | null; clips: Video[]; onClose: () => void;
}) {
  const a = useRef<HTMLVideoElement>(null), b = useRef<HTMLVideoElement>(null), ca = useRef<HTMLCanvasElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [right, setRight] = useState<{ url: string; label: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const v = a.current, c = ca.current;
      if (v && c && v.videoWidth) {
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        const ctx = c.getContext('2d')!; ctx.clearRect(0, 0, c.width, c.height);
        const k = leftTrack ? poseAt(leftTrack, v.currentTime) : null;
        if (k) drawPose(ctx, k, c.width, c.height, leftTrack, v.currentTime);
        setT(v.currentTime);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [leftTrack]);

  const both = (f: (v: HTMLVideoElement) => void) => { [a.current, b.current].forEach((v) => v && f(v)); };
  const toggle = () => { if (playing) { both((v) => v.pause()); setPlaying(false); } else { both((v) => void v.play()); setPlaying(true); } };
  const seek = (x: number) => both((v) => { v.currentTime = Math.min(x, v.duration || x); });
  const step = (d: number) => { both((v) => { v.pause(); v.currentTime = Math.max(0, v.currentTime + d / 30); }); setPlaying(false); };
  const pickClip = async (v: Video) => { const u = await videoUrl(v.storage_path); if (u) setRight({ url: u, label: v.recorded_on ?? v.created_at.slice(0, 10) }); };

  /** Both frames side by side (skeleton on this clip) as a PNG. */
  const shot = async (): Promise<Blob | null> => {
    const A = a.current, B = b.current; if (!A?.videoWidth) return null;
    const h = 720, wa = Math.round((A.videoWidth / A.videoHeight) * h), wb = B?.videoWidth ? Math.round((B.videoWidth / B.videoHeight) * h) : 0;
    const c = document.createElement('canvas'); c.width = wa + wb; c.height = h + 40;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#070E1A'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(A, 0, 40, wa, h); if (ca.current) ctx.drawImage(ca.current, 0, 40, wa, h);
    if (B && wb) { try { ctx.drawImage(B, wa, 40, wb, h); } catch { /* clip from another site */ } }
    ctx.fillStyle = '#fff'; ctx.font = '700 22px Inter, system-ui, sans-serif';
    ctx.fillText(`${drill} · ${left.label}`, 12, 28); if (right && wb) ctx.fillText(right.label, wa + 12, 28);
    return new Promise((res) => c.toBlob((x) => res(x), 'image/png'));
  };
  const save = async () => {
    const png = await shot(); if (!png) return;
    const f = new File([png], `${drill.replace(/\W+/g, '-')}-compare.png`, { type: 'image/png' });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: drill }); return; } catch { /* fall back to download */ } }
    const u = URL.createObjectURL(png); const l = document.createElement('a'); l.href = u; l.download = f.name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 2000);
  };
  const send = async () => {
    const png = await shot(); if (!png || !sb) return;
    setBusy(true); setMsg(null);
    try {
      const path = `${me.userId}/shots/${Date.now()}-${drill.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30)}.png`;
      const up = await sb.storage.from('videos').upload(path, png, { contentType: 'image/png' }); if (up.error) throw up.error;
      const { error } = await sb.from('proven_journey_events').insert({ athlete_id: athleteId, kind: 'clip', author_profile_id: me.profileId, summary: `Screenshot: ${drill} (${left.label}${right ? ` vs ${right.label}` : ''})`, data: { image_path: path, drill, sent_to_coach: true } });
      if (error) throw error;
      setMsg('Sent to your coach.');
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6" onClick={onClose}>
      <div className="w-full max-w-6xl rounded-2xl border border-[#1C2A42] bg-[#0B1526] p-3 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2"><div className="text-[17px] font-bold">Compare · {drill}</div><button type="button" onClick={onClose} aria-label="Close" className="ml-auto w-9 h-9 grid place-items-center rounded-lg hover:bg-[#111E33]"><X className="w-5 h-5" /></button></div>
        <div className="grid sm:grid-cols-2 gap-2">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-black">
            <video ref={a} src={left.url} playsInline muted className="absolute inset-0 w-full h-full object-contain" onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)} />
            <canvas ref={ca} className="absolute inset-0 w-full h-full object-contain pointer-events-none" />
            <span className="absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[12px]">{left.label}</span>
          </div>
          <div className="relative aspect-video rounded-xl overflow-hidden bg-black">
            {right ? <video ref={b} src={right.url} playsInline muted crossOrigin="anonymous" className="absolute inset-0 w-full h-full object-contain" /> : (
              <div className="absolute inset-0 overflow-y-auto p-3 flex flex-col gap-1.5">
                <div className="text-[13px] text-[#8A9AB5]">Compare with</div>
                {clips.map((v) => <button key={v.id} type="button" onClick={() => void pickClip(v)} className="h-10 px-3 rounded-lg border border-[#1C2A42] bg-[#0D1728] text-left text-[13px]">{v.title || v.drill} · {v.recorded_on ?? v.created_at.slice(0, 10)}</button>)}
                {!clips.length && <div className="text-[13px] text-[#5F7396]">No earlier clips of this drill yet.</div>}
                <button type="button" onClick={() => file.current?.click()} className="h-10 px-3 rounded-lg border border-dashed border-[#2A3A56] text-[13px] flex items-center gap-2"><Upload className="w-4 h-4" />From my phone</button>
              </div>
            )}
            {right && <button type="button" onClick={() => setRight(null)} className="absolute top-2 left-2 rounded bg-black/70 px-2 py-0.5 text-[12px]">{right.label} ✕</button>}
          </div>
        </div>
        <input ref={file} type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setRight({ url: URL.createObjectURL(f), label: f.name }); e.target.value = ''; }} />
        <input type="range" min={0} max={dur || 0} step={0.01} value={Math.min(t, dur || 0)} onChange={(e) => seek(Number(e.target.value))} className="proven-scrub w-full" />
        <div className="flex flex-wrap items-center gap-1">
          <button type="button" onClick={toggle} className={ctl}>{playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}</button>
          <button type="button" onClick={() => step(-1)} className={ctl}><ChevronLeft className="w-5 h-5" /></button>
          <button type="button" onClick={() => step(1)} className={ctl}><ChevronRight className="w-5 h-5" /></button>
          <button type="button" onClick={() => { const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(n); both((v) => { v.playbackRate = n; }); }} className={`${ctl} text-[13px] font-bold`}>{speed}×</button>
          <span className="ml-auto" />
          <button type="button" onClick={() => void save()} className="h-10 px-3 rounded-lg border border-[#2A3A56] text-[13px] font-semibold flex items-center gap-1.5"><Camera className="w-4 h-4" />Screenshot</button>
          <button type="button" disabled={busy} onClick={() => void send()} className="h-10 px-3 rounded-lg bg-[#FF7A1A] text-black text-[13px] font-black flex items-center gap-1.5 disabled:opacity-50"><Send className="w-4 h-4" />Send to coach</button>
        </div>
        {msg && <div className="text-[12px] text-[#8A9AB5]">{msg}</div>}
      </div>
    </div>
  );
}
