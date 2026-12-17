import { useState } from 'react';
import { TrackSpeedImport } from './TrackSpeedImport';
import { buildConePlan, assessConeTrials, type Baseline, type GateTrial, type Population, type Start } from './coneSpacing';

const field='w-full rounded-lg border border-[#2A3A56] bg-[#111E33] px-3 py-2 text-white';
const button='rounded-lg border border-[#2A3A56] px-3 py-2 font-semibold text-[#FF9A4A]';
const exampleBaseline=JSON.stringify([{id:'video-1',athleteId:'selected-athlete-id',protocol:'standing-10m',start:'standing',distanceM:10,reviewed:true,fixedCamera:true,calibrationErrorCm:3,fps:120,contacts:[{foot:'L',tS:.2,xM:.5},{foot:'R',tS:.43,xM:1.35},{foot:'L',tS:.65,xM:2.4}]}],null,2);
const exampleGate=JSON.stringify([{id:'gate-1',athleteId:'selected-athlete-id',phase:'baseline',protocol:'standing-10m',distanceM:10,device:'TrackSpeed',startTrigger:'first movement',conditions:'same lane, surface, shoes and session protocol',valid:true,elapsedS:2.4}],null,2);
function parseList<T>(s:string):T[] { if(!s.trim())return []; const a:unknown=JSON.parse(s); if(!Array.isArray(a))throw Error('Evidence must be a JSON array.'); return a as T[]; }

