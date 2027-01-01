// The in-workout screen (Ladder layout): the exercise demo fills the top with the set written on it,
// the coach bubble pulses while the voice speaks, and the rest timer sits over the dimmed demo.
import { Plus, SkipForward, VolumeX } from 'lucide-react';
import { DemoImg } from '../lab/DemoImg';
import type { PlannedExercise } from '../trainingData';
import { clock, ORANGE, useDemo, useSpeaking } from './hooks';

const shadow = { textShadow: '0 2px 10px rgba(0,0,0,.85), 0 0 2px rgba(0,0,0,.9)' };
const doseLine = (e: PlannedExercise) => (e.unit === 'reps' || e.unit === 'contacts' ? `${e.target}×` : e.unit === 's' ? `${e.target} s` : e.target ? `${e.target} m` : '');

export function Stage({ e, set, rest, restLeft, restNext, prompt, voiceOn, onVoice, onSkipRest, onAddRest, onPromptDone, onPromptMore, counting }: {
  e: PlannedExercise; set: number; rest: boolean; restLeft: number; restNext: string;
  /** "Set done?" after the athlete stops moving mid-set */
  prompt: { done: number } | null;
  voiceOn: boolean; onVoice: () => void; onSkipRest: () => void; onAddRest: () => void; onPromptDone: () => void; onPromptMore: () => void;
  /** where the live count comes from, if anywhere */
  counting: 'camera' | 'sensor' | null;
}) {
  const src = useDemo(e.name, e.dose);
  const speaking = useSpeaking();
  const run = e.unit === 'm';
  return (
    <div className="relative w-full aspect-square max-h-[62vh] mx-auto overflow-hidden rounded-2xl bg-[#05080f] border border-[#1C2A42]">
      {src ? <DemoImg src={src} alt={`${e.name} demo`} className="absolute inset-0 w-full h-full object-cover" />
        : <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#142038,#05080f_70%)]" />}

      <div className="absolute left-4 top-4 right-24" style={shadow}>
        <div className="text-[15px] font-bold" style={{ color: ORANGE }}>{run ? 'Run' : 'Set'} {set} of {e.sets}{e.perSide ? ' · each side' : ''}</div>
        <div className="mt-0.5 text-[26px] sm:text-[30px] font-black leading-tight text-white">
          {doseLine(e) && <span style={{ color: ORANGE }}>{doseLine(e)} </span>}{e.name}
        </div>
      </div>

      {counting && !rest && !prompt && (
        <div className="absolute left-4 bottom-4 rounded-full bg-black/55 border border-white/15 px-3 py-1 text-[12px] text-[#C9D4E5]">Counting by {counting}</div>
      )}

      {rest && (
        <div className="absolute inset-0 bg-black/70 grid place-items-center">
          <div className="flex flex-col items-center gap-3 text-center px-4">
            <div className="text-[15px] font-bold text-[#C9D4E5]">Rest</div>
            <div className="text-[72px] font-black tabular-nums leading-none text-white">{clock(restLeft)}</div>
            <div className="text-[14px] text-[#8A9AB5]">{restNext}</div>
            <div className="flex gap-2">
              <button type="button" onClick={onAddRest} className="h-10 px-4 rounded-xl border border-white/30 bg-black/40 flex items-center gap-1.5 text-sm font-semibold text-white"><Plus className="w-4 h-4" />15 s</button>
              <button type="button" onClick={onSkipRest} className="h-10 px-4 rounded-xl border border-white/30 bg-black/40 flex items-center gap-1.5 text-sm font-semibold text-white"><SkipForward className="w-4 h-4" />Skip rest</button>
            </div>
          </div>
        </div>
      )}

      {prompt && !rest && (
        <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/80 border border-white/15 p-3 flex items-center gap-2">
          <div className="flex-1 text-[15px] font-bold text-white">Set done? <span className="text-[#C9D4E5] font-semibold">{prompt.done} of {e.target}</span></div>
          <button type="button" onClick={onPromptMore} className="h-10 px-3 rounded-xl border border-white/30 text-sm font-semibold text-white">Keep going</button>
          <button type="button" onClick={onPromptDone} className="h-10 px-4 rounded-xl text-black text-sm font-black" style={{ background: ORANGE }}>Done</button>
        </div>
      )}

      <button type="button" onClick={onVoice} aria-label={voiceOn ? 'Voice on (tap to mute)' : 'Voice off (tap to turn on)'}
        className={`absolute right-4 ${prompt && !rest ? 'bottom-20' : 'bottom-4'} w-16 h-16 rounded-full grid place-items-center`}>
        {speaking && voiceOn && <>
          <span className="absolute inset-0 rounded-full animate-ping" style={{ background: `${ORANGE}55` }} />
          <span className="absolute -inset-1.5 rounded-full border-2" style={{ borderColor: `${ORANGE}aa` }} />
        </>}
        <span className="relative w-16 h-16 rounded-full bg-[#0B1526] border-2 grid place-items-center overflow-hidden" style={{ borderColor: ORANGE, boxShadow: `0 0 18px ${ORANGE}66` }}>
          <img src="/brand/proven-neon-p.png" alt="" className="w-11 h-11 object-contain" />
        </span>
        {!voiceOn && <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-black border border-white/40 grid place-items-center"><VolumeX className="w-3.5 h-3.5 text-white" /></span>}
      </button>
    </div>
  );
}
