// Station capture: one laptop / tablet / phone per test station. The camera stays on the
// station; the coach picks the athlete and taps to capture still frames (start stance, first
// step, top speed…). Frames are saved to the athlete with the station's test, for review.
import { useEffect, useRef, useState } from 'react';
import { sb } from '../proven/cloud';
import { BATTERY } from '../proven/battery';
import type { AthleteRow, Me } from './api';
import { Panel, Tag } from './ui';

const MOMENTS = ['Set position', 'First step', 'Drive phase', 'Top speed', 'Plant / cut', 'Landing', 'Takeoff', 'Other'];

export function StationCapture({ me, athletes }: { me: Me; athletes: AthleteRow[] }) {
  const [test, setTest] = useState(() => { try { return localStorage.getItem('proven.station') ?? 'start10'; } catch { return 'start10'; } });
  const [athleteId, setAthleteId] = useState('');
  const [moment, setMoment] = useState(MOMENTS[0]);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [shots, setShots] = useState<{ url: string; label: string; ok: boolean }[]>([]);
  const [busy, setBusy] = useState(false);
  const v = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const t = BATTERY.find((b) => b.id === test);

  useEffect(() => { try { localStorage.setItem('proven.station', test); } catch { /* private mode */ } }, [test]);
  useEffect(() => () => stream.current?.getTracks().forEach((x) => x.stop()), []);
  const start = async () => {
    setErr(null);
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (v.current) { v.current.srcObject = stream.current; await v.current.play(); }
      setOn(true);
    } catch (e) { setErr(`Camera: ${(e as Error).message}. Allow camera access for this site.`); }
  };
  const capture = async () => {
    const vid = v.current;
    if (!vid || !athleteId || !sb) { setErr(athleteId ? 'Camera not ready.' : 'Pick the athlete first.'); return; }
    setBusy(true); setErr(null);
    try {
      const c = document.createElement('canvas');
      c.width = vid.videoWidth; c.height = vid.videoHeight;
      c.getContext('2d')!.drawImage(vid, 0, 0);
      const blob: Blob = await new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('Could not grab the frame.'))), 'image/jpeg', 0.9));
      const local = URL.createObjectURL(blob);
      const path = `${me.userId}/frames/${Date.now()}-${test}.jpg`;
      const up = await sb.storage.from('videos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw new Error(up.error.message);
      const { error } = await sb.from('proven_frame_shots').insert({ athlete_id: athleteId, image_path: path, kind: 'key', source: 'coach', drill: t?.name ?? test, tags: [test, moment], note: `${t?.short ?? test} · ${moment}`, athlete_visible: true });
      if (error) throw new Error(error.message);
      setShots((s) => [{ url: local, label: `${athletes.find((a) => a.id === athleteId)?.first_name ?? ''} · ${moment}`, ok: true }, ...s].slice(0, 12));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-3">
      <Panel title={`Station · ${t?.name ?? test}`} right={on ? <Tag tone="green">Live</Tag> : <Tag tone="muted">Camera off</Tag>} glow={on}>
        <div className="relative aspect-video rounded-lg overflow-hidden bg-black border border-[#1C2A42]">
          <video ref={v} playsInline muted className="absolute inset-0 w-full h-full object-contain" />
          {!on && <button type="button" onClick={() => void start()} className="absolute inset-0 grid place-items-center text-[15px] font-bold text-white">📷 Start this station’s camera</button>}
          {on && <div className="absolute left-2 top-2 px-2 py-0.5 rounded bg-black/70 text-[11px] font-bold text-white">{t?.short} · {moment}</div>}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 mt-3">
          <select value={athleteId} onChange={(e) => setAthleteId(e.target.value)} className="h-12 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-[14px]">
            <option value="">Athlete at the station…</option>
            {athletes.filter((a) => a.status !== 'archived').map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
          <button type="button" disabled={!on || busy || !athleteId} onClick={() => void capture()} className="h-12 px-6 rounded-lg bg-[#FF7A1A] text-black text-[16px] font-black disabled:opacity-40 shadow-[0_0_18px_#FF7A1A55]">{busy ? 'Saving…' : '◉ Capture frame'}</button>
        </div>
        <div className="flex flex-wrap gap-1 mt-2">
          {MOMENTS.map((m) => <button key={m} type="button" onClick={() => setMoment(m)} className={`h-8 px-3 rounded-full text-[12px] border ${m === moment ? 'border-[#FF7A1A] bg-[#FF7A1A]/15 text-white' : 'border-[#1C2A42] text-[#B8C4D8]'}`}>{m}</button>)}
        </div>
        {err && <div className="text-xs text-orange-400 mt-2">{err}</div>}
      </Panel>
      <div className="flex flex-col gap-3">
        <Panel title="Station setup">
          <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">This device is the station for
            <select value={test} onChange={(e) => setTest(e.target.value)} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-[13px] text-white">
              {BATTERY.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <div className="text-[11px] text-[#8A9AB5] mt-2">One camera per test: set this device on a tripod at the station and leave it. It remembers its station. Frames go to the athlete’s record with the test and moment.</div>
        </Panel>
        <Panel title={`Captured (${shots.length})`}>
          {!shots.length ? <div className="text-[12px] text-[#8A9AB5]">Frames you capture show here.</div> : (
            <div className="grid grid-cols-3 gap-1.5">
              {shots.map((s, i) => <figure key={i} className="rounded-md overflow-hidden border border-[#1C2A42]"><img src={s.url} alt="" className="w-full aspect-video object-cover" /><figcaption className="px-1 py-0.5 text-[9px] text-[#B8C4D8] truncate">{s.label}</figcaption></figure>)}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
