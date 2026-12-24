// Video libraries: my private library, Development Cloud, and (coaches) clips athletes shared.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { analysesFor, deleteVideo, drillName, listVideos, loadPose, savePhoneAnalysis, seedGrids, updateVideo, usePrescribed, videoUrl } from './api';
import { measure, trackClip } from './pose';
import type { PoseTrack } from './pose';
import type { Analysis, AthleteRow, Me, Scope, Video } from './api';
import { deleteVideos, moveVideos } from './admin';
import { Btn, Card, Clip, LibraryChip, Segmented, StatusChip, fmtDate } from './ui';
import { BulkUpload } from './BulkUpload';

export function Library({ me, onCompare, onAnalyze, onAdd, refreshKey, athletes = [] }: { me: Me; onCompare: (v: Video) => void; onAnalyze?: (v: Video) => void; onAdd?: () => void; refreshKey: number; athletes?: AthleteRow[] }) {
  // field grid images: a coach's first visit after an update puts any missing ones in the database
  useEffect(() => { if (me.role !== 'athlete') void seedGrids(); }, [me.role]);
  const isAthlete = me.role === 'athlete';
  const scopes: { id: Scope; label: string }[] = isAthlete
    ? [{ id: 'mine', label: 'My library' }, { id: 'public', label: 'Development Cloud' }]
    : [{ id: 'all', label: 'All' }, { id: 'mine', label: 'My private' }, { id: 'public', label: 'Public' }, { id: 'shared', label: 'Sent to me' }];
  const [scope, setScope] = useState<Scope>(isAthlete ? 'mine' : 'all');
  const [who, setWho] = useState<string>('any');
  const [sel, setSel] = useState<Set<string> | null>(null);
  const [bulkUp, setBulkUp] = useState(false);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [target, setTarget] = useState<string>('');
  const [view, setView] = useState<'grid' | 'cards'>(() => { try { return (localStorage.getItem('proven.libview') as 'grid' | 'cards') || 'grid'; } catch { return 'grid'; } });
  const pickView = (v: 'grid' | 'cards') => { setView(v); try { localStorage.setItem('proven.libview', v); } catch { /* ignore */ } };
  const nameOf = useMemo(() => Object.fromEntries(athletes.map((a) => [a.id, `${a.first_name} ${a.last_name}`])), [athletes]);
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
  const shown = (videos ?? []).filter((v) => (drill === 'all' || v.drill === drill) && (who === 'any' || (who === 'none' ? !v.athlete_id : v.athlete_id === who)));
  const canManage = (v: Video) => !isAthlete || v.uploaded_by === me.profileId;
  const picked = shown.filter((v) => sel?.has(v.id) && canManage(v));
  const bulk = async (what: string, f: () => Promise<void>) => {
    if (!picked.length) return;
    setBulkMsg(`${what}…`);
    try { await f(); setBulkMsg(`${what}: ${picked.length} done.`); setSel(new Set()); await load(); } catch (e) { setBulkMsg((e as Error).message); }
  };

  return (
    <div className="flex flex-col gap-3">
      <Segmented value={scope} onChange={(s) => { setScope(s); setDrill('all'); setSel(sel ? new Set() : null); }} options={scopes} />
      <div className="flex gap-2 items-center">
        {onAdd && <Btn className="h-10 text-sm" onClick={onAdd}>+ Add video</Btn>}
        {!isAthlete && <Btn kind={bulkUp ? 'primary' : 'ghost'} className="h-10 text-sm" onClick={() => setBulkUp((x) => !x)}>⇪ Bulk upload</Btn>}
        {!isAthlete && (
          <select value={who} onChange={(e) => setWho(e.target.value)} className="flex-1 min-w-0 h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
            <option value="any">Every athlete</option>
            <option value="none">No athlete linked (unsorted)</option>
            {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
        )}
        <div className={`flex rounded-lg border border-[#1C2A42] overflow-hidden ${isAthlete ? 'ml-auto' : ''}`}>
          {(['grid', 'cards'] as const).map((x) => (
            <button key={x} type="button" onClick={() => pickView(x)} title={x === 'grid' ? 'Thumbnail grid' : 'Large cards'}
              className={`h-10 px-3 text-sm ${view === x ? 'bg-zinc-800 text-white' : 'text-[#8A9AB5]'}`}>{x === 'grid' ? '▦' : '▭'}</button>
          ))}
        </div>
        <Btn kind={sel ? 'primary' : 'ghost'} className="h-10 text-sm" onClick={() => { setSel(sel ? null : new Set()); setBulkMsg(null); }}>{sel ? 'Done' : '☑ Manage videos'}</Btn>
      </div>
      {bulkUp && <BulkUpload me={me} athletes={athletes} onDone={() => void load()} onClose={() => setBulkUp(false)} />}
      {sel && (
        <Card className="sticky top-14 md:top-[72px] z-[5] flex flex-col gap-2 border-proven/40">
          <div className="flex items-center gap-2 text-xs">
            <b>{picked.length} selected</b>
            <button type="button" className="text-[#FF9A4A]" onClick={() => setSel(new Set(shown.filter(canManage).map((v) => v.id)))}>All {shown.filter(canManage).length}</button>
            <button type="button" className="text-[#8A9AB5]" onClick={() => setSel(new Set())}>None</button>
          </div>
          {!isAthlete && (
            <div className="flex gap-2">
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="flex-1 h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
                <option value="">Move to athlete…</option>
                <option value="__none">No athlete (coach library)</option>
                {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
              </select>
              <Btn className="h-9 text-xs" disabled={!target || !picked.length} onClick={() => void bulk('Moved', () => moveVideos(picked.map((v) => v.id), { athlete_id: target === '__none' ? null : target }))}>Move</Btn>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            <Btn kind="ghost" className="h-8 text-xs" disabled={!picked.length} onClick={() => void bulk('Made private', () => moveVideos(picked.map((v) => v.id), { library: 'private' }))}>{isAthlete ? 'To my private library' : 'Make private'}</Btn>
            <Btn kind="ghost" className="h-8 text-xs" disabled={!picked.length} onClick={() => void bulk('Shared to Development Cloud', () => moveVideos(picked.map((v) => v.id), { library: 'public' }))}>To Development Cloud</Btn>
            {!isAthlete && <Btn kind="ghost" className="h-8 text-xs" disabled={!picked.length} onClick={() => void bulk('Moved to your library', () => moveVideos(picked.map((v) => v.id), { coach_id: me.profileId }))}>Into my library</Btn>}
            {isAthlete && me.coaches.length > 0 && (
              <>
                <Btn kind="ghost" className="h-8 text-xs" disabled={!picked.length} onClick={() => void bulk('Sent to your coach', () => moveVideos(picked.map((v) => v.id), { shared_with_coach_id: me.coaches[0].id }))}>Send to coach</Btn>
                <Btn kind="ghost" className="h-8 text-xs" disabled={!picked.length} onClick={() => void bulk('Unsent', () => moveVideos(picked.map((v) => v.id), { shared_with_coach_id: null }))}>Unsend</Btn>
              </>
            )}
            <Btn kind="danger" className="h-8 text-xs ml-auto" disabled={!picked.length}
              onClick={() => { if (prompt(`Delete ${picked.length} video(s) and their analysis for good? Type DELETE`) === 'DELETE') void bulk('Deleted', () => deleteVideos(picked)); }}>Delete</Btn>
          </div>
          {isAthlete && <div className="text-[10px] text-[#8A9AB5]">You can change or delete clips you recorded. Clips from your coach stay.</div>}
          {bulkMsg && <div className="text-[11px] text-[#FF9A4A]">{bulkMsg}</div>}
        </Card>
      )}
      {drills.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          {['all', ...drills].map((d) => (
            <button key={d} type="button" onClick={() => setDrill(d)}
              className={`shrink-0 h-8 px-3 rounded-full text-xs border ${drill === d ? 'border-proven text-white bg-proven/20' : 'border-[#1C2A42] text-zinc-400'}`}>
              {d === 'all' ? 'All drills' : drillName(d, prescribed)}
            </button>
          ))}
        </div>
      )}
      {err && <div className="text-xs text-orange-400">{err}</div>}
      {videos === null && <div className="text-sm text-[#8A9AB5]">Loading…</div>}
      {videos && !shown.length && (
        <Card className="text-sm text-zinc-400">
          {scope === 'public' ? 'Nothing in Development Cloud yet.' : scope === 'shared' ? 'No athlete has sent you a clip yet.' : 'No videos here yet. Tap + Add video to record or upload one.'}
        </Card>
      )}
      {view === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2">
          {shown.map((v) => {
            const on = !!sel?.has(v.id);
            const toggle = () => setSel((x) => { const n = new Set(x); if (n.has(v.id)) n.delete(v.id); else n.add(v.id); return n; });
            return (
              <div key={v.id} className={`relative rounded-lg overflow-hidden border bg-[#0D1728] ${on ? 'border-proven ring-2 ring-proven/50' : 'border-[#1C2A42]'}`}>
                <button type="button" className="block w-full" onClick={() => (sel && canManage(v) ? toggle() : onAnalyze?.(v))}>
                  <Clip path={v.storage_path} controls={false} className="w-full aspect-video" />
                </button>
                {sel && canManage(v) && (
                  <button type="button" onClick={toggle}
                    className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-md border-2 grid place-items-center text-xs font-bold ${on ? 'bg-proven border-proven text-white' : 'bg-black/60 border-zinc-400'}`}>{on ? '✓' : ''}</button>
                )}
                {v.library === 'public' && <span className="absolute top-1.5 right-1.5 text-[9px] px-1.5 py-0.5 rounded bg-emerald-600/80 font-bold">PUBLIC</span>}
                <div className="flex items-center gap-1 px-2 py-1.5">
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-semibold truncate">{v.title || drillName(v.drill, prescribed)}</div>
                    <div className="text-[10px] text-[#8A9AB5] truncate">{fmtDate(v.recorded_on ?? v.created_at)}{!isAthlete ? ` · ${v.athlete_id ? nameOf[v.athlete_id] ?? 'Athlete' : 'No athlete'}` : ''}</div>
                  </div>
                  {onAnalyze && <button type="button" onClick={() => onAnalyze(v)} className="text-[11px] text-[#FF9A4A] font-semibold">Analyze</button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
      {shown.map((v) => (
        <div key={v.id} className="relative">
          {sel && canManage(v) && (
            <button type="button" onClick={() => setSel((x) => { const n = new Set(x); if (n.has(v.id)) n.delete(v.id); else n.add(v.id); return n; })}
              className={`absolute z-[4] top-2 left-2 w-8 h-8 rounded-md border-2 grid place-items-center text-sm font-bold ${sel.has(v.id) ? 'bg-proven border-proven text-white' : 'bg-black/60 border-zinc-400'}`}>{sel.has(v.id) ? '✓' : ''}</button>
          )}
          <VideoCard v={v} a={an[v.id]} me={me} prescribed={prescribed} athletes={athletes} athleteName={v.athlete_id ? nameOf[v.athlete_id] ?? 'Athlete' : null} onChanged={load} onCompare={() => onCompare(v)} onAnalyze={onAnalyze ? () => onAnalyze(v) : undefined} />
        </div>
      ))}
      </div>
      )}
    </div>
  );
}

function VideoCard({ v, a, me, prescribed, athletes = [], athleteName, onChanged, onCompare, onAnalyze }: { v: Video; a?: Analysis; me: Me; prescribed: { key: string; name: string }[]; athletes?: AthleteRow[]; athleteName?: string | null; onChanged: () => void; onCompare: () => void; onAnalyze?: () => void }) {
  const mine = v.uploaded_by === me.profileId || me.role === 'coach' || me.role === 'admin';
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
      {poseMsg && <div className="px-3 pt-2 text-[11px] text-[#FF9A4A]">{poseMsg}</div>}
      <div className="p-3 flex flex-col gap-2">
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-semibold text-zinc-100 truncate">{drillName(v.drill, prescribed)}</div>
            <div className="text-[11px] text-[#8A9AB5]">{fmtDate(v.recorded_on ?? v.created_at)}{v.title ? ` · ${v.title}` : ''}{!v.self_recorded && v.coach_id && v.athlete_id ? ' · from coach' : ''}</div>
            {me.role !== 'athlete' && (
              <select value={v.athlete_id ?? ''} disabled={busy} onChange={(e) => void run(() => moveVideos([v.id], { athlete_id: e.target.value || null }))}
                className="mt-1 h-7 max-w-full rounded-md bg-[#111E33] border border-[#1C2A42] px-1.5 text-[11px] text-[#FF9A4A]" title="Move this clip to an athlete">
                <option value="">{athleteName ? 'Unlink athlete' : 'No athlete — move to…'}</option>
                {athletes.map((x) => <option key={x.id} value={x.id}>{x.first_name} {x.last_name}</option>)}
              </select>
            )}
          </div>
          <div className="flex flex-col items-end gap-1">
            <LibraryChip v={v} />
            <StatusChip v={v} a={a} />
          </div>
        </div>
        {shared && <div className="text-[11px] text-[#FF9A4A]">Sent to {shared}</div>}
        {err && <div className="text-xs text-orange-400">{err}</div>}
        <div className="flex flex-wrap gap-2">
          {onAnalyze && <Btn onClick={onAnalyze} className="h-9 text-xs">Analyze</Btn>}
          <Btn kind={track ? 'primary' : 'ghost'} onClick={() => void showPose()} className="h-9 text-xs">{track ? 'Hide pose' : 'Pose'}</Btn>
          <Btn kind="ghost" onClick={onCompare} className="h-9 text-xs">Compare</Btn>
          {mine && (
            <Btn kind="ghost" disabled={busy} className="h-9 text-xs"
              onClick={() => void run(() => updateVideo(v.id, { library: v.library === 'public' ? 'private' : 'public' }))}>
              {v.library === 'public' ? 'Make private' : 'Share to Development Cloud'}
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
