// Where the athlete is in the PROVEN flow, from the one athlete context, and the next step.
// Shown on every tab of the athlete's page so each screen starts from the same picture.
import { GAP_WORDS, useAthleteContext } from '../proven/context';
import type { Flow } from '../proven/context';

const STEPS: { id: Flow; label: string; next: string; tab?: string }[] = [
  { id: 'not_assessed', label: 'Not assessed', next: 'Start the assessment.' },
  { id: 'in_progress', label: 'Assessment open', next: 'Resume the assessment and close it.' },
  { id: 'needs_review', label: 'Findings to review', next: 'Confirm or reject each finding on Overview.', tab: 'overview' },
  { id: 'reviewed', label: 'Reviewed', next: 'Build the 4-week plan in Prescribe.', tab: 'prescribe' },
  { id: 'in_training', label: 'In training', next: 'Train the plan, then retest in Reassess.', tab: 'reassess' },
];

export function FlowBanner({ athleteId, isCoach, onGo }: { athleteId: string; isCoach: boolean; onGo?: (tab: string) => void }) {
  const { ctx } = useAthleteContext(athleteId);
  if (!ctx) return null;
  const at = STEPS.findIndex((s) => s.id === ctx.flow);
  const step = STEPS[at];
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#1C2A42] bg-[#0D1728] px-4 py-3">
      <div className="flex items-center gap-1.5">
        {STEPS.map((s, i) => (
          <div key={s.id} className="flex-1 min-w-0">
            <div className={`h-1.5 rounded-full ${i < at ? 'bg-[#22D3EE]' : i === at ? 'bg-[#FF7A1A]' : 'bg-[#1C2A42]'}`} />
            <div className={`mt-1 text-[10px] truncate ${i === at ? 'text-white font-bold' : 'text-[#4A5A76]'}`}>{s.label}</div>
          </div>
        ))}
      </div>
      {isCoach && step && (
        <div className="flex items-center gap-3 text-[13px]">
          <span className="text-[#B8C4D8] flex-1">Next: {step.next}{ctx.assessments_closed > 1 ? ` · ${ctx.assessments_closed} assessments` : ''}</span>
          {step.tab && onGo && <button type="button" onClick={() => onGo(step.tab!)} className="h-8 px-3 rounded-lg bg-[#FF7A1A] text-black text-[12px] font-bold">Go</button>}
        </div>
      )}
      {isCoach && ctx.profile_gaps.length > 0 && (
        <div className="text-[12px] text-amber-300">Profile is missing {ctx.profile_gaps.map((g) => GAP_WORDS[g] ?? g).join(', ')}: benchmarks, doses and artwork can't be matched until it's set.</div>
      )}
    </div>
  );
}
