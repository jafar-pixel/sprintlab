import { PART_NAMES, buildBodyReport, previousSignature } from './bodycheck';
import type { Signature } from './bodycheck';
// PROVEN Flow: drives SprintLab's own controls so the coach doesn't have to.
// Coach: athlete + test → load clip → Start analysis → review flags → save.
// AI: calibration, pose analysis, start/finish lines, direction, first
// movement, measurements and the report.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CalibrationData } from '../components/dashboard/viewport/CalibrationAndMeasurements/CalibrationOverlay';
import type { SprintMetrics, GroundContactEvent } from '../components/dashboard/useSprintMetrics';
import type { SprintMarker } from '../components/dashboard/viewport/PoseEngine/PoseOverlay';
import { BATTERY, YARD_M, testById, yardsToMeters } from './battery';
import { getStation, saveStation, clearStation } from './stations';
import { session, useSession } from './session';
import { labTrack, measureByRules, type RuleRun } from './rules';
import { persistAttempt, saveMeasuredHeight, syncAttempts, syncSession } from './cloud';
import type { StationProfile } from './stations';
import { bodyScalePxPerMeter, buildReport, inclination, detectDirection, detectStepsLocal, firstMovementFrame, hipTrack, parseHeight } from './analysis';
import type { Dir, Flag, FlowReport } from './analysis';
import { buildJumpReport, jumpReplayFrame } from './jumps';
import { PROFILES, gateMetrics, gates, toMeters, useGates } from './gates';
import type { ProfileId } from './gates';
import { agilityReport, analyzeAgility, analyzeDecel, decelReport } from './cod';
import type { JumpAnalysis } from './jumps';

export type FlowPhase = 'setup' | 'analyzing' | 'report';
export type CalSource = 'poles' | 'height' | 'ruler' | 'assumed';
export type FlowStage = 'import' | 'calibrate' | 'analyse' | 'measure' | 'report';

/** SprintLab calibration from a pixels-per-metre scale (pose px), as a 1 m line across the middle of the frame. */
export function calFromPpm(ppm: number, W: number, H: number): CalibrationData {
  const half = ppm / 2 / W;
  return {
    pixelsPerMeter: ppm / H,
    lineStart: { x: 0.5 - half, y: 0.5 },
    lineEnd: { x: 0.5 + half, y: 0.5 },
    realMeters: 1,
    aspectRatio: W / H,
    lineAngleDeg: 0,
  };
}

/** With no scale at all: assume the camera is framed on the test zone (80% of the width). */
export function assumedPpm(W: number, zoneMeters: number): number {
  return (0.8 * W) / Math.max(zoneMeters, 1);
}

interface KP { x: number; y: number; score: number }

export interface FlowArgs {
  video: { width: number; height: number; title: string } | null;
  onLoadClip: () => void;
  calibration: CalibrationData | null;
  calibrating: boolean;
  startCalibration: () => void;
  completeCalibration: (c: CalibrationData) => void;
  poseEnabled: boolean;
  setPoseEnabled: (v: boolean) => void;
  poseStatus: string;
  posePct: number | null;
  poseFrameW: number;
  poseFrameH: number;
  fps: number;
  totalFrames: number;
  getKeypoints: (f: number) => KP[];
  metrics: SprintMetrics | null;
  sports2d: { angles: Record<string, (number | null)[]> } | null;
  jumps: JumpAnalysis | null;
  contacts: GroundContactEvent[];
  proposedStart: number | null;
  setSprintStart: (m: SprintMarker | null) => void;
  setSprintFinish: (m: SprintMarker | null) => void;
  setStartFrame: (f: number | null) => void;
  setConfirmedStart: (f: number | null) => void;
  setSprintMode: (m: 'static' | 'flying') => void;
  setReactionTimeEnabled: (v: boolean) => void;
  setSprintDirection: (d: Dir) => void;
  seek: (frame: number) => void;
  play: (rate: number) => void;
  /** The analysed clip's video element (to match the camera view to a saved station). */
  videoEl?: () => HTMLVideoElement | null;
}

interface Placed {
  startX: number; // pose px
  finishX: number;
  scale: 'poles' | 'body';
  firstMovement: number | null;
  dir: Dir;
}

