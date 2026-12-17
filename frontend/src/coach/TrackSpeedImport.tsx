import { useState } from 'react';
import { importTrackSpeed, parseTrackSpeedCsv, type Mapping } from './trackSpeedImport';
import type { GateTrial } from './coneSpacing';

const field='w-full rounded-lg border border-[#2A3A56] bg-[#111E33] px-3 py-2 text-white';
const fields: [keyof Mapping,string][]=[['athlete','Athlete'],['distance','Distance'],['time','Elapsed time'],['session','Session ID / date-time'],['run','Run number / ID'],['start','Start type'],['mode','Mode']];
const empty={athlete:'',distance:'',time:'',session:'',run:'',start:'',mode:''};
export function TrackSpeedImport({athleteId,protocol,distanceM,onImport}:{athleteId:string;protocol:string;distanceM:number;onImport:(trials:GateTrial[])=>void}) {
  const [csv,setCsv]=useState('');
  const [map,setMap]=useState<Mapping>(empty);
  const [athlete,setAthlete]=useState('');
  const [start,setStart]=useState('');
  const [mode,setMode]=useState('');
  const [phase,setPhase]=useState<GateTrial['phase']>('baseline');
  const [du,setDu]=useState<'m'|'yd'>('m');
  const [tu,setTu]=useState<'s'|'ms'>('s');
  const [trigger,setTrigger]=useState('');
  const [conditions,setConditions]=useState('');
  const [confirmed,setConfirmed]=useState(false);
  const [message,setMessage]=useState('');
  const table=(()=>{try{return csv.trim()?parseTrackSpeedCsv(csv):null;}catch{return null;}})();
  const values=(key:keyof Mapping)=>table&&map[key]?Array.from(new Set(table.rows.map(r=>r[table.headers.indexOf(map[key])].trim()).filter(Boolean))):[];
  const reset=(data:string)=>{setCsv(data);setMap(empty);setAthlete('');setStart('');setMode('');setConfirmed(false);setMessage('');};
  return <div className="mt-4 rounded-xl border border-[#2A3A56] p-3 space-y-3">
    <h3 className="font-bold text-[#00E5FF]">TrackSpeed · Session CSV</h3>
    <p className="text-xs text-[#B8C4D8]">Export a session from TrackSpeed, select the file, map the actual columns and confirm the athlete and protocol. Import stays local until a separate record approval.</p>
    <input type="file" accept=".csv,text/csv" aria-label="TrackSpeed CSV" className={field} onChange={async e=>{const f=e.target.files?.[0];if(f){if(f.size>2_000_000){setMessage('CSV must be under 2 MB.');return;}try{reset(await f.text());}catch{setMessage('Could not read file.');}}}}/>
    <label className="block text-xs">Or paste exported CSV<textarea className={field+' font-mono'} rows={3} value={csv} onChange={e=>reset(e.target.value)}/></label>
    {csv.trim()&&!table&&<p role="alert" className="text-amber-300 text-xs">Invalid or unsupported CSV. Check comma-delimited export and header.</p>}
    {table&&<>
      <p className="text-xs">{table.rows.length} results found · select the source columns</p>
      <div className="grid sm:grid-cols-2 gap-2">{fields.map(([k,label])=><label className="text-xs" key={k}>{label}<select className={field} value={map[k]} onChange={e=>{setMap(old=>({...old,[k]:e.target.value}));setConfirmed(false);if(k==='athlete')setAthlete('');if(k==='start')setStart('');if(k==='mode')setMode('');}}><option value="">Select column</option>{table.headers.map(h=><option key={h}>{h}</option>)}</select></label>)}</div>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="text-xs">Athlete in CSV<select className={field} value={athlete} onChange={e=>{setAthlete(e.target.value);setConfirmed(false);}}><option value="">Select athlete</option>{values('athlete').map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-xs">Start type in CSV<select className={field} value={start} onChange={e=>{setStart(e.target.value);setConfirmed(false);}}><option value="">Select start</option>{values('start').map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-xs">Mode in CSV<select className={field} value={mode} onChange={e=>{setMode(e.target.value);setConfirmed(false);}}><option value="">Select mode</option>{values('mode').map(v=><option key={v}>{v}</option>)}</select></label>
        <label className="text-xs">Trial phase<select className={field} value={phase} onChange={e=>{setPhase(e.target.value as GateTrial['phase']);setConfirmed(false);}}><option value="baseline">Unrestricted baseline</option><option value="cones">Cone drill</option><option value="transfer">Unrestricted transfer</option></select></label>
        <label className="text-xs">Distance units<select className={field} value={du} onChange={e=>{setDu(e.target.value as 'm'|'yd');setConfirmed(false);}}><option value="m">Meters</option><option value="yd">Yards</option></select></label>
        <label className="text-xs">Time units<select className={field} value={tu} onChange={e=>{setTu(e.target.value as 's'|'ms');setConfirmed(false);}}><option value="s">Seconds</option><option value="ms">Milliseconds</option></select></label>
      </div>
      <label className="block text-xs">Start trigger<input className={field} value={trigger} onChange={e=>{setTrigger(e.target.value);setConfirmed(false);}} placeholder="e.g. first movement"/></label>
      <label className="block text-xs">Matched test conditions<input className={field} value={conditions} onChange={e=>{setConditions(e.target.value);setConfirmed(false);}} placeholder="Same lane, footwear, gate setup"/></label>
      <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I verified the source athlete is the selected athlete, the mapped start/mode match {protocol}, and these are valid reviewed results from this phase.</label>
      <button type="button" disabled={!confirmed} className="rounded-lg border border-[#2A3A56] px-3 py-2 font-semibold text-[#FF9A4A] disabled:opacity-40" onClick={()=>{try{const result=importTrackSpeed(table,{mapping:map,athleteValue:athlete,startValue:start,modeValue:mode,athleteId,protocol,distanceM,distanceUnit:du,timeUnit:tu,phase,startTrigger:trigger,conditions,confirmed});onImport(result);setMessage(result.length+' results imported. Cone clearance review remains separate.');setConfirmed(false);}catch(e){setMessage((e as Error).message);}}}>Import matching runs</button>
    </>}
    {message&&<p role="status" className="text-xs text-[#B8C4D8]">{message}</p>}
  </div>;
}
