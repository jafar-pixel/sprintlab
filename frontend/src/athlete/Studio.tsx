// PROVEN Video Analysis Studio — the coach's analysis tool for ANY clip.
// No assessment or athlete profile needed. Frame-by-frame, slow motion, pose skeleton
// with joint angles, measured steps (contact time, foot placement, knee at touchdown),
// findings with the times to look at, drawing tools, voice-over telestration,
// notes, and an AI analysis that watches the clip and reads its numbers.

import { createPortal } from 'react-dom';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { YARD as LANE_YARD, implausible, laneChecks, laneDefault, levelLane, onLane } from './lane';
import { BASE_DRILLS, clipName, drillName, isRunningClip, loadGrids, seedGrids, type RefGrid, listVideos, loadPose, savePhoneAnalysis, updateVideo, videoUrl } from './api';
import { athleteVideos } from './profile';

const LabView = lazy(() => import('./LabView'));
import type { AthleteRow, Me, Video } from './api';
import { fitLane, GRADE_TEXT, type Mark } from './lanecal';
import { SETUPS, NO_GRID, setupById, setupForDrill } from './testSetups';
import { drawTestGrid } from './gridOverlay';
import { joinRun, measureTest, type RunPart } from './testMeasure';
import { greyFrame, loadStations, packGrey, saveStation, shiftMarks, unpackGrey, viewMatch, type Station } from './station';
import { SERVER_MODEL, serverReachable, trackClipServer } from './serverPose';
import { groundTrack, shiftAt, toGround, toScreen, trackCamera } from './camera';
import { analyzeClip, cameraFollows, manualStep, mergeSteps, scaleFrom, stepsOf, strideOf, travelDirection } from './analysis';
import { followsInWindow, runWindow } from './steps';
import { ZONE_DEFS, type ZoneCut, zoneRange, zoneStats, zoneWindows, zonesFor } from './zones';
import type { Finding, Step, StrideSummary } from './analysis';
import { EMPTY_TIMING, VIEW_MODES, darkStage, drawCoM, drawGates, drawGrid, drawStyled, speedSeries, timingOf } from './labtools';
import type { Timing, TimingResult, ViewMode } from './labtools';
import { CardView } from './Cards';
import { COLORS, drawShape } from './draw';
import { parseHeight } from '../proven/analysis';
import { saveHeight } from './studio';
import { createAthlete } from './admin';
import { YARD, aiCalibrate, describe as describeCand, drawCone, grabFrame, standOnLine, virtualCones, xPerMeter } from './calibrate';
import type { CalCandidate, Pt as CalPt } from './calibrate';
import { armsAt, MOVE_NAME, recognize, type Movement } from './movement';
import { followPath, followZoom, type FollowPath } from './follow';
import { MarkButton, MarkChips, MarkForm } from './marks';
import { DRAW } from './drawScale';
import { isMark, type MarkData } from './markData';
import { anglesOf, drawPose, measure, poseAt, repick, trackClip } from './pose';
import type { Seed } from './pose';
import { addLock, drawBones, drawTag, isLock, loadPeople, numberPeople, personAt, removeLock, savePeople, updatePerson } from './people';
import type { ClipPerson } from './people';
import type { PoseTrack } from './pose';
import { assignVideo, deleteNote, heightFor, listNotes, listReports, reportCards, cardGateNote, runReport, saveNote, saveVoiceover, voiceUrl } from './studio';
import type { SavedReport, Shape, TimelineEvent, Tool, VideoNote, VideoReport } from './studio';
import { metricInfo } from './metrics';
import { ArrowLeftRight, Box, ChevronDown, CirclePlay, Crosshair, DraftingCompass, Grid3x3, Maximize, MoreHorizontal, Pause, PenLine, PersonStanding, Play, Share, SkipBack, SkipForward, User } from 'lucide-react';
import { AiCoachingCard, MetricsCard, NextStepsCard } from './AnalysisCards';
import { Btn, Card, Label, Segmented, fmtDate } from './ui';

type Panel = 'measure' | 'findings' | 'ai' | 'notes';
const fmtT = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const SEV: Record<string, string> = { priority: 'bg-red-500/20 text-red-300 border-red-500/40', fix: 'bg-orange-500/15 text-orange-300 border-orange-500/40', watch: 'bg-sky-500/10 text-[#FF9A4A] border-sky-500/30' };

