// Before / after photos: front, side and back, first set next to the latest, with the weight on each day.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { sb } from '../proven/cloud';
import type { AthleteRow, Me } from './api';

const BUCKET = 'proven-progress-photos';
type Pose = 'front' | 'side' | 'back';
const POSES: Pose[] = ['front', 'side', 'back'];
interface Photo { id: string; storage_path: string; pose: Pose; taken_on: string; weight_lb: number | null; url?: string }

async function shrink(file: File, max = 1600): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read the photo'))), 'image/jpeg', 0.85));
}
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

export function ProgressPhotos({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [pose, setPose] = useState<Pose>('front');
  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!sb) { setPhotos([]); return; }
    const { data, error } = await sb.from('proven_progress_photos').select('id, storage_path, pose, taken_on, weight_lb').eq('athlete_id', athlete.id).order('taken_on').order('created_at');
    if (error) { setPhotos(null); return; }
    const rows = (data ?? []) as Photo[];
    const signed = await Promise.all(rows.map(async (p) => {
      const { data: s } = await sb!.storage.from(BUCKET).createSignedUrl(p.storage_path, 3600);
      return { ...p, url: s?.signedUrl };
    }));
    setPhotos(signed);
  }, [athlete.id]);
  useEffect(() => { void load(); }, [load]);
  if (photos === null) return null;

  const upload = async (f: File) => {
    if (!sb) return;
    setBusy(true); setErr(null);
    try {
      const blob = await shrink(f);
      const path = `${me.userId}/${athlete.id}/${pose}-${Date.now()}.jpg`;
      const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      const w = Number(weight);
      const ins = await sb.from('proven_progress_photos').insert({ athlete_id: athlete.id, storage_path: path, pose, weight_lb: w > 0 ? w : null });
      if (ins.error) throw ins.error;
      setWeight(''); await load();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const of = photos.filter((p) => p.pose === pose);
  const before = of[0], now = of.length > 1 ? of[of.length - 1] : null;
  const firstW = photos.find((p) => p.weight_lb != null)?.weight_lb ?? null;
  const lastW = [...photos].reverse().find((p) => p.weight_lb != null)?.weight_lb ?? null;
  const Shot = ({ p, label }: { p?: Photo | null; label: string }) => (
    <figure className="flex-1 min-w-0">
      <div className="aspect-[3/4] rounded-md overflow-hidden bg-[#0A1322] border border-[#26354B] grid place-items-center">
        {p?.url ? <img src={p.url} alt={`${label}, ${pose}`} crossOrigin="anonymous" className="w-full h-full object-cover" /> : <span className="text-[12px] text-[#6F84AD]">{label}</span>}
      </div>
      <figcaption className="mt-1 text-[11.5px] text-[#9CB0CD]">{label}{p ? ` · ${fmt(p.taken_on)}${p.weight_lb ? ` · ${p.weight_lb} lb` : ''}` : ''}</figcaption>
    </figure>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="flex-1 text-[11px] font-bold tracking-[.08em] uppercase text-[#9CB0CD]">Before and after</div>
        {firstW != null && lastW != null && firstW !== lastW && <span className="text-[12px] font-semibold text-white tabular-nums">{lastW - firstW > 0 ? '+' : ''}{+(lastW - firstW).toFixed(1)} lb</span>}
      </div>
      <div className="flex gap-1">
        {POSES.map((p) => (
          <button key={p} type="button" onClick={() => setPose(p)} aria-pressed={pose === p}
            className={`h-8 px-3 rounded-md border text-[12px] font-semibold capitalize ${pose === p ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA]'}`}>{p}</button>
        ))}
      </div>
      <div className="flex gap-2"><Shot p={before} label="Before" /><Shot p={now} label="Now" /></div>
      <div className="flex items-center gap-2">
        <input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Weight lb" aria-label="Weight in pounds"
          className="h-10 w-28 rounded-md bg-[#0A1322] border border-[#26354B] px-2.5 text-[14px] text-white placeholder:text-[#6F84AD]" />
        <button type="button" disabled={busy} onClick={() => file.current?.click()} className="flex-1 h-10 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-50">
          <Camera className="w-4 h-4" />{busy ? 'Saving…' : `Add ${pose} photo`}
        </button>
        <input ref={file} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
      </div>
      <div className="text-[11.5px] text-[#9CB0CD]">Same spot, same light, same clothes each time. Private to you and your coach.</div>
      {err && <div className="text-[12px] text-[#E3B85F]">{err}</div>}
    </div>
  );
}
