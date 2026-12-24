import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { videoUrl } from './api';
import { drawPose, poseAt } from './pose';
import type { PoseTrack } from './pose';
import type { Analysis, Video } from './api';

export const BLUE = '#2D7BFF';
export const ORANGE = '#FF7A00';
export const CYAN = '#00E5FF';
// PROVEN Coaches App look: deep navy, PROVEN orange for what's active, cyan for data,
// green for done / strengths, red for limiters.
export const PV = { bg: '#070E1A', panel: '#0D1728', panel2: '#111E33', line: '#1C2A42', orange: '#FF7A1A', cyan: '#22D3EE', green: '#22C55E', red: '#EF4444', muted: '#8A9AB5' };

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-[#1C2A42] bg-[#0D1728]/95 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] ${className}`}>{children}</div>;
}

/** Panel with a title row, like the Coaches App screens. */
export function Panel({ title, icon, right, children, className = '', glow = false }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; glow?: boolean }) {
  return (
    <div className={`rounded-xl border bg-[#0D1728]/95 p-3.5 ${glow ? 'border-[#FF7A1A] shadow-[0_0_0_1px_#FF7A1A55,0_0_24px_#FF7A1A33]' : 'border-[#1C2A42]'} ${className}`}>
      {title && (
        <div className="flex items-center gap-2 mb-2.5">
          {icon && <span className="text-[#8A9AB5]">{icon}</span>}
          <div className="text-[15px] font-bold text-white">{title}</div>
          <div className="ml-auto">{right}</div>
        </div>
      )}
      {children}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="text-[10px] uppercase tracking-[0.14em] text-[#8A9AB5] font-semibold">{children}</div>;
}

export function Btn({ children, onClick, kind = 'primary', disabled, className = '' }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; className?: string }) {
  const k = kind === 'primary' ? 'bg-[#FF7A1A] text-[#0A1220] font-bold shadow-[0_0_18px_#FF7A1A44] active:bg-[#e86a10]' : kind === 'danger' ? 'border border-red-500/50 text-red-400' : 'border border-[#1C2A42] bg-[#111E33] text-zinc-200 active:bg-[#16253f]';
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`h-11 px-4 rounded-lg text-sm font-semibold disabled:opacity-40 ${k} ${className}`}>
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex p-1 rounded-lg bg-[#0A1424] border border-[#1C2A42]">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)}
          className={`flex-1 h-9 rounded-md text-xs font-semibold ${value === o.id ? 'bg-gradient-to-b from-[#FF8A2A] to-[#F06A0A] text-white shadow-[0_0_14px_#FF7A1A55]' : 'text-[#8A9AB5] hover:text-white'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function StatusChip({ v, a }: { v: Video; a?: Analysis }) {
  const s = a?.status === 'failed' || v.analysis_status === 'failed' ? ['Analysis failed', ORANGE]
    : a ? [a.status === 'approved' ? 'Coach checked' : 'Analysed', BLUE]
    : v.analysis_status === 'processing' ? ['Analysing…', CYAN]
    : v.analysis_status === 'queued' ? ['Waiting for analysis', '#71717a'] : null;
  if (!s) return null;
  return <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded" style={{ color: s[1], background: `${s[1]}1f` }}>{s[0]}</span>;
}

export function LibraryChip({ v }: { v: Video }) {
  return (
    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${v.library === 'public' ? 'text-cyan-300 bg-cyan-500/10' : 'text-zinc-400 bg-zinc-800'}`}>
      {v.library === 'public' ? 'Development Cloud' : 'Private'}
    </span>
  );
}

/** A clip from storage (signed link, made on demand), or a local URL. */
export function Clip({ path, src, className = '', controls = true, videoRef, onLoaded, track }: { path?: string; src?: string; className?: string; controls?: boolean; videoRef?: React.RefObject<HTMLVideoElement | null>; onLoaded?: (d: number) => void; track?: PoseTrack | null }) {
  const [url, setUrl] = useState<string | null>(src ?? null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (src) { setUrl(src); return; }
    if (!path) return;
    let live = true;
    void videoUrl(path).then((u) => { if (live) { setUrl(u); setErr(!u); } });
    return () => { live = false; };
  }, [path, src]);
  if (err) return <div className={`grid place-items-center bg-[#111E33] text-xs text-[#8A9AB5] ${className}`}>Video unavailable</div>;
  if (!url) return <div className={`bg-[#111E33] animate-pulse ${className}`} />;
  return <PoseVideo url={url} className={className} controls={controls} videoRef={videoRef} onLoaded={onLoaded} track={track ?? null} />;
}