export function useProvenFlow(a: FlowArgs) {
  const [phase, setPhase] = useState<FlowPhase>('setup');
  // Athlete, height and which test is up come from the assessment session.
  const sess = useSession();
  const gateState = useGates();
  const athlete = sess.athlete;
  const heightText = sess.heightText;
  const testId = sess.plan[sess.current] ?? BATTERY[0].id;
  const [stationVersion, setStationVersion] = useState(0);
  const [markingStation, setMarkingStation] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  /** Every test calibrates; the coach can skip it when it cannot be done. */
  const [calSkipped, setCalSkipped] = useState(false);
  const [calNeeded, setCalNeeded] = useState(false);
  const [calSource, setCalSource] = useState<CalSource | null>(null);
  /** What the AI did, in order — shown in the panel so the coach can see it. */
  const [actions, setActions] = useState<{ label: string; detail?: string }[]>([]);
  const log = (label: string, detail?: string) => setActions((l) => [...l, { label, detail }]);

  const test = testById(testId);
  const isJump = test.kind === 'jump';
  const isCod = test.kind === 'cod';
  const isBody = test.kind === 'body';
  /** Body Check: report built straight from the raw pose (height, squat, balance, gait). */
  const [bodyReport, setBodyReport] = useState<ReturnType<typeof buildBodyReport> | null>(null);
  const [prevSig, setPrevSig] = useState<Signature | null>(null);
  useEffect(() => { if (isBody) void previousSignature(sess.athleteId).then(setPrevSig); }, [isBody, sess.athleteId]);
  /** Change-of-direction tests: report built straight from the raw pose. */
  const [codReport, setCodReport] = useState<{ report: FlowReport; replayFrom: number } | null>(null);
  /** Jump tests are done once the jump engine has answered. */
  const [jumpDone, setJumpDone] = useState(false);
  const zoneMeters = yardsToMeters(test.lines[1] - test.lines[0]);
  const heightM = parseHeight(heightText);

  const station: StationProfile | null = useMemo(
    () => getStation(test.camera, test.lines),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [test.camera, test.lines[0], test.lines[1], stationVersion],
  );
  const stationMatchesVideo =
    !!station && !!a.video && station.videoW === a.video.width && station.videoH === a.video.height;
  const usePoles = stationMatchesVideo;

  // A new clip resets the run (SprintLab resets its own state on load too).
  const clipKey = a.video ? `${a.video.title}:${a.video.width}x${a.video.height}` : '';
  const lastClip = useRef(clipKey);
  useEffect(() => {
    if (clipKey !== lastClip.current) {
      lastClip.current = clipKey;
      setPhase('setup');
      setPlaced(null);
      setJumpDone(false);
      setCodReport(null);
      setBodyReport(null);
      setFailure(null);
      setActions([]);
      setCalNeeded(false);
      setCalSource(null);
    }
  }, [clipKey]);

  // A new test — or the next attempt at the same test — starts clean, and does not reuse the last clip.
  const attemptKey = `${testId}:${sess.attempts?.[testId]?.length ?? 0}`;
  const lastTest = useRef(attemptKey);
  const lastAutoClip = useRef(clipKey);
  /** Setting up a station: the clip on screen is the cone view, not an attempt. */
  const [stationMode, setStationMode] = useState(false);
  useEffect(() => {
    if (attemptKey !== lastTest.current) {
      lastTest.current = attemptKey;
      lastAutoClip.current = clipKey;
      setPhase('setup');
      setPlaced(null);
      setJumpDone(false);
      setCodReport(null);
      setBodyReport(null);
      setFailure(null);
      setActions([]);
      setCalNeeded(false);
      setCalSource(null);
      setCalSkipped(false);
    }
  }, [attemptKey, clipKey]);

  // Gate layout follows the test: 40 yd (start gate + 10/20/30/40) or 30 m fly.
  const gateProfile: ProfileId | null = testId === 'start10' ? '40yd' : testId === 'fly20' ? 'fly30' : null;
  useEffect(() => {
    if (gateProfile) gates.setProfile(gateProfile);
  }, [gateProfile]);

  // ── Optional: mark the poles once per camera for exact distances ───────
  const markStation = useCallback(() => {
    setMarkingStation(true);
    a.startCalibration();
  }, [a]);

  const calRef = useRef(a.calibration);
  useEffect(() => {
    const prev = calRef.current;
    calRef.current = a.calibration;
    if (!markingStation || !a.calibration || a.calibration === prev || !a.video) return;
    saveStation({
      camera: test.camera,
      lines: test.lines,
      calibration: a.calibration,
      videoW: a.video.width,
      videoH: a.video.height,
      savedAt: new Date().toISOString(),
    });
    setMarkingStation(false);
    setStationVersion((v) => v + 1);
  }, [a.calibration, markingStation, a.video, test.camera, test.lines]);

  useEffect(() => {
    if (markingStation && !a.calibrating && !a.calibration) {
      const t = setTimeout(() => setMarkingStation(false), 0);
      return () => clearTimeout(t);
    }
  }, [markingStation, a.calibrating, a.calibration]);

  const resetStation = useCallback(() => {
    clearStation(test.camera, test.lines);
    setStationVersion((v) => v + 1);
  }, [test.camera, test.lines]);

  // ── Kick-off ────────────────────────────────────────────────────────────
  const missing: string[] = [];
  if (!athlete.trim() && !isBody) missing.push('athlete name');
  // Sprints need a scale (poles or height); of the jumps only the broad jump does.
  const needsHeight = isBody ? false : isJump ? test.jump === 'broad' : !usePoles;
  if (needsHeight && !heightM && !calSkipped && !a.calibration) missing.push('athlete height');
  if (!a.video) missing.push('a clip');
  const canStart = missing.length === 0 && test.available;

  const kickOff = useCallback(() => {
    setCalNeeded(false);
    if (isJump || isCod || isBody) {
      if (usePoles && station) {
        a.completeCalibration(station.calibration);
        setCalSource('poles');
        log('Calibration', `from the marked ${test.lines[0]} and ${test.lines[1]} yd poles`);
      } else if (a.calibration) {
        setCalSource('ruler');
        log('Calibration', 'from the coach\'s ruler');
      }
      setCodReport(null);
      setBodyReport(null);
      setJumpDone(false);
      setFailure(null);
      setPhase('analyzing');
      setActions([]);
      log('Test settings', isBody ? 'Body Check: stand tall → 3 overhead squats → balance each leg → walk/jog; the AI finds each part' : isJump ? `${test.name}: timed from flight and contact, no lines needed` : `${test.name}: timed from the hips, self-start`);
      log('Pose analysis started');
      if (!a.poseEnabled) a.setPoseEnabled(true);
      return;
    }
    if (usePoles && station) { a.completeCalibration(station.calibration); setCalSource('poles'); }
    a.setSprintMode(test.mode);
    a.setReactionTimeEnabled(false); // PROVEN starts are self-started: time from first movement
    a.setSprintStart(null);
    a.setSprintFinish(null);
    setPlaced(null);
    setFailure(null);
    setPhase('analyzing');
    setActions([]);
    if (usePoles && station) log('Calibration', `from the marked ${test.lines[0]} and ${test.lines[1]} yd poles`);
    log('Test settings', `${test.mode === 'static' ? 'static start' : 'flying start'}, reaction time off (self-start)`);
    log('Pose analysis started');
    if (!a.poseEnabled) a.setPoseEnabled(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, station, usePoles, test.mode, test.lines, isJump, isCod, isBody, test.name]);

  // Self-advancing: a clip loaded (or recorded) for the test that is up is
  // analyzed straight away; no Start button.
  useEffect(() => {
    // a cone-view clip for a station is never analysed as an attempt
    if (stationMode && clipKey) { lastAutoClip.current = clipKey; return; }
    if (sess.stage !== 'testing' || phase !== 'setup' || !canStart || !clipKey || markingStation) return;
    if (clipKey === lastAutoClip.current) return;
    lastAutoClip.current = clipKey;
    kickOff();
  }, [sess.stage, phase, canStart, clipKey, markingStation, kickOff, stationMode]);

  // ── Analysis done → AI sets scale, lines, direction, first movement ─────
  // Works from the raw pose, because SprintLab computes nothing until it has
  // a calibration — and without poles, the AI makes that calibration here.
  const poseReady = a.poseEnabled && a.poseStatus === 'ready' && a.poseFrameW > 0 && a.totalFrames > 1;
  // Jump tests: the backend jump engine already measured everything.
  useEffect(() => {
    if (!isJump || phase !== 'analyzing' || !poseReady || jumpDone) return;
    if (!a.calibration && !calSkipped) {
      const ppm = heightM ? bodyScalePxPerMeter(a.getKeypoints, a.totalFrames, heightM) : null;
      if (ppm) {
        a.completeCalibration(calFromPpm(ppm, a.poseFrameW, a.poseFrameH));
        setCalSource('height');
        log('Calibration', `scaled from height ${heightText.trim()} (${ppm.toFixed(0)} px per m)`);
      } else {
        setCalNeeded(true);
        return;
      }
    } else if (a.calibration && !calSource) {
      setCalSource('ruler');
    }
    setCalNeeded(false);
    if (calSkipped && !a.calibration) log('Calibration skipped', 'flight-time measures only; distances not scaled');
    log('Pose analysis finished', `${a.totalFrames} frames, athlete tracked`);
    log(a.jumps && !a.jumps.error ? 'Jump engine (Kinemotion) measured the jump' : 'Jump engine found nothing to measure',
      a.jumps?.error ?? 'take-off, landing and contacts from the feet');
    log('Replaying at ¼ speed');
    setJumpDone(true);
    setPhase('report');
    a.seek(jumpReplayFrame(test, a.jumps));
    a.play(0.25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJump, phase, poseReady, jumpDone, a.jumps, a.calibration, calSkipped]);

  // Body Check: measured from the raw pose here.
  useEffect(() => {
    if (!isBody || phase !== 'analyzing' || !poseReady || bodyReport || failure) return;
    const H = a.poseFrameH, W = a.poseFrameW;
    let ppm: number | null = null;
    let fromHeight = false;
    if (a.calibration && calSource !== 'height') { ppm = a.calibration.pixelsPerMeter * H; if (!calSource) setCalSource('ruler'); }
    else if (heightM) {
      ppm = bodyScalePxPerMeter(a.getKeypoints, a.totalFrames, heightM);
      if (ppm) { fromHeight = true; if (!a.calibration) a.completeCalibration(calFromPpm(ppm, W, H)); setCalSource('height'); }
    }
    if (!ppm && !calSkipped) { setCalNeeded(true); return; }
    setCalNeeded(false);
    log('Pose analysis finished', `${a.totalFrames} frames`);
    const r = buildBodyReport({
      get: a.getKeypoints, frames: a.totalFrames, fps: a.fps, ppm, ppmFromHeight: fromHeight, heightM,
      athlete: athlete.trim(), testId: test.id, testName: test.name, previous: prevSig,
    });
    for (const p of r.parts) log(PART_NAMES[p.part], `${((p.to - p.from + 1) / a.fps).toFixed(1)} s from ${(p.from / a.fps).toFixed(1)} s`);
    if (prevSig) log('Identity check', 'body proportions vs the last Body Check (Face ID consent on)');
    log('Measurements computed');
    r.data.heightM = heightM;
    // Height measured from the calibrated video → this assessment (sizes the next tests) and the profile.
    const vh = typeof r.data.videoHeightM === 'number' ? r.data.videoHeightM : null;
    if (vh && vh > 0.9 && vh < 2.3 && !fromHeight) {
      const inch = Math.round(vh / 0.0254);
      if (!heightM) session.setHeight(`${Math.floor(inch / 12)}'${inch % 12}`);
      const sid = session.get().athleteId;
      if (sid) void saveMeasuredHeight(sid, vh).then(() => log('Height saved to the profile', `${(vh * 100).toFixed(1)} cm`)).catch(() => {});
    }
    setBodyReport(r);
    setPhase('report');
    a.seek(r.parts[0]?.from ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBody, phase, poseReady, bodyReport, failure, a.calibration, calSkipped, prevSig]);

  // Change-of-direction tests: measured from the raw pose here.
  useEffect(() => {
    if (!isCod || phase !== 'analyzing' || !poseReady || codReport || failure) return;
    const W = a.poseFrameW;
    const H = a.poseFrameH;
    const com = hipTrack(a.getKeypoints, a.totalFrames);
    let ppm: number | null = null;
    let poles: { a: number; b: number } | null = null;
    if (usePoles && station) {
      ppm = station.calibration.pixelsPerMeter * H;
      poles = { a: station.calibration.lineStart.x * W, b: station.calibration.lineEnd.x * W };
    } else if (a.calibration) {
      ppm = a.calibration.pixelsPerMeter * H;
      setCalSource('ruler');
      log('Calibration', 'from the coach\'s ruler');
    } else if (heightM) {
      ppm = bodyScalePxPerMeter(a.getKeypoints, a.totalFrames, heightM);
      if (ppm) {
        a.completeCalibration(calFromPpm(ppm, W, H));
        setCalSource('height');
        log('Calibration', `scaled from height ${heightText.trim()} (${ppm.toFixed(0)} px per m)`);
      }
    }
    if (!ppm && calSkipped) {
      ppm = assumedPpm(W, zoneMeters);
      setCalSource('assumed');
      log('Calibration skipped', 'zone assumed to fill the frame');
    }
    if (!ppm) {
      setCalNeeded(true);
      return;
    }
    setCalNeeded(false);
    log('Pose analysis finished', `${a.totalFrames} frames, athlete tracked`);
    let report: FlowReport;
    let replayFrom = 0;
    if (test.id === 'agility5105') {
      const r = analyzeAgility({
        com, getKeypoints: a.getKeypoints, fps: a.fps, frameW: W, ppm,
        lines: poles ? { mid: (poles.a + poles.b) / 2, a: poles.a, b: poles.b } : null,
      });
      log('Start, both turns and the finish found', r ? `turns at frames ${r.turn1 ?? '?'} and ${r.turn2 ?? '?'}` : 'start not found');
      report = agilityReport(test, athlete.trim(), a.fps, r);
      replayFrom = Math.max(0, (r?.start ?? 0) - 3);
    } else {
      const d: Dir = detectDirection(com) ?? 'ltr';
      const line20 = poles ? (poles.a + poles.b) / 2 : W / 2;
      log('Direction', d === 'ltr' ? 'left → right' : 'right → left');
      const r = analyzeDecel({ com, getKeypoints: a.getKeypoints, fps: a.fps, ppm, dir: d, line20 });
      log('20-yd line crossing and stop found', r.stop !== null ? `stopped at frame ${r.stop}` : 'no stop found');
      report = decelReport(test, athlete.trim(), a.fps, d, r);
      replayFrom = Math.max(0, Math.round(r.cross ?? 0) - Math.round(a.fps * 0.3));
    }
    if (!poles) {
      report.flags.unshift({
        level: 'check',
        message: calSkipped && !heightM && !a.calibration
          ? 'Not calibrated: the zone is assumed to fill the frame, so times and distances are approximate.'
          : `Distances scaled from ${a.calibration && !heightM ? 'the coach\'s ruler' : `the athlete's height (${heightText.trim()})`}. Mark the poles once for exact line positions.`,
      });
    }
    report.data.heightM = heightM;
    log('Measurements computed');
    log('Replaying at ¼ speed');
    setCodReport({ report, replayFrom });
    setPhase('report');
    a.seek(replayFrom);
    a.play(0.25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCod, phase, poseReady, codReport, failure, a.calibration, calSkipped]);

  useEffect(() => {
    if (isJump || isCod || isBody || phase !== 'analyzing' || !poseReady || placed || failure) return;
    const W = a.poseFrameW;
    const H = a.poseFrameH;
    const com = hipTrack(a.getKeypoints, a.totalFrames);
    const d: Dir = detectDirection(com) ?? 'ltr';
    const sign = d === 'ltr' ? 1 : -1;
    const fm = test.mode === 'static' ? firstMovementFrame(com, W) : null;

    let startX: number;
    let finishX: number;
    let hipY: number;
    let scale: 'poles' | 'body';

    if (usePoles && station) {
      startX = station.calibration.lineStart.x * W;
      finishX = station.calibration.lineEnd.x * W;
      hipY = station.calibration.lineStart.y * H;
      scale = 'poles';
    } else {
      let ppm: number | null = null;
      let src: CalSource = 'height';
      if (a.calibration && calSource !== 'height') { ppm = a.calibration.pixelsPerMeter * H; src = 'ruler'; }
      if (!ppm && heightM) ppm = bodyScalePxPerMeter(a.getKeypoints, a.totalFrames, heightM);
      if (!ppm && calSkipped) { ppm = assumedPpm(W, zoneMeters); src = 'assumed'; }
      if (!ppm) {
        setCalNeeded(true);
        return;
      }
      setCalNeeded(false);
      setCalSource(src);
      const zonePx = zoneMeters * ppm;
      if (test.mode === 'static') {
        // Start line at the athlete's hips when they first move; finish one zone ahead.
        const f0 = fm ?? 0;
        const p = com[f0] ?? com.find((c) => c.x !== 0 || c.y !== 0) ?? { x: W / 2, y: H / 2 };
        startX = p.x;
        hipY = p.y;
      } else {
        // Fixed station: the camera sits on the zone's middle yard line,
        // so the frame centre is the middle of the fly zone.
        startX = W / 2 - (sign * zonePx) / 2;
        const mid = com[Math.floor(com.length / 2)];
        hipY = mid && (mid.x || mid.y) ? mid.y : H / 2;
      }
      finishX = startX + sign * zonePx;
      scale = 'body';
      log(src === 'assumed' ? 'Calibration skipped' : 'Calibration',
        src === 'assumed' ? 'zone assumed to fill the frame'
          : src === 'ruler' ? 'from the coach\'s ruler'
          : `scaled from height ${heightText.trim()} (${ppm.toFixed(0)} px per m)`);
      // Calibration for SprintLab: a horizontal line between the two lines.
      const dxNorm = Math.abs(finishX - startX) / H; // SprintLab's normalised units
      a.completeCalibration({
        pixelsPerMeter: dxNorm / zoneMeters,
        lineStart: { x: startX / W, y: hipY / H },
        lineEnd: { x: finishX / W, y: hipY / H },
        realMeters: zoneMeters,
        aspectRatio: W / H,
        lineAngleDeg: 0,
      });
    }

    log('Pose analysis finished', `${a.totalFrames} frames`);
    log(a.sports2d ? 'Sports2D angles computed' : 'Sports2D angles not available', a.sports2d ? 'filtered, tilt-corrected' : 'using PROVEN Lab angles');
    log('Direction', d === 'ltr' ? 'left → right' : 'right → left');
    a.setSprintDirection(d);
    a.setSprintStart({ frame: fm ?? 0, site: { x: startX, y: hipY } });
    a.setSprintFinish({ frame: fm ?? 0, site: { x: finishX, y: hipY } });
    log(test.mode === 'static' ? 'Start and finish lines placed' : 'Fly-zone entry and exit lines placed',
      `${test.lines[0]}–${test.lines[1]} yd`);
    if (test.mode === 'static' && fm !== null) {
      a.setStartFrame(fm);
      a.setConfirmedStart(fm);
      log('First movement confirmed', `frame ${fm}`);
    } else if (test.mode === 'static') {
      log('First movement not found', 'see report');
    }
    log('Measurements and limiters computed');
    log('Replaying at ¼ speed');
    setPlaced({ startX, finishX, scale, firstMovement: fm, dir: d });
    setPhase('report');
    // AI review: replay the run in slow motion from first movement.
    a.seek(Math.max(0, (fm ?? 0) - 3));
    a.play(0.25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, poseReady, placed, failure, station, usePoles, heightM, zoneMeters, a, test.mode, calSkipped]);

  // ── Report (recomputes as SprintLab's contacts update) ──────────────────
  const baseReport: FlowReport | null = useMemo(() => {
    if (isBody) return phase === 'report' ? bodyReport : null;
    if (isCod) return phase === 'report' ? codReport?.report ?? null : null;
    if (isJump) {
      if (phase !== 'report' || !jumpDone) return null;
      const r = buildJumpReport(test, athlete.trim(), a.fps, a.jumps, heightM);
      r.data.heightM = heightM;
      return r;
    }
    if (phase !== 'report' || !a.metrics || !placed) return null;
    const r = buildReport({
      testId: test.id,
      testName: test.name,
      athlete: athlete.trim(),
      mode: test.mode,
      zoneMeters,
      fps: a.fps,
      dir: placed.dir,
      com: a.metrics.com,
      comX: a.metrics.comSeries.x,
      contacts: a.contacts,
      startLineX: placed.startX,
      finishLineX: placed.finishX,
      firstMovement: placed.firstMovement,
      shin: { left: a.metrics.leftShin.angle, right: a.metrics.rightShin.angle },
      torso: a.metrics.torso.angle,
      s2d: a.sports2d && a.sports2d.angles['right shank']
        ? {
            shin: {
              left: (a.sports2d.angles['left shank'] ?? []).map(inclination),
              right: (a.sports2d.angles['right shank'] ?? []).map(inclination),
            },
            torso: (a.sports2d.angles['trunk'] ?? []).map(inclination),
          }
        : null,
      aiStepsFor: (f0, f1) =>
        detectStepsLocal(a.getKeypoints, a.fps, f0, f1, Math.abs(placed.finishX - placed.startX) / zoneMeters, placed.dir),
    });
    if (placed.scale === 'body') {
      const note: Flag = {
        level: 'check',
        message: calSource === 'assumed'
          ? 'Not calibrated: the zone is assumed to fill the frame, so times and distances are approximate.'
          : calSource === 'ruler'
            ? 'Distances scaled from the coach\'s ruler; mark the poles once for exact line positions.'
            : `Distances scaled from the athlete's height (${heightText.trim()}). Expect a few percent error; mark the poles once for exact distances.`,
      };
      r.flags.unshift(note);
    }
    r.data.heightM = heightM;
    const run = gateProfile && gateState.lastRun?.profile === gateProfile ? gateState.lastRun : null;
    if (gateProfile && run) {
      const g = gateMetrics(run);
      const prof = PROFILES[gateProfile];
      r.metrics.unshift(...g.metrics);
      for (const [k, v] of Object.entries(g.data)) r.data[`gate_${k}`] = v;
      r.splits = g.splits.map((x) => ({ ...x, unit: prof.unit, speed: toMeters(prof, x.to - x.from) / x.s }));
      if (run.stepsStatus === 'working') r.flags.push({ level: 'check', message: 'Counting steps in the gate clips…' });
      if (run.stepsStatus === 'error') r.flags.push({ level: 'check', message: `Steps per split not available: ${run.stepsError}.` });
    } else if (gateProfile) {
      r.flags.push({ level: 'check', message: 'No gate times for this rep: start and arm the gates before the rep, or enter the split times.' });
    }
    return r;
  }, [gateState.lastRun, gateProfile, phase, a.metrics, a.contacts, a.fps, a.sports2d, a.jumps, jumpDone, isJump, isCod, isBody, bodyReport, codReport, placed, test, athlete, zoneMeters, heightText, heightM, calSource]);

  // ── PROVEN Measurement Rules: the attempt measured on its station's calibrated lane ──
  const [ruleRun, setRuleRun] = useState<RuleRun | null>(null);
  /** Bumped when a station is saved: the attempt is measured again on it. */
  const [rulesKey, setRulesKey] = useState(0);
  useEffect(() => {
    setRuleRun(null);
    if (phase !== 'report' || !baseReport || !a.totalFrames || !a.poseFrameW) return;
    let live = true;
    const t = setTimeout(() => {
      const track = labTrack(a.getKeypoints, a.totalFrames, a.fps, a.poseFrameW, a.poseFrameH);
      void measureByRules(test.id, track, a.videoEl?.() ?? null).then((r) => { if (live) setRuleRun(r); }).catch(() => undefined);
    }, 50);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, !!baseReport, test.id, a.totalFrames, a.fps, a.poseFrameW, rulesKey]);
  const report: FlowReport | null = useMemo(() => {
    if (!baseReport || !ruleRun) return baseReport;
    const r: FlowReport = { ...baseReport, metrics: [...baseReport.metrics], flags: [...baseReport.flags], data: { ...baseReport.data } };
    if (ruleRun.zones.length) { r.zones = ruleRun.zones; for (const [k, v] of Object.entries(ruleRun.data)) if (k.startsWith('zone')) r.data[k] = v; }
    if (ruleRun.reason) { r.flags.unshift({ level: 'check', message: `Rules: ${ruleRun.reason}` }); return r; }
    const res = ruleRun.result;
    if (res) {
      r.metrics.unshift(...res.results.map((x) => ({ label: `${x.label} (rules)`, value: x.value, note: x.note })));
      for (const msg of res.issues) r.flags.unshift({ level: ruleRun.invalid ? 'error' : 'check', message: `Rules: ${msg}` });
      Object.assign(r.data, ruleRun.data);
      r.flags.push({ level: 'check', message: `Measured on station “${ruleRun.station?.name}” (camera view match ${Math.round((ruleRun.match ?? 0) * 100)}%) by PROVEN Measurement Rules v1.` });
    }
    return r;
  }, [baseReport, ruleRun]);

  const downloadReport = useCallback(() => {
    if (!report) return;
    const blob = new Blob([JSON.stringify({ ...report, video: a.video?.title ?? null }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const el = document.createElement('a');
    const safe = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
    el.href = url;
    el.download = `PROVEN-${safe(report.athlete || 'athlete')}-${safe(test.short)}-${report.recordedAt.slice(0, 10)}.json`;
    el.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [report, a.video, test.short]);

  /** Keep this result in the assessment and move to the next test. */
  const accept = useCallback(() => {
    if (!report) return;
    const att = session.accept(test.id, report, a.video?.title ?? null);
    // an attempt the rules call invalid is kept, but marked invalid (the coach can still change it)
    if (ruleRun?.invalid) session.setValid(test.id, att.n, false);
    // Saved now, not at the end: a reload or another device resumes from here.
    void persistAttempt(session.get(), test.id, att)
      .then(async (id) => { if (id) { session.setAttemptId(test.id, att.n, id); await syncAttempts(session.get(), test.id); } await syncSession(session.get()); session.setSyncError(null); })
      .catch((e) => session.setSyncError(`Saved on this device only: ${(e as Error).message}`));
    if (gateProfile) {
      gates.clearRun();
      if (gates.get().running) gates.arm();
    }
  }, [report, ruleRun, test.id, a.video, gateProfile]);

  const skip = useCallback(() => session.skip(test.id), [test.id]);

  /** Coach can't calibrate (or it won't work): carry on without it. */
  const skipCalibration = useCallback(() => {
    setCalSkipped(true);
    setCalNeeded(false);
    setMarkingStation(false);
  }, []);

  // ── Every test, every step: Import → Calibrate → Analyse → Measure → Report
  const steps: Record<FlowStage, boolean> = {
    import: !!a.video,
    calibrate: !!a.calibration || calSkipped,
    analyse: poseReady,
    measure: phase === 'report' && (!!report || !!failure),
    report: phase === 'report' && !!report,
  };
  const currentStep: FlowStage = !a.video ? 'import'
    : calNeeded || markingStation ? 'calibrate'
    : phase === 'setup' ? (steps.calibrate ? 'analyse' : 'calibrate')
    : phase === 'analyzing' ? (poseReady ? 'measure' : 'analyse')
    : report ? 'report' : 'measure';

  const nextClip = useCallback(() => {
    setPhase('setup');
    a.onLoadClip();
  }, [a]);

  return {
    phase,
    athlete, setAthlete: session.setAthlete,
    heightText, setHeightText: session.setHeight, heightM,
    test, testId,
    stage: sess.stage,
    accept, skip,
    /** Clip loaded but not analyzed (same clip as before): run it by hand. */
    canAnalyzeNow: sess.stage === 'testing' && phase === 'setup' && canStart,
    zoneMeters,
    yardM: YARD_M,
    station, stationMatchesVideo, usePoles, markingStation, markStation, resetStation,
    canStart, missing, kickOff,
    posePct: a.posePct,
    poseError: a.poseStatus === 'error',
    report, failure, actions,
    scale: placed?.scale ?? null,
    seek: a.seek,
    replay: () => {
      a.seek(isBody ? bodyReport?.parts?.[0]?.from ?? 0 : isJump ? jumpReplayFrame(test, a.jumps) : isCod ? codReport?.replayFrom ?? 0 : Math.max(0, (placed?.firstMovement ?? 0) - 3));
      a.play(0.25);
    },
    isJump,
    steps, currentStep, calNeeded, calSkipped, calSource, skipCalibration,
    startCalibration: a.startCalibration,
    testIndex: sess.current, testCount: sess.plan.length,
    downloadReport,
    nextClip,
    hasVideo: !!a.video,
    videoTitle: a.video?.title ?? null,
    loadClip: a.onLoadClip,
    /** The clip on screen (station setup takes its picture). */
    videoEl: () => a.videoEl?.() ?? null,
    /** Measure the attempt again (after a station is saved). */
    remeasure: () => setRulesKey((k) => k + 1),
    /** Why the rules could not measure this attempt (no station, view does not match). */
    rulesReason: ruleRun?.reason ?? null,
    setStationMode,
  };
}

export type ProvenFlow = ReturnType<typeof useProvenFlow>;
