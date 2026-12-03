import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { videoUrl } from './api';
import type { Analysis, Video } from './api';

export const BLUE = '#2D7BFF';
export const ORANGE = '#FF7A00';
export const CYAN = '#00E5FF';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-zinc-800 bg-zinc-950/80 p-3 ${className}`}>{children}</div>;
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-500 font-semibold">{children}</div>;
}

export function Btn({ children, onClick, kind = 'primary', disabled, className = '' }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; className?: string }) {
  const k = kind === 'primary' ? 'bg-proven text-white active:bg-sky-600' : kind === 'danger' ? 'border border-orange-500/50 text-orange-400' : 'border border-zinc-700 text-zinc-200 active:bg-zinc-900';
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`h-11 px-4 rounded-lg text-sm font-semibold disabled:opacity-40 ${k} ${className}`}>
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex p-1 rounded-lg bg-zinc-900 border border-zinc-800">
      {options.map((o) => (
        <button key={o.id} type="button" onClick={() => onChange(o.id)}
          className={`flex-1 h-9 rounded-md text-xs font-semibold ${value === o.id ? 'bg-proven text-white' : 'text-zinc-400'}`}>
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
      {v.library === 'public' ? 'PROVEN Public' : 'Private'}
    </span>
  );
}

/** A clip from storage (signed link, made on demand). */
export function Clip({ path, className = '', controls = true, videoRef, onLoaded }: { path: string; className?: string; controls?: boolean; videoRef?: React.Ref<HTMLVideoElement>; onLoaded?: (d: number) => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    void videoUrl(path).then((u) => { if (live) { setUrl(u); setErr(!u); } });
    return () => { live = false; };
  }, [path]);
  if (err) return <div className={`grid place-items-center bg-zinc-900 text-xs text-zinc-500 ${className}`}>Video unavailable</div>;
  if (!url) return <div className={`bg-zinc-900 animate-pulse ${className}`} />;
  return (
    <video ref={videoRef} src={url} crossOrigin="anonymous" playsInline muted controls={controls} preload="metadata"
      onLoadedMetadata={(e) => onLoaded?.(e.currentTarget.duration)}
      className={`bg-black object-contain ${className}`} />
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
