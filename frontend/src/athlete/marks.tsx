import { useState } from 'react';
import { Bookmark, X } from 'lucide-react';
import type { VideoNote } from './studio';
import { MARK_LABELS, markData } from './markData';

/** The Mark button (in the play bar). */
export function MarkButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-label="Mark this frame" title="Mark this frame"
      className={`h-9 w-9 sm:w-auto sm:px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-[13px] font-semibold shrink-0 ${open ? 'bg-[#35281E] text-[#FFAB6B]' : 'bg-[#111E33] text-[#E3EAF6]'}`}>
      <Bookmark className="w-4 h-4" /><span className="hidden sm:inline">Mark</span>
    </button>
  );
}

/** The form for marking the current frame (under the play bar). */
export function MarkForm({ frame, onSave, onClose }: { frame: number; onSave: (title: string, body: string) => Promise<void>; onClose: () => void }) {
  const [label, setLabel] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await onSave(label ?? `Frame ${frame}`, body.trim()); onClose(); } finally { setBusy(false); }
  };
  return (
    <>
      {(
        <div className="mt-2 rounded-xl border border-[#805029] bg-[#14233A] p-3 flex flex-col gap-2">
          <div className="text-[13px] font-semibold text-white">Mark frame {frame}</div>
          <div className="flex flex-wrap gap-1.5">
            {MARK_LABELS.map((l) => (
              <button key={l} type="button" onClick={() => setLabel((x) => (x === l ? null : l))}
                className={`h-8 px-3 rounded-full border text-[12px] font-semibold ${label === l ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA]'}`}>{l}</button>
            ))}
          </div>
          <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Note (optional)"
            className="h-10 rounded-md bg-[#0D1728] border border-[#26354B] px-3 text-[14px] text-white placeholder:text-[#5F7396]" />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className="h-10 px-5 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold disabled:opacity-50">Save mark</button>
            <button type="button" onClick={onClose} className="h-10 px-4 rounded-md text-[13px] text-[#9CB0CD]">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}

/** The marked moments as chips: tap to go to the frame. */
export function MarkChips({ marks, current, onJump, onDelete }: { marks: VideoNote[]; current: number; onJump: (t: number) => void; onDelete?: (n: VideoNote) => void }) {
  if (!marks.length) return null;
  const sorted = [...marks].sort((a, b) => Number(a.t_start ?? 0) - Number(b.t_start ?? 0));
  return (
    <div className="flex gap-1.5 overflow-x-auto pt-2 pb-0.5" aria-label="Marked moments">
      {sorted.map((n) => {
        const d = markData(n), on = d.frame === current;
        return (
          <span key={n.id} className={`shrink-0 h-8 pl-3 pr-1 rounded-full border flex items-center gap-1.5 text-[12px] ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA]'}`}>
            <button type="button" onClick={() => onJump(Number(n.t_start ?? 0))} className="flex items-center gap-1.5 font-semibold" title={n.body ?? undefined}>
              <Bookmark className="w-3.5 h-3.5" />{n.title}<span className="font-normal text-[#9CB0CD]">· F{d.frame}</span>
            </button>
            {onDelete ? <button type="button" onClick={() => onDelete(n)} aria-label={`Remove mark ${n.title}`} className="w-6 h-6 grid place-items-center text-[#9CB0CD] hover:text-white"><X className="w-3.5 h-3.5" /></button> : <span className="w-1.5" />}
          </span>
        );
      })}
    </div>
  );
}
