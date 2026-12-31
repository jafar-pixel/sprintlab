import { followCrop, type FollowPath } from '../follow';
// Real clip pictures for the Command Center: a clip's thumbnail and the frame timeline,
// both taken from the clip itself (never drawn or made up).
import { useEffect, useRef, useState } from 'react';
import { videoUrl } from '../api';
import type { Step } from '../analysis';

/** First real frame of a stored clip, loaded only when it scrolls into view. */
export function ClipThumb({ path, className = '' }: { path: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    let on = true;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void videoUrl(path).then((u) => { if (!on) return; if (u) setUrl(u); else setFailed(true); }).catch(() => on && setFailed(true));
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => { on = false; io.disconnect(); };
  }, [path]);
  return (
    <div ref={ref} className={`relative overflow-hidden bg-[#0A1526] ${className}`}>
      {url && !failed && <video src={`${url}#t=0.5`} muted playsInline preload="metadata" crossOrigin="anonymous" className="absolute inset-0 w-full h-full object-cover" onError={() => setFailed(true)} />}
      {failed && <span className="absolute inset-0 grid place-items-center text-[10px] text-[#5F7396]">No preview</span>}
    </div>
  );
}

const stripCache = new Map<string, string[]>();
/** Pictures of `n` evenly spaced real frames of the clip. */
function useFrames(url: string | null, dur: number, n: number, follow: FollowPath | null = null) {
  const [frames, setFrames] = useState<string[]>([]);
  useEffect(() => {
    if (!url || !(dur > 0) || n < 1) { setFrames([]); return; }
    const k = `${url}|${n}|${follow ? 'f' : ''}`;
    const hit = stripCache.get(k); if (hit) { setFrames(hit); return; }
    let on = true;
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    const c = document.createElement('canvas');
    const out: string[] = [];
    const times = Array.from({ length: n }, (_, i) => (dur * (i + 0.5)) / n);
    const grab = (i: number) => {
      if (!on) return;
      if (i >= times.length) { stripCache.set(k, out.slice()); return; }
      const done = () => {
        v.removeEventListener('seeked', done);
        try {
          const vw = v.videoWidth || 16, vh = v.videoHeight || 9;
          if (follow) {
            // cropped around the athlete, so a far-away athlete is still visible in the thumbnail
            const r = followCrop(follow, times[i], vw, vh, 4 / 3);
            c.width = Math.round(72 * (r.w / r.h)); c.height = 72;
            c.getContext('2d')!.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
          } else {
            const h = 72, w = Math.max(1, Math.round((h * vw) / vh));
            c.width = w; c.height = h; c.getContext('2d')!.drawImage(v, 0, 0, w, h);
          }
          out[i] = c.toDataURL('image/jpeg', 0.6);
        } catch { out[i] = ''; }
        if (on) setFrames(out.slice());
        grab(i + 1);
      };
      v.addEventListener('seeked', done);
      v.currentTime = times[i];
    };
    v.addEventListener('loadeddata', () => grab(0), { once: true });
    return () => { on = false; v.removeAttribute('src'); v.load(); };
  }, [url, dur, n, follow]);
  return frames;
}

/** The frame timeline: real frames of the clip, the current one outlined, foot contacts beneath. */
export function FrameStrip({ url, dur, t, fps, steps, onJump, follow = null }: { url: string | null; dur: number; t: number; fps: number; steps: Step[]; onJump: (s: number) => void; follow?: FollowPath | null }) {
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(12);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setN(Math.max(4, Math.min(24, Math.floor(el.clientWidth / 82)))));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const frames = useFrames(url, dur, n, follow);
  const times = Array.from({ length: n }, (_, i) => (dur * (i + 0.5)) / n);
  const cur = dur > 0 ? Math.min(n - 1, Math.floor((t / dur) * n)) : -1;
  return (
    <div ref={box} className="flex flex-col gap-1.5 min-w-0">
      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {times.map((s, i) => (
          <button key={i} type="button" onClick={() => onJump(s)} aria-label={`Go to frame ${Math.round(s * fps)}`}
            className={`relative h-[60px] rounded overflow-hidden bg-[#0A1526] border ${i === cur ? 'border-2 border-[#FF842B]' : 'border-[#26354B] hover:border-[#37C9FF]'}`}>
            {frames[i] && <img src={frames[i]} alt="" className="absolute inset-0 w-full h-full object-cover" />}
            <span className="absolute left-1 bottom-0.5 text-[9px] font-semibold text-[#C8DFED] tabular-nums drop-shadow">F{Math.round(s * fps)}</span>
          </button>
        ))}
      </div>
      <div className="relative h-4" aria-label="Foot contacts">
        <div className="absolute inset-x-0 top-1/2 h-px bg-[#26354B]" />
        {dur > 0 && <div className="absolute top-0 bottom-0 w-px bg-[#FF842B]" style={{ left: `${(100 * t) / dur}%` }} />}
        {dur > 0 && steps.map((s) => (
          <button key={`${s.t}-${s.side}`} type="button" onClick={() => onJump(s.t)} title={`${s.side === 'L' ? 'Left' : 'Right'} foot contact at ${s.t.toFixed(2)} s`}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full" style={{ left: `${(100 * s.t) / dur}%`, background: s.side === 'L' ? '#FF842B' : '#37C9FF' }} />
        ))}
      </div>
    </div>
  );
}
