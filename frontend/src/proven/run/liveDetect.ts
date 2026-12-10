// Live "is the athlete in view?" check for the guided recorder. Its own MediaPipe
// instance and clock, so it never disturbs the analysis engine's timestamps.
import type { PoseLandmarker as PL } from '@mediapipe/tasks-vision';

let lm: Promise<PL> | null = null;
let last = 0;

async function wasmBase(): Promise<string> {
  const local = new URL('../mediapipe/', location.href).href;
  try { if ((await fetch(`${local}vision_wasm_internal.js`, { method: 'HEAD' })).ok) return local; } catch { /* CDN */ }
  return 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
}

function get(): Promise<PL> {
  lm ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(await wasmBase());
    const model = new URL('../models/pose_landmarker_full.task', location.href).href;
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  lm.catch(() => { lm = null; });
  return lm;
}

export type Seen =
  | { state: 'loading' }
  | { state: 'none' }
  | { state: 'partial'; missing: string }
  | { state: 'ok'; heightPct: number };

type P = { x: number; y: number; visibility?: number };
const vis = (p: P) => (p.visibility ?? 1) > 0.5 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;

/** Judge one pose: whole body in frame, or what is missing. `whole` = head to feet required. */
export function judge(pose: P[] | undefined, whole: boolean): Seen {
  if (!pose || pose.length < 33) return { state: 'none' };
  if (!whole) return [11, 12, 23, 24].some((i) => vis(pose[i])) ? { state: 'ok', heightPct: 0 } : { state: 'none' };
  const parts: [string, number[]][] = [['head', [0]], ['shoulders', [11, 12]], ['hips', [23, 24]], ['knees', [25, 26]], ['feet', [27, 28, 29, 30, 31, 32]]];
  const miss = parts.filter(([, ids]) => !ids.some((i) => vis(pose[i]))).map(([n]) => n);
  if (miss.length === parts.length) return { state: 'none' };
  if (miss.length) return { state: 'partial', missing: miss.join(' and ') };
  const ys = [0, 27, 28].map((i) => pose[i].y);
  return { state: 'ok', heightPct: Math.round((Math.max(...ys) - Math.min(...ys)) * 100) };
}

/** Run the check on a live <video> every ~150 ms until stopped. */
export function watch(video: HTMLVideoElement, whole: boolean, on: (s: Seen) => void, onPose?: (pose: P[] | undefined) => void): () => void {
  let alive = true;
  on({ state: 'loading' });
  void get().then((l) => {
    const tick = () => {
      if (!alive) return;
      if (video.readyState >= 2 && video.videoWidth) {
        const t = Math.max(performance.now(), last + 1);
        last = t;
        try { const pose = l.detectForVideo(video, t).landmarks[0] as P[] | undefined; on(judge(pose, whole)); onPose?.(pose); } catch { /* frame skipped */ }
      }
      setTimeout(tick, 150);
    };
    tick();
  }).catch(() => { if (alive) { on({ state: onPose ? 'none' : 'ok', ...(onPose ? {} : { heightPct: 0 }) } as Seen); onPose?.(undefined); } }); // no model: don't block the coach
  return () => { alive = false; };
}
