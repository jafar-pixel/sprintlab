// Record (or pick) a workout clip on the phone and save it to a library.

import { useEffect, useRef, useState } from 'react';
import { BASE_DRILLS, savePhoneAnalysis, uploadVideo, usePrescribed } from './api';
import { measure, trackClip } from './pose';
import type { PoseTrack } from './pose';
import { metricInfo } from './metrics';
import type { AthleteRow, Library, Me, Video } from './api';
import { Btn, Card, Clip, Label, Segmented } from './ui';

const MIME = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
const pickMime = () => (typeof MediaRecorder !== 'undefined' ? MIME.find((m) => MediaRecorder.isTypeSupported(m)) ?? '' : '');

export function Record({ me, onSaved, preset, athletes = [], athleteId: forAthlete = null }: { me: Me; onSaved: (v: Video) => void; preset?: { key: string; name: string } | null; athletes?: AthleteRow[]; athleteId?: string | null }) {
  const isAthlete = me.role === 'athlete';
  const [athleteId, setAthleteId] = useState<string | null>(forAthlete);
  const prescribed = usePrescribed(me.athlete?.id);
  const live = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [camOn, setCamOn] = useState(false);
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string; recorded: boolean } | null>(null);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [drill, setDrill] = useState(preset?.key ?? (isAthlete ? prescribed[0]?.key ?? BASE_DRILLS[0].key : ''));
  const [title, setTitle] = useState('');
  const [view, setView] = useState<'side' | 'front' | 'behind' | ''>(isAthlete ? 'side' : '');
  const [library, setLibrary] = useState<Library>(isAthlete ? 'public' : 'private');
  const [shareWith, setShareWith] = useState<string | null>(me.coaches[0]?.id ?? null);
  const [share, setShare] = useState(isAthlete && me.coaches.length > 0);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [tracking, setTracking] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const nums = track ? measure(track, me.heightM) : null;

  // Pose runs on the phone as soon as there is a clip.
  useEffect(() => {
    if (!clip) { setTrack(null); return; }
    let live = true;
    setTracking(0); setTrack(null);
    trackClip(clip.blob, (p) => live && setTracking(p))
      .then((t) => { if (live) setTrack(t); })
      .catch((e) => { if (live) setNote(`Pose tracking unavailable on this device: ${(e as Error).message}`); })
      .finally(() => { if (live) setTracking(null); });
    return () => { live = false; };
  }, [clip]);

  const stopCam = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setCamOn(false); };
  useEffect(() => stopCam, []);
  useEffect(() => {
    if (!recording) return;
    const t0 = Date.now();
    const id = setInterval(() => setSecs((Date.now() - t0) / 1000), 100);
    return () => clearInterval(id);
  }, [recording]);

  async function startCam(f = facing) {
    setErr(null);
    stopCam();
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: f, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 60 } },
      });
      stream.current = s;
      if (live.current) { live.current.srcObject = s; await live.current.play().catch(() => {}); }
      setCamOn(true);
    } catch (e) {
      setErr(`Camera not available: ${(e as Error).message}. You can pick a video from your phone instead.`);
    }
  }

  function startRec() {
    if (!stream.current) return;
    const mime = pickMime();
    chunks.current = [];
    const r = new MediaRecorder(stream.current, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 8_000_000 });
    r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks.current, { type: r.mimeType || mime || 'video/webm' });
      setClip({ blob, url: URL.createObjectURL(blob), recorded: true });
      stopCam();
    };
    r.start(500);
    rec.current = r;
    setSecs(0);
    setRecording(true);
  }
  function stopRec() { rec.current?.stop(); setRecording(false); }

  function pickFile(f: File | undefined) {
    if (!f) return;
    stopCam();
    setClip({ blob: f, url: URL.createObjectURL(f), recorded: false });
  }

  async function save() {
    if (!clip) return;
    setErr(null);
    try {
      const args = { blob: clip.blob, drill, title, library, shareWith: share ? shareWith : null, view, recorded: clip.recorded, athleteId };
      let v: Video;
      try { v = await uploadVideo(me, args, setBusy); }
      catch (e) {
        // a minor needs a parent's video consent before a clip can go to the Development Cloud
        if (library !== 'public' || !/consent/i.test((e as Error).message)) throw e;
        v = await uploadVideo(me, { ...args, library: 'private' }, setBusy);
        setNote('Saved as private: a parent needs to OK video sharing before clips go to the Development Cloud.');
      }
      if (track && nums) {
        setBusy('Saving pose data…');
        try { await savePhoneAnalysis(me, v, track, nums); } catch (e) { setNote((e as Error).message); }
      }
      URL.revokeObjectURL(clip.url);
      setClip(null);
      setTitle('');
      onSaved(v);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const groups = [
    ...(preset ? [{ name: "Today's training", items: [preset] }] : []),
    ...(prescribed.length ? [{ name: 'My drills (from my assessment)', items: prescribed.map((d) => ({ key: d.key, name: d.name })) }] : []),
    ...['PROVEN tests', 'Speed drills'].map((g) => ({ name: g, items: BASE_DRILLS.filter((d) => d.group === g) })),
    { name: 'Practice', items: [{ key: 'practice', name: 'Team practice' }] },
  ];

  return (
    <div className="flex flex-col gap-3">
      {!clip && (
        <Card className="p-0 overflow-hidden">
          <div className="relative aspect-[9/16] max-h-[62vh] w-full bg-black">
            <video ref={live} playsInline muted className="absolute inset-0 w-full h-full object-cover" />
            {!camOn && (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="flex flex-col gap-3 items-center">
                  <ul className="text-left text-[13px] text-[#dbe7ff] flex flex-col gap-1.5 max-w-[280px]">
                    {['Phone side-on to the run', 'Phone still: on a tripod or flat on the ground', 'The whole run fits in the picture', 'Whole body in frame, head to feet'].map((t) => (
                      <li key={t} className="flex gap-2 items-start"><span className="mt-0.5 w-4 h-4 rounded-full border-2 border-[#00E5FF] shrink-0" />{t}</li>
                    ))}
                  </ul>
                  <Btn onClick={() => void startCam()}>Open camera</Btn>
                  <label className="h-11 px-4 rounded-lg text-sm font-semibold border border-[#2A3A56] text-zinc-200 grid place-items-center">
                    Pick a video from my phone
                    <input type="file" accept="video/*" className="hidden" onChange={(e) => pickFile(e.target.files?.[0])} />
                  </label>
                </div>
              </div>
            )}
            {camOn && (
              <>
                {/* framing guide */}
                <div className="pointer-events-none absolute inset-x-[18%] inset-y-[8%] border-2 border-dashed border-white/25 rounded-xl" />
                {recording && <div className="absolute top-3 left-3 px-2 py-1 rounded bg-red-600 text-white text-xs font-bold tabular-nums">● {secs.toFixed(1)} s</div>}
                <div className="absolute bottom-4 inset-x-0 flex items-center justify-center gap-6">
                  {!recording && (
                    <button type="button" onClick={() => { const f = facing === 'environment' ? 'user' : 'environment'; setFacing(f); void startCam(f); }}
                      className="h-10 px-3 rounded-full bg-black/60 text-white text-xs">Flip</button>
                  )}
                  <button type="button" aria-label={recording ? 'Stop' : 'Record'} onClick={recording ? stopRec : startRec}
                    className="w-18 h-18 w-[72px] h-[72px] rounded-full border-4 border-white grid place-items-center">
                    <span className={recording ? 'w-7 h-7 rounded bg-red-600' : 'w-14 h-14 rounded-full bg-red-600'} />
                  </button>
                  {!recording && <button type="button" onClick={stopCam} className="h-10 px-3 rounded-full bg-black/60 text-white text-xs">Close</button>}
                </div>
              </>
            )}
          </div>
        </Card>
      )}

      {clip && (
        <>
          <Card className="p-0 overflow-hidden">
            <Clip src={clip.url} track={track} className="w-full aspect-[9/16] max-h-[56vh]" />
            {tracking != null && (
              <div className="px-3 py-2 flex items-center gap-2 text-xs text-[#FF9A4A]">
                <span className="flex-1 h-1 rounded-full bg-[#111E33] overflow-hidden"><span className="block h-full bg-proven" style={{ width: `${Math.round(tracking * 100)}%` }} /></span>
                Tracking pose… {Math.round(tracking * 100)}%
              </div>
            )}
          </Card>
          {nums && (
            <Card>
              <Label>Pose · on this phone</Label>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {Object.entries(nums).filter(([k]) => metricInfo(k)?.better !== undefined && !['duration_s'].includes(k)).slice(0, 9).map(([k, v]) => {
                  const info = metricInfo(k)!;
                  return (
                    <div key={k} className="rounded-md bg-[#111E33] px-2 py-1.5">
                      <div className="text-[10px] text-[#8A9AB5] truncate">{info.label}</div>
                      <div className="text-sm font-semibold tabular-nums">{v}<span className="text-[10px] text-[#8A9AB5] ml-0.5">{info.unit}</span></div>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
          {note && <div className="text-[11px] text-zinc-400">{note}</div>}
          <Card className="flex flex-col gap-3">
            {!isAthlete && (
              <label className="flex flex-col gap-1">
                <Label>Athlete</Label>
                <select value={athleteId ?? ''} onChange={(e) => setAthleteId(e.target.value || null)} className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm">
                  <option value="">No athlete (link later)</option>
                  {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
                </select>
              </label>
            )}
            {isAthlete && <label className="flex flex-col gap-1">
              <Label>Drill</Label>
              <select value={drill} onChange={(e) => setDrill(e.target.value)} className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm">
                {groups.map((g) => (
                  <optgroup key={g.name} label={g.name}>
                    {g.items.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>}
            <label className="flex flex-col gap-1">
              <Label>Note (optional)</Label>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Set 2, felt fast" className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
            </label>
            {isAthlete && <div className="flex flex-col gap-1">
              <Label>Camera</Label>
              <Segmented value={view} onChange={setView} options={[{ id: 'side', label: 'Side' }, { id: 'front', label: 'Front' }, { id: 'behind', label: 'Behind' }]} />
            </div>}
            {isAthlete && <div className="flex flex-col gap-1">
              <Label>Save to</Label>
              <Segmented value={library} onChange={setLibrary} options={[{ id: 'public', label: 'Development Cloud' }, { id: 'private', label: 'Private' }]} />
              <div className="text-[11px] text-[#8A9AB5]">
                {library === 'private'
                  ? isAthlete ? 'You, your parents and your coaches can see it.' : 'Only you can see it.'
                  : 'Coaches and athletes in PROVEN can watch it.'}
              </div>
            </div>}
            {isAthlete && (
              <div className="flex flex-col gap-1">
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={share} disabled={!me.coaches.length} onChange={(e) => setShare(e.target.checked)} className="w-5 h-5 accent-[#2D7BFF]" />
                  Send to my coach for feedback
                </label>
                {!me.coaches.length && <div className="text-[11px] text-[#8A9AB5]">No coach linked to your account yet.</div>}
                {share && me.coaches.length > 1 && (
                  <select value={shareWith ?? ''} onChange={(e) => setShareWith(e.target.value)} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm">
                    {me.coaches.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                )}
              </div>
            )}
            {err && <div className="text-xs text-orange-400">{err}</div>}
            <div className="flex gap-2">
              <Btn kind="ghost" onClick={() => { URL.revokeObjectURL(clip.url); setClip(null); }} disabled={!!busy}>Retake</Btn>
              <Btn onClick={() => void save()} disabled={!!busy || tracking != null} className="flex-1">{busy ?? (tracking != null ? 'Tracking…' : 'Save')}</Btn>
            </div>
          </Card>
        </>
      )}
      {!clip && err && <div className="text-xs text-orange-400">{err}</div>}
    </div>
  );
}
