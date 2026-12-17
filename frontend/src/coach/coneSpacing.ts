/** Research-first PROVEN coaching layout; optional athlete evidence refines it. No database writes. */
export const SPACING_VERSION = 'cone-strides-0.2';
export type Population = 'elementary' | 'competitive-male' | 'individual';
export type Start = 'standing' | 'crouch';
type Segment = readonly [number, number];
// Kintaka 2025, Table 2: mean slopes/intercepts, normalized to standing height.
// Group mean breakpoints are rounded to nearest step. Monotone envelope and cap are PROVEN choices.
export const PRIORS = {
  elementary: { range: [119, 152], start: 'standing', breaks: [4, 10], lines: [[.091,.537],[.034,.746],[.009,.974]] as Segment[], cap: 1.11 },
  'competitive-male': { range: [167, 182], start: 'crouch', breaks: [5, 13], lines: [[.120,.425],[.037,.776],[.009,1.100]] as Segment[], cap: 1.32 },
} as const;
export interface Contact { xM: number; tS: number; foot: 'L' | 'R' }
export interface Baseline {
  id: string; athleteId: string; protocol: string; start: Start; distanceM: number; reviewed: boolean;
  fixedCamera: boolean; calibrationErrorCm: number; fps: number; contacts: Contact[];
}
export interface Marker { number: number; centerM: number; intervalCm: number; amesM: number; fromContactM: number; toContactM: number }
export interface PlanInput {
  athleteId: string; heightCm: number; population: Population; start: Start; distanceM: number;
  protocol: string; firstContactM?: number; laserZeroOffsetM?: number;
  baseline?: Baseline[];
}
const finite = (v: number) => Number.isFinite(v);
const round = (v: number, digits = 3) => Number(v.toFixed(digits));
const median = (xs: number[]) => { const s = [...xs].sort((a,b)=>a-b); const p = Math.floor(s.length/2); return s.length%2 ? s[p] : (s[p-1]+s[p])/2; };
export function heightUnits(heightCm: number) {
  if (!finite(heightCm) || heightCm < 80 || heightCm > 220) throw Error('Enter standing height from 80 to 220 cm.');
  const inches = heightCm / 2.54, whole = Math.round(inches);
  return { cm: heightCm, meters: heightCm/100, inches: round(inches, 2), feet: Math.floor(whole/12), remainingInches: whole%12 };
}
export function researchIndex(population: Exclude<Population,'individual'>, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw Error('Invalid contact interval');
  const p = PRIORS[population];
  let last = 0;
  for (let i=1;i<=Math.min(n,100);i++) {
    const [a,b] = p.lines[i <= p.breaks[0] ? 0 : i <= p.breaks[1] ? 1 : 2];
    last = Math.min(p.cap, Math.max(last,a*i+b));
  }
  return round(last, 6);
}
/** Video data must contain consecutive post-start contacts, not distance divided by step count. */
export function contactMetrics(contacts: Contact[]) {
  if (contacts.length < 3) throw Error('At least three consecutive contacts required.');
  for (let i=0;i<contacts.length;i++) {
    const c=contacts[i], p=contacts[i-1];
    if (!finite(c.xM)||c.xM<0||!finite(c.tS)||c.tS<0||!['L','R'].includes(c.foot)
        || (p && (c.xM<=p.xM || c.tS<=p.tS || c.foot===p.foot))) throw Error('Contacts must increase in position/time and alternate feet.');
  }
  return {
    contactCount: contacts.length,
    stepLengthsM: contacts.slice(1).map((c,i)=>round(c.xM-contacts[i].xM)),
    strideLengthsM: contacts.slice(2).map((c,i)=>round(c.xM-contacts[i].xM)),
    stepFrequencyHz: round((contacts.length-1)/(contacts[contacts.length-1].tS-contacts[0].tS)),
  };
}
export function usableBaseline(b: Baseline, input: PlanInput) {
  if (!b.id || b.athleteId!==input.athleteId || b.reviewed!==true || b.fixedCamera!==true || b.protocol!==input.protocol || b.start!==input.start || b.distanceM!==input.distanceM
      || !finite(b.fps)||b.fps<60 || !finite(b.calibrationErrorCm)||b.calibrationErrorCm<0||b.calibrationErrorCm>5) return false;
  try { contactMetrics(b.contacts); return b.contacts[0].xM>0 && b.contacts.every(c=>c.xM<=input.distanceM); } catch { return false; }
}
/** Kintaka 2026 Figure 6, condition C, post-first-landing intervals.
 * Values are mathematical reference coefficients, not raw athlete records.
 */
