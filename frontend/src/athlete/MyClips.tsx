// My clips: every clip the athlete recorded or uploaded, with its status, and a simple review
// (video with pose, the numbers that matter, what the coach said, Development Cloud or private).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, Cloud, Lock, Trash2 } from 'lucide-react';
import { BATTERY } from '../proven/battery';
import { analysesFor, deleteVideo, drillName, listVideos, loadPose, savePhoneAnalysis, updateVideo, usePrescribed, videoUrl } from './api';
import type { Analysis, Me, Video } from './api';
import { measure, trackClip } from './pose';
import type { PoseTrack } from './pose';
import { metricInfo } from './metrics';
import { Clip, fmtDate } from './ui';

type Filter = 'all' | 'drill' | 'test' | 'practice' | 'private';
const TESTS = new Set(BATTERY.map((t) => t.id));
export const kindOf = (v: Pick<Video, 'drill'>): 'test' | 'practice' | 'drill' => (v.drill === 'practice' ? 'practice' : v.drill && TESTS.has(v.drill) ? 'test' : 'drill');

export type ClipState = 'reviewed' | 'waiting' | 'analysed' | 'private' | 'saved';
/** Where a clip stands for the athlete. */
export function clipState(v: Pick<Video, 'library' | 'shared_with_coach_id'> & { coach_feedback?: string | null }, a?: Pick<Analysis, 'status'>): ClipState {
  if (a?.status === 'approved' || v.coach_feedback) return 'reviewed';
  if (v.shared_with_coach_id) return 'waiting';
  if (v.library === 'private') return 'private';
  return a ? 'analysed' : 'saved';
}
const STATE: Record<ClipState, [string, string]> = {
  reviewed: ['Coach reviewed ✓', 'text-[#b6f5d6] bg-[#3DDC97]/20'],
  waiting: ['Waiting for coach', 'text-[#ffdd8a] bg-[#FFC233]/15'],
  analysed: ['Analysed', 'text-[#8ff4ff] bg-[#00E5FF]/15'],
  private: ['Private', 'text-[#c9d6e8] bg-white/10'],
  saved: ['Saved', 'text-[#c9d6e8] bg-white/10'],
};
const chip = (on: boolean) => `shrink-0 h-8 px-3 rounded-full text-[12.5px] border ${on ? 'border-[#FF7A1F] bg-[#FF7A1F]/15 text-white font-bold' : 'border-[#2D7BFF]/45 text-[#b9c8ea] font-semibold'}`;

