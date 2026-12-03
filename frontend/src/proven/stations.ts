// Saved camera setups ("station profiles").
// The tripods never move during a session, so the coach marks each camera's two
// poles ONCE; every clip from that camera reuses the same scale and lines.

import type { CalibrationData } from '../components/dashboard/viewport/CalibrationAndMeasurements/CalibrationOverlay';
import type { CameraId } from './battery';

export interface StationProfile {
  camera: CameraId;
  /** Yard lines of the two poles, in the order they were marked. */
  lines: [number, number];
  /** Calibration made from the pole-to-pole line (normalised 0–1 coords). */
  calibration: CalibrationData;
  /** Video size the profile was made on; a different size means re-mark. */
  videoW: number;
  videoH: number;
  savedAt: string;
}

const KEY = 'proven.stations.v1';

function readAll(): Record<string, StationProfile> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Record<string, StationProfile>) : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, StationProfile>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: profile lives for this page only */
  }
}

const memory: Record<string, StationProfile> = {};

export function getStation(camera: CameraId, lines: [number, number]): StationProfile | null {
  const key = `${camera}:${lines[0]}-${lines[1]}`;
  return memory[key] ?? readAll()[key] ?? null;
}

export function saveStation(p: StationProfile) {
  const key = `${p.camera}:${p.lines[0]}-${p.lines[1]}`;
  memory[key] = p;
  const all = readAll();
  all[key] = p;
  writeAll(all);
}

export function clearStation(camera: CameraId, lines: [number, number]) {
  const key = `${camera}:${lines[0]}-${lines[1]}`;
  delete memory[key];
  const all = readAll();
  delete all[key];
  writeAll(all);
}
