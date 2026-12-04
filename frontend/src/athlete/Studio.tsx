// PROVEN Video Analysis Studio — the coach's analysis tool for ANY clip.
// No assessment or athlete profile needed. Frame-by-frame, slow motion, pose skeleton
// with joint angles, measured steps (contact time, foot placement, knee at touchdown),
// findings with the times to look at, drawing tools, voice-over telestration,
// notes, and an AI analysis that watches the clip and reads its numbers.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { drillName, loadPose, savePhoneAnalysis, videoUrl } from './api';
import type { AthleteRow, Me, Video } from './api';
import { analyzeClip } from './analysis';
import type { Finding } from './analysis';
import { CardView } from './Cards';
import { COLORS, drawShape } from './draw';
import { anglesOf, drawPose, measure, poseAt, trackClip } from './pose';
import type { PoseTrack } from './pose';
import { assignVideo, deleteNote, heightFor, listNotes, listReports, reportCards, runReport, saveNote, saveVoiceover, voiceUrl } from './studio';
import type { SavedReport, Shape, TimelineEvent, Tool, VideoNote, VideoReport } from './studio';
import { metricInfo } from './metrics';
import { Btn, Card, Label, Segmented, fmtDate } from './ui';

type Panel = 'measure' | 'findings' | 'ai' | 'notes';
const fmtT = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const SEV: Record<string, string> = { priority: 'bg-red-500/20 text-red-300 border-red-500/40', fix: 'bg-orange-500/15 text-orange-300 border-orange-500/40', watch: 'bg-sky-500/10 text-sky-300 border-sky-500/30' };

