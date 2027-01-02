// The coach's count voice: short recorded clips (Joe, Piper TTS, public domain voice) played one after
// another. A part without a recorded clip is spoken by the phone's voice. A new count interrupts what
// is still playing, so the voice never falls behind a fast athlete.
import type { PlannedExercise } from '../trainingData';

export interface Part { key: string; text: string }
const BASE = '/voice/joe/';
export const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const NUMBERED = /^(n|reps-|contacts-)(\d+)$/;
const SETOF = /^(set|run)-(\d+)-of-(\d+)$/;
const SECS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 90, 120];
const RESTS = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
let names: Set<string> | null = null;
let namesLoading: Promise<void> | null = null;
function loadNames() {
  namesLoading ??= fetch(`${BASE}names.json`).then((r) => (r.ok ? r.json() : [])).then((l: string[]) => { names = new Set(l); }).catch(() => { names = new Set(); });
  return namesLoading;
}
/** Whether a clip was recorded for this key. */
export function hasClip(key: string): boolean {
  if (key.startsWith('x-')) return !!names?.has(key.slice(2));
  const m = key.match(NUMBERED); if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 30;
  const s = key.match(SETOF); if (s) return Number(s[3]) <= 8 && Number(s[2]) <= Number(s[3]);
  const sec = key.match(/^secs-(\d+)$/); if (sec) return SECS.includes(Number(sec[1]));
  const r = key.match(/^rest-(\d+)$/); if (r) return RESTS.includes(Number(r[1]));
  return ['each-side', 'last-rep', 'good-work', 'target-reached', 'go', 'ten-seconds', 'session-done', 'next'].includes(key);
}

const unitPart = (e: PlannedExercise): Part | null => {
  if (e.unit === 'reps') return { key: `reps-${e.target}`, text: `${e.target} reps.` };
  if (e.unit === 'contacts') return { key: `contacts-${e.target}`, text: `${e.target} contacts.` };
  if (e.unit === 's') return { key: `secs-${e.target}`, text: `${e.target} seconds.` };
  return null;
};
/** "Romanian deadlift. Set one of three. Eight reps." · sprints: "Flying 10. Run one of four." */
export function introParts(e: PlannedExercise, set: number): Part[] {
  const run = e.unit === 'm';
  const out: Part[] = [{ key: `x-${slugOf(e.name)}`, text: `${e.name}.` }, { key: `${run ? 'run' : 'set'}-${set}-of-${e.sets}`, text: `${run ? 'Run' : 'Set'} ${set} of ${e.sets}.` }];
  const u = unitPart(e); if (u) out.push(u);
  if (e.perSide && !run) out.push({ key: 'each-side', text: 'Each side.' });
  return out;
}
export function restParts(s: number): Part[] {
  return [{ key: `rest-${s}`, text: s >= 60 && s % 60 === 0 ? `Rest ${s / 60} minute${s > 60 ? 's' : ''}.` : `Rest ${s} seconds.` }];
}
export const cueParts = (keys: string[]): Part[] => keys.map((k) => ({ key: k, text: k === 'last-rep' ? 'Last rep.' : k === 'good-work' ? 'Good work.' : k === 'target-reached' ? 'Target reached.' : `${k.replace(/^n/, '')}.` }));
export const say1 = (key: string, text: string): Part[] => [{ key, text }];

type Listener = (speaking: boolean) => void;
class VoicePlayer {
  private audio: HTMLAudioElement | null = null;
  private queue: Part[] = [];
  private busy = false;
  private listeners = new Set<Listener>();
  private unlocked = false;
  on = true;
  constructor() { if (typeof window !== 'undefined') void loadNames(); }
  private el() { this.audio ??= new Audio(); return this.audio; }
  /** Phones only play sound after a tap: call from the first tap in the player. */
  unlock() {
    if (this.unlocked || typeof window === 'undefined') return;
    this.unlocked = true;
    const a = this.el(); a.muted = true; a.src = `${BASE}go.mp3`;
    void a.play().then(() => { a.pause(); a.muted = false; }).catch(() => { a.muted = false; });
  }
  subscribe(f: Listener) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private set speaking(v: boolean) { this.listeners.forEach((f) => f(v)); }
  /** Say these parts now, replacing anything still queued. */
  say(parts: Part[]) {
    if (!this.on || typeof window === 'undefined') return;
    this.stop(); this.queue = [...parts]; void this.next();
  }
  stop() {
    this.queue = []; this.busy = false;
    if (this.audio) { this.audio.onended = null; this.audio.onerror = null; this.audio.pause(); }
    window.speechSynthesis?.cancel();
    this.speaking = false;
  }
  private async next() {
    if (this.busy) return;
    const p = this.queue.shift();
    if (!p) { this.speaking = false; return; }
    this.busy = true; this.speaking = true;
    await loadNames();
    const done = () => { this.busy = false; void this.next(); };
    if (hasClip(p.key)) {
      const a = this.el(); a.muted = false;
      a.onended = done; a.onerror = () => { this.busy = false; this.speakText(p.text, () => void this.next()); };
      a.src = `${BASE}${p.key}.mp3`;
      a.play().catch(() => { a.onended = null; this.busy = false; this.speakText(p.text, () => void this.next()); });
    } else this.speakText(p.text, done);
  }
  private speakText(text: string, then: () => void) {
    const ss = window.speechSynthesis;
    if (!ss) { then(); return; }
    const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.onend = then; u.onerror = then; ss.speak(u);
  }
}
export const voice = new VoicePlayer();
