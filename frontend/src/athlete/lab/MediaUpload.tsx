// Coaches App · Exercise Lab: add an exercise with its demo (GIF, picture or video), or replace
// the demo on an exercise that's already in the library. Files go to the coach's media storage
// and show in the app straight away. The AI plans an exercise only once its guide is approved.
import { useEffect, useMemo, useState } from 'react';
import { Upload, X } from 'lucide-react';
import { sb } from '../../proven/cloud';
import type { Me } from '../api';
import { CATEGORY, refreshGuides } from './labData';
import { kindOf, MEDIA_BUCKET, slug } from './media';
import { DemoImg } from './DemoImg';

type Row = { id: string; name: string; category: string | null; media_url: string | null; videos: Record<string, unknown>[] | null };
type Mode = 'new' | 'replace';
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const INPUT = 'h-11 w-full rounded-xl border border-[#2D7BFF]/50 bg-[#071027] px-3 text-[14px] text-white placeholder:text-[#6f84ad]';
const TYPES = ['strength', 'plyometric', 'acceleration_drill', 'sprint_drill', 'agility_drill', 'mechanics_frontside', 'mechanics_backside', 'conditioning', 'mobility_recovery'];

export function MediaUpload({ me, onClose }: { me: Me; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('new');
  const [name, setName] = useState('');
  const [type, setType] = useState('strength');
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () => { void sb?.from('exercise_library').select('id, name, category, media_url, videos').order('name').limit(2000).then(({ data }) => setRows((data ?? []) as Row[])); };
  useEffect(load, []);
  useEffect(() => { if (!file) { setPreview(null); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);

  const kind = file ? kindOf(file) : null;
  const target = useMemo(() => rows.find((r) => r.name.toLowerCase() === pick.trim().toLowerCase()) ?? null, [rows, pick]);
  const clash = mode === 'new' && rows.some((r) => r.name.toLowerCase() === name.trim().toLowerCase());
  const ready = !!file && !!kind && !busy && (mode === 'new' ? name.trim().length > 1 && !clash : !!target);

  const choose = (f: File | null) => {
    setMsg(null); setFile(f);
    if (f && mode === 'new' && !name) setName(f.name.replace(/\.[^.]+$/, '').replace(/^PROVEN[\s_-]+/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
  };

  const save = async () => {
    if (!sb || !file || !kind) return;
    setBusy(true); setMsg(null);
    try {
      const label = mode === 'new' ? name.trim() : target!.name;
      const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? (kind === 'video' ? 'mp4' : 'gif')).toLowerCase();
      const path = `proven/demos/${slug(label)}-${Date.now()}.${ext}`;
      const up = await sb.storage.from(MEDIA_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (up.error) throw new Error(up.error.message);
      const video = { bucket: MEDIA_BUCKET, path, source: 'coach_upload', uploaded_by: me.profileId, uploaded_at: new Date().toISOString() };
      if (mode === 'new') {
        const row = kind === 'image'
          ? { name: label, category: type, media_url: `storage:${MEDIA_BUCKET}/${path}`, media_type: 'image', created_by: me.profileId }
          : { name: label, category: type, media_type: 'video', videos: [video], created_by: me.profileId };
        const { error } = await sb.from('exercise_library').insert(row);
        if (error) throw new Error(error.message);
      } else {
        const t = target!;
        const old = (t.videos ?? []) as Record<string, unknown>[];
        const patch = kind === 'image'
          // a new picture becomes the demo; earlier videos stay saved but step aside
          ? { media_url: `storage:${MEDIA_BUCKET}/${path}`, media_type: 'image', videos: old.map((v) => ({ ...v, hidden: true })) }
          : { videos: [video, ...old] };
        const { data, error } = await sb.from('exercise_library').update(patch).eq('id', t.id).select('id');
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error('This exercise can only be changed by an admin or the coach who added it.');
      }
      refreshGuides(); load();
      setMsg({ ok: true, text: mode === 'new' ? `${label} is in the library with its demo.` : `${label} has its new demo.` });
      setFile(null); setName(''); setPick('');
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label="Add exercise or demo">
      <div className="w-full max-w-[560px] max-h-[92vh] overflow-auto rounded-[20px] border border-[#2D7BFF]/50 bg-[#050d1f] p-4 text-[#dbe7ff] shadow-[0_20px_60px_rgba(0,0,0,.6)]">
        <div className="flex items-center gap-2 mb-3">
          <div className="flex-1 font-metric text-[18px] font-extrabold text-white">Add exercise or demo</div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 grid place-items-center rounded-full border border-[#2D7BFF]/40"><X className="w-4 h-4" /></button>
        </div>

        <label className="block rounded-[16px] border border-dashed border-[#2D7BFF]/60 bg-[#0a1534] p-3 cursor-pointer">
          <input type="file" accept="image/*,video/*,.gif" className="sr-only" onChange={(e) => choose(e.target.files?.[0] ?? null)} />
          {preview && kind === 'image' && <img src={preview} alt="" className="mx-auto max-h-[220px] object-contain rounded-lg bg-[#02060f]" />}
          {preview && kind === 'video' && <video src={preview} className="mx-auto max-h-[220px] rounded-lg bg-black" autoPlay muted loop playsInline />}
          {!preview && (
            <span className="flex flex-col items-center gap-2 py-6 text-[14px] text-[#b9c8ea]"><Upload className="w-7 h-7 text-[#00E5FF]" />Choose a GIF, picture or video</span>
          )}
          {file && <span className="mt-2 block text-center text-[12px] text-[#8ea3cf]">{file.name} · {(file.size / 1048576).toFixed(1)} MB {kind ? '' : '· not a picture or video'}</span>}
        </label>

        <div className="mt-3 grid grid-cols-2 gap-1 rounded-full border border-[#2D7BFF]/35 bg-[#0a1534] p-1" role="tablist">
          {([['new', 'New exercise'], ['replace', 'Replace a demo']] as const).map(([k, n]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setMsg(null); }}
              className={`h-10 rounded-full text-[14px] font-semibold ${mode === k ? 'bg-[#13214a] text-white shadow-[inset_0_0_0_1px_#2D7BFF]' : 'text-[#8ea3cf]'}`}>{n}</button>
          ))}
        </div>

        {mode === 'new' ? (
          <div className="mt-3 flex flex-col gap-2">
            <div className={LBL}>Name</div>
            <input className={INPUT} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Band Bench Press" />
            {clash && <div className="text-[12.5px] text-[#FFC233]">That name is already in the library. Use Replace a demo to change its demo.</div>}
            <div className={LBL}>Type</div>
            <select className={INPUT} value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => <option key={t} value={t}>{CATEGORY[t] ?? t}</option>)}
            </select>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            <div className={LBL}>Exercise</div>
            <input className={INPUT} list="lib-names" value={pick} onChange={(e) => setPick(e.target.value)} placeholder="Start typing the name" />
            <datalist id="lib-names">{rows.map((r) => <option key={r.id} value={r.name} />)}</datalist>
            {target && (
              <div className="flex items-center gap-3 rounded-xl border border-[#2D7BFF]/30 bg-[#0a1534] p-2">
                {target.media_url ? <DemoImg src={target.media_url} alt="" className="w-14 h-14 rounded-lg object-cover bg-[#02060f]" /> : <span className="w-14 h-14 rounded-lg bg-[#02060f] grid place-items-center text-[11px] text-[#6f84ad]">none</span>}
                <span className="text-[13px] text-[#c9d6e8]">Now: {target.media_url || (target.videos ?? []).length ? 'has a demo' : 'no demo yet'} · {CATEGORY[target.category ?? ''] ?? target.category}</span>
              </div>
            )}
          </div>
        )}

        {msg && <div className={`mt-3 rounded-xl px-3 py-2 text-[13px] ${msg.ok ? 'border border-[#3DDC97]/50 bg-[#3DDC97]/10 text-[#c9f7e2]' : 'border border-[#ff4d6d]/50 bg-[#ff4d6d]/10 text-[#ffc2cc]'}`}>{msg.text}</div>}

        <div className="mt-3 text-[12px] text-[#8ea3cf]">A new exercise shows in the day builder right away and gets its card once its guide is approved.</div>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-[#2D7BFF]/60 text-[14px] font-semibold text-white">Done</button>
          <button type="button" disabled={!ready} onClick={() => void save()}
            className="h-11 flex-[1.5] rounded-xl bg-[linear-gradient(90deg,#FF7A1F,#FF4D00)] text-[14px] font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : mode === 'new' ? 'Add exercise' : 'Replace demo'}</button>
        </div>
      </div>
    </div>
  );
}