export function MyClips({ me, refreshKey = 0 }: { me: Me; refreshKey?: number }) {
  const prescribed = usePrescribed(me.athlete?.id);
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [an, setAn] = useState<Record<string, Analysis>>({});
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Video | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try { const v = await listVideos(me, 'mine'); setVideos(v); setAn(await analysesFor(v.map((x) => x.id))); }
    catch (e) { setErr((e as Error).message); setVideos([]); }
  }, [me]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  const shown = useMemo(() => (videos ?? []).filter((v) => filter === 'all' || (filter === 'private' ? v.library === 'private' : kindOf(v) === filter)), [videos, filter]);

  if (open) return <ClipReview me={me} v={open} a={an[open.id]} name={open.title || drillName(open.drill, prescribed)} onBack={() => { setOpen(null); void load(); }} />;
  return (
    <div className="flex flex-col gap-3 max-w-2xl">
      <h1 className="font-metric text-[24px] font-extrabold text-white">My clips</h1>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbars">
        {([['all', 'All'], ['drill', 'Drills'], ['test', 'Tests'], ['practice', 'Practice'], ['private', 'Private']] as [Filter, string][]).map(([id, l]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className={chip(filter === id)}>{l}</button>
        ))}
      </div>
      {err && <div className="text-sm text-orange-400">{err}</div>}
      {videos === null && <div className="text-[13px] text-[#8ea3cf]">Loading your clips…</div>}
      {videos && !shown.length && <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-4 text-[13px] text-[#b9c8ea]">No clips here yet. Tap the orange record button to film a drill, a test or practice.</div>}
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map((v) => {
          const s = clipState(v, an[v.id]);
          const [label, cls] = STATE[s];
          return (
            <button key={v.id} type="button" onClick={() => setOpen(v)} className="flex gap-3 items-center p-2 rounded-2xl bg-[#0a1534] border border-[#2D7BFF]/30 text-left hover:border-[#2D7BFF]/60">
              <Clip path={v.storage_path} controls={false} className="w-[96px] h-[64px] rounded-xl overflow-hidden shrink-0 bg-[#02060f]" />
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-bold text-white truncate">{v.title || drillName(v.drill, prescribed)}</span>
                <span className="block text-[12px] text-[#9db0d8]">{kindOf(v) === 'test' ? 'Test' : kindOf(v) === 'practice' ? 'Practice' : 'Drill'} · {fmtDate(v.recorded_on ?? v.created_at)}</span>
                <span className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold ${cls}`}>{s === 'private' && <Lock className="w-3 h-3" />}{label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ClipReview({ me, v: v0, a, name, onBack }: { me: Me; v: Video; a?: Analysis; name: string; onBack: () => void }) {
  const [v, setV] = useState(v0);
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [pose, setPose] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [nums, setNums] = useState<Record<string, number> | null>(a?.measurements ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    void (async () => {
      const saved = await loadPose(v.id);
      if (saved) { if (on) setTrack(saved); return; }
      try {
        const url = await videoUrl(v.storage_path);
        if (!url) return;
        const t = await trackClip(url, (p) => on && setMsg(`Analysing on this phone… ${Math.round(p * 100)}%`));
        if (!on) return;
        setTrack(t); setMsg(null);
        const m = measure(t, me.heightM);
        setNums((cur) => cur ?? (m as unknown as Record<string, number>));
        try { await savePhoneAnalysis(me, v, t, m); } catch { /* the numbers still show */ }
      } catch (e) { if (on) setMsg(`Pose not available for this clip: ${(e as Error).message}`); }
    })();
    return () => { on = false; };
  }, [v.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles = Object.entries(nums ?? {}).filter(([k, x]) => typeof x === 'number' && metricInfo(k)?.better !== undefined && k !== 'duration_s')
    .sort(([x], [y]) => (metricInfo(x)?.order ?? 99) - (metricInfo(y)?.order ?? 99)).slice(0, 6);
  const s = clipState(v, a);
  const set = async (patch: Partial<Pick<Video, 'library' | 'shared_with_coach_id'>>) => {
    setBusy(true);
    try { await updateVideo(v.id, patch); setV({ ...v, ...patch }); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const coach = me.coaches[0];
  return (
    <div className="flex flex-col gap-3 max-w-2xl">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to My clips" className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center text-white shrink-0"><ChevronLeft className="w-5 h-5" /></button>
        <div className="min-w-0 flex-1">
          <div className="font-label text-[10px] tracking-[.12em] text-[#9db0d8] uppercase">My clip · {fmtDate(v.recorded_on ?? v.created_at)}</div>
          <div className="font-metric text-[18px] font-extrabold text-white truncate">{name}</div>
        </div>
      </div>
      <div className="relative rounded-2xl overflow-hidden border border-[#2D7BFF]/45 bg-[#02060f]">
        <Clip path={v.storage_path} track={pose ? track : null} className="w-full aspect-video" />
        <div className="absolute left-2 top-2 flex gap-1.5">
          <button type="button" aria-pressed={pose} onClick={() => setPose((x) => !x)} disabled={!track}
            className={`px-2.5 py-0.5 rounded-full text-[11.5px] font-bold border bg-black/60 ${pose && track ? 'border-[#00E5FF] text-[#8ff4ff]' : 'border-white/40 text-white'}`}>Skeleton</button>
        </div>
        {track && <span className="absolute right-2 top-2 px-2.5 py-0.5 rounded-full text-[11px] font-bold border border-[#3DDC97] bg-[#3DDC97]/20 text-[#b6f5d6]">Analysed</span>}
      </div>
      {msg && <div className="text-[12px] text-[#FF9A4D]">{msg}</div>}
      {tiles.length > 0 && (
        <>
          <div className="font-label text-[10px] tracking-[.12em] text-[#cfe0ff] uppercase">Your numbers</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {tiles.map(([k, x]) => { const i = metricInfo(k)!; return (
              <div key={k} className="rounded-xl bg-[#0a1534] border border-[#2D7BFF]/30 px-2.5 py-2">
                <div className="text-[11px] text-[#9db0d8] truncate">{i.label}</div>
                <div className="font-metric text-[18px] font-extrabold text-white tabular-nums">{Math.round(x * 100) / 100}<span className="text-[11px] font-semibold text-[#9db0d8] ml-0.5">{i.unit}</span></div>
              </div>
            ); })}
          </div>
        </>
      )}
      <div className="rounded-2xl bg-[#0a1534] border border-[#2D7BFF]/30 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-label text-[10px] tracking-[.12em] text-[#cfe0ff] uppercase">Coach review</span>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${STATE[s][1]}`}>{STATE[s][0]}</span>
        </div>
        {v.coach_feedback ? <div className="text-[13.5px] text-[#e6efff] whitespace-pre-wrap">{v.coach_feedback}</div>
          : coach ? (
            <button type="button" disabled={busy} onClick={() => void set({ shared_with_coach_id: v.shared_with_coach_id ? null : coach.id })}
              className="self-start h-9 px-3 rounded-xl border border-[#2D7BFF]/60 text-[13px] font-semibold text-white">{v.shared_with_coach_id ? `Sent to ${coach.name} · unsend` : `Send to ${coach.name}`}</button>
          ) : <div className="text-[12.5px] text-[#9db0d8]">No coach linked to your account yet.</div>}
      </div>
      <div className="flex items-center gap-3 rounded-2xl bg-[#0a1534] border border-[#2D7BFF]/30 p-3">
        {v.library === 'public' ? <Cloud className="w-5 h-5 text-[#00E5FF]" /> : <Lock className="w-5 h-5 text-[#c9d6e8]" />}
        <span className="flex-1 text-[13px]">{v.library === 'public' ? <>In the <b className="text-[#8ff4ff]">Development Cloud</b></> : 'Private: you, your parents and your coaches'}</span>
        <button type="button" disabled={busy} onClick={() => void set({ library: v.library === 'public' ? 'private' : 'public' })}
          className="h-8 px-3 rounded-full border border-white/35 text-[12px] font-semibold text-white">{v.library === 'public' ? 'Make private' : 'Add to Development Cloud'}</button>
      </div>
      {v.uploaded_by === me.profileId && (
        <button type="button" disabled={busy} onClick={() => { if (confirm('Delete this clip?')) void deleteVideo(v).then(onBack); }}
          className="self-start h-9 px-3 rounded-xl text-[12.5px] text-[#ff9a9a] flex items-center gap-1.5"><Trash2 className="w-4 h-4" />Delete clip</button>
      )}
    </div>
  );
}
