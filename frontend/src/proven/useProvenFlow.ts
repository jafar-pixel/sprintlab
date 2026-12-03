// PROVEN Flow: drives SprintLab's own controls so the coach doesn't have to.
// Setup → Kick-off → Analyzing → Measurements → Report.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CalibrationData } from '../components/dashboard/viewport/CalibrationAndMeasurements/CalibrationOverlay';
import type { SprintMetrics, GroundContactEvent } from '../components/dashboard/useSprintMetrics';
import type { SprintMarker } from '../components/dashboard/viewport/PoseEngine/PoseOverlay';
import { BATTERY, testById, yardsToMeters } from './battery';
import { getStation, saveStation, clearStation } from './stations';
import type { StationProfile } from './stations';
import { buildReport, detectDirection } from './analysis';
import type { Dir, FlowReport } from './analysis';

export type FlowPhase = 'setup' | 'analyzing' | 'report';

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
  metrics: SprintMetrics | null;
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
}

export function useProvenFlow(a: FlowArgs) {
  const [open, setOpen] = useState(true);
  const [phase, setPhase] = useState<FlowPhase>('setup');
  const [athlete, setAthlete] = useState('');
  const [testId, setTestId] = useState(BATTERY[0].id);
  const [stationVersion, setStationVersion] = useState(0);
  const [markingStation, setMarkingStation] = useState(false);
  const [firstMovement, setFirstMovement] = useState<number | null>(null);
  const [dir, setDir] = useState<Dir>('ltr');
  const [measured, setMeasured] = useState(false);

  const test = testById(testId);
  const zoneMeters = yardsToMeters(test.lines[1] - test.lines[0]);

  const station: StationProfile | null = useMemo(
    () => getStation(test.camera, test.lines),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [test.camera, test.lines[0], test.lines[1], stationVersion],
  );
  const stationMatchesVideo =
    !!station && !!a.video && station.videoW === a.video.width && station.videoH === a.video.height;

  // A new clip resets the run (SprintLab resets its own state on load too).
  const clipKey = a.video ? `${a.video.title}:${a.video.width}x${a.video.height}` : '';
  const lastClip = useRef(clipKey);
  useEffect(() => {
    if (clipKey !== lastClip.current) {
      lastClip.current = clipKey;
      setPhase('setup');
      setMeasured(false);
      setFirstMovement(null);
    }
  }, [clipKey]);

  // ── Step 1: station setup, once per camera per session ─────────────────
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
      // Coach cancelled the marking.
      const t = setTimeout(() => setMarkingStation(false), 0);
      return () => clearTimeout(t);
    }
  }, [markingStation, a.calibrating, a.calibration]);

  const resetStation = useCallback(() => {
    clearStation(test.camera, test.lines);
    setStationVersion((v) => v + 1);
  }, [test.camera, test.lines]);

  // ── Step 2: kick-off ────────────────────────────────────────────────────
  const canStart = !!a.video && stationMatchesVideo && test.available && athlete.trim().length > 0;

  const kickOff = useCallback(() => {
    if (!station) return;
    a.completeCalibration(station.calibration);
    a.setSprintMode(test.mode);
    a.setReactionTimeEnabled(false); // PROVEN starts are self-started: time from first movement
    a.setSprintStart(null);
    a.setSprintFinish(null);
    setMeasured(false);
    setFirstMovement(null);
    setPhase('analyzing');
    if (!a.poseEnabled) a.setPoseEnabled(true);
  }, [a, station, test.mode]);

  // ── Steps 3–4: analysis finished → place lines, direction, first movement ─
  const poseReady = a.poseEnabled && a.poseStatus === 'ready' && !!a.metrics && a.poseFrameW > 0;
  useEffect(() => {
    if (phase !== 'analyzing' || !poseReady || measured || !station || !a.metrics) return;
    const d = detectDirection(a.metrics.com) ?? 'ltr';
    setDir(d);
    a.setSprintDirection(d);
    const { lineStart, lineEnd } = station.calibration;
    const startSite = { x: lineStart.x * a.poseFrameW, y: lineStart.y * a.poseFrameH };
    const finishSite = { x: lineEnd.x * a.poseFrameW, y: lineEnd.y * a.poseFrameH };
    const fm = test.mode === 'static' ? a.proposedStart : null;
    a.setSprintStart({ frame: fm ?? 0, site: startSite });
    a.setSprintFinish({ frame: fm ?? 0, site: finishSite });
    if (test.mode === 'static' && fm !== null) {
      a.setStartFrame(fm);
      a.setConfirmedStart(fm);
    }
    setFirstMovement(fm);
    setMeasured(true);
    setPhase('report');
  }, [phase, poseReady, measured, station, a, test.mode]);

  // ── Step 5: report (recomputed as SprintLab's contacts update) ──────────
  const report: FlowReport | null = useMemo(() => {
    if (phase !== 'report' || !a.metrics || !station) return null;
    const { lineStart, lineEnd } = station.calibration;
    return buildReport({
      testId: test.id,
      testName: test.name,
      athlete: athlete.trim(),
      mode: test.mode,
      zoneMeters,
      fps: a.fps,
      dir,
      com: a.metrics.com,
      comX: a.metrics.comSeries.x,
      contacts: a.contacts,
      startLineX: lineStart.x * a.poseFrameW,
      finishLineX: lineEnd.x * a.poseFrameW,
      firstMovement,
      shin: { left: a.metrics.leftShin.angle, right: a.metrics.rightShin.angle },
      torso: a.metrics.torso.angle,
    });
  }, [phase, a.metrics, a.contacts, a.fps, a.poseFrameW, station, test, athlete, zoneMeters, dir, firstMovement]);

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

  const nextClip = useCallback(() => {
    setPhase('setup');
    a.onLoadClip();
  }, [a]);

  return {
    open, setOpen,
    phase,
    athlete, setAthlete,
    test, testId, setTestId,
    zoneMeters,
    station, stationMatchesVideo, markingStation, markStation, resetStation,
    canStart, kickOff,
    posePct: a.posePct,
    report,
    seek: a.seek,
    downloadReport,
    nextClip,
    hasVideo: !!a.video,
    videoTitle: a.video?.title ?? null,
    loadClip: a.onLoadClip,
  };
}

export type ProvenFlow = ReturnType<typeof useProvenFlow>;