const stickIndex=[.55,.65,.74,.84,.93,.97,1.01,1.05,1.09,1.10,1.11,1.12,1.13,1.14,1.15,1.16,1.17,1.18,1.19,1.20,1.21,1.22,1.23,1.24,1.25];
export function stickTarget(n:number) {
  if(!Number.isInteger(n)||n<1)throw Error('Invalid interval index.');
  return stickIndex[Math.min(n,stickIndex.length)-1];
}
/** Kintaka 2026 Figure 7: first placement anchors the second landing in
 * the middle of the first full gap; later gaps average adjacent step lengths.
 * Developmental mode applies the geometry to 2025 youth observations.
 */
export function researchConeCenters(firstM:number, intervalsM:number[]) {
  if(!finite(firstM)||firstM<=0||intervalsM.length<2||intervalsM.some(x=>!finite(x)||x<=0))throw Error('Invalid reference intervals.');
  let center=firstM+intervalsM[0]-(intervalsM[0]+intervalsM[1])/4;
  const result=[center];
  for(let i=1;i<intervalsM.length;i++){
    center+=(intervalsM[i-1]+intervalsM[i])/2;
    result.push(center);
  }
  return result;
}
export function buildConePlan(input: PlanInput) {
  const height=heightUnits(input.heightCm), d=input.distanceM, zero=input.laserZeroOffsetM??0;
  if (!input.athleteId || !['elementary','competitive-male','individual'].includes(input.population) || !['standing','crouch'].includes(input.start)
      || !input.protocol.trim() || !finite(d)||d<5||d>30 || !finite(zero)||zero<0||zero>2||d+zero>30) throw Error('Check protocol, distance (5–30 m) and AMES zero offset (total ≤30 m).');
  const warnings: string[] = ['Use flexible, low-profile cones and normal coach clearance checks.'];
  const all=input.baseline??[], valid=all.filter(b=>usableBaseline(b,input));
  const unique=valid.filter((b,i)=>valid.findIndex(c=>c.id===b.id)===i);
  let contacts: number[] = [], centers:number[]=[];
  let source: 'video-median' | 'video-observation' | 'research-reference'='research-reference';
  const profile=input.population==='competitive-male'?'competitive-male':'elementary';
  if (unique.length) {
    const count=Math.min(...unique.map(b=>b.contacts.length));
    contacts=Array.from({length:count},(_,i)=>median(unique.map(b=>b.contacts[i].xM)));
    source=unique.length>=3?'video-median':'video-observation';
    centers=contacts.slice(1).map((b,i)=>(b+contacts[i])/2);
    if (unique.length<3) warnings.push('Individual layout based on limited observations; repeat only as part of normal training.');
    if (unique.some(b=>b.contacts.length!==count)) warnings.push('Contact counts vary; only the common observed sequence is shown.');
  } else {
    const p=PRIORS[profile];
    if (input.heightCm<p.range[0] || input.heightCm>p.range[1] || input.start!==p.start || input.population==='individual') warnings.push('Reference scaled to this athlete; original cohort/start differs. Adjust during ordinary coaching if necessary.');
    // Kintaka 2026 Table 2 proposes first touchdown of 0.60H from elite observations.
    // Same offset for youth is an explicitly research-informed adaptation.
    const first=input.firstContactM??height.meters*.60;
    if (!finite(first)||first<=0||first>=d) throw Error('First touchdown must be within the lane.');
    contacts=[first];
    const intervals=Array.from({length:60},(_,i)=>height.meters*(profile==='competitive-male'?stickTarget(i+1):researchIndex('elementary',i+1)));
    for(const interval of intervals)contacts.push(contacts[contacts.length-1]+interval);
    centers=researchConeCenters(first,intervals);
    warnings.push(input.firstContactM==null?'First landing estimate: 60% of standing height (Kintaka 2026); developmental use is an adaptation.':'First landing offset supplied by coach.');
  }
  if(all.length!==unique.length) warnings.push('Invalid or duplicate video trials excluded; the research layout remains available.');
  const markers: Marker[] = [];
  for(let i=0;i<centers.length;i++) {
    const a=contacts[i], b=contacts[i+1], center=round(centers[i]);
    if(b>d||center>=d||center+zero>30)break;
    if(center<=a||center>=b)continue;
    markers.push({number:markers.length+1,centerM:center,intervalCm:round((center-(markers[markers.length-1]?.centerM??0))*100,1),amesM:round(center+zero),fromContactM:round(a),toContactM:round(b)});
  }
  const layoutKey=SPACING_VERSION+'|'+input.protocol+'|'+markers.map(m=>m.centerM.toFixed(3)).join(',');
  return {version:SPACING_VERSION,layoutKey,source,height,athleteId:input.athleteId,protocol:input.protocol,distanceM:d,start:input.start,markers,
    baselineIds:unique.map(b=>b.id),warnings,status:'draft' as const,reviewRequired:true as const,
    evidence:source==='research-reference'?'published-reference-and-adaptation':'individual-observation'};
}
export type ConePlan = ReturnType<typeof buildConePlan>;
export interface GateTrial {
  id: string; athleteId: string; phase: 'baseline'|'cones'|'transfer'; protocol: string; distanceM: number;
  device: string; startTrigger: string; conditions: string; valid: boolean; elapsedS: number;
  layoutKey?: string; clearances?: number; faults?: ('reaching'|'stutter'|'jumping'|'skipped'|'struck'|'lateral')[];
  videoReviewed?: boolean;
}
/** No timing-only spacing increases or unsupported significance claims.
 * Compare like-for-like repeated trials; transfer means unrestricted after training.
 */
