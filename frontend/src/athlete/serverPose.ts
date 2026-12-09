// The SprintLab pose engine (AiQ server: whole-body model, toes and heels, every frame) for Studio,
// the same engine the PROVEN Lab uses. Studio measures with this; the on-device MediaPipe pose is only
// a fallback when the server can't be reached.
import type { PoseTrack } from './pose';
import { labTrack } from '../proven/rules';

interface ImportMetaEnv { VITE_POSE_BACKEND_URL?: string }
export const BACKEND_URL = (import.meta as unknown as { env: ImportMetaEnv }).env?.VITE_POSE_BACKEND_URL ?? 'http://localhost:8000';
export const SERVER_MODEL = 'sprintlab-wholebody';

/** Is the SprintLab pose server reachable from this device? */
export async function serverReachable(timeoutMs = 2500): Promise<boolean> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const r = await fetch(`${BACKEND_URL}/health`, { method: 'GET', signal: ctl.signal });
    clearTimeout(t);
    return r.ok;
  } catch {
    return false;
  }
}

/** Run the SprintLab pose server on a clip (same call as the PROVEN Lab) and return a PoseTrack. */
export async function trackClipServer(src: Blob | string, onProgress?: (p: number) => void): Promise<PoseTrack> {
  const blob = typeof src === 'string' ? await fetch(src).then((r) => r.blob()) : src;
  const form = new FormData();
  form.append('file', blob, 'video');
  const res = await fetch(`${BACKEND_URL}/infer/video`, { method: 'POST', body: form });
  if (!res.ok || !res.body) throw new Error(`Pose server: HTTP ${res.status}`);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const msg = JSON.parse(line.slice(6));
      if (msg.type === 'progress') onProgress?.((msg.pct ?? 0) / 100);
      if (msg.type === 'result') {
        const n = msg.n_kpts as number;
        const frames = msg.frames as number[][];
        const kp = (f: number) => {
          const flat = frames[f];
          if (!flat || !flat.length) return null;
          const out = [];
          for (let j = 0; j < n * 3; j += 3) out.push({ x: flat[j], y: flat[j + 1], score: flat[j + 2] });
          return out;
        };
        onProgress?.(1);
        const tr = labTrack(kp, msg.total_frames ?? frames.length, msg.fps, msg.frame_width, msg.frame_height);
        return { ...tr, model: SERVER_MODEL };
      }
      if (msg.type === 'error') throw new Error(`Pose server: ${msg.message ?? 'failed'}`);
    }
  }
  throw new Error('Pose server: no result');
}