/** Video with the skeleton drawn on top, in step with playback. */
function PoseVideo({ url, className, controls, videoRef, onLoaded, track }: { url: string; className: string; controls: boolean; videoRef?: React.RefObject<HTMLVideoElement | null>; onLoaded?: (d: number) => void; track: PoseTrack | null }) {
  const own = useRef<HTMLVideoElement>(null);
  const vref = videoRef ?? own;
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = vref.current, c = canvas.current;
    if (!v || !c) return;
    let raf = 0;
    const draw = () => {
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const r = v.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      if (!track || !v.videoWidth) return;
      // Fit the video frame inside the element (object-contain).
      const s = Math.min(c.width / v.videoWidth, c.height / v.videoHeight);
      const w = v.videoWidth * s, h = v.videoHeight * s;
      ctx.translate((c.width - w) / 2, (c.height - h) / 2);
      const k = poseAt(track, v.currentTime);
      if (k) drawPose(ctx, k, w, h, track, v.currentTime);
    };
    const loop = () => { draw(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [track, vref]);
  return (
    <div className={`relative ${className}`}>
      <video ref={vref} src={url} crossOrigin="anonymous" playsInline muted controls={controls} preload="metadata"
        onLoadedMetadata={(e) => onLoaded?.(e.currentTarget.duration)}
        className="absolute inset-0 w-full h-full bg-black object-contain" />
      <canvas ref={canvas} className="absolute inset-0 w-full h-full pointer-events-none" />
    </div>
  );
}

export function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

// A plain date ("2026-11-28") is a calendar day, not midnight UTC: show it as that day.
export const fmtDate = (d: string | null | undefined) => {
  if (!d) return '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00`) : new Date(d);
  return day.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The step bar from the Coaches App: arrow-shaped steps, ticks on finished ones, orange glow on the current one. */
export function Steps({ steps, current, done, onPick }: { steps: { id: string; label: string; icon?: ReactNode }[]; current: string; done: string[]; onPick?: (id: string) => void }) {
  return (
    <div className="flex overflow-x-auto no-scrollbars -mx-1 px-1">
      {steps.map((s, i) => {
        const on = s.id === current, ok = done.includes(s.id);
        return (
          <button key={s.id} type="button" onClick={() => onPick?.(s.id)}
            className={`relative shrink-0 h-11 pl-6 pr-7 -ml-2 first:ml-0 first:pl-4 flex items-center gap-2 text-[13px] font-semibold [clip-path:polygon(0_0,calc(100%-14px)_0,100%_50%,calc(100%-14px)_100%,0_100%,14px_50%)] first:[clip-path:polygon(0_0,calc(100%-14px)_0,100%_50%,calc(100%-14px)_100%,0_100%)]
              ${on ? 'bg-gradient-to-b from-[#FF8A2A] to-[#E8650A] text-white' : 'bg-[#111E33] text-[#B8C4D8] hover:bg-[#16253f]'}`}>
            {ok && !on ? <span className="w-5 h-5 rounded-full bg-[#22C55E] grid place-items-center text-[11px] text-black font-black">✓</span>
              : <span className={`w-5 h-5 rounded-full grid place-items-center text-[11px] font-black ${on ? 'bg-white text-[#E8650A]' : 'bg-[#1C2A42] text-[#8A9AB5]'}`}>{s.icon ?? i + 1}</span>}
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

/** Small KPI tile (header row). */
export function Kpi({ label, value, tone }: { label: string; value: ReactNode; tone?: 'orange' | 'cyan' | 'green' | 'red' }) {
  const c = tone === 'orange' ? 'text-[#FF7A1A]' : tone === 'cyan' ? 'text-[#22D3EE]' : tone === 'green' ? 'text-[#22C55E]' : tone === 'red' ? 'text-[#EF4444]' : 'text-white';
  return (
    <div className="rounded-lg border border-[#1C2A42] bg-[#0D1728] px-3 py-1.5 min-w-[96px] text-center">
      <div className="text-[10px] text-[#8A9AB5] font-semibold">{label}</div>
      <div className={`text-lg font-black leading-tight ${c}`}>{value}</div>
    </div>
  );
}

/** Coloured tag: LIMITER / STRENGTH / status words. */
export function Tag({ children, tone = 'cyan' }: { children: ReactNode; tone?: 'orange' | 'cyan' | 'green' | 'red' | 'muted' }) {
  const m = { orange: 'bg-[#FF7A1A] text-black', cyan: 'bg-[#22D3EE]/15 text-[#67E8F9] border border-[#22D3EE]/40', green: 'bg-[#22C55E] text-black', red: 'bg-[#EF4444] text-white', muted: 'bg-[#1C2A42] text-[#B8C4D8]' }[tone];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${m}`}>{children}</span>;
}
