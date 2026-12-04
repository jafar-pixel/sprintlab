// Video libraries: my private library, PROVEN Public, and (coaches) clips athletes shared.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { analysesFor, deleteVideo, drillName, listVideos, loadPose, savePhoneAnalysis, updateVideo, usePrescribed, videoUrl } from './api';
import { measure, trackClip } from './pose';
import type { PoseTrack } from './pose';
import type { Analysis, Me, Scope, Video } from './api';
import { Btn, Card, Clip, LibraryChip, Segmented, StatusChip, fmtDate } from './ui';

export function Library({ me, onCompare, onAnalyze, refreshKey }: { me: Me; onCompare: (v: Video) => void; onAnalyze?: (v: Video) => void; refreshKey: number }) {
  const isAthlete = me.role === 'athlete';
  const scopes: { id: Scope; label: string }[] = isAthlete
    ? [{ id: 'mine', label: 'My library' }, { id: 'public', label: 'PROVEN Public' }]
    : [{ id: 'mine', label: 'Private' }, { id: 'public', label: 'PROVEN Public' }, { id: 'shared', label: 'Shared with me' }];
  const [scope, setScope] = useState<Scope>('mine');
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [an, setAn] = useState<Record<string, Analysis>>({});
  const [drill, setDrill] = useState<string>('all');
  const [err, setErr] = useState<string | null>(null);
  const prescribed = usePrescribed(me.athlete?.id);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const v = await listVideos(me, scope);
      setVideos(v);
      setAn(await analysesFor(v.map((x) => x.id)));
    } catch (e) {
      setErr((e as Error).message);
      setVideos([]);
    }
  }, [me, scope]);
  useEffect(() => { setVideos(null); void load(); }, [load, refreshKey]);

  const drills = useMemo(() => [...new Set((videos ?? []).map((v) => v.drill ?? ''))].filter(Boolean), [videos]);
  const shown = (videos ?? []).filter((v) => drill === 'all' || v.drill === drill);

  return (
    <div className="flex flex-col gap-3">
      <Segmented value={scope} onChange={(s) => { setScope(s); setDrill('all'); }} options={scopes} />
      {drills.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {['all', ...drills].map((d) => (
            <button key={d} type="button" onClick={() => setDrill(d)}
              className={`shrink-0 h-8 px-3 rounded-full text-xs border ${drill === d ? 'border-proven text-white bg-proven/20' : 'border-zinc-800 text-zinc-400'}`}>
              {d === 'all' ? 'All drills' : drillName(d, prescribed)}
            </button>
          ))}
        </div>
      )}
      {err && <div className="text-xs text-orange-400">{err}</div>}
      {videos === null && <div className="text-sm text-zinc-500">Loading…</div>}
      {videos && !shown.length && (
        <Card className="text-sm text-zinc-400">
          {scope === 'public' ? 'Nothing in PROVEN Public yet.' : scope === 'shared' ? 'No athlete has sent you a clip yet.' : 'No videos yet. Record your first one.'}
        </Card>
      )}
      {shown.map((v) => <VideoCard key={v.id} v={v} a={an[v.id]} me={me} prescribed={prescribed} onChanged={load} onCompare={() => onCompare(v)} onAnalyze={onAnalyze ? () => onAnalyze(v) : undefined} />)}
    </div>
  );
}

function VideoCard({ v, a, me, prescribed, onChanged, onCompare, onAnalyze }: { v: Video; a?: Analysis; me: Me; prescribed: { key: string; name: string }[]; onChanged: () => void; onCompare: () => void; onAnalyze?: () => void }) {
  const mine = v.uploaded_by === me.profileId;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr(null);
    try { await f(); onChanged(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [poseMsg, setPoseMsg] = useState<string | null>(null);
  const showPose = async () => {
    if (track) { setTrack(null); return; }
    setPoseMsg('Loading pose…');
    const saved = await loadPose(v.id);
    if (saved) { setTrack(saved); setPoseMsg(null); return; }
    try {
      const url = await videoUrl(v.storage_path);
      if (!url) throw new Error('Video unavailable');
      const t = await trackClip(url, (p) => setPoseMsg(`Tracking pose on this phone… ${Math.round(p * 100)}%`));
      setTrack(t); setPoseMsg(null);
      if (mine || v.coach_id === me.profileId) {
        try { await savePhoneAnalysis(me, v, t, measure(t, me.heightM)); onChanged(); } catch (e) { setPoseMsg((e as Error).message); }
      }
    } catch (e) { setPoseMsg(`Pose tracking failed: ${(e as Error).message}`); }
  };
  const shared = v.shared_with_coach_id ? me.coaches.find((c) => c.id === v.shared_with_coach_id)?.name ?? 'your coach' : null;
  return (
    <Card className="p-0 overflow-hidden">
      <Clip path={v.storage_path} track={track} className="w-full aspect-video" />
      {poseMsg && <div className="px-3 pt-2 text-[11px] text-sky-300">{poseMsg}</div>}
      <div className="p-3 flex flex-col gap-2">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-zinc-100 truncate">{drillName(v.drill, prescribed)}</div>
            <div className="text-[11px] text-zinc-500">{fmtDate(v.recorded_on ?? v.created_at)}{v.title ? ` · ${v.title}` : ''}{!v.self_recorded && v.coach_id && v.athlete_id ? ' · from coach' : ''}</div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <LibraryChip v={v} />
            <StatusChip v={v} a={a} />
          </div>
        </div>
        {shared && <div className="text-[11px] text-sky-300">Sent to {shared}</div>}
        {err && <div className="text-xs text-orange-400">{err}</div>}
        <div className="flex flex-wrap gap-2">
          {onAnalyze && <Btn onClick={onAnalyze} className="h-9 text-xs">Analyze</Btn>}
          <Btn kind={track ? 'primary' : 'ghost'} onClick={() => void showPose()} className="h-9 text-xs">{track ? 'Hide pose' : 'Pose'}</Btn>
          <Btn kind="ghost" onClick={onCompare} className="h-9 text-xs">Compare</Btn>
          {mine && (
            <Btn kind="ghost" disabled={busy} className="h-9 text-xs"
              onClick={() => void run(() => updateVideo(v.id, { library: v.library === 'public' ? 'private' : 'public' }))}>
              {v.library === 'public' ? 'Make private' : 'Share to PROVEN Public'}
            </Btn>
          )}
          {mine && me.role === 'athlete' && me.coaches.length > 0 && (
            <Btn kind="ghost" disabled={busy} className="h-9 text-xs"
              onClick={() => void run(() => updateVideo(v.id, { shared_with_coach_id: v.shared_with_coach_id ? null : me.coaches[0].id }))}>
              {v.shared_with_coach_id ? 'Unsend' : 'Send to coach'}
            </Btn>
          )}
          {mine && (
            <Btn kind="danger" disabled={busy} className="h-9 text-xs ml-auto"
              onClick={() => { if (confirm('Delete this video?')) void run(() => deleteVideo(v)); }}>
              Delete
            </Btn>
          )}
        </div>
      </div>
    </Card>
  );
}