/** `embedded`: drawn inside the Performance Workspace (Analysis tab) instead of over the whole screen. `onPickClip`: the clip menu. */
/** The analysis screen in named parts, for the Command Center to place in its docks. */
export type StudioParts = Record<'titleEl' | 'actionsEl' | 'labEl' | 'newAthEl' | 'toolsRail' | 'clipHeader' | 'drawBar' | 'moreBar' | 'stageEl' | 'compareBar' | 'poseMsgEl' | 'playbackEl' | 'timelineEl' | 'choicesEl' | 'errEl' | 'summaryCards' | 'peopleEl' | 'noTrackMeasure' | 'zonesEl' | 'numbersEl' | 'testEl' | 'strideEl' | 'stepsTableEl' | 'findingsEl' | 'aiEl' | 'notesEl' | 'sprintTimingCard' | 'metricsCard' | 'aiCard' | 'nextSteps', React.ReactNode> & {
  hasTrack: boolean; running: boolean; movement: Movement; follow: FollowPath | null; trackedFrom: number | null; runPose: () => void; findingsCount: number; notesCount: number; fps: number; poseModel: string | null; calibrated: boolean; laneGrade: string | null; scaleSource: string | null;
  url: string | null; t: number; dur: number; steps: Step[]; allSteps: Step[]; jump: (s: number) => void; numbers: Record<string, number>; stride: StrideSummary | null; playing: boolean; title: string; athleteId: string | null; lanes: number; follows: boolean; heightM: number | null; manualSteps: boolean;
};
export function Studio({ me, video, athletes, onClose, onChanged, onAthleteCreated, embedded = false, onPickClip, workspace }: { me: Me; video: Video; athletes: AthleteRow[]; onClose: () => void; onChanged?: () => void; onAthleteCreated?: () => void; embedded?: boolean; onPickClip?: () => void; workspace?: (p: StudioParts) => React.ReactNode }) {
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

  // rename the clip / set its drill
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(video.title ?? '');
  const [drillDraft, setDrillDraft] = useState(video.drill ?? BASE_DRILLS[0].key);
  const [shownName, setShownName] = useState(clipName(video.title, video.drill));
  const saveName = async () => {
    try {
      await updateVideo(video.id, { title: nameDraft.trim() || null, drill: drillDraft });
      setShownName(nameDraft.trim() || drillName(drillDraft)); setEditing(false); onChanged?.();
    } catch (e) { setErr((e as Error).message); }
  };

  // pose + numbers
  const [track, setTrack] = useState<PoseTrack | null>(null);
  const [poseOn, setPoseOn] = useState(true);
  const [poseMsg, setPoseMsg] = useState<string | null>(null);
  const [needPose, setNeedPose] = useState(false);
  const [heightM, setHeightM] = useState<number | null>(null);
  const [athleteId, setAthleteId] = useState<string | null>(video.athlete_id);
  const [newAth, setNewAth] = useState<{ first: string; last: string } | null>(null);
  useEffect(() => { void heightFor(athleteId).then(setHeightM); }, [athleteId]);
  const m = useMemo(() => (track ? measure(track, heightM) : null), [track, heightM]);
  // Everything measured on the ground: the pose with the camera's pan taken out (a still camera changes nothing).
  const mv: Movement = useMemo(() => recognize(track), [track]);
  // Follow zoom: keep a far-away athlete big in the picture.
  const fpath = useMemo(() => followPath(track), [track]);
  const [followOn, setFollowOn] = useState(true);
  const viewS = useRef<{ s: number; x: number; y: number }>({ s: 1, x: 0, y: 0 });
  /** First moment the athlete is tracked: steps before it are not counted. */
  const trackedFrom = useMemo(() => { const f = track?.frames.find((x) => x.k); return f ? f.t : null; }, [track]);
  const running = mv.kind === 'unknown' ? isRunningClip(video.drill) : mv.kind === 'run';
  // Name an unnamed clip from what the athlete is doing (once the pose is read). The coach can still rename it.
  const named = useRef(false);
  useEffect(() => {
    if (named.current || !isCoach || mv.kind === 'unknown') return;
    if (clipName(video.title, video.drill) !== 'Clip') return;
    named.current = true;
    const title = MOVE_NAME[mv.kind];
    void updateVideo(video.id, { title }).then(() => { setShownName(title); onChanged?.(); }).catch(() => { named.current = false; });
  }, [mv.kind, isCoach, video.id, video.title, video.drill, onChanged]);
  const gtrack = useMemo(() => (track ? groundTrack(track) : null), [track]);
  const ca = useMemo(() => (running && gtrack && m ? analyzeClip(gtrack, m) : null), [running, gtrack, m]);
  // Follow the camera once per clip: how far the background slides each frame (people masked out).
  const [camP, setCamP] = useState<number | null>(null);
  useEffect(() => {
    if (!running || !track || !url || track.camera?.x || camP != null) return;
    let live3 = true;
    setCamP(0);
    void trackCamera(url, track, (p) => live3 && setCamP(p))
      .then((c) => { if (live3) setTrack((cur) => (cur && !cur.camera?.x ? { ...cur, camera: c } : cur)); })
      .catch(() => undefined)
      .finally(() => live3 && setCamP(null));
    return () => { live3 = false; setCamP(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, url]);
  // steps & stride: auto touchdowns + coach edits, scaled by a calibration line or the athlete's height
  const [calib, setCalib] = useState<{ pts: [[number, number], [number, number]]; meters: number; marks?: Mark[] } | null>(null);
  // the test this clip is measured against (PROVEN Measurement Rules): from the clip's test, or picked
  const [setupId, setSetupId] = useState<string | null>(() => setupForDrill(video.drill)?.id ?? null);
  const setup = useMemo(() => setupById(setupId), [setupId]);
  const [refGrids, setRefGrids] = useState<RefGrid[]>([]);
  useEffect(() => { let on = true; setRefGrids([]); if (setupId) void seedGrids().then(() => loadGrids(setupId)).then((g) => on && setRefGrids(g)); return () => { on = false; }; }, [setupId]);
  // the lane's real-world fit: every cone the coach tapped, perspective included
  // A lane from the old two-tap tools (fewer than 5 cones) breaks the rules for every clip: no times or distances from it.
  const legacyLane = !!calib && (!calib.marks || calib.marks.length < 5);
  /** Timing lines and times only on a real lane (every cone): never from the old two-tap tools. */
  const realLane = !!calib && !!calib.marks && calib.marks.length >= 5;
  const laneFit = useMemo(() => (calib ? fitLane(calib.marks?.length ? calib.marks : [{ x: calib.pts[0][0], y: calib.pts[0][1], m: 0 }, { x: calib.pts[1][0], y: calib.pts[1][1], m: calib.meters }]) : null), [calib]);
  type StepEdits = { added: { t: number; side: 'L' | 'R'; x?: number; y?: number }[]; removed: number[]; manualOnly?: boolean };
  const [stepEdits, setStepEdits] = useState<StepEdits>({ added: [], removed: [] });
  const [counting, setCounting] = useState(false);
  const [nextSide, setNextSide] = useState<'L' | 'R'>('L');
  const [showSteps, setShowSteps] = useState(true);
  const [calibrating, setCalibrating] = useState(false);
  /** Line just drawn for calibration, waiting for its real length. */
  const [calLine, setCalLine] = useState<Shape | null>(null);
  const [oldCalib, setOldCalib] = useState(false);
  const [calMeters, setCalMeters] = useState('');
  // AI auto-calibrate · stand-on-line · virtual cones
  const [aiCands, setAiCands] = useState<CalCandidate[] | null>(null);
  const [aiIdx, setAiIdx] = useState(0);
  const [calBusy, setCalBusy] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [stand, setStand] = useState<{ step: 'start' | 'finish'; start?: CalPt } | null>(null);
  const [standMarks, setStandMarks] = useState<{ start: CalPt; finish: CalPt } | null>(null);
  const [showCones] = useState(false); // the lane replaced the virtual cones
  const [coneStep, setConeStep] = useState(5);
  const [coneX, setConeX] = useState<number | null>(null);
  const coneDrag = useRef(false);
  /** The Calibrate panel: every way to calibrate in one place. */
  const [calOpen, setCalOpen] = useState(false);
  const [heightText, setHeightText] = useState('');
  const [aiPrev, setAiPrev] = useState<typeof calib>(null);
  const steps = useMemo(() => (track && ca ? mergeSteps(ca.steps, stepEdits.added.map((a) => manualStep(gtrack!, a.t, a.side, a.x != null && a.y != null ? { x: a.x, y: a.y } : null)), stepEdits.removed, stepEdits.manualOnly) : []), [track, ca, stepEdits]);
  // a panning / following camera: footprints only at their moment, and no step lengths (the ground moves in the picture)
  // with the camera path known the pan is taken out, so the ground stays put and lengths can be measured
  // The run inside the clip, found from the footsteps (short contacts, close together) — no lane needed, any athlete.
  const runWin = useMemo(() => runWindow(steps), [steps]);
  const follows = useMemo(() => (track && !track.camera?.x ? cameraFollows(track, steps) || !!track.camera?.moving || (!!runWin && followsInWindow(track, runWin[0], runWin[1])) : false), [track, steps, runWin]);
  const [laneTilt, setLaneTilt] = useState(0); // how far the finish tap was off level (camera not side-on)
  const scale = useMemo(() => { if (legacyLane) return null; const sc = gtrack ? scaleFrom(gtrack, calib, heightM) : null; return sc && calib && laneFit ? { ...sc, toM: laneFit.toM } : sc; }, [gtrack, calib, heightM, laneFit, legacyLane]);
  // Checks before any distance is shown: a usable lane, and results a human can produce.
  const laneCk = useMemo(() => (gtrack && calib ? laneChecks(gtrack, { start: calib.pts[0], finish: calib.pts[1], meters: calib.meters }, laneTilt, heightM) : []), [gtrack, calib, laneTilt, heightM]);
  const testRes = useMemo(() => (gtrack && setup ? measureTest(gtrack, laneFit, setup, steps) : null), [gtrack, laneFit, setup, steps]);
  // Joint numbers (knee, hip, trunk) are measured inside the test — first event to last — not over the whole clip.
  const testWin = useMemo(() => (testRes && testRes.times.length >= 2 ? [Math.min(...testRes.times.map((x) => x.t)), Math.max(...testRes.times.map((x) => x.t))] as [number, number] : null), [testRes]);
  // Step count, step and stride length, step rate: only the steps inside the test once it is measured.
  // Before the test is measured, the run found from the footsteps: standing and walking are never counted.
  const win = testWin ?? runWin;
  const testSteps = useMemo(() => (win ? steps.filter((x) => x.manual || (x.t >= win[0] - 0.05 && x.t <= win[1] + 0.05)) : steps), [steps, win]);
  const stride = useMemo(() => (gtrack ? strideOf(gtrack, testSteps, follows ? null : scale) : null), [gtrack, testSteps, scale, follows]);
  const mTest = useMemo(() => (gtrack && win ? measure({ ...gtrack, frames: gtrack.frames.map((f) => (f.t >= win[0] && f.t <= win[1] ? f : { ...f, k: null })) }, heightM) : null), [gtrack, win, heightM]);
  // ── several cameras, one run: the other cameras' clips of the same rep ──
  const [joinIds, setJoinIds] = useState<string[]>([]);
  const [joinPick, setJoinPick] = useState<Video[] | null>(null);
  const [joinParts, setJoinParts] = useState<{ id: string; part: RunPart | null; why?: string }[]>([]);
  useEffect(() => {
    let on = true;
    void Promise.all(joinIds.map(async (id) => {
      try {
        const [tr, ns] = await Promise.all([loadPose(id), listNotes(id)]);
        const c = ns.find((x) => x.title === '__calibration');
        let marks: Mark[] = [];
        try { const j = JSON.parse(c?.body ?? ''); marks = Array.isArray(j.marks) ? j.marks : []; } catch { /* old lane */ }
        if (!tr) return { id, part: null, why: 'no pose yet: open it in Studio once' };
        if (marks.length < 5) return { id, part: null, why: 'its lane needs 5+ cones' };
        const g = groundTrack(tr), fit = fitLane(marks)!;
        return { id, part: { tr: g, fit, steps: stepsOf(g), label: `clip ${id.slice(0, 4)}` } };
      } catch (e) { return { id, part: null, why: (e as Error).message }; }
    })).then((x) => on && setJoinParts(x));
    return () => { on = false; };
  }, [joinIds]);
  const joined = useMemo(() => {
    if (!setup || !gtrack || !laneFit || !joinParts.length || joinParts.some((p) => !p.part)) return null;
    const parts: RunPart[] = [{ tr: gtrack, fit: laneFit, steps, label: 'this clip' }, ...joinParts.map((p) => p.part!)];
    parts.sort((a, b) => Math.min(...a.fit.residuals.map((r) => r.m)) - Math.min(...b.fit.residuals.map((r) => r.m)));
    return joinRun(parts, setup);
  }, [setup, gtrack, laneFit, steps, joinParts]);
  const saveJoin = (ids: string[]) => { setJoinIds(ids); void replaceHidden('__join', { body: JSON.stringify(ids) }).catch((e) => setErr((e as Error).message)); };
  const openJoin = async () => {
    try {
      const all = await listVideos(me, 'all');
      setJoinPick(all.filter((v) => v.id !== video.id && v.drill === video.drill && (!video.athlete_id || v.athlete_id === video.athlete_id)));
    } catch (e) { setErr((e as Error).message); }
  };
  const laneIssue = laneCk.find((c) => c.level === 'error')?.message ?? (stride ? implausible(stride) : null);
  const laneWarn = laneCk.filter((c) => c.level === 'warn').map((c) => c.message);
  const allNumbers = useMemo(() => {
    const out: Record<string, number> = { ...(m ?? {}), ...(mTest ?? {}), ...(ca?.numbers ?? {}) };
    if (stride && stride.count) {
      out.steps = stride.count;
      if (stride.stepRateHz != null) out.step_rate_hz = stride.stepRateHz;
      if (stride.stepM != null) out.step_length_m = stride.stepM;
      if (stride.strideM != null) out.stride_length_m = stride.strideM;
      if (stride.strideL != null) out.stride_left_m = stride.strideL;
      if (stride.strideR != null) out.stride_right_m = stride.strideR;
      if (stride.speedMs != null) out.speed_from_steps_ms = stride.speedMs;
    }
    return out;
  }, [m, mTest, ca, stride]);
  const angles = useMemo(() => (track ? anglesOf(track) : []), [track]);

  // drawing
  const [tool, setTool] = useState<Tool>('none');
  const [color, setColor] = useState(COLORS[0]);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const live = useRef<Shape | null>(null);

  // notes, reports, voice-over
  const [notes, setNotes] = useState<VideoNote[]>([]);
  useEffect(() => { const n = notes.find((x) => x.title === '__join'); try { setJoinIds(n?.body ? JSON.parse(n.body) : []); } catch { setJoinIds([]); } }, [notes]);
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [panel, setPanel] = useState<Panel>('measure');
  // SprintLab features
  const [viewMode, setViewMode] = useState<ViewMode>(() => { try { return (localStorage.getItem('proven.viewmode') as ViewMode) || 'video'; } catch { return 'video'; } });
  const pickMode = (m: ViewMode) => { setViewMode(m); setPoseOn(true); try { localStorage.setItem('proven.viewmode', m); } catch { /* ignore */ } };
  const [showCoM, setShowCoM] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [drawOpen, setDrawOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState({ s: 1, x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number } | null>(null);
  const [timing, setTiming] = useState<Timing>(EMPTY_TIMING);
  const [placing, setPlacing] = useState<'start' | 'finish' | null>(null);
  // The lane: one calibration. Tap START, tap FINISH, enter the distance; same marks are the timing lines.
  const [laneStep, setLaneStep] = useState<null | 'start' | 'finish' | 'distance' | 'cones'>(null);
  const [laneTaps, setLaneTaps] = useState<{ start?: [number, number]; finish?: [number, number] }>({});
  const [laneCones, setLaneCones] = useState<Mark[]>([]);
  const [coneTap, setConeTap] = useState<[number, number] | null>(null);
  const [coneDist, setConeDist] = useState('');
  const [laneDist, setLaneDist] = useState(() => { const d = laneDefault(video.title || drillName(video.drill)); return { value: String(d.value), unit: d.unit }; });
  // Coaches on a computer/tablet open clips in the SprintLab workspace; athletes keep the Studio.
  const [lab, setLabState] = useState(() => { if (embedded || me.role === 'athlete' || window.innerWidth < 900) return false; try { return localStorage.getItem('proven.studio.mode') === 'lab'; } catch { return false; } });
  const setLab = (on: boolean) => { setLabState(on); try { localStorage.setItem('proven.studio.mode', on ? 'lab' : 'studio'); } catch { /* ignore */ } };
  const visibleNotes = useMemo(() => notes.filter((n) => !n.title?.startsWith('__')), [notes]);
  const marks = useMemo(() => visibleNotes.filter(isMark), [visibleNotes]);
  const [marking, setMarking] = useState(false);
  // ── Speed Development zones: every sprint number belongs to a zone (0–10 m, 10–30 m, …) ──
  const [zoneCuts, setZoneCuts] = useState<ZoneCut[]>([]);
  useEffect(() => { const n = notes.find((x) => x.title === '__zones'); try { setZoneCuts(n?.body ? JSON.parse(n.body).cuts ?? [] : []); } catch { setZoneCuts([]); } }, [notes]);
  const zonePlan = useMemo(() => zonesFor(setup), [setup]);
  const laneOk = !legacyLane && !!laneFit && laneFit.n >= 5 && laneFit.grade !== 'check';
  const zoneWins = useMemo(() => zoneWindows({ plan: zonePlan, tr: gtrack, fit: laneOk ? laneFit : null, setup, run: runWin, cuts: zoneCuts }), [zonePlan, gtrack, laneOk, laneFit, setup, runWin, zoneCuts]);
  const zoneDir = useMemo(() => (gtrack ? travelDirection(gtrack) : 0), [gtrack]);
  const zoneNums = useMemo(() => (gtrack ? zoneWins.map((z) => zoneStats(gtrack, steps, z, zoneDir, laneOk)) : []), [gtrack, zoneWins, steps, zoneDir, laneOk]);
  const markZone = (m: number) => {
    const tt = +(vRef.current?.currentTime ?? t).toFixed(3);
    const next = [...zoneCuts.filter((c) => Math.abs(c.m - m) > 0.01), { m, t: tt }].sort((a, b) => a.m - b.m);
    setZoneCuts(next);
    void replaceHidden('__zones', { body: JSON.stringify({ cuts: next }) }).catch((e) => setErr((e as Error).message));
  };
  const clearZones = () => { setZoneCuts([]); void replaceHidden('__zones', { body: JSON.stringify({ cuts: [] }) }).catch((e) => setErr((e as Error).message)); };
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
    void loadPose(video.id).then((s) => { if (!live2) return; if (s) setTrack((cur) => cur ?? s); else setNeedPose(true); });
    void loadSide();
    return () => { live2 = false; };
  }, [video.id, video.storage_path, loadSide]);

  useEffect(() => {
    const c = notes.find((n) => n.title === '__calibration');
    const line = c?.shapes?.[0];
    // Only a saved calibration replaces the one on screen (a failed save keeps the line the coach just drew).
    if (c) {
      const a = line?.pts?.[0], b = line?.pts?.[line.pts.length - 1];
      // Only a lane counts: two ground marks, side by side and level. An old vertical or diagonal
      // calibration (from the earlier tools) is set aside, not used to measure.
      const isLane = !!a && !!b && Math.abs(b[0] - a[0]) >= 0.15 && Math.abs(b[1] - a[1]) <= 0.02;
      let meters = Number(c.body), marks: Mark[] | undefined;
      if (!Number.isFinite(meters)) { try { const j = JSON.parse(c.body ?? ''); meters = Number(j.meters); marks = Array.isArray(j.marks) ? j.marks : undefined; if (typeof j.setup === 'string' && setupById(j.setup)) setSetupId(j.setup); } catch { meters = 0; } }
      setOldCalib(!!a && !!b && meters > 0 && !isLane);
      setCalib(isLane && meters > 0 ? { pts: [a!, b!], meters, marks } : null);
      setStationNote(null);
    }
    const st = notes.find((n) => n.title === '__steps');
    try { setStepEdits(st?.body ? JSON.parse(st.body) : { added: [], removed: [] }); } catch { setStepEdits({ added: [], removed: [] }); }
  }, [notes]);
  const replaceHidden = async (title: string, row: Partial<VideoNote>) => {
    for (const n of notes.filter((x) => x.title === title)) { try { await deleteNote(n); } catch { /* not ours */ } }
    await saveNote({ video_id: video.id, kind: 'note', title, visible_to_athlete: true, ...row });
    await loadSide();
  };
  const saveSteps = async (next: StepEdits) => {
    setStepEdits(next);
    try { await replaceHidden('__steps', { body: JSON.stringify(next) }); } catch (e) { setErr((e as Error).message); }
  };
  const addStep = (side: 'L' | 'R') => { const tt = +(vRef.current?.currentTime ?? t).toFixed(3); void saveSteps({ ...stepEdits, added: [...stepEdits.added.filter((a) => Math.abs(a.t - tt) > 0.02), { t: tt, side }] }); };
  const removeStep = (st: { t: number; manual?: boolean }) => void saveSteps(st.manual
    ? { ...stepEdits, added: stepEdits.added.filter((a) => Math.abs(a.t - st.t) > 0.02) }
    : { ...stepEdits, removed: [...stepEdits.removed, st.t] });

  /** Coach taps the athlete to follow (groups, starts with several sprinters, bystanders). */
  const [picking, setPicking] = useState(false);
  const canEditClip = isCoach || video.uploaded_by === me.profileId;
  /** Everyone in the clip, numbered; focusNo = the one being analysed. */
  const [people, setPeople] = useState<ClipPerson[]>([]);
  const [focusNo, setFocusNo] = useState<number | null>(null);
  // Everyone is numbered on the PROVEN server right after upload. Opening a clip just loads them.
  // If the server hasn't got to this clip yet, wait for it briefly; if it's off, number them here.
  const [peopleWait, setPeopleWait] = useState(false);
  const usePeople = (ps: ClipPerson[]) => {
    setPeople(ps);
    const locked = ps.filter((p) => isLock(p) && p.lockState === 'done' && p.track.frames.length);
    const auto = ps.filter((p) => !isLock(p));
    const mine = locked.find((p) => p.athleteId === (athleteId ?? video.athlete_id)) ?? locked[0]
      ?? auto.find((p) => p.athleteId && p.athleteId === video.athlete_id) ?? auto.find((p) => p.review) ?? auto[0];
    if (mine) { setFocusNo(mine.no); setTrack(mine.track); setPoseOn(true); }
  };
  useEffect(() => {
    let live2 = true;
    let tries = 0;
    const check = async () => {
      const ps = await loadPeople(video.id);
      if (!live2) return;
      if (ps.length) { setPeopleWait(false); usePeople(ps); return; }
      if (tries++ < 9) { setPeopleWait(true); timer = window.setTimeout(() => void check(), 10_000); return; }
      setPeopleWait(false); setPhoneFallback(true); // server is off or busy: do it on this device
    };
    let timer = window.setTimeout(() => void check(), 0);
    return () => { live2 = false; window.clearTimeout(timer); };
  }, [video.id]);
  const [phoneFallback, setPhoneFallback] = useState(false);
  // ── pick & lock: the coach taps the athletes to follow; the server follows only them ──
  const [lockAsk, setLockAsk] = useState<{ seed: Seed; athleteId: string; newAth: { first: string; last: string; ft: string; inch: string } | null } | null>(null);
  const [lockBusy, setLockBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [extraAthletes, setExtraAthletes] = useState<AthleteRow[]>([]);
  const roster = useMemo(() => [...athletes, ...extraAthletes.filter((x) => !athletes.some((a) => a.id === x.id))], [athletes, extraAthletes]);
  const locks = people.filter(isLock);
  const lockPending = locks.some((p) => p.lockState === 'pending');
  // One plain status line under the video while the clip is being read (nothing over the video).
  const busyText = poseMsg
    ?? (lockPending ? 'Locking on to the athlete… the skeleton appears when it’s done'
      : peopleWait && !people.length ? 'Finding everyone in the clip…'
      : camP != null ? `Following the camera… ${Math.round(camP * 100)}%` : null);
  const autoPeople = people.filter((p) => !isLock(p));
  const shownPeople = locks.length && !showAll ? locks.filter((p) => p.lockState === 'done') : people.filter((p) => !isLock(p) || p.lockState === 'done');
  const [lockedAsk, setLockedAsk] = useState<string | null>(null);
  const confirmLock = async () => {
    if (!lockAsk) return;
    setLockBusy(true);
    try {
      let id = lockAsk.athleteId;
      if (lockAsk.newAth) {
        const n = lockAsk.newAth;
        const inches = (parseInt(n.ft || '0', 10) || 0) * 12 + (parseInt(n.inch || '0', 10) || 0);
        const a = await createAthlete(me, { first_name: n.first, last_name: n.last } as Parameters<typeof createAthlete>[1], inches > 36 ? inches : null);
        setExtraAthletes((xs) => [...xs, a]); onAthleteCreated?.();
        id = a.id;
      }
      if (!id) return;
      await addLock(video.id, id, lockAsk.seed, people);
      if (!video.athlete_id && !athleteId) { try { await assignVideo(video, id); setAthleteId(id); onChanged?.(); } catch { /* the lock still runs */ } }
      setLockAsk(null); setShowAll(false);
      const who = roster.find((x) => x.id === id);
      setLockedAsk(who ? `${who.first_name} ${who.last_name}`.trim() : 'the athlete');
      setPeople(await loadPeople(video.id));
    } catch (e) { setErr((e as Error).message); } finally { setLockBusy(false); }
  };
  const unlock = async (no: number) => {
    try { await removeLock(video.id, no); const ps = await loadPeople(video.id); setPeople(ps); if (focusNo === no) usePeople(ps); } catch (e) { setErr((e as Error).message); }
  };
  // while the server is locking on, check every few seconds and show the result as soon as it lands
  useEffect(() => {
    if (!lockPending) return;
    let on = true;
    const id = window.setInterval(async () => {
      const ps = await loadPeople(video.id);
      if (!on) return;
      if (!ps.some((p) => isLock(p) && p.lockState === 'pending')) { usePeople(ps); setShowAll(false); } else setPeople(ps);
    }, 5000);
    return () => { on = false; window.clearInterval(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockPending, video.id]);
  const nameOf = (p: ClipPerson) => {
    const a = p.athleteId ? roster.find((x) => x.id === p.athleteId) : null;
    if (isLock(p)) return a ? `${a.first_name}` : 'Locked';
    return a ? `#${p.no} ${a.first_name}` : `#${p.no}`;
  };
  const usePoseTrack = async (tr: PoseTrack) => {
    setTrack(tr); setPoseOn(true); setPoseMsg(null);
    if (canEditClip) {
      try { await savePhoneAnalysis(me, { id: video.id, athlete_id: athleteId }, tr, measure(tr, heightM)); onChanged?.(); } catch { /* numbers still shown */ }
    }
  };
  /** Number everyone from a fresh pose pass and keep them with the clip. */
  const keepPeople = async (tr: PoseTrack) => {
    if (!tr.people?.length) return;
    if (people.some((p) => p.engine === 'server')) return; // the server's numbering is better; keep it
    // Look again right now: the server's numbers may have loaded while this device was analysing.
    // Never replace the server's numbering with this device's rougher one.
    const fresh = await loadPeople(video.id);
    if (fresh.some((p) => p.engine === 'server')) { usePeople(fresh); return; }
    const ps = numberPeople(tr.people, tr.fps, tr.w, tr.h, tr.model);
    // keep names/choices the coach already made for the same numbers
    const prev = new Map(people.map((p) => [p.no, p]));
    ps.forEach((p) => { const o = prev.get(p.no); if (o) { p.athleteId = o.athleteId; p.namedBy = o.namedBy; p.review = o.review; p.hidden = o.hidden; } });
    setPeople(ps);
    // which number is the athlete the auto-pick followed?
    const i = tr.frames.findIndex((f) => f.k);
    const hit = i >= 0 ? ps.find((p) => p.track.frames[i]?.k && Math.abs(p.track.frames[i]!.k![69] - tr.frames[i].k![69]) < 0.01) : undefined;
    setFocusNo(hit?.no ?? null);
    if (canEditClip) { try { await savePeople(video.id, ps); } catch (e) { setErr(`People found but not saved: ${(e as Error).message}`); } }
  };
  const focusPerson = async (p: ClipPerson) => {
    setFocusNo(p.no);
    await usePoseTrack(p.track);
    if (p.athleteId && p.athleteId !== athleteId && isCoach) setAthleteId(p.athleteId);
  };
  const changePerson = async (no: number, patch: Partial<Pick<ClipPerson, 'athleteId' | 'review' | 'hidden'>>) => {
    setPeople((ps) => ps.map((p) => (p.no === no ? { ...p, ...patch, ...('athleteId' in patch ? { namedBy: patch.athleteId ? 'coach' as const : null } : {}) } : p)));
    if (canEditClip) { try { await updatePerson(video.id, no, patch); } catch (e) { setErr((e as Error).message); } }
  };
  const pickAt = async (seed: Seed) => {
    setPicking(false);
    if (isCoach && canEditClip) { if (playing) pause(); setLockAsk({ seed, athleteId: (athleteId ?? '') as string, newAth: null }); return; }
    if (people.length) {
      const p = personAt(people, seed.t, seed.x, seed.y);
      if (p) { await focusPerson(p); return; }
    }
    const quick = track ? repick(track, seed) : null;
    if (quick) { await usePoseTrack(quick); return; }
    if (!url) return;
    setPoseMsg('Following the athlete you picked… 0%');
    try {
      const tr = await trackClip(url, (p) => setPoseMsg(`Following the athlete you picked… ${Math.round(p * 100)}%`), seed);
      await usePoseTrack(tr);
      await keepPeople(tr);
    } catch (e) { setPoseMsg(`Pose failed: ${(e as Error).message}`); }
  };
  const runPose = async () => {
    if (!url) return;
    setPoseMsg('Reading the video…');
    try {
      // Same engine as the PROVEN Lab (SprintLab whole-body pose on AiQ); the phone pose only when AiQ can't be reached.
      const server = await serverReachable();
      const tr = server
        ? await trackClipServer(url, (p) => setPoseMsg(`Reading the video… ${Math.round(p * 100)}%`))
        : await trackClip(url, (p) => setPoseMsg(`Reading the video on this device… ${Math.round(p * 100)}%`));
      setTrack(tr); setPoseOn(true); setPoseMsg(null);
      if (!server) void keepPeople(tr);
      if (isCoach || video.uploaded_by === me.profileId) {
        try { await savePhoneAnalysis(me, { id: video.id, athlete_id: athleteId }, tr, measure(tr, heightM)); onChanged?.(); } catch { /* numbers still shown */ }
      }
      return tr;
    } catch (e) { setPoseMsg(`Pose failed: ${(e as Error).message}`); return null; }
  };

  const timingRes = useMemo(() => (gtrack && timing.finishX != null && realLane ? timingOf(gtrack, timing) : null), [gtrack, timing, realLane]);
  const speeds = useMemo(() => (track ? speedSeries(track, follows ? null : scale?.mPerPx ?? null) : []), [track, scale, follows]);
  useEffect(() => {
    const n = notes.find((x) => x.title === '__timing');
    if (!n?.body) return; // nothing saved: keep what's on screen
    try { setTiming({ ...EMPTY_TIMING, ...JSON.parse(n.body) }); } catch { /* keep */ }
  }, [notes]);
  const saveTiming = (next: Timing) => { setTiming(next); void replaceHidden('__timing', { body: JSON.stringify(next) }).catch((e) => setErr((e as Error).message)); };

  // ── compare (OnForm-style: side by side or overlaid, synced at a chosen frame) ──
  const bRef = useRef<HTMLVideoElement>(null);
  const bCanvas = useRef<HTMLCanvasElement>(null);
  const [cmp, setCmp] = useState<Video | null>(null);
  const [cmpUrl, setCmpUrl] = useState<string | null>(null);
  const [cmpTrack, setCmpTrack] = useState<PoseTrack | null>(null);
  const [cmpAspect, setCmpAspect] = useState(16 / 9);
  const [cmpMode, setCmpMode] = useState<'side' | 'overlay'>('side');
  const [ghost, setGhost] = useState(0.5);
  const [locked, setLocked] = useState(true);
  const [offset, setOffset] = useState(0);
  const [choices, setChoices] = useState<Video[] | null>(null);
  const openPicker = async () => {
    setChoices([]);
    try {
      const list = athleteId ? await athleteVideos(athleteId) : await listVideos(me, me.role === 'athlete' ? 'mine' : 'all');
      setChoices(list.filter((x) => x.id !== video.id));
    } catch (e) { setErr((e as Error).message); setChoices(null); }
  };
  const pickCompare = async (c: Video) => {
    setChoices(null); setCmp(c); setCmpTrack(null); setOffset(0); setLocked(true);
    setCmpUrl(/^https?:/i.test(c.storage_path) ? c.storage_path : await videoUrl(c.storage_path));
    void loadPose(c.id).then(setCmpTrack);
  };
  const closeCompare = () => { setCmp(null); setCmpUrl(null); setCmpTrack(null); setChoices(null); };
  const nudgeB = (n: number) => { const b = bRef.current; if (!b) return; setLocked(false); b.pause(); b.currentTime = Math.max(0, b.currentTime + n / (cmpTrack?.fps ?? 30)); };
  const lockSync = () => { const a = vRef.current, b = bRef.current; if (!a || !b) return; setOffset(b.currentTime - a.currentTime); setLocked(true); };
  const C = useRef({ cmp: false, locked, offset, cmpTrack, mode: cmpMode, ghost });
  C.current = { cmp: !!cmp, locked, offset, cmpTrack, mode: cmpMode, ghost };

  // The AI measures on its own: no saved pose for this clip → track it as soon as the video is ready.
  useEffect(() => {
    if (needPose && url && !track) { setNeedPose(false); void runPose(); }
    if (phoneFallback && url && !people.length) { setPhoneFallback(false); void runPose(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needPose, url, track, phoneFallback, people.length]);

  // ── render loop: pose + drawings on top of the video ─────────────────────
  const fps = track?.fps ?? 30;
  const cones = useMemo(() => {
    if (!showCones || !calib || !(calib.meters > 0)) return [];
    const [a, b] = calib.pts;
    const A = { x: a[0], y: a[1] }, B = { x: b[0], y: b[1] };
    const perM = xPerMeter(A, B, calib.meters, aspect);
    const dir = timingRes?.dir ?? (B.x >= A.x ? 'ltr' : 'rtl');
    const ox = coneX ?? timing.startX ?? A.x;
    // Cones stand on the ground: the athlete's typical lowest foot level, else the ruler's line.
    let groundY = Math.max(A.y, B.y);
    if (track) {
      const ys = track.frames.flatMap((f) => (f.k ? [Math.max(f.k[27 * 3 + 1] ?? 0, f.k[28 * 3 + 1] ?? 0, f.k[31 * 3 + 1] ?? 0, f.k[32 * 3 + 1] ?? 0)] : [])).filter((y) => y > 0 && y <= 1).sort((p, q) => p - q);
      if (ys.length > 5) groundY = Math.max(groundY, ys[Math.floor(ys.length * 0.8)]);
    }
    return virtualCones({ x: ox, y: groundY }, perM, dir, coneStep);
  }, [showCones, calib, aspect, timingRes?.dir, coneX, timing.startX, coneStep, track]);
  const S = useRef({ legacyLane, setup, laneFit, track, poseOn, notes, shapes, stride, steps, showSteps, calib, follows, viewMode, showGrid, showCoM, timing, timingRes, calLine, cones, people, focusNo, names: new Map<number, string>() });
  S.current = { legacyLane, setup, laneFit, track, poseOn, notes, shapes, stride, steps: testSteps, showSteps: showSteps && running, calib, follows, viewMode, showGrid, showCoM, timing, timingRes, calLine, cones, people: shownPeople, focusNo, names: new Map(people.map((p) => [p.no, nameOf(p)])) };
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
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, W, H);
        // The canvas is not CSS-zoomed: the drawing is zoomed here, so the figure stays sharp, and lines and
        // labels keep their screen size (their sizes come from the un-zoomed picture, this frame only).
        const vz = viewS.current, zs = vz.s || 1;
        ctx.setTransform(zs, 0, 0, zs, (W / 2) * (1 - zs) + vz.x * dpr, (H / 2) * (1 - zs) + vz.y * dpr);
        DRAW.base = Math.min(W, H * 1.6) / zs; queueMicrotask(() => { DRAW.base = 0; });
        const { track, poseOn, notes, shapes } = S.current;
        const L = S.current;
        if (L.showGrid) drawGrid(ctx, W, H);
        if (poseOn && L.people.length) {
          // everyone else, light, in their own colour
          for (const p of L.people) {
            if (p.hidden || p.no === L.focusNo) continue;
            const k = poseAt(p.track, v.currentTime); if (!k) continue;
            ctx.save(); ctx.globalAlpha = p.review ? 0.6 : 0.3; drawBones(ctx, k, W, H, p.color); ctx.restore();
          }
        }
        if (track && poseOn) {
          const k = poseAt(track, v.currentTime);
          if (k) { if (L.viewMode === 'video' || L.viewMode === 'skeleton') drawPose(ctx, k, W, H, track, v.currentTime); else drawStyled(ctx, k, W, H, L.viewMode); }
        }
        if (poseOn) for (const p of L.people) {
          if (p.hidden) continue;
          const k = poseAt(p.track, v.currentTime); if (k) drawTag(ctx, k, W, H, L.names.get(p.no) ?? `#${p.no}`, p.color, p.no === L.focusNo);
        }
        if (track && L.showCoM) drawCoM(ctx, track, v.currentTime, W, H);
        const sh = track ? shiftAt(track, v.currentTime) : { x: 0, y: 0 };
        if (L.calib?.marks && L.calib.marks.length >= 5 && !L.legacyLane && (L.timing.finishX != null || L.timing.startX != null)) { ctx.save(); ctx.translate(sh.x * W, sh.y * H); drawGates(ctx, L.timing, W, H, L.timingRes, L.calib ? L.calib.pts[0][1] : null); ctx.restore(); }
        const cc = C.current, b = bRef.current;
        if (cc.cmp && b && b.readyState >= 1) {
          if (cc.locked) {
            const target = Math.max(0, Math.min((b.duration || 0) - 0.001, v.currentTime + cc.offset));
            if (v.paused) { if (!b.paused) b.pause(); if (Math.abs(b.currentTime - target) > 0.012) b.currentTime = target; }
            else { if (b.playbackRate !== v.playbackRate) b.playbackRate = v.playbackRate; if (b.paused) void b.play(); if (Math.abs(b.currentTime - target) > 0.08) b.currentTime = target; }
          }
          if (cc.mode === 'overlay' && cc.cmpTrack && poseOn) {
            const k2 = poseAt(cc.cmpTrack, b.currentTime);
            if (k2) { ctx.save(); ctx.globalAlpha = 0.55; drawPose(ctx, k2, W, H); ctx.restore(); }
          }
          const bc = bCanvas.current;
          if (cc.mode === 'side' && bc) {
            const r2 = bc.getBoundingClientRect(), W2 = Math.round(r2.width * dpr), H2 = Math.round(r2.height * dpr);
            if (bc.width !== W2 || bc.height !== H2) { bc.width = W2; bc.height = H2; }
            const c2 = bc.getContext('2d')!;
            c2.clearRect(0, 0, W2, H2);
            if (cc.cmpTrack && poseOn) { const k2 = poseAt(cc.cmpTrack, b.currentTime); if (k2) drawPose(c2, k2, W2, H2, cc.cmpTrack, b.currentTime); }
          }
        }
        for (const n of notes) {
          if (n.kind === 'drawing' && n.shapes && n.t_start != null && v.currentTime >= Number(n.t_start) - 0.02 && v.currentTime <= Number(n.t_start) + 0.6) n.shapes.forEach((s) => drawShape(ctx, s, W, H));
        }
        shapes.forEach((s) => drawShape(ctx, s, W, H));
        // the lane and footprints are on the ground: drawn where that ground is in the picture now
        ctx.save(); ctx.translate(sh.x * W, sh.y * H);
        // with a test setup, the lane is drawn as that test's grid (yards / metres / feet, sections, marks)
        let gridTitle: string | undefined;
        const gridOn = !!(S.current.setup && S.current.laneFit && S.current.calib?.marks?.length);
        if (gridOn) gridTitle = drawTestGrid(ctx, W, H, S.current.setup!, S.current.laneFit!, S.current.calib!.marks!.map((q) => q.m));
        const lane = gridOn ? null : S.current.calib;
        if (S.current.showSteps) drawSteps(ctx, W, H, S.current.steps, S.current.stride, lane, v.currentTime, S.current.follows);
        else if (lane) drawSteps(ctx, W, H, [], null, lane, v.currentTime);
        ctx.restore();
        if (gridTitle) {
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          const fs = Math.max(12, Math.min(W, H * 1.6) / 52);
          ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
          const tw = ctx.measureText(gridTitle).width;
          ctx.fillStyle = 'rgba(5,8,14,0.85)'; ctx.fillRect(10, 10, tw + fs, fs * 1.6);
          ctx.strokeStyle = '#00E5FF'; ctx.lineWidth = 2; ctx.strokeRect(10, 10, tw + fs, fs * 1.6);
          ctx.fillStyle = '#00E5FF'; ctx.textBaseline = 'middle'; ctx.fillText(gridTitle, 10 + fs / 2, 10 + fs * 0.8); ctx.textBaseline = 'alphabetic';
        }
        if (S.current.calLine) drawShape(ctx, S.current.calLine, W, H);
        { const sz = Math.max(14, Math.min(W, H * 1.6) / 40); S.current.cones.forEach((c, i) => drawCone(ctx, c.x * W, c.y * H, i === 0 || c.yd === 0 ? `${c.label}` : c.label, sz, c.yd === 0)); }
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
    const r = cRef.current!.getBoundingClientRect(), z = viewS.current, zs = z.s || 1;
    const u = (e.clientX - r.left - (r.width / 2) * (1 - zs) - z.x) / (zs * r.width), w = (e.clientY - r.top - (r.height / 2) * (1 - zs) - z.y) / (zs * r.height);
    return [Math.max(0, Math.min(1, u)), Math.max(0, Math.min(1, w))];
  };
  const finish = (s: Shape) => { live.current = null; setShapes((x) => [...x, s]); log({ type: 'shape', shape: s }); };
  const onDown = (e: React.PointerEvent) => {
    if (picking) { const q = norm(e); void pickAt({ t: vRef.current?.currentTime ?? t, x: q[0], y: q[1] }); return; }
    if (cones.length && tool === 'none' && !calibrating && !counting && !placing) {
      const p0 = norm(e); const c0 = cones.find((c) => c.yd === 0);
      if (c0 && Math.abs(c0.x - p0[0]) < 0.03 && Math.abs(c0.y - p0[1]) < 0.12) { coneDrag.current = true; e.currentTarget.setPointerCapture(e.pointerId); return; }
    }
    if ((laneStep === 'start' || laneStep === 'finish' || laneStep === 'cones') && camP != null) return;
    if (laneStep === 'cones') { setConeTap(track ? toGround(track, vRef.current?.currentTime ?? t, norm(e)) : norm(e)); return; } // wait until the camera is followed
    if (laneStep === 'start' || laneStep === 'finish') {
      // a mark is a spot on the GROUND: tap it on any frame, it stays on the track when the camera pans
      const p0 = track ? toGround(track, vRef.current?.currentTime ?? t, norm(e)) : norm(e);
      if (laneStep === 'start') { setLaneTaps({ start: p0 }); setLaneStep('finish'); }
      else { setLaneTaps((l) => ({ ...l, finish: p0 })); setLaneStep('distance'); }
      return;
    }
    if (placing) { const p0 = track ? toGround(track, vRef.current?.currentTime ?? t, norm(e)) : norm(e); saveTiming({ ...timing, [placing === 'start' ? 'startX' : 'finishX']: +p0[0].toFixed(4) }); setPlacing(null); return; }
    if (tool === 'none' && !calibrating && !counting && zoom.s > 1) { panRef.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); return; }
    if ((tool === 'none' && !calibrating && !counting) || replaying) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (playing) pause();
    const p = norm(e);
    if (counting) {
      const pg = track ? toGround(track, vRef.current?.currentTime ?? t, p) : p;
      const tt = +(vRef.current?.currentTime ?? t).toFixed(3);
      // click on an existing footprint (same frame area) to remove it
      const hit = steps.find((st) => st.x != null && st.y != null && Math.abs(st.t - tt) < 0.05 && Math.hypot(st.x - pg[0], (st.y - pg[1]) * (1 / aspect)) < 0.04);
      if (hit) { removeStep(hit); return; }
      void saveSteps({ ...stepEdits, added: [...stepEdits.added.filter((a) => Math.abs(a.t - tt) > 0.02), { t: tt, side: nextSide, x: +pg[0].toFixed(4), y: +pg[1].toFixed(4) }] });
      setNextSide((x) => (x === 'L' ? 'R' : 'L'));
      return;
    }
    if (calibrating) { live.current = { type: 'line', pts: [p, p], color: '#00E5FF' }; return; }
    if (tool === 'angle') {
      const cur = live.current?.type === 'angle' ? live.current : { type: 'angle' as const, pts: [] as [number, number][], color };
      cur.pts = [...cur.pts, p];
      if (cur.pts.length === 3) finish(cur); else live.current = cur;
      return;
    }
    if (tool === 'none') return;
    live.current = { type: tool, pts: [p, p], color };
  };
  const onMove = (e: React.PointerEvent) => {
    if (coneDrag.current) { setConeX(+norm(e)[0].toFixed(4)); return; }
    if (panRef.current) { const dx = e.clientX - panRef.current.x, dy = e.clientY - panRef.current.y; panRef.current = { x: e.clientX, y: e.clientY }; setZoom((z) => ({ ...z, x: z.x + dx, y: z.y + dy })); return; }
    const s = live.current;
    if (!s || (tool === 'angle' && !calibrating)) return;
    const p = norm(e);
    s.pts = s.type === 'pen' ? [...s.pts, p] : [s.pts[0], p];
  };
  const onUp = () => {
    if (coneDrag.current) { coneDrag.current = false; return; }
    if (panRef.current) { panRef.current = null; return; }
    const s = live.current;
    if (s && calibrating) {
      const [a, b] = s.pts;
      if (!a || !b || Math.hypot(b[0] - a[0], (b[1] - a[1]) / aspect) < 0.03) { live.current = null; return; } // a tap, not a line: keep calibrating
      setCalibrating(false);
      setCalLine(s); // stays on screen while the coach types the length
      return;
    }
    if (s && s.type !== 'angle') finish(s);
  };
  const clear = () => { setShapes([]); live.current = null; log({ type: 'clear' }); };
  /** Set the calibration on screen at once and save it with the clip. */
  const setupIdRef = useRef(setupId); setupIdRef.current = setupId;
  const commitCalib = (pts: [[number, number], [number, number]], m2: number, marks?: Mark[]) => {
    setCalib({ pts, meters: m2, marks });
    void replaceHidden('__calibration', { shapes: [{ type: 'line', pts, color: '#00E5FF' }], body: marks?.length ? JSON.stringify({ meters: m2, marks, setup: setupIdRef.current }) : String(m2) }).catch((e) => setErr(`Calibration works for this session but wasn't saved: ${(e as Error).message}`));
  };
  const saveCalib = () => {
    const m2 = Number(calMeters.replace(',', '.'));
    if (!calLine || !(m2 > 0)) return;
    const line = calLine;
    const [a, b] = line.pts;
    setCalib({ pts: [a, b], meters: m2 }); // shows at once; saved for next time below
    setCalLine(null); setCalMeters(''); live.current = null; setAiCands(null); setCalOpen(false);
    if (standMarks) {
      saveTiming({ ...timing, startX: timing.mode === 'flying' ? +standMarks.start.x.toFixed(4) : timing.startX, finishX: +standMarks.finish.x.toFixed(4), meters: m2 });
      setStandMarks(null);
    }
    void replaceHidden('__calibration', { shapes: [line], body: String(m2) }).catch((e) => setErr(`Calibration works for this session but wasn't saved: ${(e as Error).message}`));
  };
  // The AI's pick is applied and saved straight away; Next tries its other finds, Undo puts the old one back.
  const showCand = (list: CalCandidate[], i: number) => {
    const c = list[i]; if (!c) return;
    setAiIdx(i);
    commitCalib([[+c.a.x.toFixed(4), +c.a.y.toFixed(4)], [+c.b.x.toFixed(4), +c.b.y.toFixed(4)]], +c.meters.toFixed(3));
  };
  const undoAi = () => {
    setAiCands(null);
    if (aiPrev) commitCalib(aiPrev.pts, aiPrev.meters);
    else void replaceHidden('__calibration', { body: '0', shapes: [] }).then(() => setCalib(null)).catch(() => setCalib(null));
  };
  const useHeight = async () => {
    const h = parseHeight(heightText);
    if (!h || h < 1 || h > 2.4) { setErr('Type a height like 5\'11" or 1.80 m.'); return; }
    setErr(null); setHeightM(h); setCalOpen(false);
    if (!track) void runPose(); // height sizes the athlete from the pose
    if (athleteId && isCoach) { try { await saveHeight(athleteId, h); } catch (e) { setErr(`Height used for this clip but not saved: ${(e as Error).message}`); } }
  };
  const runAiCalib = async () => {
    const v = vRef.current; if (!v) return;
    setCalibrating(false); setStand(null); setCalBusy(true); setAiNote(null); setAiCands(null); setAiPrev(calib); setCalOpen(true);
    if (playing) pause();
    try {
      const frame = grabFrame(v);
      const hs = track && heightM ? scaleFrom(track, null, heightM) : null;
      const heightPerM = hs && track ? 1 / hs.mPerPx / track.h : null;
      const yd = timing.meters ? timing.meters / YARD : null;
      const r = await aiCalibrate(frame, { test: video.drill ?? video.title ?? undefined, lines: yd ? `start and finish, ${yd.toFixed(0)} yd apart` : undefined, zoneMeters: timing.meters ?? undefined, heightM, heightPerM });
      if (!r.candidates.length) { setAiNote(`Nothing of known length found in this frame.${r.note ? ` ${r.note}` : ''} Try another frame, or use stand-on-line, the athlete's height, or draw the ruler.`); return; }
      setAiCands(r.candidates); showCand(r.candidates, 0);
    } catch (e) { setAiNote((e as Error).message); } finally { setCalBusy(false); }
  };
  const hipsNow = (): CalPt | null => {
    if (!track) return null;
    const t0 = vRef.current?.currentTime ?? t;
    // this frame, or the nearest tracked one within ~0.3 s
    let k: number[] | null = null;
    for (const d of [0, 1, -1, 2, -2, 3, -3, 5, -5, 8, -8]) { k = poseAt(track, Math.max(0, t0 + d / track.fps)); if (k) break; }
    if (!k) return null;
    // Hips (either side will do); else the mid-point of the ankles.
    const pick = (ids: number[]) => { const v = ids.filter((i) => (k[i * 3 + 2] ?? 0) >= 0.1 && k[i * 3] > 0); return v.length ? { x: v.reduce((s2, i) => s2 + k[i * 3], 0) / v.length, y: v.reduce((s2, i) => s2 + k[i * 3 + 1], 0) / v.length } : null; };
    return pick([23, 24]) ?? pick([27, 28]);
  };
  const markStand = () => {
    const h = hipsNow();
    if (!h) { setErr(track ? 'Can’t see the athlete’s hips in this frame. Step to a frame where they stand clearly.' : 'Run pose first: stand-on-line uses the athlete’s hips.'); return; }
    setErr(null);
    if (stand?.step === 'start') { setStand({ step: 'finish', start: h }); return; }
    if (stand?.start) {
      const l = standOnLine(stand.start, h, timing.meters ?? 0);
      setStandMarks({ start: stand.start, finish: h });
      setCalLine({ type: 'line', pts: [[l.a.x, l.a.y], [l.b.x, l.b.y]], color: '#00E5FF' });
      setCalMeters(timing.meters ? String(timing.meters) : '');
      setStand(null);
    }
  };
  const startCalib = () => { setTool('none'); setCounting(false); setCalLine(null); setAiCands(null); setAiNote(null); setStand(null); setStandMarks(null); live.current = null; if (playing) pause(); setCalibrating(false); setCalOpen((o) => !o); };
  const startLane = () => { setLaneCones([]); setConeTap(null); setStationOffer(null); setCalOpen(false); setCalibrating(false); setCalLine(null); setStand(null); setTool('none'); setCounting(false); live.current = null; if (playing) pause(); setLaneTaps({}); setLaneStep('start'); };
  const toMeters = (v: number) => +(laneDist.unit === 'yd' ? v * LANE_YARD : v).toFixed(3);
  /** Step 3: the finish distance → cones list starts with START (0) and FINISH. Then the coach adds check cones. */
  const laneToCones = () => {
    const v = Number(laneDist.value.replace(',', '.'));
    if (!laneTaps.start || !laneTaps.finish || !(v > 0)) return;
    const meters = toMeters(v);
    const { lane, tilt } = levelLane(laneTaps.start, laneTaps.finish, meters);
    setLaneTilt(tilt);
    setLaneCones([{ x: +lane.start[0].toFixed(4), y: +lane.start[1].toFixed(4), m: 0 }, { x: +lane.finish[0].toFixed(4), y: +lane.start[1].toFixed(4), m: meters }]);
    setLaneStep('cones');
  };
  const laneDraftFit = useMemo(() => (laneCones.length >= 2 ? fitLane(laneCones) : null), [laneCones]);
  const addCone = () => {
    const v = Number(coneDist.replace(',', '.'));
    if (!coneTap || !(v >= 0)) return;
    setLaneCones((cs) => [...cs.filter((c) => Math.abs(c.m - toMeters(v)) > 0.01), { x: +coneTap[0].toFixed(4), y: +coneTap[1].toFixed(4), m: toMeters(v) }]);
    setConeTap(null); setConeDist('');
  };
  const saveLane = async (asStation: boolean) => {
    if (laneCones.length < 2) return;
    const start = laneCones.find((c) => c.m === 0) ?? laneCones[0];
    const fin = [...laneCones].sort((a, b) => b.m - a.m)[0];
    const pts: [[number, number], [number, number]] = [[start.x, start.y], [fin.x, start.y]];
    commitCalib(pts, fin.m, laneCones);
    setOldCalib(false); setStationNote(null);
    saveTiming({ ...timing, startX: start.x, finishX: fin.x, meters: fin.m });
    setLaneStep(null);
    if (!asStation) return;
    const v = vRef.current;
    if (!v || !track) return;
    const name = window.prompt('Name this station (camera setup):', `${drillName(video.drill)} · ${new Date().toLocaleDateString()}`);
    if (!name) return;
    // the reference picture is this frame: store the cones where they are in it
    const tNow = v.currentTime;
    const ref = greyFrame(v);
    const marks = laneCones.map((c) => { const q = toScreen(track, tNow, [c.x, c.y]); return { x: +q[0].toFixed(4), y: +q[1].toFixed(4), m: c.m }; });
    try {
      const st = await saveStation({ name, test: video.drill ?? null, meters: fin.m, marks, w: track.w, h: track.h, fps: track.fps, ref: { w: ref.w, h: ref.h, data: packGrey(ref.g) } });
      setStations((xs) => [st, ...xs]);
      setStationNote(st.saved === 'cloud' ? `Station “${st.name}” saved. Clips filmed from this spot will use it automatically.` : `Station “${st.name}” saved on this device (cloud saving needs approval). Clips from this spot opened here will use it automatically.`);
    } catch (e) { setErr(`Station not saved: ${(e as Error).message}`); }
  };
  // ── stations: a saved camera setup is recognised in new clips and applied ──
  const [stations, setStations] = useState<Station[]>([]);
  const [stationNote, setStationNote] = useState<string | null>(null);
  const [stationOffer, setStationOffer] = useState<{ st: Station; marks: Mark[]; score: number } | null>(null);
  useEffect(() => { void loadStations().then(setStations).catch(() => undefined); }, []);
  const tried = useRef(false);
  const findStation = useCallback((auto: boolean) => {
    const v = vRef.current;
    if (!v || v.readyState < 2 || !track) return;
    const cur = greyFrame(v);
    let best: { st: Station; dx: number; dy: number; score: number } | null = null;
    for (const st of stations) {
      if (!st.ref || st.ref.w !== cur.w || st.ref.h !== cur.h) continue;
      const m = viewMatch(unpackGrey(st.ref.data), cur.g, cur.w, cur.h, null);
      const bonus = st.test && st.test === video.drill ? 0.02 : 0;
      if (!best || m.score + bonus > best.score) best = { st, ...m, score: m.score + bonus };
    }
    if (!best || best.score < 0.6) { if (!auto) setStationNote(stations.length ? 'No saved station matches this camera view. Set the lane for this setup and save it as a station.' : 'No stations saved yet. Set the lane and tap “Save + station”.'); return; }
    const tNow = v.currentTime;
    const marks = shiftMarks(best.st, best.dx, best.dy).map((p) => { const g = toGround(track, tNow, [p.x, p.y]); return { x: +g[0].toFixed(4), y: +g[1].toFixed(4), m: p.m }; });
    const start = marks.find((c) => c.m === 0) ?? marks[0], fin = [...marks].sort((a, b) => b.m - a.m)[0];
    setCalib({ pts: [[start.x, start.y], [fin.x, start.y]], meters: fin.m, marks });
    setStationOffer({ st: best.st, marks, score: best.score });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stations, track, video.drill]);
  useEffect(() => {
    if (tried.current || calib || oldCalib || !stations.length || !track) return;
    const v = vRef.current;
    if (!v) return;
    const go = () => { if (tried.current || calib) return; tried.current = true; findStation(true); };
    if (v.readyState >= 2) go(); else v.addEventListener('loadeddata', go, { once: true });
  }, [stations, track, calib, oldCalib, findStation]);
  const keepStation = () => {
    if (!stationOffer || !calib) return;
    commitCalib(calib.pts, calib.meters, stationOffer.marks);
    saveTiming({ ...timing, startX: calib.pts[0][0], finishX: calib.pts[1][0], meters: calib.meters });
    setStationNote(`Using station “${stationOffer.st.name}”.`); setStationOffer(null);
  };
  const drawRuler = () => { setCalOpen(false); setAiCands(null); setStand(null); setCalLine(null); live.current = null; if (playing) pause(); setCalibrating(true); };

  // ── keyboard (desktop / tablet with keyboard) ─────────────────────────────
  const K = useRef({ play, pause, step, setSpeed, togglePose, setTool, clear, playing, replaying, addStep, lab });
  K.current = { play, pause, step, setSpeed, togglePose, setTool, clear, playing, replaying, addStep, lab };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey) return;
      const k = K.current;
      if (k.replaying || k.lab) return;
      const map: Record<string, () => void> = {
        ' ': () => (k.playing ? k.pause() : k.play()),
        ArrowLeft: () => k.step(e.shiftKey ? -10 : -1), ArrowRight: () => k.step(e.shiftKey ? 10 : 1),
        '1': () => k.setSpeed(0.1), '2': () => k.setSpeed(0.25), '3': () => k.setSpeed(0.5), '4': () => k.setSpeed(1),
        p: () => k.togglePose(), d: () => k.setTool('pen'), l: () => k.setTool('line'), r: () => k.setTool('arrow'),
        '[': () => k.addStep('L'), ']': () => k.addStep('R'),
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
      const textNotes = visibleNotes.filter((n) => n.kind === 'note' && n.body).map((n) => `${fmtT(Number(n.t_start ?? 0))} ${n.body}`).join('\n');
      const out = await runReport({ videoId: video.id, measurements: { ...mm, ...(cc?.numbers ?? {}), ...(tr === track ? allNumbers : {}) }, findings: cc?.findings ?? [], steps: tr === track && steps.length ? steps : cc?.steps ?? [], notes: textNotes || undefined, focus: focus || undefined });
      setReport(out.report);
      void loadSide();
    } catch (e) { setErr((e as Error).message); } finally { setAiBusy(false); }
  };

  // with the video hidden (Body, Neon…) only the drawn figure shows, so it can be zoomed much further
  const dark = !!track && poseOn && darkStage(viewMode);
  const fz = followOn && fpath && zoom.s === 1 && !cmp && stageRef.current ? (() => { const z = followZoom(fpath, t, stageRef.current.clientWidth, stageRef.current.clientHeight, dark ? 0.7 : 0.55, dark ? 12 : 5, !dark); return z.s > 1 ? z : null; })() : null;
  const view = fz ?? zoom;
  viewS.current = view;
  const markers = useMemo(() => {
    const s = (running ? ca?.steps ?? [] : []).map((x) => ({ t: x.t, c: x.side === 'L' ? '#FF7A00' : '#2D9BFF' }));
    const f = (report?.findings ?? []).flatMap((x) => x.times_s.map((tt) => ({ t: tt, c: '#FF3B30' })));
    return [...s, ...f];
  }, [ca, report, running]);

  const canAssign = isCoach;
  /** Full screen: the video with its drawings and figure. */
  const fullScreen = async () => { const el = stageRef.current; if (!el) return; try { if (document.fullscreenElement) await document.exitFullscreen(); else await el.requestFullscreen(); } catch { /* not allowed here */ } };
  /** Share (or save) this frame: the video picture with the figure and drawings on it. */
  const shareFrame = async () => {
    const v = vRef.current, c = cRef.current;
    if (!v || !c || !v.videoWidth) return;
    const out = document.createElement('canvas');
    out.width = v.videoWidth; out.height = v.videoHeight;
    const ctx = out.getContext('2d')!;
    try { ctx.drawImage(v, 0, 0, out.width, out.height); } catch { /* tainted */ }
    ctx.drawImage(c, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'));
    if (!blob) return;
    const file = new File([blob], `${(shownName || 'clip').replace(/[^a-z0-9]+/gi, '-')}-${fmtT(t).replace(/[:.]/g, '-')}.png`, { type: 'image/png' });
    const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
    if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title: shownName }); return; } catch { /* cancelled */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const SEG = (on: boolean) => `h-10 px-4 rounded-xl text-[14px] font-semibold ${on ? 'bg-[#FF7A1A] text-black shadow-[0_0_14px_#FF7A1A55]' : 'bg-[#111E33] text-[#D6DEEB] hover:bg-[#16243C]'}`;
  const sprintTimingCard = (
    <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="text-[20px] font-bold text-white">Sprint Timing</div>
        {timingRes?.time != null && <span className="ml-auto text-xl font-extrabold text-[#2BFF88] tabular-nums">{timingRes.time.toFixed(2)} s{timingRes.speed != null ? <span className="text-xs text-[#8A9AB5] font-semibold"> · {timingRes.speed} m/s</span> : null}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => saveTiming({ ...timing, mode: timing.mode === 'flying' ? 'static' : 'flying' })} title="Flying or static start" className={SEG(true)}>{timing.mode === 'flying' ? 'Flying Start' : 'Static Start'}</button>
        <button type="button" onClick={() => saveTiming({ ...timing, dir: 'auto' })} className={`h-10 px-4 rounded-xl text-[14px] font-semibold border ${timing.dir === 'auto' ? 'border-[#FF7A1A] bg-[#111E33] text-white' : 'border-transparent bg-[#111E33] text-[#D6DEEB] hover:bg-[#16243C]'}`}>Auto{timing.dir === 'auto' && timingRes ? ` (${timingRes.dir.toUpperCase()})` : ''}</button>
        <div className="flex rounded-xl border border-[#2A3A56] overflow-hidden">
          <span className="h-10 w-10 grid place-items-center text-[#8A9AB5]">⟵</span>
          {(['ltr', 'rtl'] as const).map((d) => (
            <button key={d} type="button" onClick={() => saveTiming({ ...timing, dir: d })} className={`h-10 px-4 text-[14px] font-semibold border-l border-[#2A3A56] ${timing.dir === d ? 'bg-[#16243C] text-white shadow-[inset_0_-2px_0_#FF7A1A]' : 'text-[#D6DEEB] hover:bg-[#111E33]'}`}>{d.toUpperCase()}</button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {timing.mode === 'flying' && <button type="button" onClick={() => setPlacing(placing === 'start' ? null : 'start')} className={`h-10 px-4 rounded-xl border text-[14px] font-semibold ${placing === 'start' ? 'border-[#FF7A1A] text-[#FF9A4A]' : 'border-[#2A3A56] text-[#D6DEEB] hover:bg-[#111E33]'}`}>{timing.startX != null ? 'Move Start Line' : 'Set Start Line'}</button>}
        <button type="button" onClick={() => setPlacing(placing === 'finish' ? null : 'finish')} className={`h-10 px-4 rounded-xl border text-[14px] font-semibold ${placing === 'finish' ? 'border-[#FF7A1A] text-[#FF9A4A]' : 'border-[#2A3A56] text-[#D6DEEB] hover:bg-[#111E33]'}`}>{timing.finishX != null ? 'Move Finish Line' : 'Set Finish Line'}</button>
        <label className="flex items-center gap-2 text-[14px] text-[#C9D4E5]">Distance
          <input inputMode="decimal" value={timing.meters ?? ''} onChange={(e) => saveTiming({ ...timing, meters: Number(e.target.value.replace(',', '.')) || null })} placeholder="10.0" className="w-16 h-10 rounded-lg bg-[#111E33] border border-[#2A3A56] px-2 text-[14px] text-white" /> m
        </label>
        {timing.mode === 'static' && (
          <label className="flex items-center gap-2 text-[14px] text-[#C9D4E5]">Reaction
            <input inputMode="decimal" value={timing.reaction || ''} onChange={(e) => saveTiming({ ...timing, reaction: Number(e.target.value.replace(',', '.')) || 0 })} placeholder="0.150" className="w-16 h-10 rounded-lg bg-[#111E33] border border-[#2A3A56] px-2 text-[14px] text-white" /> s
          </label>
        )}
        {(timing.startX != null || timing.finishX != null) && <button type="button" onClick={() => saveTiming({ ...EMPTY_TIMING, mode: timing.mode, dir: timing.dir })} className="text-[12px] text-[#8A9AB5] underline">Clear lines</button>}
      </div>
      {timingRes && (
        <div className="text-[12px] text-[#8A9AB5]">
          {timing.mode === 'static' ? 'First movement' : 'Start line'} {timingRes.start != null ? `${timingRes.start.toFixed(3)} s` : '—'} · finish {timingRes.finish != null ? `${timingRes.finish.toFixed(3)} s` : 'not crossed'}
          {timingRes.start != null && <button type="button" className="ml-1 text-[#FF9A4A]" onClick={() => jump(timingRes.start!)}>▶</button>}
          {timingRes.finish != null && <button type="button" className="ml-1 text-[#FF9A4A]" onClick={() => jump(timingRes.finish!)}>▶</button>}
        </div>
      )}
      <div className="text-[11px] text-[#5F7396]">Timed from the centre of mass crossing the lines (camera still, side view). Static: from first movement to the finish line. Flying: from start line to finish line. <button type="button" className="underline" onClick={startLane}>Set the lane</button> for real distances.</div>
    </div>
  );

  const cur = track ? angles.reduce<typeof angles[number] | null>((best, a) => (!best || Math.abs(a.t - t) < Math.abs(best.t - t) ? a : best), null) : null;

  const labEl = (<>
      {lab && <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-black text-sm text-zinc-400">Opening PROVEN Lab…</div>}><LabView videoId={video.id} title={shownName} heightM={heightM}
        start={video.drill === 'body' ? { athleteId, athlete: athleteId ? (() => { const a = athletes.find((x) => x.id === athleteId); return a ? `${a.first_name} ${a.last_name}`.trim() : ''; })() : '', plan: ['body'] } : null}
        onStudio={() => setLab(false)} onClose={() => { setLab(false); stopReplay(); onClose(); }} /></Suspense>}
  </>);
  const newAthEl = (<>
      {canAssign && !athleteId && !newAth && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#805029] bg-[#35281E] px-3 py-2">
          <span className="text-[14px] font-semibold text-white">Whose clip is this?</span>
          <select value="" aria-label="Add this clip to an athlete" className="h-9 min-w-[160px] flex-1 max-w-[260px] rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-[13px]"
            onChange={async (e) => { const id = e.target.value; if (!id) return; try { await assignVideo(video, id); setAthleteId(id); onChanged?.(); } catch (er) { setErr((er as Error).message); } }}>
            <option value="">Pick an athlete…</option>
            {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
          <button type="button" onClick={() => setNewAth({ first: '', last: '' })} className="h-9 px-3 rounded-md bg-[#FF842B] text-[#10131A] text-[13px] font-bold">New athlete</button>
        </div>
      )}
      {newAth && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-[#0D1728] border-b border-[#1C2A42]">
          <span className="text-[13px] font-semibold text-white">New athlete from this clip</span>
          <input autoFocus value={newAth.first} onChange={(e) => setNewAth({ ...newAth, first: e.target.value })} placeholder="First name" className="h-9 w-36 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm" />
          <input value={newAth.last} onChange={(e) => setNewAth({ ...newAth, last: e.target.value })} placeholder="Last name" className="h-9 w-36 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm" />
          <button type="button" disabled={!newAth.first.trim() || !newAth.last.trim()} className="h-9 px-4 rounded-md bg-[#FF7A1A] text-black text-sm font-bold disabled:opacity-40"
            onClick={async () => {
              try {
                const a = await createAthlete(me, { first_name: newAth.first, last_name: newAth.last } as Parameters<typeof createAthlete>[1]);
                await assignVideo(video, a.id); setAthleteId(a.id); setNewAth(null); onChanged?.(); onAthleteCreated?.();
              } catch (er) { setErr((er as Error).message); }
            }}>Create &amp; add clip</button>
          <button type="button" onClick={() => setNewAth(null)} className="h-9 px-3 text-sm text-[#8A9AB5]">Cancel</button>
          <span className="w-full text-[11px] text-[#8A9AB5]">The clip and its analysis go to the new profile. Fill in date of birth, sex and sport from their profile.</span>
        </div>
      )}
  </>);
  const toolsRail = (<>
          <div className={workspace ? 'flex gap-1 overflow-x-auto no-scrollbars' : 'flex xl:flex-col gap-1 overflow-x-auto no-scrollbars xl:w-[72px] shrink-0 xl:pt-0.5'}>
            {([
              ['video', 'Video', <CirclePlay key="i" className="w-5 h-5" />, poseOn ? viewMode === 'video' : true, () => (track ? pickMode('video') : setPoseOn(false))],
              ['skeleton', 'Skeleton', <PersonStanding key="i" className="w-5 h-5" />, poseOn && viewMode === 'skeleton', () => (track ? (poseOn && viewMode === 'skeleton' ? togglePose() : pickMode('skeleton')) : void runPose())],
              ['body', 'Body', <User key="i" className="w-5 h-5" />, poseOn && viewMode === 'body', () => (track ? (poseOn && viewMode === 'body' ? togglePose() : pickMode('body')) : void runPose())],
              ['com', 'CoM', <Crosshair key="i" className="w-5 h-5" />, showCoM, () => setShowCoM((x) => !x)],
              ['grid', 'Grid', <Grid3x3 key="i" className="w-5 h-5" />, showGrid, () => setShowGrid((x) => !x)],
              ['angle', 'Angle', <DraftingCompass key="i" className="w-5 h-5" />, tool === 'angle', () => setTool(tool === 'angle' ? 'none' : 'angle')],
              ['draw', 'Draw', <PenLine key="i" className="w-5 h-5" />, drawOpen || (tool !== 'none' && tool !== 'angle'), () => setDrawOpen((x) => !x)],
              ['more', 'More', <MoreHorizontal key="i" className="w-5 h-5" />, moreOpen, () => setMoreOpen((x) => !x)],
            ] as [string, string, React.ReactNode, boolean, () => void][]).map(([id, label, icon, on, fn]) => (
              <button key={id} type="button" onClick={fn}
                className={workspace ? `shrink-0 h-9 px-3 rounded-md border flex items-center gap-1.5 text-[12px] font-semibold [&>svg]:w-4 [&>svg]:h-4 ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}` : `shrink-0 w-[64px] xl:w-full h-[58px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${on ? 'bg-[#2D7BFF] text-white shadow-[0_0_16px_#2D7BFF66]' : 'text-[#C9D4E5] hover:bg-[#111E33]'}`}>
                {icon}{label}
              </button>
            ))}
          </div>
  </>);
  const titleEl = (<>
          {editing ? (
            <div className="flex items-center gap-1 ">
              <input autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} placeholder="Clip name"
                onKeyDown={(e) => { if (e.key === 'Enter') void saveName(); if (e.key === 'Escape') setEditing(false); }}
                className="h-7 w-40 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-xs" />
              <select value={drillDraft} onChange={(e) => setDrillDraft(e.target.value)} className="h-7 rounded-md bg-[#111E33] border border-[#2A3A56] px-1 text-xs">
                {BASE_DRILLS.map((d) => <option key={d.key} value={d.key}>{d.name}</option>)}
                {drillDraft && !BASE_DRILLS.some((d) => d.key === drillDraft) && <option value={drillDraft}>{drillName(drillDraft)}</option>}
              </select>
              <button type="button" onClick={() => void saveName()} className="text-xs text-[#FF9A4A] font-semibold px-1">Save</button>
            </div>
          ) : (
            <button type="button" onClick={() => isCoach || video.uploaded_by === me.profileId ? setEditing(true) : undefined} className={workspace ? "text-[12px] text-[#9CB0CD] hover:text-white truncate max-w-full" : "text-[17px] font-bold truncate max-w-full text-white"} title="Rename">
              {workspace ? '' : 'Drill: '}{shownName}{(isCoach || video.uploaded_by === me.profileId) && <span className="ml-1 text-[#8A9AB5] text-xs">✎</span>}
            </button>
          )}
  </>);
  const actionsEl = (<>
        {canAssign ? (
          <select value={athleteId ?? ''} aria-label="Athlete on this clip" className="h-9 max-w-[180px] rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs"
            onChange={async (e) => { if (e.target.value === '__new') { setNewAth({ first: '', last: '' }); return; } const id = e.target.value || null; try { await assignVideo(video, id); setAthleteId(id); onChanged?.(); } catch (er) { setErr((er as Error).message); } }}>
            <option value="">No athlete</option>
            <option value="__new">+ New athlete from this clip…</option>
            {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
          </select>
        ) : null}
          <button type="button" onClick={() => (cmp ? closeCompare() : void openPicker())}
            className={workspace ? `h-9 px-3 rounded-md border flex items-center gap-1.5 text-[12px] font-semibold ${cmp ? 'bg-[#FF842B] border-[#FF842B] text-[#10131A]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}` : `h-10 px-4 rounded-xl border-2 flex items-center gap-2 text-[14px] font-semibold ${cmp ? 'bg-[#FF7A1A] border-[#FF7A1A] text-black' : 'border-[#FF7A1A] text-[#FF9A4A] hover:bg-[#FF7A1A]/10'}`}>
            <ArrowLeftRight className="w-4 h-4" />{cmp ? 'Close compare' : 'Compare'}
          </button>
          {isCoach && (
            <button type="button" onClick={() => { pause(); setLab(true); }} title="Open this clip in PROVEN Lab"
              className={workspace ? "h-9 px-3 rounded-md border border-[#26354B] flex items-center gap-1.5 text-[12px] font-semibold text-[#C8D6EA] hover:bg-[#182A43]" : "h-10 px-3.5 rounded-xl border border-[#2A3A56] flex items-center gap-2 text-[14px] font-semibold text-[#D6DEEB] hover:bg-[#111E33]"}><Box className="w-4 h-4" />Lab</button>
          )}
          <button type="button" onClick={() => void shareFrame()} title="Share this frame with the drawings" aria-label="Share this frame"
            className={workspace ? "h-9 w-9 rounded-md border border-[#26354B] grid place-items-center text-[#C8D6EA] hover:bg-[#182A43]" : "h-10 w-11 rounded-xl border border-[#2A3A56] grid place-items-center text-[#D6DEEB] hover:bg-[#111E33]"}><Share className="w-4 h-4" /></button>
  </>);
  const clipHeader = (<>
        <div className="flex items-start gap-2 flex-wrap">
          <div className="min-w-0 flex-1">
          {titleEl}
            <div className="flex items-center gap-1.5 text-[12px] text-[#8A9AB5] mt-0.5">
              {fmtDate(video.recorded_on ?? video.created_at)} · Video Analysis
              {onPickClip && <button type="button" onClick={onPickClip} className="ml-1 inline-flex items-center gap-0.5 text-[#FF9A4A] font-semibold">Clips <ChevronDown className="w-3.5 h-3.5" /></button>}
            </div>
          </div>
        {actionsEl}
        </div>
  </>);
  const drawBar = (<>
        {drawOpen && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#1C2A42] bg-[#0D1728] p-2">
            {(['pen', 'line', 'arrow', 'circle'] as const).map((x) => (
              <ToolBtn key={x} on={tool === x} onClick={() => setTool(tool === x ? 'none' : x)}>{x[0].toUpperCase() + x.slice(1)}</ToolBtn>
            ))}
            {COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setColor(c)} className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} aria-label="colour" />
            ))}
            <ToolBtn on={false} onClick={() => setShapes((s) => s.slice(0, -1))}>Undo</ToolBtn>
            <ToolBtn on={false} onClick={clear}>Clear</ToolBtn>
            {isCoach && (
              <ToolBtn on={false} onClick={async () => {
                if (!shapes.length) return;
                try { await saveNote({ video_id: video.id, kind: 'drawing', t_start: +t.toFixed(3), shapes, title: `Drawing ${fmtT(t)}` }); setShapes([]); await loadSide(); } catch (e) { setErr((e as Error).message); }
              }}>Save drawing</ToolBtn>
            )}
            {isCoach && (recording
              ? <button type="button" onClick={() => void stopRec()} className="h-8 px-2 rounded-md text-xs font-bold bg-red-600 text-white">Stop</button>
              : <button type="button" onClick={() => void startRec()} disabled={!!replaying} className="h-8 px-2 rounded-md text-xs font-bold border border-red-500/60 text-red-300">Voice-over</button>)}
          </div>
        )}
  </>);
  const moreBar = (<>
        {moreOpen && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#1C2A42] bg-[#0D1728] p-2">
            {!track && <ToolBtn on={false} onClick={() => void runPose()}>Run pose</ToolBtn>}
            {track && VIEW_MODES.filter((m) => !['video', 'skeleton', 'body'].includes(m.id)).map((m) => (
              <ToolBtn key={m.id} on={poseOn && viewMode === m.id} onClick={() => (poseOn && viewMode === m.id ? togglePose() : pickMode(m.id))}>{m.label}</ToolBtn>
            ))}
            <ToolBtn on={picking} onClick={() => { if (playing) pause(); setTool('none'); setCalibrating(false); setCalOpen(false); setPicking((x) => !x); }}>Pick athlete</ToolBtn>
            <ToolBtn on={!!laneStep} onClick={startLane}>Lane</ToolBtn>
          </div>
        )}
  </>);
  const stageEl = (<>
        <div className={cmp && cmpMode === 'side' ? 'grid grid-cols-2 gap-2 items-start' : ''}>
        <div ref={stageRef} className="relative mx-auto bg-[#0D1728] rounded-xl overflow-hidden" onWheel={(e) => { if (fz) { if (e.ctrlKey) { setFollowOn(false); setZoom(fz); } return; } if (!e.ctrlKey && !e.altKey && zoom.s === 1 && e.deltaY > 0) return; const r = e.currentTarget.getBoundingClientRect(); const f = e.deltaY < 0 ? 1.15 : 1 / 1.15; setZoom((z) => { const ns = Math.min(6, Math.max(1, z.s * f)); if (ns === 1) return { s: 1, x: 0, y: 0 }; const cx = e.clientX - r.left - r.width / 2, cy = e.clientY - r.top - r.height / 2; return { s: ns, x: cx - (cx - z.x) * (ns / z.s), y: cy - (cy - z.y) * (ns / z.s) }; }); }} style={cmp && cmpMode === 'side' ? { aspectRatio: String(aspect), width: '100%', maxHeight: 'var(--stage-h)' } : { aspectRatio: String(aspect), maxHeight: 'var(--stage-h)', width: `min(100%, calc(var(--stage-h) * ${aspect}))` }}>
          <div className="absolute inset-0" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transformOrigin: 'center center', transition: fz ? 'transform 90ms linear' : undefined }}>
          {cmp && cmpMode === 'overlay' && cmpUrl && (
            <video ref={bRef} src={cmpUrl} playsInline muted preload="auto" crossOrigin="anonymous" className="absolute inset-0 w-full h-full object-contain z-[1] pointer-events-none"
              style={{ opacity: ghost, mixBlendMode: 'screen' }} onLoadedMetadata={(e) => { const b = e.currentTarget; if (b.videoWidth) setCmpAspect(b.videoWidth / b.videoHeight); }} />
          )}
          {url && (
            <video ref={vRef} src={url} playsInline muted preload="auto" crossOrigin="anonymous" className="absolute inset-0 w-full h-full"
              onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.videoWidth) setAspect(v.videoWidth / v.videoHeight); setDur(v.duration); }}
              onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)} />
          )}
          {track && poseOn && darkStage(viewMode) && <div className="absolute inset-0 z-[1] bg-[#0D1728]" />}
          </div>
          <canvas ref={cRef} className={`absolute inset-0 z-[2] w-full h-full ${tool !== 'none' || calibrating || counting || placing || picking ? 'cursor-crosshair touch-none' : zoom.s > 1 ? 'cursor-grab' : ''}`}
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} />
          {fz ? <button type="button" onClick={() => setFollowOn(false)} className="absolute bottom-2 right-2 z-[4] h-8 px-3 rounded-full bg-black/75 border border-[#37C9FF]/60 text-[12px] font-semibold text-[#BFEFFF]">Following · show all</button>
            : zoom.s > 1 ? <button type="button" onClick={() => setZoom({ s: 1, x: 0, y: 0 })} className="absolute bottom-2 right-2 z-[4] h-8 px-3 rounded-full bg-black/75 text-[12px] font-semibold">{zoom.s.toFixed(1)}× · reset</button>
            : fpath && !followOn && stageRef.current && followZoom(fpath, t, stageRef.current.clientWidth, stageRef.current.clientHeight, dark ? 0.7 : 0.55, dark ? 12 : 5, !dark).s > 1 ? <button type="button" onClick={() => setFollowOn(true)} className="absolute bottom-2 right-2 z-[4] h-8 px-3 rounded-full bg-black/75 text-[12px] font-semibold">Follow athlete</button> : null}
          {track && poseOn && !picking && !playing && !busyText && !poseAt(track, t) && (
            <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[4] flex items-center gap-2 px-3 py-1 rounded-full bg-black/80 border border-orange-500/60 text-[11px] font-bold">
              Athlete not tracked here
              <button type="button" className="text-orange-300 underline" onClick={() => { if (playing) pause(); setPicking(true); }}>Pick athlete</button>
            </div>
          )}
          {picking && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[5] flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-black/85 border border-emerald-400 text-[11px] font-bold max-w-[95%]">
              {isCoach && canEditClip ? 'Tap the athlete to lock on to' : 'Tap the athlete to analyse'}{isCoach && canEditClip || people.length || track?.people ? '' : ' (pose re-runs, about a minute)'} — pick a frame where they're clear of others
              <button type="button" className="text-zinc-400" onClick={() => setPicking(false)}>Cancel</button>
            </div>
          )}
          {lockAsk && (
            <>
            <span className="absolute z-[6] w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-emerald-400 bg-emerald-400/30 pointer-events-none animate-pulse" style={{ left: `${lockAsk.seed.x * 100}%`, top: `${lockAsk.seed.y * 100}%` }} />
            {createPortal(
            <div className="fixed inset-x-0 bottom-0 sm:bottom-auto sm:top-24 z-50 flex justify-center p-3 pointer-events-none" onPointerDown={(e) => e.stopPropagation()}>
              <div className="pointer-events-auto w-[min(100%,380px)] rounded-xl bg-[#0D1728] border border-emerald-400/70 p-3 flex flex-col gap-2 shadow-2xl">
                <div className="text-[13px] font-bold text-white">Lock on to this athlete</div>
                {!lockAsk.newAth ? (
                  <select autoFocus value={lockAsk.athleteId} onChange={(e) => e.target.value === '__new' ? setLockAsk({ ...lockAsk, athleteId: '', newAth: { first: '', last: '', ft: '', inch: '' } }) : setLockAsk({ ...lockAsk, athleteId: e.target.value })}
                    className="h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm">
                    <option value="">Who is this?</option>
                    {roster.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}{locks.some((l) => l.athleteId === a.id) ? ' (re-lock)' : ''}</option>)}
                    <option value="__new">+ New athlete…</option>
                  </select>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex gap-1.5">
                      <input autoFocus value={lockAsk.newAth.first} onChange={(e) => setLockAsk({ ...lockAsk, newAth: { ...lockAsk.newAth!, first: e.target.value } })} placeholder="First name" className="h-9 min-w-0 flex-1 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm" />
                      <input value={lockAsk.newAth.last} onChange={(e) => setLockAsk({ ...lockAsk, newAth: { ...lockAsk.newAth!, last: e.target.value } })} placeholder="Last name" className="h-9 min-w-0 flex-1 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm" />
                    </div>
                    <div className="flex items-center gap-1.5 text-[12px] text-[#8A9AB5]">
                      Height (optional)
                      <input inputMode="numeric" value={lockAsk.newAth.ft} onChange={(e) => setLockAsk({ ...lockAsk, newAth: { ...lockAsk.newAth!, ft: e.target.value.replace(/\D/g, '') } })} placeholder="ft" className="h-8 w-12 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm text-white" />
                      <input inputMode="numeric" value={lockAsk.newAth.inch} onChange={(e) => setLockAsk({ ...lockAsk, newAth: { ...lockAsk.newAth!, inch: e.target.value.replace(/\D/g, '') } })} placeholder="in" className="h-8 w-12 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-sm text-white" />
                      <button type="button" className="ml-auto text-[11px] text-[#8A9AB5] underline" onClick={() => setLockAsk({ ...lockAsk, newAth: null })}>Pick from roster</button>
                    </div>
                    <span className="text-[10px] text-[#8A9AB5]">Makes a new athlete profile. Height lets PROVEN measure speed; fill in the rest from their profile later.</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button type="button" disabled={lockBusy || (lockAsk.newAth ? !lockAsk.newAth.first.trim() || !lockAsk.newAth.last.trim() : !lockAsk.athleteId)}
                    onClick={() => void confirmLock()} className="h-9 px-4 rounded-md bg-emerald-400 text-black text-sm font-bold disabled:opacity-40">{lockBusy ? 'Saving…' : lockAsk.newAth ? 'Create & lock on' : 'Lock on'}</button>
                  <button type="button" onClick={() => setLockAsk(null)} className="h-9 px-3 text-sm text-[#8A9AB5]">Cancel</button>
                  <button type="button" onClick={() => { setLockAsk(null); setPicking(true); }} className="ml-auto text-[11px] text-[#8A9AB5] underline">Tap again</button>
                </div>
              </div>
            </div>, document.body)}
            </>
          )}
          {lockedAsk && !lockAsk && createPortal(
            <div className="fixed inset-x-0 bottom-0 sm:bottom-auto sm:top-24 z-50 flex justify-center p-3 pointer-events-none">
              <div className="pointer-events-auto w-[min(100%,380px)] rounded-xl bg-[#0D1728] border border-emerald-400/70 p-3 flex flex-col gap-2 shadow-2xl">
                <div className="text-[14px] font-bold text-white">Locked on {lockedAsk}</div>
                <div className="text-[13px] text-[#C8D6EA]">Pick another athlete in this clip?</div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setLockedAsk(null); setPicking(true); }} className="h-10 px-4 rounded-md border border-emerald-400/70 text-emerald-200 text-sm font-bold">Yes, pick another</button>
                  <button type="button" onClick={() => setLockedAsk(null)} className="h-10 px-5 rounded-md bg-emerald-400 text-black text-sm font-bold">No, done</button>
                </div>
              </div>
            </div>, document.body)}
          {laneStep && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[5] w-[min(520px,96%)] flex flex-col gap-2 px-4 py-3 rounded-xl bg-black/90 border border-[#00E5FF] text-[13px]">
              <div className="flex items-center gap-2 font-bold text-[14px]">
                Set the lane · {laneStep === 'start' ? '1 of 4' : laneStep === 'finish' ? '2 of 4' : laneStep === 'distance' ? '3 of 4' : '4 of 4 · check cones'}
                <button type="button" className="ml-auto text-zinc-400 text-[12px]" onClick={() => setLaneStep(null)}>Cancel</button>
              </div>
              {camP != null && (laneStep === 'start' || laneStep === 'finish') && <div className="text-amber-300">Following the camera… {Math.round(camP * 100)}% — tap the marks when this finishes.</div>}
              {laneStep === 'start' && <div>Tap the <b className="text-emerald-300">START</b> mark on the ground (cone or line) where the athlete starts.</div>}
              {laneStep === 'finish' && <div>Tap the <b className="text-red-300">FINISH</b> mark on the ground — scrub to any frame where you can see it; the marks stay on the track when the camera pans. The line between them is made level.</div>}
              {laneStep === 'distance' && (
                <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); laneToCones(); }}>
                  <span>Real distance from start to finish:</span>
                  <input autoFocus inputMode="decimal" value={laneDist.value} onChange={(e) => setLaneDist({ ...laneDist, value: e.target.value })} className="w-20 h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-white text-[15px] font-bold" />
                  {(['yd', 'm'] as const).map((u) => (
                    <button key={u} type="button" onClick={() => setLaneDist({ ...laneDist, unit: u })} className={`h-9 px-3 rounded-md border font-bold ${laneDist.unit === u ? 'border-[#00E5FF] text-[#7DF3FF]' : 'border-[#2A3A56] text-zinc-400'}`}>{u}</button>
                  ))}
                  <button type="submit" className="ml-auto h-9 px-4 rounded-md bg-[#00E5FF] text-black font-black">Next</button>
                </form>
              )}
              {laneStep === 'cones' && (
                <div className="flex flex-col gap-2">
                  <div>Tap each <b className="text-amber-300">other cone</b> on the running line and type its distance from START ({laneDist.unit}). Every cone makes the measurement more accurate and checks the others.</div>
                  {coneTap && (
                    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); addCone(); }}>
                      <span>This cone is</span>
                      <input autoFocus inputMode="decimal" value={coneDist} onChange={(e) => setConeDist(e.target.value)} className="w-20 h-9 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-white text-[15px] font-bold" />
                      <span>{laneDist.unit} from START</span>
                      <button type="submit" className="ml-auto h-9 px-3 rounded-md border border-amber-400 text-amber-200 font-bold">Add cone</button>
                    </form>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[12px]">
                    {[...laneCones].sort((a, b) => a.m - b.m).map((c) => {
                      const r = laneDraftFit?.residuals.find((x) => x.m === c.m);
                      const shown = laneDist.unit === 'yd' ? `${+(c.m / LANE_YARD).toFixed(2)} yd` : `${c.m} m`;
                      return <span key={c.m} className="px-2 py-0.5 rounded-full bg-[#111E33] border border-[#2A3A56]">{shown}{laneCones.length > 2 && r ? <span className={Math.abs(r.errCm) > 15 ? ' text-red-300' : ' text-emerald-300'}> {r.errCm > 0 ? '+' : ''}{r.errCm} cm</span> : null}{c.m > 0 && c.m !== Math.max(...laneCones.map((q) => q.m)) && <button type="button" className="ml-1 text-zinc-400" onClick={() => setLaneCones((cs) => cs.filter((q) => q.m !== c.m))}>✕</button>}</span>;
                    })}
                  </div>
                  {laneDraftFit && <div className={laneDraftFit.grade === 'check' ? 'text-red-300' : laneDraftFit.grade === 'unchecked' ? 'text-amber-300' : 'text-emerald-300'}>{GRADE_TEXT[laneDraftFit.grade]}{laneDraftFit.checkCm != null ? ` (worst cone ${laneDraftFit.checkCm} cm)` : ''}.</div>}
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => void saveLane(false)} className="h-9 px-4 rounded-md border border-[#00E5FF] text-[#7DF3FF] font-bold">Save lane</button>
                    <button type="button" onClick={() => void saveLane(true)} className="h-9 px-4 rounded-md bg-[#00E5FF] text-black font-black">Save + station</button>
                  </div>
                  <div className="text-[11px] text-zinc-400">“Save + station” remembers this camera setup: clips filmed from the same tripod spot are recognised and calibrated automatically.</div>
                </div>
              )}
              <div className="text-[11px] text-zinc-400">Camera still and side-on; marks on the athlete’s lane. <button type="button" className="underline" onClick={() => { setLaneStep(null); startCalib(); }}>Other ways</button></div>
            </div>
          )}
          {calibrating && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[4] flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-black/85 border border-[#00E5FF] text-[11px] font-bold text-center max-w-[95%]">
              <span>Press and drag a line on the video between two marks you know the distance of (cones, lines)</span>
              <button type="button" className="text-zinc-400" onClick={() => { setCalibrating(false); setCalOpen(true); }}>Cancel</button>
            </div>
          )}
          {calOpen && !calibrating && !stand && !calLine && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[5] w-[min(560px,96%)] flex flex-col gap-2 px-3 py-2.5 rounded-xl bg-black/90 border border-[#00E5FF] text-[12px]">
              <div className="flex items-center gap-2 font-bold">
                Calibrate
                <span className={`ml-1 px-2 py-0.5 rounded-full text-[10px] ${scale ? 'bg-emerald-500/20 text-emerald-300' : 'bg-orange-500/20 text-orange-300'}`}>
                  {calib ? `✓ ${calib.meters} m ruler` : scale?.source === 'height' && heightM ? `✓ from height ${heightM.toFixed(2)} m` : 'not calibrated'}
                </span>
                <button type="button" className="ml-auto text-zinc-400" onClick={() => setCalOpen(false)}>✕</button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button type="button" disabled={calBusy} className="px-2 py-2 rounded-lg bg-[#00E5FF]/15 border border-[#00E5FF]/50 text-[#7DF3FF] font-bold" onClick={() => void runAiCalib()}>{calBusy ? 'Looking…' : 'AI finds it'}</button>
                <button type="button" className="px-2 py-2 rounded-lg bg-zinc-800 border border-zinc-600 font-bold" onClick={drawRuler}>Draw ruler</button>
                <button type="button" className="px-2 py-2 rounded-lg bg-orange-500/15 border border-orange-500/50 text-orange-300 font-bold" onClick={() => { setCalOpen(false); setStand({ step: 'start' }); if (playing) pause(); }}>Stand-on-line</button>
                <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); void useHeight(); }}>
                  <input value={heightText} onChange={(e) => setHeightText(e.target.value)} placeholder={'Height 5\'11"'} className="min-w-0 flex-1 px-2 rounded-lg bg-[#111E33] border border-[#2A3A56] text-white" />
                  <button type="submit" className="px-2 rounded-lg bg-zinc-700 font-bold">✓</button>
                </form>
              </div>
              {calBusy && <div className="text-[11px] text-[#7DF3FF]">Looking at this frame for cones, poles and field / court / track lines…</div>}
              {aiCands && aiCands[aiIdx] && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#7DF3FF]">
                  ✓ Calibrated by AI: {describeCand(aiCands[aiIdx])}
                  {aiCands.length > 1 && <button type="button" className="underline text-zinc-200" onClick={() => showCand(aiCands, (aiIdx + 1) % aiCands.length)}>Try next ({aiIdx + 1}/{aiCands.length}) ›</button>}
                  <button type="button" className="underline text-zinc-200" onClick={() => { setAiCands(null); setCalOpen(false); }}>Looks right</button>
                  <button type="button" className="underline text-zinc-400" onClick={undoAi}>Undo</button>
                </div>
              )}
              {aiNote && <div className="text-[11px] text-orange-300">{aiNote}</div>}
              {!aiCands && !aiNote && !calBusy && (
                <div className="text-[10px] text-zinc-400">
                  AI: pause on a clear frame first. Ruler: two marks a known distance apart. Stand-on-line: no cones needed. Height: sizes the athlete{track ? '' : ' (runs pose)'}.
                </div>
              )}
            </div>
          )}
          {stand && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[4] flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-xl bg-black/85 border border-orange-500 text-[11px] font-bold max-w-[95%]">
              <span>{stand.step === 'start' ? 'Step 1: go to a frame where the athlete stands still ON THE START spot' : 'Step 2: go to a frame where they stand ON THE FINISH spot'}</span>
              <button type="button" className="px-2 py-0.5 rounded-full bg-orange-500 text-black" onClick={markStand}>Mark {stand.step}</button>
              <button type="button" className="text-zinc-400" onClick={() => setStand(null)}>Cancel</button>
            </div>
          )}
          {showCones && cones.length > 0 && !calLine && !calibrating && !stand && (
            <div className="absolute bottom-2 left-2 z-[4] flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-black/85 border border-orange-500/60 text-[11px] font-bold">
              every
              <select value={coneStep} onChange={(e) => setConeStep(Number(e.target.value))} className="bg-[#111E33] border border-[#2A3A56] rounded px-1">
                {[1, 2, 5, 10].map((y) => <option key={y} value={y}>{y} yd</option>)}
              </select>
              <span className="text-zinc-400 font-normal">drag to the start</span>
              <span className="text-[#8A9AB5]">· finish at</span>
              {cones.filter((c) => c.yd > 0).slice(0, 6).map((c) => (
                <button key={c.yd} type="button" className="px-1.5 rounded bg-orange-500/25 text-orange-200" onClick={() => {
                  const c0 = cones.find((k) => k.yd === 0);
                  saveTiming({ ...timing, startX: timing.mode === 'flying' && c0 ? +c0.x.toFixed(4) : timing.startX, finishX: +c.x.toFixed(4), meters: +(c.yd * YARD).toFixed(3) });
                }}>{c.yd}</button>
              ))}
            </div>
          )}
          {calLine && (
            <form onSubmit={(e) => { e.preventDefault(); saveCalib(); }} className="absolute bottom-2 left-1/2 -translate-x-1/2 z-[4] flex flex-wrap items-center justify-center gap-2 px-3 py-2 rounded-lg bg-black/90 border border-[#00E5FF] text-[12px] font-bold max-w-[96%]">
              {standMarks && <span className="w-full text-center text-[11px] font-semibold text-orange-300">Start and finish marked from the hips — enter the real distance between the two spots</span>}
              How long is that line?
              <input autoFocus inputMode="decimal" value={calMeters} onChange={(e) => setCalMeters(e.target.value)} placeholder="e.g. 9.14" className="w-20 px-2 py-1 rounded bg-[#111E33] border border-[#2A3A56] text-white" />
              <span className="text-zinc-400">m</span>
              <button type="submit" disabled={!(Number(calMeters.replace(',', '.')) > 0)} className="px-2 py-1 rounded bg-[#00E5FF] text-black disabled:opacity-40">Save</button>
              <button type="button" onClick={() => { setCalLine(null); setCalMeters(''); setCalibrating(true); }} className="text-zinc-400">Redraw</button>
              <button type="button" onClick={() => { setCalLine(null); setCalMeters(''); }} className="text-zinc-400">Cancel</button>
              <span className="hidden sm:inline text-[10px] text-[#8A9AB5]">10 yd = 9.14 m</span>
            </form>
          )}
          {laneStep && laneTaps.start && (() => {
            const now = track ? (tt: [number, number]) => toScreen(track, t, tt) : (tt: [number, number]) => tt;
            const a = now(laneTaps.start), b = laneTaps.finish ? now([laneTaps.finish[0], laneTaps.start[1]]) : null;
            return (
              <div className="absolute inset-0 pointer-events-none z-[4] overflow-hidden">
                <div className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-emerald-400 border-2 border-white" style={{ left: `${a[0] * 100}%`, top: `${a[1] * 100}%` }} />
                {b && <>
                  <div className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-red-400 border-2 border-white" style={{ left: `${b[0] * 100}%`, top: `${b[1] * 100}%` }} />
                  <div className="absolute h-0.5 bg-[#00E5FF]" style={{ left: `${Math.min(a[0], b[0]) * 100}%`, width: `${Math.abs(b[0] - a[0]) * 100}%`, top: `${a[1] * 100}%` }} />
                </>}
                {laneStep === 'cones' && laneCones.map((c) => { const q = now([c.x, c.y]); return <div key={c.m} className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-amber-400 border-2 border-white" style={{ left: `${q[0] * 100}%`, top: `${q[1] * 100}%` }} />; })}
                {laneStep === 'cones' && coneTap && (() => { const q = now(coneTap); return <div className="absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 border-amber-300 animate-pulse" style={{ left: `${q[0] * 100}%`, top: `${q[1] * 100}%` }} />; })()}
              </div>
            );
          })()}
          {placing && <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-[4] px-3 py-1 rounded-full bg-black/80 border border-proven text-[11px] font-bold">Click where the {placing} line is</div>}
          {counting && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 z-[3] flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/80 border border-proven text-[11px] font-bold">
              Step {steps.length + 1}: go to touchdown, click the
              <button type="button" onClick={() => setNextSide((x) => (x === 'L' ? 'R' : 'L'))} className={`px-2 py-0.5 rounded-full ${nextSide === 'L' ? 'bg-orange-500' : 'bg-sky-500'}`}>{nextSide === 'L' ? 'LEFT' : 'RIGHT'} foot</button>
              <button type="button" onClick={() => setCounting(false)} className="text-zinc-400">Done</button>
            </div>
          )}
          {recording && <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-red-600 text-[11px] font-bold animate-pulse">REC voice-over</div>}
          {replaying && <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-sky-600 text-[11px] font-bold">Playing voice-over</div>}
          {showSteps && running && !busyText && steps.length > 0 && (
            <div className="absolute top-2 right-2 z-[3] rounded-lg bg-black/75 px-2.5 py-1 text-center leading-tight">
              <div className="text-[9px] uppercase tracking-wider text-zinc-400">Steps</div>
              <div className="text-xl font-extrabold">{testSteps.filter((st) => st.t <= t + 0.02).length}<span className="text-xs text-[#8A9AB5]">/{testSteps.length}</span></div>
              {trackedFrom != null && trackedFrom > 0.5 && <div className="text-[10px] text-[#E3B85F]">seen from {trackedFrom.toFixed(1)} s</div>}
            </div>
          )}
          {poseOn && track && mv.kind === 'upper' && (() => { const a = armsAt(poseAt(track, t), track.w, track.h); return (
            <div className="absolute top-2 right-2 z-[3] rounded-lg bg-black/75 px-3 py-1.5 leading-tight">
              <div className="text-[11px] font-semibold text-[#C9D4E5]">Arm angle</div>
              <div className="text-[18px] font-extrabold tabular-nums"><span className="text-orange-400">L</span> {a ? Math.round(a.left) : '—'}° <span className="text-sky-400 ml-1">R</span> {a ? Math.round(a.right) : '—'}°</div>
            </div>); })()}
          {cur && poseOn && mv.kind !== 'upper' && viewMode !== 'video' && (
            <div className="absolute bottom-2 left-2 rounded bg-black/70 px-2 py-1 text-[10px] leading-tight font-mono">
              <div><span className="text-orange-400">L</span> knee {Math.round(cur.lKnee)}° hip {Math.round(cur.lHip)}°</div>
              <div><span className="text-sky-400">R</span> knee {Math.round(cur.rKnee)}° hip {Math.round(cur.rHip)}°</div>
              <div>trunk {Math.round(cur.trunk)}°</div>
            </div>
          )}
          {cmp && <div className="absolute top-2 right-2 z-[3] px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold">A · {fmtDate(video.recorded_on ?? video.created_at)}</div>}
        </div>
        {cmp && cmpMode === 'side' && cmpUrl && (
          <div className="relative bg-[#0D1728] rounded-lg overflow-hidden" style={{ aspectRatio: String(cmpAspect), width: '100%', maxHeight: 'var(--stage-h)' }}>
            <video ref={bRef} src={cmpUrl} playsInline muted preload="auto" crossOrigin="anonymous" className="absolute inset-0 w-full h-full"
              onLoadedMetadata={(e) => { const b = e.currentTarget; if (b.videoWidth) setCmpAspect(b.videoWidth / b.videoHeight); }} />
            <canvas ref={bCanvas} className="absolute inset-0 w-full h-full pointer-events-none" />
            <div className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold">B · {fmtDate(cmp.recorded_on ?? cmp.created_at)}</div>
          </div>
        )}
        </div>
  </>);
  const compareBar = (<>
        {cmp && (
          <Card className="flex flex-wrap items-center gap-1.5 p-2 text-xs">
            <span className="font-semibold truncate max-w-[40%]">{cmp.title || drillName(cmp.drill)}</span>
            <Segmented value={cmpMode} onChange={setCmpMode} options={[{ id: 'side', label: 'Side by side' }, { id: 'overlay', label: 'Overlay' }]} />
            {cmpMode === 'overlay' && (
              <label className="flex items-center gap-1 text-[11px] text-zinc-400">Ghost
                <input type="range" min={0.15} max={0.85} step={0.05} value={ghost} onChange={(e) => setGhost(+e.target.value)} className="w-20 accent-[#2D7BFF]" />
              </label>
            )}
            <span className="w-px h-6 bg-zinc-800" />
            <span className="text-[11px] text-zinc-400">B</span>
            <ToolBtn on={false} onClick={() => nudgeB(-1)}>‹ 1f</ToolBtn>
            <ToolBtn on={false} onClick={() => nudgeB(1)}>1f ›</ToolBtn>
            {locked
              ? <span className="text-[11px] text-emerald-300">synced{offset ? ` (${offset > 0 ? '+' : ''}${offset.toFixed(2)} s)` : ''}</span>
              : <ToolBtn on onClick={lockSync}>Sync here</ToolBtn>}
            <span className="text-[10px] text-[#8A9AB5] w-full">Line both clips up on the same moment (e.g. first touchdown): move A with the main controls, B with its ‹ 1f ›, then Sync here.</span>
          </Card>
        )}
  </>);
  const poseMsgEl = (<>
        {busyText && <div className="text-[12px] text-[#9CB0CD] text-center">{busyText}</div>}
  </>);
  async function saveMark(title: string, body: string) {
    const frame = Math.round(t * fps);
    const a = track ? angles.reduce<typeof angles[number] | null>((best, x) => (!best || Math.abs(x.t - t) < Math.abs(best.t - t) ? x : best), null) : null;
    const arms = track ? armsAt(poseAt(track, t), track.w, track.h) : null;
    const ang: Record<string, number> = {};
    if (a && Math.abs(a.t - t) < 0.1) Object.assign(ang, { l_knee: Math.round(a.lKnee), r_knee: Math.round(a.rKnee), l_hip: Math.round(a.lHip), r_hip: Math.round(a.rHip), trunk: Math.round(a.trunk) });
    if (arms) Object.assign(ang, { l_arm: Math.round(arms.left), r_arm: Math.round(arms.right) });
    const data: MarkData = { mark: true, frame, ...(Object.keys(ang).length ? { angles: ang } : {}) };
    try {
      await saveNote({ video_id: video.id, kind: 'note', t_start: +t.toFixed(3), title, body: body || null, visible_to_athlete: true, timeline: [data as unknown as TimelineEvent] });
      await loadSide();
    } catch (e) { setErr((e as Error).message); throw e; }
  }
  const playbackEl = (<>
        <div className="flex items-center gap-1 sm:gap-2 xl:gap-3 px-0 sm:px-1">
          <button type="button" onClick={() => (playing ? pause() : play())} disabled={!!replaying} aria-label={playing ? 'Pause' : 'Play'} className="w-10 h-10 grid place-items-center text-white hover:text-[#FF9A4A]">
            {playing ? <Pause className="w-6 h-6" fill="currentColor" /> : <Play className="w-6 h-6" fill="currentColor" />}
          </button>
          <button type="button" onClick={() => step(-1)} disabled={!!replaying} aria-label="Back one frame" className="w-8 h-10 grid place-items-center text-[#C9D4E5] hover:text-white"><SkipBack className="w-4 h-4" fill="currentColor" /></button>
          <button type="button" onClick={() => step(1)} disabled={!!replaying} aria-label="Forward one frame" className="w-8 h-10 grid place-items-center text-[#C9D4E5] hover:text-white"><SkipForward className="w-4 h-4" fill="currentColor" /></button>
          <span className="hidden min-[400px]:inline font-mono text-[12px] sm:text-[13px] text-[#D6DEEB] whitespace-nowrap tabular-nums">{fmtT(t)}<span className="hidden sm:inline"> / {fmtT(dur)}</span></span>
          <div className="relative flex-1 min-w-[60px]">
            <input type="range" min={0} max={dur || 1} step={0.001} value={t} disabled={!!replaying}
              onChange={(e) => { pause(); seek(+e.target.value); }} className="proven-scrub w-full" style={{ ['--p' as string]: `${dur ? (100 * t) / dur : 0}%` }} />
            <div className="absolute inset-x-0 -bottom-1.5 h-1.5 pointer-events-none">
              {dur > 0 && markers.map((mk, i) => (
                <span key={i} className="absolute top-0 w-1 h-1.5 rounded-sm" style={{ left: `calc(${(100 * mk.t) / dur}% - 2px)`, background: mk.c }} />
              ))}
              {dur > 0 && marks.map((n) => (
                <span key={n.id} className="absolute -top-5 w-0.5 h-4 bg-white" style={{ left: `${(100 * Number(n.t_start ?? 0)) / dur}%` }} />
              ))}
            </div>
          </div>
          <button type="button" onClick={() => { const r = [0.1, 0.25, 0.5, 1]; setSpeed(r[(r.indexOf(rate) + 1) % r.length]); }} disabled={!!replaying}
            className="h-9 px-2 sm:px-3 rounded-lg bg-[#111E33] text-[13px] font-semibold tabular-nums shrink-0" title="Playback speed">{rate === 1 ? '1.0' : rate}x</button>
          {isCoach && <MarkButton open={marking} onToggle={() => { pause(); setMarking((m) => !m); }} />}
          <button type="button" onClick={() => void fullScreen()} aria-label="Full screen" className="w-9 h-9 grid place-items-center text-[#C9D4E5] hover:text-white"><Maximize className="w-5 h-5" /></button>
        </div>
        {marking && <MarkForm frame={Math.round(t * fps)} onSave={saveMark} onClose={() => setMarking(false)} />}
        <MarkChips marks={marks} current={Math.round(t * fps)} onJump={jump} onDelete={isCoach ? (n) => void (async () => { try { await deleteNote(n); await loadSide(); } catch (e) { setErr((e as Error).message); } })() : undefined} />
        <div className="flex justify-between px-2 text-[10px] font-mono text-[#5F7396]">
          <span>Frame {Math.round(t * fps)} of {Math.max(0, Math.round(dur * fps) - 1)}</span><span>{Math.round(fps)} fps</span>
        </div>
  </>);
  const timelineEl = (<>
        {track ? <Tracks dur={dur} t={t} steps={running ? steps : []} speeds={speeds} findings={(report?.findings ?? []).flatMap((f) => f.times_s)} timing={timingRes} onJump={jump} unit={scale && !follows ? 'm/s' : 'ht/s'} />
          : <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 px-4 py-3 text-[13px] text-[#8A9AB5] flex items-center gap-3">Run pose to see ground contacts, events and speed on the timeline. <Btn className="ml-auto h-9 px-4" onClick={() => void runPose()}>Run pose</Btn></div>}
  </>);
  const choicesEl = (<>
        {choices && (
          <Card className="flex flex-col gap-2 max-h-72 overflow-y-auto">
            <div className="flex items-center"><Label>Compare with…</Label><button type="button" className="ml-auto text-[11px] text-[#8A9AB5]" onClick={() => setChoices(null)}>Close</button></div>
            {!choices.length && <div className="text-xs text-[#8A9AB5]">Loading clips…</div>}
            {choices.map((c) => (
              <button key={c.id} type="button" onClick={() => void pickCompare(c)} className="text-left flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-[#111E33]">
                <span className="flex-1 text-xs truncate">{c.title || drillName(c.drill)}</span>
                <span className="text-[10px] text-[#8A9AB5]">{fmtDate(c.recorded_on ?? c.created_at)}</span>
              </button>
            ))}
          </Card>
        )}
  </>);
  const errEl = (<>
        {err && <div className="text-xs text-orange-400">{err}</div>}
  </>);
  const keysEl = (<>
        <div className="hidden xl:block text-[10px] text-zinc-600 text-center">Keys: Space play/pause · ←/→ frame (Shift ×10) · 1–4 speed · P skeleton · D pen · L line · R arrow · C circle · A angle · Z undo · [ ] mark left/right foot · Esc stop drawing</div>
  </>);
  const summaryCards = (<>
          <MetricsCard n={allNumbers} stepCount={stride?.count ?? null} hasTrack={!!track} />
          {sprintTimingCard}
          <AiCoachingCard report={report} findings={ca?.findings ?? []} hasTrack={!!track} onJump={jump} onAnalyze={() => setPanel('ai')} />
          <NextStepsCard videoId={video.id} findings={ca?.findings ?? []} report={report} />
  </>);
  const peopleEl = (<>
        {locks.length > 0 && (
          <Card>
            <div className="flex items-center justify-between mb-2">
              <div className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">Locked athletes · {locks.length}</div>
              {isCoach && canEditClip && <button type="button" onClick={() => { if (playing) pause(); setPicking(true); }} className="text-[11px] text-emerald-300 underline">+ Lock another</button>}
            </div>
            <div className="flex flex-col gap-1.5">
              {locks.map((p) => {
                const a = roster.find((x) => x.id === p.athleteId);
                return (
                  <div key={p.no} className={`flex flex-col gap-1 px-2 py-1.5 rounded-lg border ${p.no === focusNo ? 'border-emerald-300/70 bg-emerald-400/5' : 'border-[#1C2A42]'}`}>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ background: p.color }} />
                      <span className="flex-1 min-w-0 truncate text-[13px] font-semibold text-white">{a ? `${a.first_name} ${a.last_name}` : 'Athlete'}</span>
                      {p.lockState === 'pending' && <span className="text-[11px] text-emerald-200">locking on…</span>}
                      {p.lockState === 'done' && <span className="text-[10px] text-[#8A9AB5]" title="Share of the clip this athlete is followed">{Math.round(p.coverage * 100)}%</span>}
                      {p.lockState === 'done' && <button type="button" onClick={() => void focusPerson(p)} className={`text-[11px] px-2 py-0.5 rounded font-bold ${p.no === focusNo ? 'bg-white text-black' : 'bg-zinc-700'}`}>{p.no === focusNo ? 'Analysing' : 'Analyse'}</button>}
                      {isCoach && canEditClip && <button type="button" title="Stop following this athlete" onClick={() => void unlock(p.no)} className="text-[12px] text-[#8A9AB5] px-1">✕</button>}
                    </div>
                    {p.lockState === 'failed' && <span className="text-[11px] text-orange-300">{p.lockError ?? 'Could not lock on.'} Tap them again on a clear frame.</span>}
                    {p.lockState === 'done' && p.coverage < 0.6 && <span className="text-[10px] text-[#8A9AB5]">Lost them for part of the clip — pause where they're visible and tap them again to re-lock.</span>}
                  </div>
                );
              })}
            </div>
            {autoPeople.length > 0 && (
              <button type="button" onClick={() => setShowAll((x) => !x)} className="mt-2 text-[11px] text-[#8A9AB5] underline">{showAll ? 'Hide everyone else' : `Show everyone (${autoPeople.length} numbered by the server)`}</button>
            )}
          </Card>
        )}
        {locks.length === 0 && isCoach && canEditClip && (
          <button type="button" onClick={() => { if (playing) pause(); setPicking(true); }} className="rounded-lg border border-emerald-400/50 bg-emerald-400/5 px-3 py-2 text-left text-[12px] text-emerald-200">
            <b>Lock on to an athlete</b> — pause where they're clear, tap them and pick their name (or make a new athlete). PROVEN follows only them.
          </button>
        )}
        {autoPeople.length > 0 && (!locks.length || showAll) && (
          <Card>
            <div className="flex items-center justify-between mb-2">
              <div className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">People in this clip · {autoPeople.length}</div>
              <div className="text-[10px] text-[#8A9AB5]">tap a number on the video, or Analyse</div>
            </div>
            <div className="flex flex-col gap-1.5">
              {autoPeople.map((p) => (
                <div key={p.no} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border ${p.no === focusNo ? 'border-white/60 bg-white/5' : 'border-[#1C2A42]'}`}>
                  <span className="w-9 h-7 shrink-0 rounded-md grid place-items-center text-[12px] font-black text-black" style={{ background: p.color }}>#{p.no}</span>
                  {isCoach ? (
                    <select value={p.athleteId ?? ''} onChange={(e) => void changePerson(p.no, { athleteId: e.target.value || null })} className="min-w-0 flex-1 bg-[#111E33] border border-[#2A3A56] rounded px-1.5 py-1 text-[12px]">
                      <option value="">Who is this?</option>
                      {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}
                    </select>
                  ) : <span className="flex-1 text-[12px]">{nameOf(p)}</span>}
                  {p.namedBy === 'face' && <span title="Recognised by face" className="text-[10px] text-emerald-300">face ✓</span>}
                  <span className="text-[10px] text-[#8A9AB5] w-9 text-right" title="Share of the clip this person is tracked">{Math.round(p.coverage * 100)}%</span>
                  <button type="button" title={p.review ? 'In the review' : 'Left out of the review'} onClick={() => void changePerson(p.no, { review: !p.review })} className={`text-[11px] px-1.5 py-0.5 rounded ${p.review ? 'bg-emerald-500/20 text-emerald-300' : 'bg-zinc-800 text-[#8A9AB5]'}`}>{p.review ? 'Review ✓' : 'Review'}</button>
                  <button type="button" title={p.hidden ? 'Show on video' : 'Turn off on video'} onClick={() => void changePerson(p.no, { hidden: !p.hidden })} className="text-[11px] w-8 text-zinc-300">{p.hidden ? 'Off' : 'On'}</button>
                  <button type="button" onClick={() => void focusPerson(p)} className={`text-[11px] px-2 py-0.5 rounded font-bold ${p.no === focusNo ? 'bg-white text-black' : 'bg-zinc-700'}`}>{p.no === focusNo ? 'Analysing' : 'Analyse'}</button>
                </div>
              ))}
            </div>
          </Card>
        )}
  </>);
  const noTrackMeasure = (<>
            <Card className="text-sm text-zinc-400 flex flex-col gap-2">
              Run pose to measure this clip: joint angles every frame, each step’s ground contact, where the foot lands vs the hip, knee drive, trunk and left/right.
              <Btn onClick={() => void runPose()}>Run pose on this clip</Btn>
            </Card>
  </>);
  const zonesEl = (<>
              {zonePlan.length > 0 && (
                <Card>
                  <Label>Analysis zones{setup ? ` · ${setup.name}` : ' · sprint (pick the test to change)'}</Label>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {laneOk ? 'Zone lines found from the lane: where the hips cross each line.'
                      : zoneCuts.length ? 'Zone lines marked on this clip. Times and distances need the lane; steps, contacts and angles are measured per zone.'
                      : 'No lane on this clip: go to the frame where the hips cross each zone line and mark it. Times and distances need the lane.'}
                  </div>
                  {!laneOk && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {[...new Set(zonePlan.flatMap((z) => [z.fromM, z.toM]).filter((m) => m > 0))].map((m) => {
                        const c = zoneCuts.find((x) => Math.abs(x.m - m) < 0.01);
                        return (
                          <button key={m} onClick={() => markZone(m)} className="text-[11px] px-2 py-1 rounded-lg border border-[#2D7BFF]/50 bg-[#2D7BFF]/10 hover:bg-[#2D7BFF]/25">
                            Hips cross {+m.toFixed(1)} m here{c ? ` (now ${c.t.toFixed(2)} s)` : ''}
                          </button>
                        );
                      })}
                      {zoneCuts.length > 0 && <button onClick={clearZones} className="text-[11px] px-2 py-1 rounded-lg border border-zinc-600 text-zinc-400 hover:text-white">Clear zone lines</button>}
                    </div>
                  )}
                  <div className="flex flex-col gap-3 mt-3">
                    {zoneWins.map((z, i) => {
                      const d = ZONE_DEFS[z.id];
                      const nums = zoneNums[i] ?? [];
                      return (
                        <div key={z.id} className="rounded-xl border p-3" style={{ borderColor: d.color + '66', background: d.color + '0D' }}>
                          <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="font-bold" style={{ color: d.color }}>{d.name}</span>
                            <span className="text-xs text-zinc-400">{zoneRange(z)}</span>
                            {z.t0 != null && z.t1 != null && (
                              <button onClick={() => seek(z.t0!)} className="ml-auto text-[11px] text-[#7DF3FF] hover:underline">{z.t0.toFixed(2)}–{z.t1.toFixed(2)} s ▸</button>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400 mt-1">{d.what}</div>
                          {z.note && <div className="text-[11px] text-amber-300 mt-1">{z.note}</div>}
                          {z.source === 'run' && z.t1 == null && z.t0 != null && <div className="text-[11px] text-zinc-500 mt-1">Starts at the first running step ({z.t0.toFixed(2)} s).</div>}
                          {nums.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                              {nums.map((n) => (
                                <div key={n.key} className="rounded-lg bg-black/30 px-2 py-1.5">
                                  <div className="text-[10px] text-zinc-400">{n.label}</div>
                                  <div className="text-base font-bold">{n.value}</div>
                                  {n.note && <div className="text-[10px] text-zinc-500">{n.note}</div>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
  </>);
  const numbersEl = (<>
              <Card>
                <Label>{testWin ? `Measured during the test (${testWin[0].toFixed(2)}–${testWin[1].toFixed(2)} s)` : runWin ? `Measured during the run (${runWin[0].toFixed(2)}–${runWin[1].toFixed(2)} s, found from the steps)` : 'Measured over the whole clip'}</Label>
                {!testWin && !runWin && <div className="text-[11px] text-amber-300 mt-1">No run found in this clip, so these cover the whole clip. Pick the test and set the lane to measure only the test.</div>}
                {!testWin && runWin && <div className="text-[11px] text-zinc-400 mt-1">Standing and walking are left out ({steps.length - testSteps.length} of {steps.length} foot contacts). Set the lane to time the test itself.</div>}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                  {Object.entries(allNumbers).filter(([k]) => !['duration_s'].includes(k)).map(([k, val]) => {
                    const info = metricInfo(k);
                    return (
                      <div key={k} className="rounded-lg bg-[#111E33] px-2 py-1.5">
                        <div className="text-[10px] text-[#8A9AB5] truncate">{info?.label ?? k.replace(/_/g, ' ')}</div>
                        <div className="text-sm font-bold">{val}{info?.unit ? <span className="text-[10px] text-[#8A9AB5] font-normal"> {info.unit}</span> : ''}</div>
                      </div>
                    );
                  })}
                </div>
                {!heightM && <div className="text-[11px] text-[#8A9AB5] mt-2">Speed needs the athlete’s height — link the clip to an athlete with a height on file.</div>}
              </Card>
  </>);
  const testEl = (<>
              <Card className="flex flex-col gap-2 border-[#00E5FF]/40">
                <div className="flex items-center gap-2">
                  <Label>Test</Label>
                  <select value={setupId ?? ''} onChange={(e) => setSetupId(e.target.value || null)} className="ml-auto h-8 rounded-md bg-[#111E33] border border-[#2A3A56] px-2 text-[12px] text-white">
                    <option value="">No test setup</option>
                    {SETUPS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </div>
                {track && track.model !== SERVER_MODEL && (
                  <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/60 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-100">
                    This clip was tracked with the phone pose, not the PROVEN server pose.
                    <button type="button" onClick={() => void runPose()} className="ml-auto h-7 px-3 rounded-md bg-amber-400 text-black font-bold">Re-run with server pose</button>
                  </div>
                )}
                {!setup && NO_GRID.has(video.drill ?? '') && <div className="text-[11px] text-zinc-400">Vertical jumps are measured from flight time, not a grid.</div>}
                {setup && (
                  <>
                    <div className="text-[11px] text-zinc-400">{setup.attempts} · best: {setup.best}</div>
                    {legacyLane && <div className="text-[12px] text-amber-300">This clip's lane is from the old two-tap setup ({calib?.marks?.length ?? 2} marks, the rules need 5+). Its times and distances are not used: tap Lane and tap every cone.</div>}
                    {!calib && setup.kind !== 'screen' && <div className="text-[12px] text-amber-300">Set the lane on this clip (Lane, every cone with its distance) to measure it by the rules.</div>}
                    {testRes?.results.length ? (
                      <table className="w-full text-[12px]">
                        <tbody>
                          {testRes.results.map((x) => (
                            <tr key={x.label} className="border-t border-[#1C2A42]"><td className="py-1 text-zinc-300">{x.label}</td><td className="py-1 text-right font-mono font-bold text-white">{x.value}</td><td className="py-1 pl-2 text-[10px] text-[#8A9AB5]">{x.note ?? ''}</td></tr>
                          ))}
                        </tbody>
                      </table>
                    ) : null}
                    {testRes?.issues.map((x) => <div key={x} className="text-[12px] text-amber-300">{x}</div>)}
                    {!!testRes?.times.length && (
                      <div className="flex flex-wrap gap-1.5">{testRes.times.map((x) => <button key={`${x.label}-${x.t}`} type="button" onClick={() => jump(x.t)} className="px-2 py-0.5 rounded-full bg-[#111E33] border border-[#2A3A56] text-[11px]"><span className="text-[#FF9A4A] font-mono">{x.t.toFixed(2)}s</span> {x.label}</button>)}</div>
                    )}
                    {refGrids.length > 0 && (
                      <details className="text-[11px]">
                        <summary className="cursor-pointer text-[#7DF3FF]">Field grid{refGrids.length > 1 ? 's' : ''} for this test ({refGrids.length})</summary>
                        <div className="flex flex-col gap-2 mt-2">{refGrids.map((g) => (
                          <figure key={g.id} className="flex flex-col gap-1"><img src={`data:image/webp;base64,${g.image_webp}`} alt={g.title} className="w-full rounded-md border border-[#1C2A42]" /><figcaption className="text-[10px] text-zinc-400">{g.title}{g.description ? ` — ${g.description}` : ''}</figcaption></figure>
                        ))}</div>
                      </details>
                    )}
                    {setup.cameras.length > 1 && (
                      <div className="flex flex-col gap-2 rounded-lg border border-[#2A3A56] p-2">
                        <div className="flex items-center gap-2 text-[12px]"><b>Cameras of this run</b><span className="text-[#8A9AB5]">{1 + joinIds.length} of {setup.cameras.length}</span>
                          <button type="button" onClick={() => void openJoin()} className="ml-auto h-7 px-3 rounded-md border border-[#00E5FF] text-[#7DF3FF] text-[11px] font-bold">Join cameras</button></div>
                        {joinPick && (
                          <div className="flex flex-col gap-1 max-h-48 overflow-auto">
                            {!joinPick.length && <div className="text-[11px] text-zinc-400">No other clips of this athlete and test.</div>}
                            {joinPick.map((v) => (
                              <label key={v.id} className="flex items-center gap-2 text-[11px]">
                                <input type="checkbox" checked={joinIds.includes(v.id)} onChange={(e) => saveJoin(e.target.checked ? [...joinIds, v.id] : joinIds.filter((x) => x !== v.id))} className="accent-[#00E5FF]" />
                                {v.title || drillName(v.drill)} · {new Date(v.created_at).toLocaleString()}
                              </label>
                            ))}
                            <button type="button" onClick={() => setJoinPick(null)} className="self-end text-[11px] text-zinc-400">Done</button>
                          </div>
                        )}
                        {joinParts.filter((p) => !p.part).map((p) => <div key={p.id} className="text-[11px] text-amber-300">Clip {p.id.slice(0, 4)}: {p.why}</div>)}
                        {joined && (
                          <>
                            {joined.results.length > 0 && (
                              <table className="w-full text-[12px]"><tbody>
                                {joined.results.map((x) => <tr key={x.label} className="border-t border-[#1C2A42]"><td className="py-1 text-zinc-300">{x.label}</td><td className="py-1 text-right font-mono font-bold text-white">{x.value}</td><td className="py-1 pl-2 text-[10px] text-[#8A9AB5]">{x.note ?? ''}</td></tr>)}
                              </tbody></table>
                            )}
                            {joined.issues.map((x) => <div key={x} className="text-[11px] text-amber-300">{x}</div>)}
                            <div className="text-[10px] text-[#8A9AB5]">Joined on the marks neighbouring cameras both see; each camera keeps its own lane calibration.</div>
                          </>
                        )}
                      </div>
                    )}
                    <div className="text-[10px] text-[#8A9AB5]">Measured by PROVEN Measurement Rules v1: times from first movement or mark crossings (hip centre), distances on the calibrated lane. Invalid trials say why.</div>
                  </>
                )}
              </Card>
  </>);
  const strideEl = (<>
              {stride && (
                <Card className="flex flex-col gap-2 border-proven/30">
                  <div className="flex items-center gap-2">
                    <Label>Steps & stride</Label>
                    <label className="ml-auto flex items-center gap-1 text-[11px] text-zinc-400"><input type="checkbox" checked={showSteps} onChange={(e) => setShowSteps(e.target.checked)} className="accent-[#2D7BFF]" /> on video</label>
                  </div>
                  {stationOffer && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/60 bg-emerald-950/40 px-3 py-2 text-[12px] text-emerald-100">Same camera view as station “{stationOffer.st.name}” (match {Math.round(stationOffer.score * 100)}%) — its calibration is applied.<button type="button" onClick={keepStation} className="ml-auto h-7 px-3 rounded-md bg-emerald-400 text-black font-bold">Keep</button><button type="button" onClick={() => { setStationOffer(null); setCalib(null); }} className="h-7 px-3 rounded-md border border-emerald-400/60">Not this</button></div>}
                  {stationNote && <div className="text-[11px] text-emerald-300">{stationNote}</div>}
                  {oldCalib && !calib && <div className="rounded-lg border border-amber-500/60 bg-amber-950/40 px-3 py-2 text-[12px] text-amber-200">This clip had an old calibration (not a level lane), so it isn’t used. Tap Set the lane: start mark, finish mark, distance.</div>}
                  {calib && laneFit && <div className={`text-[11px] ${laneFit.grade === 'check' ? 'text-red-300' : laneFit.grade === 'unchecked' ? 'text-amber-300' : 'text-emerald-300'}`}>Lane: {laneFit.n} cones · {GRADE_TEXT[laneFit.grade]}{laneFit.checkCm != null ? ` (worst cone ${laneFit.checkCm} cm)` : ''}.</div>}
                  {laneIssue && <div className="rounded-lg border border-red-500/60 bg-red-950/40 px-3 py-2 text-[12px] text-red-200">{laneIssue}</div>}
                  {!laneIssue && calib && stride.count > 1 && (
                    <div className="text-[11px] text-zinc-300">
                      Step lengths measured: <b>{stride.measured}</b> of {stride.count - 1}.
                      {(() => {
                        const why = new Map<string, number>();
                        stride.rows.forEach((r) => { if (r.stepM == null && r.why) why.set(r.why, (why.get(r.why) ?? 0) + 1); });
                        return [...why].map(([w, n]) => <div key={w} className="text-amber-300">{n} not measured: {w}.</div>);
                      })()}
                    </div>
                  )}
                  {laneWarn.map((w, i) => <div key={i} className="text-[11px] text-amber-300">{w}</div>)}
                  <div className="grid grid-cols-3 gap-2">
                    <Big label={testWin ? "Steps in the test" : runWin ? "Steps in the run" : "Steps (whole clip)"} value={String(stride.count)} sub={`${stride.left} L · ${stride.right} R`} />
                    <Big label="Step length" value={stride.stepM != null && !laneIssue ? `${stride.stepM} m` : '—'} sub="foot to next foot" />
                    <Big label="Stride length" value={stride.strideM != null && !laneIssue ? `${stride.strideM} m` : '—'} sub={!laneIssue && (stride.strideL != null || stride.strideR != null) ? `L ${stride.strideL ?? '—'} · R ${stride.strideR ?? '—'}` : 'same foot to same foot'} />
                    <Big label="Step rate" value={stride.stepRateHz != null ? `${stride.stepRateHz}/s` : '—'} sub={stride.stepRateHz != null ? `${Math.round(stride.stepRateHz * 60)} steps/min` : ''} />
                    <Big label="Speed (step × rate)" value={stride.speedMs != null && !laneIssue ? `${stride.speedMs} m/s` : '—'} sub={stride.speedMs != null && !laneIssue ? `${(stride.speedMs * 2.23694).toFixed(1)} mph` : ''} />
                    <Big label="Lane" value={calib ? `${(calib.meters / LANE_YARD).toFixed(calib.meters % LANE_YARD < 0.01 ? 0 : 1)} yd` : stride.scale ? 'Height' : 'Not set'} sub={calib ? `${calib.meters} m, start to finish` : stride.scale ? 'estimate — set the lane for accuracy' : 'set the lane to get metres'} />
                  </div>
                  {calib && !laneIssue && steps.length > 0 && (
                    <div className="text-[11px] text-zinc-300">
                      <span className="text-[#8A9AB5]">Foot contacts from the start: </span>
                      {steps.filter((st) => st.x != null && !st.issue).map((st) => `${st.side} ${(laneFit ? laneFit.toM(st.x!) : onLane(st.x!, { start: calib.pts[0], finish: calib.pts[1], meters: calib.meters })).toFixed(2)}`).join(' · ')} m
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <ToolBtn on={!!laneStep} onClick={startLane}>{calib ? 'Reset the lane' : 'Set the lane'}</ToolBtn>
                    <ToolBtn on={false} onClick={() => findStation(false)}>Find station</ToolBtn>
                    {calib && <ToolBtn on={false} onClick={() => void replaceHidden('__calibration', { body: '0', shapes: [] }).then(() => setCalib(null))}>Clear calibration</ToolBtn>}
                    <span className="w-px h-6 bg-zinc-800" />
                    <ToolBtn on={counting} onClick={() => { setTool('none'); setCalibrating(false); setCounting((c) => !c); if (playing) pause(); }}>{counting ? 'Counting… (Done)' : 'Count steps by hand'}</ToolBtn>
                    <label className="flex items-center gap-1 text-[11px] text-zinc-400"><input type="checkbox" checked={!!stepEdits.manualOnly} onChange={(e) => void saveSteps({ ...stepEdits, manualOnly: e.target.checked })} className="accent-[#2D7BFF]" /> only my steps</label>
                    {stepEdits.added.length > 0 && <ToolBtn on={false} onClick={() => { if (confirm('Clear the steps you marked?')) void saveSteps({ ...stepEdits, added: [] }); }}>Clear my steps</ToolBtn>}
                    <ToolBtn on={false} onClick={() => addStep('L')}>+ Left foot down here</ToolBtn>
                    <ToolBtn on={false} onClick={() => addStep('R')}>+ Right foot down here</ToolBtn>
                  </div>
                  {follows && <div className="text-[11px] text-orange-300">The camera follows the runner, so step and stride lengths can’t be measured from this clip (steps, step rate and timing still are). Film from a still phone for lengths.</div>}
                  <div className="text-[10px] text-[#8A9AB5]">Count by hand: turn on Count steps, step frame by frame (← →) to each touchdown and click the foot — it alternates left/right (tap the badge to switch); click a footprint again to remove it. “only my steps” ignores the automatic ones.</div>
                  <div className="text-[10px] text-[#8A9AB5]">Calibrate by dragging a line between two marks a known distance apart on the ground (cones, lane lines), in line with the run. Camera must stay still. Keys: [ left foot · ] right foot.</div>
                </Card>
              )}
  </>);
  const stepsTableEl = (<>
              {!!steps.length && (
                <Card className="p-0 overflow-hidden">
                  <div className="px-3 pt-3"><Label>Steps — tap to go to the frame</Label></div>
                  <table className="w-full text-xs mt-2">
                    <thead className="text-[#8A9AB5]"><tr><th className="text-left px-3 py-1">#</th><th>Time</th><th>Foot</th><th>Step</th><th>Stride</th><th>Contact</th><th>Foot ahead</th><th>Knee</th><th /></tr></thead>
                    <tbody>
                      {steps.map((s, i) => {
                        const row = stride?.rows[i];
                        return (
                          <tr key={`${s.t}-${s.side}`} onClick={() => jump(s.t)} className={`border-t border-[#1C2A42] active:bg-[#111E33] cursor-pointer text-center ${Math.abs(t - s.t) < 0.05 ? 'bg-proven/15' : ''}`}>
                            <td className="text-left px-3 py-1.5 font-bold">{i + 1}{s.manual ? <span className="text-[9px] text-[#8A9AB5]"> ✎</span> : null}</td>
                            <td className="font-mono text-[#FF9A4A]">{fmtT(s.t)}</td>
                            <td className={s.side === 'L' ? 'text-orange-400' : 'text-sky-400'}>{s.side}</td>
                            <td title={row?.why ?? ''}>{row?.stepM != null ? `${row.stepM} m` : row?.why ? <span className="text-amber-300">—*</span> : '—'}</td>
                            <td>{row?.strideM != null ? `${row.strideM} m` : '—'}</td>
                            <td>{s.contactMs != null ? `${s.contactMs} ms` : '—'}</td>
                            <td>{s.footAheadPct != null ? `${s.footAheadPct}%` : '—'}</td>
                            <td>{s.kneeAtStrike != null ? `${s.kneeAtStrike}°` : '—'}</td>
                            <td><button type="button" title="Not a step — remove" onClick={(e) => { e.stopPropagation(); removeStep(s); }} className="px-2 text-[#8A9AB5] hover:text-orange-400">✕</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <div className="px-3 py-2 text-[10px] text-[#8A9AB5]">Phone estimates at {track.fps} fps. Film side-on, phone still, whole body in frame for best numbers.</div>
                </Card>
              )}
  </>);
  const findingsEl = (<>{
          !ca ? <Card className="text-sm text-zinc-400">Run pose first — findings come from this clip’s own measurements.</Card>
            : !ca.findings.length ? <Card className="text-sm text-zinc-400">No rule-based flags in this clip. Use the AI analysis for what the numbers can’t see.</Card>
              : ca.findings.map((f) => <FindingCard key={f.key} f={f} onJump={jump} />)
  }</>);
  const aiEl = (<>
          <div className="flex flex-col gap-2">
            <Card className="flex flex-col gap-2">
              <div className="text-xs text-zinc-400">The AI watches this clip and reads its measured numbers, then reports what it sees with timestamps and builds the athlete’s cards.</div>
              <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Focus (optional): e.g. block clearance, arm action, first 3 steps"
                className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
              <Btn onClick={() => void analyze()} disabled={aiBusy || !url}>{aiBusy ? 'Analyzing the clip…' : report ? 'Analyze again' : 'Analyze with AI'}</Btn>
            </Card>
            {report && <ReportView r={report} onJump={jump} />}
            {reports.length > 1 && (
              <Card>
                <Label>Earlier analyses</Label>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {reports.map((r) => (
                    <button key={r.id} type="button" onClick={() => setReport(r.report)} className="h-8 px-2 rounded-md border border-[#1C2A42] text-[11px] text-zinc-300">
                      {new Date(r.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>
  </>);
  const notesEl = (<>
          <div className="flex flex-col gap-2">
            {isCoach && <AddNote onAdd={async (body) => { await saveNote({ video_id: video.id, kind: 'note', t_start: +t.toFixed(3), body }); await loadSide(); }} at={fmtT(t)} />}
            {!visibleNotes.length && <Card className="text-sm text-zinc-400">No notes yet. Draw and “Save drawing”, record a voice-over, or add a note at the current frame.</Card>}
            {visibleNotes.map((n) => (
              <Card key={n.id} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold truncate">{n.kind === 'voiceover' ? '' : n.kind === 'drawing' ? '' : '• '}{n.title || n.body || 'Note'}</div>
                  <div className="text-[11px] text-[#8A9AB5]">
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
                  <button type="button" className="text-[11px] text-[#8A9AB5] px-1" onClick={async () => { if (confirm('Delete this note?')) { try { await deleteNote(n); await loadSide(); } catch (e) { setErr((e as Error).message); } } }}>✕</button>
                )}
              </Card>
            ))}
          </div>
  </>);
  const parts = { titleEl, actionsEl, labEl, newAthEl, toolsRail, clipHeader, drawBar, moreBar, stageEl, compareBar, poseMsgEl, playbackEl, timelineEl, choicesEl, errEl, summaryCards, peopleEl, noTrackMeasure, zonesEl, numbersEl, testEl, strideEl, stepsTableEl, findingsEl, aiEl, notesEl, sprintTimingCard, hasTrack: !!track, runPose: () => void runPose(), metricsCard: <MetricsCard n={allNumbers} stepCount={stride?.count ?? null} hasTrack={!!track} />, aiCard: <AiCoachingCard report={report} findings={ca?.findings ?? []} hasTrack={!!track} onJump={jump} onAnalyze={() => setPanel('ai')} />, nextSteps: <NextStepsCard videoId={video.id} findings={ca?.findings ?? []} report={report} />, findingsCount: ca?.findings.length ?? 0, notesCount: visibleNotes.length, fps: track?.fps ?? fps, poseModel: track?.model ?? null, calibrated: !!calib, laneGrade: laneFit?.grade ?? null, scaleSource: scale?.source ?? null, url, t, dur, steps: testSteps, allSteps: running ? steps : [], running, movement: mv, follow: fpath, trackedFrom, jump, numbers: allNumbers, stride, playing, title: shownName, athleteId, lanes: laneFit?.n ?? 0, follows: !!follows, heightM, manualSteps: !!stepEdits.manualOnly };
  if (workspace) return <div ref={rootRef} className="flex flex-col flex-1 min-h-0 min-w-0 bg-[#091321]">{workspace(parts)}</div>;
  return (
    <div ref={rootRef} className={embedded ? 'relative text-zinc-100 flex flex-col [--stage-h:56vh] xl:[--stage-h:calc(100dvh-420px)]' : 'fixed inset-0 z-30 bg-[#070E1A] text-zinc-100 flex flex-col overflow-y-auto xl:overflow-hidden [--stage-h:56vh] xl:[--stage-h:calc(100dvh-360px)]'}>
        {labEl}
      {!embedded && (
        <header className="sticky top-0 z-10 flex items-center gap-2 px-4 h-11 bg-[#070E1A]/95 border-b border-[#1C2A42]">
          <button type="button" onClick={() => { stopReplay(); onClose(); }} className="text-sm text-[#FF9A4A] font-semibold">‹ Back</button>
          <span className="text-[12px] text-[#8A9AB5] truncate">Video Analysis</span>
        </header>
      )}
        {newAthEl}
      <div className="w-full mx-auto px-2 xl:px-0 pt-2 pb-10 xl:pb-0 flex flex-col gap-3 xl:grid xl:grid-cols-[minmax(0,1fr)_420px] 2xl:grid-cols-[minmax(0,1fr)_460px] xl:gap-4 xl:items-start">
        <div className={`flex flex-col gap-3 min-w-0 ${embedded ? '' : 'xl:h-[calc(100dvh-52px)] xl:overflow-y-auto xl:pb-6 xl:pl-4'}`}>
        <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-2.5 xl:p-3 flex flex-col xl:flex-row gap-3">
          {/* tools rail */}
        {toolsRail}
        <div className="flex-1 min-w-0 flex flex-col gap-2.5">
        {/* clip header */}
        {clipHeader}
        {drawBar}
        {moreBar}
        {/* stage (+ compare) */}
        {stageEl}
        {compareBar}
        {poseMsgEl}

        {/* playback */}
        {playbackEl}
        </div>
        </div>

        {/* timeline */}
        {timelineEl}
        {choicesEl}
        {errEl}
        {keysEl}
        </div>
        <div className={`flex flex-col gap-3 ${embedded ? '' : 'xl:h-[calc(100dvh-52px)] xl:overflow-y-auto xl:pb-6 xl:pr-4'}`}>
        {summaryCards}

        {peopleEl}

        <Segmented value={panel} onChange={setPanel} options={[
          { id: 'measure', label: 'Measure' }, { id: 'findings', label: `Findings${ca?.findings.length ? ` ${ca.findings.length}` : ''}` },
          { id: 'ai', label: 'AI analysis' }, { id: 'notes', label: `Notes${visibleNotes.length ? ` ${visibleNotes.length}` : ''}` },
        ]} />

        {panel === 'measure' && (
          !track ? noTrackMeasure : (
            <>
        {zonesEl}
        {numbersEl}
        {testEl}
        {strideEl}
        {stepsTableEl}
            </>
          )
        )}

        {panel === 'findings' && findingsEl}

        {panel === 'ai' && aiEl}

        {panel === 'notes' && notesEl}
        </div>
      </div>
    </div>
  );
}

function ToolBtn({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`h-8 px-2.5 rounded-md text-xs font-semibold border ${on ? 'border-proven bg-proven/25 text-white' : 'border-[#1C2A42] text-zinc-300'}`}>
      {children}
    </button>
  );
}

function TimeChips({ times, onJump }: { times: number[]; onJump: (t: number) => void }) {
  if (!times.length) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {times.slice(0, 8).map((x, i) => (
        <button key={i} type="button" onClick={() => onJump(x)} className="h-7 px-2 rounded-md bg-[#111E33] border border-[#1C2A42] text-[11px] font-mono text-[#FF9A4A]">{fmtT(x)}</button>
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
      <div className="text-xs text-zinc-300"><b>{f.value}</b> {f.unit} <span className="text-[#8A9AB5]">· target {f.threshold}</span></div>
      <div className="text-[11px] text-[#8A9AB5]">{f.note}</div>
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
          <span className="ml-auto text-[10px] text-[#8A9AB5]">{r.movement} · {r.phase?.replace('_', ' ')}{r.watched_video === false ? ' · numbers only' : ' · watched the clip'}</span>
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
          <div className="text-xs text-zinc-200"><span className="text-[#8A9AB5]">Seen: </span>{f.seen}</div>
          {f.numbers && <div className="text-xs text-zinc-300"><span className="text-[#8A9AB5]">Numbers: </span>{f.numbers}</div>}
          {f.cause && <div className="text-xs text-zinc-300"><span className="text-[#8A9AB5]">Why: </span>{f.cause}</div>}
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
                {s.time_s != null && <button type="button" onClick={() => onJump(s.time_s!)} className="ml-1 font-mono text-[#FF9A4A]">{fmtT(s.time_s)}</button>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {cardGateNote(r) && <Card className="text-xs text-[#8A9AB5]"><b className="text-zinc-200">Training cards: </b>{cardGateNote(r)}</Card>}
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
      <input value={s} onChange={(e) => setS(e.target.value)} placeholder={`Note at ${at}…`} className="flex-1 h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
      <Btn className="h-10" disabled={!s.trim() || busy} onClick={async () => { setBusy(true); try { await onAdd(s.trim()); setS(''); } finally { setBusy(false); } }}>Add</Btn>
    </Card>
  );
}

/** Fine-scrub jog wheel: drag left/right to move frame by frame (like OnForm's flywheel). */
export function Jog({ onStep, disabled }: { onStep: (n: number) => void; disabled?: boolean }) {
  const last = useRef<number | null>(null);
  const acc = useRef(0);
  const [shift, setShift] = useState(0);
  const PX = 9; // pixels per frame
  return (
    <div
      className={`relative h-9 rounded-lg border border-[#1C2A42] bg-[#0D1728] overflow-hidden select-none touch-none ${disabled ? 'opacity-40' : 'cursor-ew-resize'}`}
      onPointerDown={(e) => { if (disabled) return; e.currentTarget.setPointerCapture(e.pointerId); last.current = e.clientX; acc.current = 0; }}
      onPointerMove={(e) => {
        if (last.current == null) return;
        const dx = e.clientX - last.current; last.current = e.clientX;
        acc.current += dx; setShift((s) => s + dx);
        while (Math.abs(acc.current) >= PX) { const d = Math.sign(acc.current); onStep(d); acc.current -= d * PX; }
      }}
      onPointerUp={() => { last.current = null; }} onPointerCancel={() => { last.current = null; }}
      title="Drag to scrub frame by frame"
    >
      <div className="absolute inset-y-0 -left-10 -right-10" style={{
        transform: `translateX(${((shift % 18) + 18) % 18}px)`,
        backgroundImage: 'repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0 2px, transparent 2px 9px, rgba(255,255,255,0.08) 9px 11px, transparent 11px 18px)',
      }} />
      <div className="absolute inset-y-0 left-1/2 w-0.5 bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
      <div className="absolute inset-0 flex items-center justify-between px-3 text-[10px] font-semibold text-[#8A9AB5] pointer-events-none"><span>‹ drag</span><span>frames ›</span></div>
    </div>
  );
}

function Big({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg bg-[#111E33] px-2.5 py-2">
      <div className="text-[10px] text-[#8A9AB5] truncate">{label}</div>
      <div className="text-lg font-extrabold leading-tight">{value}</div>
      {sub && <div className="text-[10px] text-[#8A9AB5] truncate">{sub}</div>}
    </div>
  );
}

/** Footprints at every touchdown (numbered, orange = left, blue = right), step lengths between them, and the calibration line. */
function drawSteps(ctx: CanvasRenderingContext2D, W: number, H: number, steps: Step[], stride: StrideSummary | null, calib: { pts: [[number, number], [number, number]]; meters: number; marks?: Mark[] } | null, now: number, follows = false) {
  const fs = Math.max(11, Math.min(W, H * 1.6) / 55);
  ctx.save();
  if (calib && calib.meters > 0) {
    // one fixed line on the ground from START to FINISH, with every calibration cone on it
    const fit = fitLane(calib.marks?.length ? calib.marks : [{ x: calib.pts[0][0], y: calib.pts[0][1], m: 0 }, { x: calib.pts[1][0], y: calib.pts[1][1], m: calib.meters }]);
    const xa = fit ? fit.toX(0) : calib.pts[0][0], xb = fit ? fit.toX(calib.meters) : calib.pts[1][0];
    const ya = fit ? fit.yAt(xa) : calib.pts[0][1], yb = fit ? fit.yAt(xb) : calib.pts[1][1];
    ctx.strokeStyle = '#00E5FF'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(xa * W, ya * H); ctx.lineTo(xb * W, yb * H); ctx.stroke();
    for (const c of calib.marks ?? []) {
      const cx = c.x * W, cy = (fit ? fit.yAt(c.x) : c.y) * H;
      ctx.fillStyle = c.m === 0 ? '#34C759' : c.m === calib.meters ? '#FF3B30' : '#FFB020';
      ctx.beginPath(); ctx.arc(cx, cy, fs * 0.35, 0, Math.PI * 2); ctx.fill();
      ctx.font = `800 ${fs * 0.7}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${+c.m.toFixed(2)} m`, cx, cy + fs * 1.2); ctx.textAlign = 'start';
    }
    tag(ctx, ((xa + xb) / 2) * W, ((ya + yb) / 2) * H - fs * 1.3, `${calib.meters} m`, '#00E5FF', fs);
  }
  // A footprint is where the foot landed in the picture at that moment. With a following camera that holds for an instant;
  // in any clip, once the camera pans or the athlete has run on, an old footprint marks the wrong spot — so only nearby steps show.
  const pts = steps.filter((s) => s.x != null && s.y != null && (follows ? Math.abs(s.t - now) < 0.35 : s.t <= now + 2));
  pts.forEach((s, i) => {
    const x = s.x! * W, y = s.y! * H, col = s.side === 'L' ? '#FF7A00' : '#2D9BFF';
    const past = s.t <= now + 0.02, near = Math.abs(s.t - now) < 0.12;
    const prev = pts[i - 1];
    if (prev && past && !follows) {
      const px = prev.x! * W, yy = Math.max(y, prev.y! * H) + fs * 1.6;
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, yy - 5); ctx.lineTo(px, yy); ctx.lineTo(x, yy); ctx.lineTo(x, yy - 5); ctx.stroke();
      const row = stride?.rows.find((r) => Math.abs(r.t - s.t) < 1e-6 && r.side === s.side);
      if (row?.stepM != null) tag(ctx, (px + x) / 2, yy + fs * 0.9, `${row.stepM} m`, '#FFFFFF', fs * 0.85);
    }
    ctx.globalAlpha = past ? 1 : 0.35;
    ctx.fillStyle = col; ctx.strokeStyle = near ? '#FFFFFF' : 'rgba(0,0,0,0.7)'; ctx.lineWidth = near ? 3 : 2;
    ctx.beginPath(); ctx.ellipse(x, y, fs * 0.9, fs * 0.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#FFFFFF'; ctx.font = `800 ${fs * 0.75}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(steps.indexOf(s) + 1), x, y + 1);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
  });
  ctx.restore();
}

function tag(ctx: CanvasRenderingContext2D, cx: number, cy: number, text: string, color: string, fs: number) {
  ctx.font = `800 ${fs}px Inter, sans-serif`;
  const w = ctx.measureText(text).width + fs * 0.8, h = fs * 1.5;
  ctx.fillStyle = 'rgba(5,8,14,0.85)'; ctx.beginPath(); ctx.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, cx, cy + 1);
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
}


/** SprintLab timeline tracks: GC = ground contacts (L/R), EV = events, SPD = centre-of-mass speed. */
function Tracks({ dur, t, steps, speeds, findings, timing, onJump, unit }: { dur: number; t: number; steps: Step[]; speeds: { t: number; v: number | null }[]; findings: number[]; timing: TimingResult | null; onJump: (t: number) => void; unit: string }) {
  if (!dur) return null;
  const X = (x: number) => (100 * x) / dur;
  const vmax = Math.max(0.01, ...speeds.map((s) => s.v ?? 0));
  const pts = speeds.filter((s) => s.v != null).map((s) => `${X(s.t)},${34 - (30 * s.v!) / vmax}`).join(' ');
  const tick = dur > 8 ? 1 : 0.5;
  const ticks = Array.from({ length: Math.floor(dur / tick) + 1 }, (_, i) => +(i * tick).toFixed(2));
  const label = 'h-full flex items-center pl-3 text-[13px] font-bold text-[#C9D4E5]';
  return (
    <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 px-2 pt-2 pb-1 select-none">
      <div className="grid grid-cols-[52px_1fr] cursor-pointer" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onJump(Math.max(0, Math.min(dur, ((e.clientX - r.left - 52) / (r.width - 52)) * dur))); }}>
        <div className="flex flex-col">
          <span className={`${label} h-9`}>GC</span><span className={`${label} h-9`}>EV</span><span className={`${label} h-12`}>SPD</span>
        </div>
        <div className="relative border-l border-[#1C2A42]">
          <div className="relative h-9">
            {steps.map((s, i) => (
              <span key={i} className="absolute top-2.5 h-3.5 rounded-full" title={`${s.side === 'L' ? 'Left' : 'Right'} · ${s.contactMs ?? '?'} ms`}
                style={{ left: `${X(s.t)}%`, width: `max(14px, ${X((s.contactMs ?? 100) / 1000)}%)`, background: s.side === 'L' ? '#FF7A1A' : '#2D9BFF' }} />
            ))}
          </div>
          <div className="relative h-9">
            {findings.map((x, i) => <span key={`f${i}`} className="absolute top-3 w-2.5 h-2.5 rotate-45 bg-red-500" style={{ left: `calc(${X(x)}% - 5px)` }} />)}
            {timing?.start != null && <span className="absolute top-1 h-7 w-0.5 bg-[#2BFF88]" style={{ left: `${X(timing.start)}%` }} />}
            {timing?.finish != null && <span className="absolute top-1 h-7 w-0.5 bg-red-400" style={{ left: `${X(timing.finish)}%` }} />}
          </div>
          <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="block w-full h-12">
            {pts && <polyline points={pts} fill="none" stroke="#00E5FF" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />}
          </svg>
          <span className="absolute right-1 bottom-0.5 text-[10px] text-[#5F7396] font-mono">max {vmax.toFixed(2)} {unit}</span>
          <span className="absolute -top-1 bottom-0 w-0.5 bg-white pointer-events-none" style={{ left: `${X(t)}%` }}><span className="absolute -top-0.5 -left-[5px] w-3 h-1.5 bg-white" /></span>
        </div>
        <span />
        <div className="relative h-6 border-t border-[#1C2A42]">
          {ticks.map((x) => (
            <span key={x} className="absolute top-0 flex flex-col items-center -translate-x-1/2" style={{ left: `${X(x)}%` }}>
              <span className="w-px h-1.5 bg-[#2A3A56]" /><span className="text-[11px] font-mono text-[#C9D4E5]">{x.toFixed(2)}s</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