export function assessConeTrials(plan: ConePlan, trials: GateTrial[], mdc95S?: number) {
  const result = (action: string, rationale: string, deltaS: number|null=null) => ({action,rationale,deltaS,reviewRequired:true,status:'draft' as const});
  if(!plan.markers.length) return result('no-layout','Select a suitable training distance.');
  if(mdc95S!==undefined&&(!finite(mdc95S)||mdc95S<=0)) throw Error('MDC95 must be positive.');
  if(!trials.length) return result('research-layout-ready','Training setup is ready. Timing and video are optional tools for individual refinement.');
  const t=trials[0];
  if(!t.device||!t.startTrigger||!t.conditions||new Set(trials.map(r=>r.id)).size!==trials.length||trials.some(r=>!r.id||r.athleteId!==plan.athleteId||r.valid!==true||!['baseline','cones','transfer'].includes(r.phase)||r.protocol!==plan.protocol||r.distanceM!==plan.distanceM||r.device!==t.device||r.startTrigger!==t.startTrigger||r.conditions!==t.conditions||!finite(r.elapsedS)||r.elapsedS<=0)) return result('incompatible','Use unique valid trials with identical gate distance, trigger, device and conditions.');
  const base=trials.filter(r=>r.phase==='baseline'), cone=trials.filter(r=>r.phase==='cones'), transfer=trials.filter(r=>r.phase==='transfer');
  if(cone.some(r=>(r.faults?.length??0)>0)) return result('review-clearance','Stop/review spacing and obstacle clearance; do not automatically increase length.');
  if(cone.some(r=>r.videoReviewed!==true||r.layoutKey!==plan.layoutKey||r.clearances!==plan.markers.length||!Array.isArray(r.faults))) return result('review-video','Verify every obstacle clearance and movement quality using video.');
  if(!base.length||!transfer.length) return result('training-recorded','Timing recorded. Add unrestricted before/after runs whenever available to compare individual development.');
  const delta=round(median(base.map(r=>r.elapsedS))-median(transfer.map(r=>r.elapsedS)));
  if(mdc95S===undefined||Math.min(base.length,cone.length,transfer.length)<3) return result('descriptive-only','Transfer difference is descriptive; repeatability or protocol-specific measurement error is not established.',delta);
  if(delta>mdc95S) return result('retain-review','Faster unrestricted median beyond supplied MDC95; review transfer, not proof of causation. No automatic spacing increase.',delta);
  if(delta< -mdc95S) return result('review-regression','Unrestricted median slower beyond supplied MDC95; review training plan.',delta);
  return result('hold-review','Transfer difference within supplied MDC95; keep reviewing technique.',delta);
}