export function ConeSpacingPanel({athleteId,allowAthleteEvidence=true}:{athleteId:string;allowAthleteEvidence?:boolean}) {
  const [height,setHeight]=useState('');
  const [population,setPopulation]=useState<Population>('elementary');
  const [start,setStart]=useState<Start>('standing');
  const [distance,setDistance]=useState('10');
  const [first,setFirst]=useState('');
  const [zero,setZero]=useState('0');
  const [videos,setVideos]=useState('');
  const [trials,setTrials]=useState('');
  const [mdc,setMdc]=useState('');
  const [copied,setCopied]=useState(false);
  const [importError,setImportError]=useState('');
  const [videoImport,setVideoImport]=useState('');
  const protocol=start+'-'+distance+'m';
  const calculated=(()=>{try {
    const plan=buildConePlan({athleteId,heightCm:Number(height),population,start,distanceM:Number(distance),protocol,firstContactM:first.trim()?Number(first):undefined,laserZeroOffsetM:Number(zero),baseline:parseList<Baseline>(videos)});
    return {plan, assessment:assessConeTrials(plan,parseList<GateTrial>(trials),mdc.trim()?Number(mdc):undefined),error:''};
  }catch(e){return {plan:null,assessment:null,error:(e as Error).message};}})();
  const {plan,assessment,error}=calculated;
  return <section className="max-w-4xl rounded-2xl border border-[#1C2A42] bg-[#0D1728] p-4 sm:p-6 flex flex-col gap-4">
    <header><div className="text-[#FF9A4A] text-xs font-bold tracking-widest">PROVEN · COACH TOOLS</div><h2 className="text-2xl font-black text-white">Progressive Cone Strides</h2><p className="text-sm text-[#B8C4D8]">Research-based training setup. Run directly over low-profile cones in one straight line. Coach review required.</p></header>
    <div className="grid sm:grid-cols-2 gap-3">
      <label className="text-sm">AMES standing height (cm)<input className={field} type="number" min="80" max="220" step=".01" value={height} onChange={e=>setHeight(e.target.value)} placeholder="172.72"/></label>
      <label className="text-sm">Acceleration distance (m)<select className={field} value={distance} onChange={e=>setDistance(e.target.value)}>{[5,10,15,20,25,30].map(d=><option key={d}>{d}</option>)}</select></label>
      <label className="text-sm">Research reference<select className={field} value={population} onChange={e=>setPopulation(e.target.value as Population)}><option value="elementary">Elementary school (mixed sex)</option><option value="competitive-male">Competitive adult male sprinter</option><option value="individual">General developmental / individual</option></select></label>
      <label className="text-sm">Start protocol<select className={field} value={start} onChange={e=>setStart(e.target.value as Start)}><option value="standing">Standing</option><option value="crouch">Crouch</option></select></label>
      <label className="text-sm">Measured first landing (m, optional)<input className={field} type="number" min="0" step=".01" value={first} onChange={e=>setFirst(e.target.value)} placeholder="Research estimate: 60% of height"/></label>
      <label className="text-sm">AMES zero behind start (m)<input className={field} type="number" min="0" max="2" step=".01" value={zero} onChange={e=>setZero(e.target.value)}/></label>
    </div>
    {error&&<p role="alert" className="text-amber-300 text-sm">{error}</p>}
    {plan&&<>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[[plan.height.meters.toFixed(3)+' m','Height'],[plan.height.feet+' ft '+plan.height.remainingInches+' in','Converted'],[String(plan.markers.length),'Cones'],[plan.source==='research-reference'?'Research':plan.source==='video-median'?'Video median':'Video observation','Source']].map(([v,label])=><div key={label} className="rounded-lg bg-[#111E33] p-3"><div className="text-xs text-[#8A9AB5]">{label}</div><div className="text-lg text-[#00E5FF] font-bold">{v}</div></div>)}
      </div>
      <svg viewBox="0 0 640 100" role="img" aria-label="Cones along the lane centerline, from start to finish" className="w-full rounded-lg bg-[#111E33]">
        <path d="M20 17H620M20 83H620" stroke="#58718D"/><path d="M20 50H620" stroke="#58718D" strokeDasharray="4 5"/>
        <path d="M20 17V83M620 17V83" stroke="#00E5FF" strokeWidth="2"/>
        {plan.markers.map(m=>{const x=20+600*m.centerM/plan.distanceM;return <g key={m.number}><path d={`M${x-5} 55 L${x} 38 L${x+5} 55 Z`} fill="#FF7A1A"/><text x={x} y={m.number%2?30:69} textAnchor="middle" fontSize="10" fill="white">{m.number}</text></g>;})}
        <text x="20" y="95" fontSize="10" fill="white">START</text><text x="620" y="95" fontSize="10" fill="white" textAnchor="end">{plan.distanceM} m</text>
      </svg>
      <div className="overflow-x-auto"><table className="w-full text-sm text-right"><thead className="text-[#8A9AB5]"><tr><th className="text-left p-2">Cone</th><th>From previous (cm)</th><th>From start (m)</th><th className="pr-2">AMES (m)</th></tr></thead><tbody>{plan.markers.map(m=><tr key={m.number} className="border-t border-[#2A3A56]"><td className="text-left p-2 text-[#FF9A4A]">{m.number}</td><td>{m.intervalCm.toFixed(1)}</td><td>{m.centerM.toFixed(3)}</td><td className="text-[#00E5FF] pr-2">{m.amesM.toFixed(3)}</td></tr>)}</tbody></table></div>
      <p className="text-xs text-[#B8C4D8]">Keep AMES on a fixed reference; confirm the device's reference setting, aim at a flat target aligned with each cone center and set up before athletes enter the lane. No laser aimed at people.</p>
      <ul className="text-xs text-amber-300 list-disc pl-5">{plan.warnings.map(w=><li key={w}>{w}</li>)}</ul>
    </>}
    {allowAthleteEvidence&&<details className="border-t border-[#2A3A56] pt-3"><summary className="cursor-pointer font-semibold">Optional video and timing refinement</summary>
      <p className="text-xs mt-2 text-[#B8C4D8]">Current protocol: {protocol}. Athlete ID: {athleteId}. The research-based layout needs no previous video or measurements. If available, import reviewed unrestricted clips with consecutive post-start contacts from a fixed calibrated camera (≥60 fps, ≤5 cm check error).</p>
      <label className="block text-sm mt-2">Paste one Studio evidence export<textarea className={field+' font-mono text-xs'} rows={3} value={videoImport} onChange={e=>setVideoImport(e.target.value)} placeholder="Copy from Studio after reviewing the unrestricted sprint"/></label>
      <button type="button" className={button+' mt-2'} disabled={!videoImport.trim()} onClick={()=>{try{setVideos(JSON.stringify([...parseList<Baseline>(videos),...parseList<Baseline>(videoImport)],null,2));setVideoImport('');setImportError('');}catch(e){setImportError((e as Error).message);}}}>Add video trial</button>
      {importError&&<p role="alert" className="text-amber-300">{importError}</p>}
      <label className="block text-sm mt-2">Video contact evidence (JSON)<textarea className={field+' font-mono text-xs'} rows={6} value={videos} onChange={e=>setVideos(e.target.value)} placeholder={exampleBaseline}/></label>
      <TrackSpeedImport key={protocol} athleteId={athleteId} protocol={protocol} distanceM={Number(distance)} onImport={incoming=>{const existing=parseList<GateTrial>(trials);if(incoming.some(r=>existing.some(t=>t.id===r.id)))throw Error('A source session/run was already imported. Remove the duplicate or use a different export.');setTrials(JSON.stringify([...existing,...incoming],null,2));}}/>
      <label className="block text-sm mt-2">Gate trials (JSON)<textarea className={field+' font-mono text-xs'} rows={6} value={trials} onChange={e=>setTrials(e.target.value)} placeholder={exampleGate}/></label>
      <p className="text-xs text-[#B8C4D8]">Cone trials require the current layoutKey, videoReviewed, clearances and faults (empty array when none). Copy the draft below for layoutKey. Transfer trials are unrestricted runs after training. Use the same timing device, start trigger and conditions.</p>
      <label className="block text-sm mt-2">Protocol-specific MDC95 (seconds, optional)<input className={field} type="number" step=".001" min="0" value={mdc} onChange={e=>setMdc(e.target.value)}/></label>
    </details>}
    {assessment&&<div className="rounded-lg bg-[#111E33] p-3"><div className="font-bold text-[#00E5FF]">Coaching recommendation · {assessment.action.replaceAll('-',' ')}</div><p className="text-sm">{assessment.rationale}</p>{assessment.deltaS!==null&&<p className="text-sm">Unrestricted median improvement: {assessment.deltaS.toFixed(3)} s</p>}</div>}
    <button className={button+' disabled:opacity-40'} disabled={!plan||!plan.markers.length} onClick={async()=>{if(!plan)return;try{await navigator.clipboard.writeText(JSON.stringify({plan,assessment},null,2));setCopied(true);}catch{setCopied(false);}}}>{copied?'Draft copied':'Copy training setup and recommendation'}</button>
    <p className="text-xs text-[#8A9AB5]">Local setup. No athlete record or drill card is written. Research: <a href="https://www.jstage.jst.go.jp/article/jcoaching/38/2/38_171/_article/-char/en" target="_blank" rel="noreferrer" className="underline">Kintaka 2025</a> · <a href="https://doi.org/10.34518/rjsp.18.0_10" target="_blank" rel="noreferrer" className="underline">stick drill proposal 2026</a>.</p>
  </section>;
}

