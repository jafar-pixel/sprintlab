// Bulk upload: drop in a training session's worth of clips at once. Same drill, athlete, library and
// camera view for all of them; each clip is named from its file and dated from when it was filmed.
// Uploads run two at a time; a failed clip can be retried without redoing the rest.

import { useMemo, useRef, useState } from 'react';
import { BASE_DRILLS, uploadVideo } from './api';
import type { AthleteRow, Library, Me } from './api';
import { Btn, Card } from './ui';

type Item = { id: string; file: File; title: string; state: 'waiting' | 'uploading' | 'done' | 'failed'; err?: string };

const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(f.name);
const titleOf = (name: string) => name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(0.1, n / 1e6).toFixed(1)} MB`);

export function BulkUpload({ me, athletes, onDone, onClose }: { me: Me; athletes: AthleteRow[]; onDone: () => void; onClose: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [drill, setDrill] = useState('training_clip');
  const [athleteId, setAthleteId] = useState('');
  const [library, setLibrary] = useState<Library>('private');
  const [view, setView] = useState<'side' | 'front' | 'behind'>('side');
  const [running, setRunning] = useState(false);
  const [over, setOver] = useState(false);
  const [skipped, setSkipped] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const drills = useMemo(() => [{ key: 'training_clip', name: 'Training clip', group: 'General' }, ...BASE_DRILLS], []);

  const add = (files: FileList | File[] | null) => {
    if (!files) return;
    const all = [...files];
    setSkipped(all.filter((f) => !isVideo(f)).length);
    const fresh = all.filter(isVideo).map((f) => ({ id: `${f.name}-${f.size}-${f.lastModified}`, file: f, title: titleOf(f.name), state: 'waiting' as const }));
    setItems((xs) => [...xs, ...fresh.filter((f) => !xs.some((x) => x.id === f.id))]);
  };
  const set = (id: string, patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  const start = async (only?: string) => {
    setRunning(true);
    const queue = items.filter((x) => (only ? x.id === only : x.state === 'waiting' || x.state === 'failed'));
    let any = false;
    const worker = async () => {
      for (let it = queue.shift(); it; it = queue.shift()) {
        set(it.id, { state: 'uploading', err: undefined });
        try {
          await uploadVideo(me, {
            blob: it.file, drill, title: it.title, library, shareWith: null, view, recorded: false,
            athleteId: athleteId || null, recordedOn: new Date(it.file.lastModified || Date.now()).toISOString().slice(0, 10),
          });
          set(it.id, { state: 'done' }); any = true;
        } catch (e) { set(it.id, { state: 'failed', err: (e as Error).message }); }
      }
    };
    await Promise.all([worker(), worker()]);
    setRunning(false);
    if (any) onDone();
  };

  const done = items.filter((x) => x.state === 'done').length;
  const failed = items.filter((x) => x.state === 'failed').length;
  const todo = items.filter((x) => x.state === 'waiting' || x.state === 'failed').length;
  const total = items.reduce((a, x) => a + x.file.size, 0);

  return (
    <Card className="flex flex-col gap-3 border-proven/40">
      <div className="flex items-center gap-2">
        <b className="text-sm">⇪ Bulk upload to the library</b>
        <button type="button" className="ml-auto text-xs text-[#8A9AB5]" disabled={running} onClick={onClose}>{done && !todo ? 'Done' : 'Close'}</button>
      </div>

      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        className={`rounded-xl border-2 border-dashed px-4 py-6 text-center cursor-pointer transition-colors ${over ? 'border-proven bg-proven/10' : 'border-[#2A3A56] hover:border-[#3A4D70]'}`}>
        <div className="text-sm font-semibold">Drop clips here, or tap to choose</div>
        <div className="text-[11px] text-[#8A9AB5] mt-1">Pick as many as you like: a whole session at once. MP4 / MOV from any phone or camera.</div>
        <input ref={input} type="file" accept="video/*" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>

      {skipped > 0 && (
        <div className="text-[11px] text-orange-300">{skipped} photo{skipped === 1 ? '' : 's'} skipped: only videos can be uploaded here. On iPhone, Live Photos count as photos; film in Video or Slo-mo mode.</div>
      )}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <label className="flex flex-col gap-1">For all clips · drill
          <select value={drill} onChange={(e) => setDrill(e.target.value)} disabled={running} className="h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2">
            {drills.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">Athlete
          <select value={athleteId} onChange={(e) => setAthleteId(e.target.value)} disabled={running} className="h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2">
            <option value="">None yet (sort later / lock on in Studio)</option>
            {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">Library
          <select value={library} onChange={(e) => setLibrary(e.target.value as Library)} disabled={running} className="h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2">
            <option value="private">My private library</option>
            <option value="public">Development Cloud</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">Camera view
          <select value={view} onChange={(e) => setView(e.target.value as 'side' | 'front' | 'behind')} disabled={running} className="h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2">
            <option value="side">Side</option><option value="front">Front</option><option value="behind">Behind</option>
          </select>
        </label>
      </div>

      {items.length > 0 && (
        <div className="flex flex-col gap-1 max-h-80 overflow-y-auto">
          {items.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-[#1C2A42] px-2 py-1.5">
              <span className="w-5 text-center">{x.state === 'done' ? '✅' : x.state === 'failed' ? '⚠️' : x.state === 'uploading' ? '⏳' : '•'}</span>
              <input value={x.title} disabled={x.state !== 'waiting' && x.state !== 'failed'} onChange={(e) => set(x.id, { title: e.target.value })}
                className="min-w-[8rem] flex-1 bg-transparent text-xs outline-none border-b border-transparent focus:border-[#2A3A56]" />
              <span className="text-[10px] text-[#8A9AB5] w-14 text-right">{mb(x.file.size)}</span>
              {x.state === 'failed' && <button type="button" disabled={running} onClick={() => void start(x.id)} className="text-[11px] text-[#FF9A4A]">Retry</button>}
              {(x.state === 'waiting' || x.state === 'failed') && !running && <button type="button" title="Remove" onClick={() => setItems((xs) => xs.filter((y) => y.id !== x.id))} className="text-[12px] text-[#8A9AB5] px-1">✕</button>}
              {x.err && <span className="basis-full text-[10px] text-orange-300 pl-7">{x.err}</span>}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <Btn className="h-10 text-sm" disabled={running || !todo} onClick={() => void start()}>
          {running ? `Uploading… ${done} of ${items.length}` : failed && !items.some((x) => x.state === 'waiting') ? `Retry ${failed} failed` : `Upload ${todo || ''} clip${todo === 1 ? '' : 's'}`}
        </Btn>
        {items.length > 0 && <span className="text-[11px] text-[#8A9AB5]">{items.length} clip{items.length === 1 ? '' : 's'} · {mb(total)}{done ? ` · ${done} uploaded` : ''}{failed ? ` · ${failed} failed` : ''}</span>}
      </div>
      <div className="text-[10px] text-[#8A9AB5]">Keep this page open until it finishes. Each clip is named from its file and dated from when it was filmed; the PROVEN server then analyses each one and numbers everyone in it.</div>
    </Card>
  );
}