export function Studio({ me, video, athletes, onClose, onChanged }: { me: Me; video: Video; athletes: AthleteRow[]; onClose: () => void; onChanged?: () => void }) {
  const isCoach = me.role !== 'athlete';
  const vRef = useRef<HTMLVideoElement>(null);
  const cRef = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  const [dur, setDur] = useState(0);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState<string | null>(null);

  // pose + numbers
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [poseOn, setPoseOn] = useState(true);
  const [poseMsg, setPoseMsg] = useState<string | null>(null);
  const [heightM, setHeightM] = useState<number | null>(null);
  const [athleteId, setAthleteId] = useState<string | null>(video.athlete_id);
  useEffect(() => { void heightFor(athleteId).then(setHeightM); }, [athleteId]);
  const m = useMemo(() => (track ? measure(track, heightM) : null), [track, heightM]);
  const ca = useMemo(() => (track && m ? analyzeClip(track, m) : null), [track, m]);
  const allNumbers = useMemo(() => ({ ...(m ?? {}), ...(ca?.numbers ?? {}) }), [m, ca]);
  const angles = useMemo(() => (track ? anglesOf(track) : []), [track]);

  // drawing
  const [tool, setTool] = useState<Tool>('none');
  const [color, setColor] = useState(COLORS[0]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const live = useRef<Shape | null>(null);

  // notes, reports, voice-over
  const [notes, setNotes] = useState<VideoNote[]>([]);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [panel, setPanel] = useState<Panel>('measure');
  const rec = useRef<{ start: number; events: TimelineEvent[]; mr: MediaRecorder; chunks: Blob[]; stream: MediaStream } | null>(null);
  const [recording, setRecording] = useState(false);
  const [replaying, setReplaying] = useState<string | null>(null);
  const replay = useRef<{ audio: HTMLAudioElement; events: TimelineEvent[]; i: number } | null>(null);

  const log = useCallback((ev: Omit<TimelineEvent, 'at'> & Record<string, unknown>) => {
    const r = rec.current;
    if (r) r.events.push({ ...(ev as object), at: Math.round(performance.now() - r.start) } as TimelineEvent);
  }, []);

  const loadSide = useCallback(async () => {
    try { setNotes(await listNotes(video.id)); } catch (e) { setErr((e as Error).message); }
    try { setReports(await listReports(video.id)); } catch { /* shown with notes */ }
  }, [video.id]);

  useEffect(() => {
    let live2 = true;
    const p = video.storage_path;
    void (/^https?:/i.test(p) ? Promise.resolve(p) : videoUrl(p)).then((u) => { if (live2) setUrl(u); });
    void loadPose(video.id).then((s) => { if (live2 && s) setTrack(s); });
    void loadSide();
    return () => { live2 = false; };
  }, [video.id, video.storage_path, loadSide]);

  const runPose = async () => {
    if (!url) return;
    setPoseMsg('Tracking pose…');
    try {
      const tr = await trackClip(url, (p) => setPoseMsg(`Tracking pose… ${Math.round(p * 100)}%`));
      setTrack(tr); setPoseOn(true); setPoseMsg(null);
      if (isCoach || video.uploaded_by === me.profileId) {
        try { await savePhoneAnalysis(me, { id: video.id, athlete_id: athleteId }, tr, measure(tr, heightM)); onChanged?.(); } catch { /* numbers still shown */ }
      }
      return tr;
    } catch (e) { setPoseMsg(`Pose failed: ${(e as Error).message}`); return null; }
  };

  // ── render loop: pose + drawings on top of the video ─────────────────────
  const fps = track?.fps ?? 30;
  const S = useRef({ track, poseOn, notes, shapes });
  S.current = { track, poseOn, notes, shapes };
  useEffect(() => {
    let raf = 0;
    let lastT = -1;
    const draw = () => {
      const v = vRef.current, c = cRef.current;
      if (v && c) {
        const r = c.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, W, H);
        const { track, poseOn, notes, shapes } = S.current;
        if (track && poseOn) { const k = poseAt(track, v.currentTime); if (k) drawPose(ctx, k, W, H, track, v.currentTime); }
        for (const n of notes) {
          if (n.kind === 'drawing' && n.shapes && n.t_start != null && v.currentTime >= Number(n.t_start) - 0.02 && v.currentTime <= Number(n.t_start) + 0.6) n.shapes.forEach((s) => drawShape(ctx, s, W, H));
        }
        shapes.forEach((s) => drawShape(ctx, s, W, H));
        if (live.current) drawShape(ctx, live.current, W, H);
        // replay voice-over events
        const rp = replay.current;
        if (rp) {
          const now = rp.audio.currentTime * 1000;
          while (rp.i < rp.events.length && rp.events[rp.i].at <= now) applyEvent(rp.events[rp.i++]);
        }
        if (v.currentTime !== lastT) { lastT = v.currentTime; setT(v.currentTime); }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ── transport ────────────────────────────────────────────────────────────
  const play = () => { const v = vRef.current; if (!v) return; void v.play(); setPlaying(true); log({ type: 'play' }); };
  const pause = () => { const v = vRef.current; if (!v) return; v.pause(); setPlaying(false); log({ type: 'pause' }); };
  const seek = (s: number) => { const v = vRef.current; if (!v) return; v.currentTime = Math.max(0, Math.min(dur || s, s)); log({ type: 'seek', t: v.currentTime }); };
  const step = (n: number) => { pause(); seek((vRef.current?.currentTime ?? 0) + n / fps); };
  const setSpeed = (r: number) => { const v = vRef.current; if (v) v.playbackRate = r; setRate(r); log({ type: 'rate', rate: r }); };
  const jump = (s: number) => { pause(); seek(s); };
  const togglePose = () => { setPoseOn((p) => { log({ type: 'pose', on: !p }); return !p; }); };

  function applyEvent(e: TimelineEvent) {
    const v = vRef.current;
    if (!v) return;
    if (e.type === 'init') { v.pause(); v.currentTime = e.t; v.playbackRate = e.rate; setRate(e.rate); setPoseOn(e.pose); setShapes([]); }
    else if (e.type === 'play') void v.play();
    else if (e.type === 'pause') v.pause();
    else if (e.type === 'seek') v.currentTime = e.t;
    else if (e.type === 'rate') { v.playbackRate = e.rate; setRate(e.rate); }
    else if (e.type === 'pose') setPoseOn(e.on);
    else if (e.type === 'shape') setShapes((s) => [...s, e.shape]);
    else if (e.type === 'clear') setShapes([]);
  }

  // ── drawing input ────────────────────────────────────────────────────────
  const norm = (e: React.PointerEvent): [number, number] => {
    const r = cRef.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))];
  };
  const finish = (s: Shape) => { live.current = null; setShapes((x) => [...x, s]); log({ type: 'shape', shape: s }); };
  const onDown = (e: React.PointerEvent) => {
    if (tool === 'none' || replaying) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (playing) pause();
    const p = norm(e);
    if (tool === 'angle') {
      const cur = live.current?.type === 'angle' ? live.current : { type: 'angle' as const, pts: [] as [number, number][], color };
      cur.pts = [...cur.pts, p];
      if (cur.pts.length === 3) finish(cur); else live.current = cur;
      return;
    }
    live.current = { type: tool, pts: [p, p], color };
  };
  const onMove = (e: React.PointerEvent) => {
    const s = live.current;
    if (!s || tool === 'angle') return;
    const p = norm(e);
    s.pts = s.type === 'pen' ? [...s.pts, p] : [s.pts[0], p];
  };
  const onUp = () => { const s = live.current; if (s && s.type !== 'angle') finish(s); };
  const clear = () => { setShapes([]); live.current = null; log({ type: 'clear' }); };

  // ── keyboard (desktop / tablet with keyboard) ─────────────────────────────
  const K = useRef({ play, pause, step, setSpeed, togglePose, setTool, clear, playing, replaying });
  K.current = { play, pause, step, setSpeed, togglePose, setTool, clear, playing, replaying };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey) return;
      const k = K.current;
      if (k.replaying) return;
      const map: Record<string, () => void> = {
        ' ': () => (k.playing ? k.pause() : k.play()),
        ArrowLeft: () => k.step(e.shiftKey ? -10 : -1), ArrowRight: () => k.step(e.shiftKey ? 10 : 1),
        '1': () => k.setSpeed(0.1), '2': () => k.setSpeed(0.25), '3': () => k.setSpeed(0.5), '4': () => k.setSpeed(1),
        p: () => k.togglePose(), d: () => k.setTool('pen'), l: () => k.setTool('line'), r: () => k.setTool('arrow'),
        c: () => k.setTool('circle'), a: () => k.setTool('angle'), z: () => setShapes((s) => s.slice(0, -1)), Escape: () => { k.setTool('none'); live.current = null; },
      };
      const f = map[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (f) { e.preventDefault(); f(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── voice-over ───────────────────────────────────────────────────────────
  const startRec = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((x) => MediaRecorder.isTypeSupported(x)) ?? '';
      const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
      const v = vRef.current!;
      const start = performance.now();
      rec.current = { start, mr, chunks, stream, events: [{ at: 0, type: 'init', t: v.currentTime, rate: v.playbackRate, pose: poseOn }, ...shapes.map((s) => ({ at: 0, type: 'shape' as const, shape: s }))] };
      mr.start(250);
      setRecording(true);
    } catch (e) { setErr(`Microphone: ${(e as Error).message}`); }
  };
  const stopRec = async () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null; setRecording(false);
    const durMs = performance.now() - r.start;
    await new Promise<void>((ok) => { r.mr.onstop = () => ok(); r.mr.stop(); });
    r.stream.getTracks().forEach((x) => x.stop());
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' });
    const title = prompt('Name this voice-over', `Voice-over ${fmtT(r.events[0].type === 'init' ? (r.events[0] as { t: number }).t : 0)}`) ?? 'Voice-over';
    try { await saveVoiceover(me, video.id, blob, r.events, durMs, title, true); await loadSide(); setPanel('notes'); } catch (e) { setErr((e as Error).message); }
  };
  const playVoice = async (n: VideoNote) => {
    if (!n.audio_path || !n.timeline) return;
    stopReplay();
    const u = await voiceUrl(n.audio_path);
    if (!u) { setErr('Could not open the voice-over.'); return; }
    const audio = new Audio(u);
    replay.current = { audio, events: n.timeline, i: 0 };
    setReplaying(n.id); setTool('none');
    audio.onended = () => { stopReplay(); };
    void audio.play();
  };
  function stopReplay() {
    const rp = replay.current;
    if (rp) { rp.audio.pause(); replay.current = null; }
    vRef.current?.pause(); setPlaying(false); setReplaying(null);
  }
  useEffect(() => () => { stopReplay(); rec.current?.stream.getTracks().forEach((x) => x.stop()); }, []);

  // ── AI analysis ──────────────────────────────────────────────────────────
  const [aiBusy, setAiBusy] = useState(false);
  const [focus, setFocus] = useState('');
  const [report, setReport] = useState<VideoReport | null>(null);
  useEffect(() => { if (!report && reports[0]) setReport(reports[0].report); }, [reports, report]);
  const analyze = async () => {
    setAiBusy(true); setErr(null); setPanel('ai');
    try {
      let tr = track;
      if (!tr) tr = (await runPose()) ?? null;
      const mm = tr ? measure(tr, heightM) : {};
      const cc = tr ? analyzeClip(tr, mm) : null;
      const textNotes = notes.filter((n) => n.kind === 'note' && n.body).map((n) => `${fmtT(Number(n.t_start ?? 0))} ${n.body}`).join('\n');
      const out = await runReport({ videoId: video.id, measurements: { ...mm, ...(cc?.numbers ?? {}) }, findings: cc?.findings ?? [], steps: cc?.steps ?? [], notes: textNotes || undefined, focus: focus || undefined });
      setReport(out.report);
      void loadSide();
    } catch (e) { setErr((e as Error).message); } finally { setAiBusy(false); }
  };

  const markers = useMemo(() => {
    const s = (ca?.steps ?? []).map((x) => ({ t: x.t, c: x.side === 'L' ? '#FF7A00' : '#2D9BFF' }));
    const f = (report?.findings ?? []).flatMap((x) => x.times_s.map((tt) => ({ t: tt, c: '#FF3B30' })));
    return [...s, ...f];
  }, [ca, report]);

  const canAssign = isCoach;
  const cur = track ? angles.reduce<typeof angles[number] | null>((best, a) => (!best || Math.abs(a.t - t) < Math.abs(best.t - t) ? a : best), null) : null;

  return (
    <div className="fixed inset-0 z-30 bg-black text-zinc-100 flex flex-col overflow-y-auto [--stage-h:62vh] lg:[--stage-h:calc(100dvh-270px)]">
      <header className="sticky top-0 z-10 flex items-center gap-2 px-3 h-12 bg-black/90 border-b border-zinc-900">
        <button type="button" onClick={() => { stopReplay(); onClose(); }} className="text-sm text-sky-300 font-semibold">‹ Back</button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-sm font-bold truncate">{video.title || drillName(video.drill)}</div>
          <div className="text-[10px] text-zinc-500">{fmtDate(video.recorded_on ?? video.created_at)} · Video analysis</div>
        </div>
        {canAssign ? (
          <select value={athleteId ?? ''} className="h-8 max-w-[38%] rounded-md bg-zinc-900 border border-zinc-800 px-2 text-xs"
            onChange={async (e) => { const id = e.target.value || null; try { await assignVideo(video, id); setAthleteId(id); onChanged?.(); } catch (er) { setErr((er as Error).message); } }}>
            <option value="">No athlete</option>
            {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
        ) : <span className="w-12" />}
      </header>

      <div className="w-full max-w-3xl lg:max-w-none mx-auto px-2 lg:px-4 pt-2 pb-10 flex flex-col gap-2 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_460px] lg:gap-4 lg:items-start">
        <div className="flex flex-col gap-2 lg:sticky lg:top-14">
        {/* stage */}
        <div className="relative mx-auto bg-zinc-950 rounded-lg overflow-hidden" style={{ aspectRatio: String(aspect), maxHeight: 'var(--stage-h)', width: `min(100%, calc(var(--stage-h) * ${aspect}))` }}>
          {url && (
            <video ref={vRef} src={url} playsInline muted preload="auto" crossOrigin="anonymous" className="absolute inset-0 w-full h-full"
              onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight); setDur(v.duration); }}
              onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
          )}
          <canvas ref={cRef} className={`absolute inset-0 w-full h-full ${tool !== 'none' ? 'cursor-crosshair touch-none' : ''}`}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
          {recording && <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-red-600 text-[11px] font-bold animate-pulse">● REC voice-over</div>}
          {replaying && <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-sky-600 text-[11px] font-bold">▶ Playing voice-over</div>}
          {cur && poseOn && (
            <div className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-[10px] leading-tight font-mono">
              <div><span className="text-orange-400">L</span> knee {Math.round(cur.lKnee)}° hip {Math.round(cur.lHip)}°</div>
              <div><span className="text-sky-400">R</span> knee {Math.round(cur.rKnee)}° hip {Math.round(cur.rHip)}°</div>
              <div>trunk {Math.round(cur.trunk)}°</div>
            </div>
          )}
        </div>
        {poseMsg && <div className="text-[11px] text-sky-300 text-center">{poseMsg}</div>}

        {/* scrubber with step + finding markers */}
        <div className="relative px-1">
          <input type="range" min={0} max={dur || 1} step={0.001} value={t} disabled={!!replaying}
            onChange={(e) => { pause(); seek(+e.target.value); }} className="w-full accent-[#2D7BFF]" />
          <div className="relative h-2 -mt-1">
            {dur > 0 && markers.map((mk, i) => (
              <button key={i} type="button" onClick={() => jump(mk.t)} title={fmtT(mk.t)}
                className="absolute top-0 w-1.5 h-2 rounded-sm" style={{ left: `calc(${(100 * mk.t) / dur}% - 3px)`, background: mk.c }} />
            ))}
          </div>
        </div>

        {/* transport */}
        <div className="flex items-center gap-1.5 flex-wrap justify-center">
          <Btn kind="ghost" className="h-10 px-3" onClick={() => step(-1)} disabled={!!replaying}>‹ 1f</Btn>
          <Btn className="h-10 px-5" onClick={() => (playing ? pause() : play())} disabled={!!replaying}>{playing ? 'Pause' : 'Play'}</Btn>
          <Btn kind="ghost" className="h-10 px-3" onClick={() => step(1)} disabled={!!replaying}>1f ›</Btn>
          <span className="font-mono text-xs text-zinc-400 w-20 text-center">{fmtT(t)}</span>
          {[0.1, 0.25, 0.5, 1].map((r) => (
            <button key={r} type="button" onClick={() => setSpeed(r)} disabled={!!replaying}
              className={`h-8 px-2 rounded-md text-xs border ${rate === r ? 'border-proven bg-proven/20 text-white' : 'border-zinc-800 text-zinc-400'}`}>{r}×</button>
          ))}
        </div>

        {/* tools */}
        <Card className="flex flex-wrap items-center gap-1.5 p-2">
          <ToolBtn on={poseOn && !!track} onClick={() => (track ? togglePose() : void runPose())}>{track ? 'Skeleton' : 'Run pose'}</ToolBtn>
          <span className="w-px h-6 bg-zinc-800 mx-1" />
          {(['pen', 'line', 'arrow', 'circle', 'angle'] as const).map((x) => (
            <ToolBtn key={x} on={tool === x} onClick={() => setTool(tool === x ? 'none' : x)}>{x === 'angle' ? '∠ Angle' : x[0].toUpperCase() + x.slice(1)}</ToolBtn>
          ))}
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} aria-label="colour" />
          ))}
          <ToolBtn on={false} onClick={() => setShapes((s) => s.slice(0, -1))}>Undo</ToolBtn>
          <ToolBtn on={false} onClick={clear}>Clear</ToolBtn>
          <span className="w-px h-6 bg-zinc-800 mx-1" />
          {isCoach && (
            <ToolBtn on={false} onClick={async () => {
              if (!shapes.length) return;
              try { await saveNote({ video_id: video.id, kind: 'drawing', t_start: +t.toFixed(3), shapes, title: `Drawing ${fmtT(t)}` }); setShapes([]); await loadSide(); } catch (e) { setErr((e as Error).message); }
            }}>Save drawing</ToolBtn>
          )}
          {isCoach && (recording
            ? <button type="button" onClick={() => void stopRec()} className="h-8 px-3 rounded-md text-xs font-bold bg-red-600 text-white">■ Stop voice-over</button>
            : <button type="button" onClick={() => void startRec()} disabled={!!replaying} className="h-8 px-3 rounded-md text-xs font-bold border border-red-500/60 text-red-300">● Voice-over</button>)}
        </Card>
        {err && <div className="text-xs text-orange-400">{err}</div>}
        <div className="hidden lg:block text-[10px] text-zinc-600 text-center">Keys: Space play/pause · ←/→ frame (Shift ×10) · 1–4 speed · P skeleton · D pen · L line · R arrow · C circle · A angle · Z undo · Esc stop drawing</div>
        </div>
        <div className="flex flex-col gap-2 lg:h-[calc(100dvh-64px)] lg:overflow-y-auto lg:pr-1">

        <Segmented value={panel} onChange={setPanel} options={[
          { id: 'measure', label: 'Measure' }, { id: 'findings', label: `Findings${ca?.findings.length ? ` ${ca.findings.length}` : ''}` },
          { id: 'ai', label: 'AI analysis' }, { id: 'notes', label: `Notes${notes.length ? ` ${notes.length}` : ''}` },
        ]} />

        {panel === 'measure' && (
          !track ? (
            <Card className="text-sm text-zinc-400 flex flex-col gap-2">
              Run pose to measure this clip: joint angles every frame, each step’s ground contact, where the foot lands vs the hip, knee drive, trunk and left/right.
              <Btn onClick={() => void runPose()}>Run pose on this clip</Btn>
            </Card>
          ) : (
            <>
              <Card>
                <Label>Measured from this clip</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {Object.entries(allNumbers).filter(([k]) => !['duration_s'].includes(k)).map(([k, val]) => {
                    const info = metricInfo(k);
                    return (
                      <div key={k} className="rounded-lg bg-zinc-900 px-2 py-1.5">
                        <div className="text-[10px] text-zinc-500 truncate">{info?.label ?? k.replace(/_/g, ' ')}</div>
                        <div className="text-sm font-bold">{val}{info?.unit ? <span className="text-[10px] text-zinc-500 font-normal"> {info.unit}</span> : ''}</div>
                      </div>
                    );
                  })}
                </div>
                {!heightM && <div className="text-[11px] text-zinc-500 mt-2">Speed needs the athlete’s height — link the clip to an athlete with a height on file.</div>}
              </Card>
              {!!ca?.steps.length && (
                <Card className="p-0 overflow-hidden">
                  <div className="px-3 pt-3"><Label>Steps — tap to go to the frame</Label></div>
                  <table className="w-full text-xs mt-2">
                    <thead className="text-zinc-500"><tr><th className="text-left px-3 py-1">Time</th><th>Foot</th><th>Contact</th><th>Foot ahead</th><th>Knee @ touch</th></tr></thead>
                    <tbody>
                      {ca.steps.map((s, i) => (
                        <tr key={i} onClick={() => jump(s.t)} className="border-t border-zinc-900 active:bg-zinc-900 cursor-pointer text-center">
                          <td className="text-left px-3 py-1.5 font-mono text-sky-300">{fmtT(s.t)}</td>
                          <td className={s.side === 'L' ? 'text-orange-400' : 'text-sky-400'}>{s.side}</td>
                          <td>{s.contactMs != null ? `${s.contactMs} ms` : '—'}</td>
                          <td>{s.footAheadPct != null ? `${s.footAheadPct}%` : '—'}</td>
                          <td>{s.kneeAtStrike != null ? `${s.kneeAtStrike}°` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="px-3 py-2 text-[10px] text-zinc-500">Phone estimates at {track.fps} fps. Film side-on, phone still, whole body in frame for best numbers.</div>
                </Card>
              )}
            </>
          )
        )}

        {panel === 'findings' && (
          !ca ? <Card className="text-sm text-zinc-400">Run pose first — findings come from this clip’s own measurements.</Card>
            : !ca.findings.length ? <Card className="text-sm text-zinc-400">No rule-based flags in this clip. Use the AI analysis for what the numbers can’t see.</Card>
              : ca.findings.map((f) => <FindingCard key={f.key} f={f} onJump={jump} />)
        )}

        {panel === 'ai' && (
          <div className="flex flex-col gap-2">
            <Card className="flex flex-col gap-2">
              <div className="text-xs text-zinc-400">The AI watches this clip and reads its measured numbers, then reports what it sees with timestamps and builds the athlete’s cards.</div>
              <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Focus (optional): e.g. block clearance, arm action, first 3 steps"
                className="h-10 rounded-lg bg-zinc-900 border border-zinc-800 px-3 text-sm" />
              <Btn onClick={() => void analyze()} disabled={aiBusy || !url}>{aiBusy ? 'Analyzing the clip…' : report ? 'Analyze again' : 'Analyze with AI'}</Btn>
            </Card>
            {report && <ReportView r={report} onJump={jump} />}
            {reports.length > 1 && (
              <Card>
                <Label>Earlier analyses</Label>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {reports.map((r) => (
                    <button key={r.id} type="button" onClick={() => setReport(r.report)} className="h-8 px-2 rounded-md border border-zinc-800 text-[11px] text-zinc-300">
                      {new Date(r.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}

        {panel === 'notes' && (
          <div className="flex flex-col gap-2">
            {isCoach && <AddNote onAdd={async (body) => { await saveNote({ video_id: video.id, kind: 'note', t_start: +t.toFixed(3), body }); await loadSide(); }} at={fmtT(t)} />}
            {!notes.length && <Card className="text-sm text-zinc-400">No notes yet. Draw and “Save drawing”, record a voice-over, or add a note at the current frame.</Card>}
            {notes.map((n) => (
              <Card key={n.id} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{n.kind === 'voiceover' ? '🎙 ' : n.kind === 'drawing' ? '✎ ' : '• '}{n.title || n.body || 'Note'}</div>
                  <div className="text-[11px] text-zinc-500">
                    {n.t_start != null ? `at ${fmtT(Number(n.t_start))}` : ''}{n.duration_ms ? ` · ${Math.round(n.duration_ms / 1000)} s` : ''}{n.kind === 'note' && n.title ? ` · ${n.body}` : ''}
                  </div>
                </div>
                {n.kind === 'voiceover' && (replaying === n.id
                  ? <Btn kind="ghost" className="h-8 text-xs" onClick={stopReplay}>Stop</Btn>
                  : <Btn className="h-8 text-xs" onClick={() => void playVoice(n)}>Play</Btn>)}
                {n.kind !== 'voiceover' && n.t_start != null && (
                  <Btn kind="ghost" className="h-8 text-xs" onClick={() => { jump(Number(n.t_start)); if (n.shapes) setShapes(n.shapes); }}>Show</Btn>
                )}
                {n.author_profile_id === me.profileId && (
                  <button type="button" className="text-[11px] text-zinc-500 px-1" onClick={async () => { if (confirm('Delete this note?')) { try { await deleteNote(n); await loadSide(); } catch (e) { setErr((e as Error).message); } } }}>✕</button>
                )}
              </Card>
            ))}
          </div>
        )}
        </div>
      </div>
    </div>
  );
}

function ToolBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`h-8 px-2.5 rounded-md text-xs font-semibold border ${on ? 'border-proven bg-proven/25 text-white' : 'border-zinc-800 text-zinc-300'}`}>
      {children}
    </button>
  );
}

function TimeChips({ times, onJump }: { times: number[]; onJump: (t: number) => void }) {
  if (!times.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {times.slice(0, 8).map((x, i) => (
        <button key={i} type="button" onClick={() => onJump(x)} className="h-7 px-2 rounded-md bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-sky-300">▶ {fmtT(x)}</button>
      ))}
    </div>
  );
}

function FindingCard({ f, onJump }: { f: Finding; onJump: (t: number) => void }) {
  return (
    <Card className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <div className="flex-1 text-sm font-bold">{f.name}</div>
        <span className={`text-[10px] px-2 py-0.5 rounded-full border ${SEV[f.severity]}`}>{f.severity}</span>
      </div>
      <div className="text-xs text-zinc-300"><b>{f.value}</b> {f.unit} <span className="text-zinc-500">· target {f.threshold}</span></div>
      <div className="text-[11px] text-zinc-500">{f.note}</div>
      <TimeChips times={f.times} onJump={onJump} />
    </Card>
  );
}

function ReportView({ r, onJump }: { r: VideoReport; onJump: (t: number) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Card className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <Label>AI analysis</Label>
          <span className="ml-auto text-[10px] text-zinc-500">{r.movement} · {r.phase?.replace('_', ' ')}{r.watched_video === false ? ' · numbers only' : ' · watched the clip'}</span>
        </div>
        <div className="text-sm leading-relaxed">{r.summary}</div>
        {r.film_quality && r.film_quality.toLowerCase() !== 'good' && <div className="text-[11px] text-orange-300">Filming: {r.film_quality}</div>}
      </Card>
      {r.findings?.map((f, i) => (
        <Card key={i} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <div className="flex-1 text-sm font-bold">{f.title}</div>
            <span className={`text-[10px] px-2 py-0.5 rounded-full border ${SEV[f.severity] ?? SEV.watch}`}>{f.severity}</span>
          </div>
          <div className="text-xs text-zinc-200"><span className="text-zinc-500">Seen: </span>{f.seen}</div>
          {f.numbers && <div className="text-xs text-zinc-300"><span className="text-zinc-500">Numbers: </span>{f.numbers}</div>}
          {f.cause && <div className="text-xs text-zinc-300"><span className="text-zinc-500">Why: </span>{f.cause}</div>}
          {!!f.cues?.length && <div className="flex flex-wrap gap-1">{f.cues.map((c) => <span key={c} className="text-[11px] px-2 py-0.5 rounded-full bg-proven/15 text-sky-200">“{c}”</span>)}</div>}
          {!!f.drills?.length && <div className="text-[11px] text-zinc-400">Drills: {f.drills.join(' · ')}</div>}
          <TimeChips times={f.times_s ?? []} onJump={onJump} />
        </Card>
      ))}
      {!!r.strengths?.length && (
        <Card>
          <Label>What’s good</Label>
          <ul className="mt-1 flex flex-col gap-1">
            {r.strengths.map((s, i) => (
              <li key={i} className="text-xs text-zinc-300">
                <b className="text-emerald-300">{s.title}</b> — {s.evidence}
                {s.time_s != null && <button type="button" onClick={() => onJump(s.time_s!)} className="ml-1 font-mono text-sky-300">▶ {fmtT(s.time_s)}</button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {reportCards(r).map((c) => <CardView key={c.key} c={c} />)}
      {r.next_film && <Card className="text-xs text-zinc-400"><b className="text-zinc-200">Film next: </b>{r.next_film}</Card>}
    </div>
  );
}

function AddNote({ onAdd, at }: { onAdd: (body: string) => Promise<void>; at: string }) {
  const [s, setS] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card className="flex gap-2 items-center p-2">
      <input value={s} onChange={(e) => setS(e.target.value)} placeholder={`Note at ${at}…`} className="flex-1 h-10 rounded-lg bg-zinc-900 border border-zinc-800 px-3 text-sm" />
      <Btn className="h-10" disabled={!s.trim() || busy} onClick={async () => { setBusy(true); try { await onAdd(s.trim()); setS(''); } finally { setBusy(false); } }}>Add</Btn>
    </Card>
  );
}
