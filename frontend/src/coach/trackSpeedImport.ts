import type { GateTrial } from './coneSpacing';

export function parseTrackSpeedCsv(input: string) {
  // RFC 4180 commas, quoted commas/quotes/newlines, UTF-8 BOM, CRLF.
  if (input.length>2_000_000) throw Error('CSV must be under 2 MB.');
  const rows:string[][]=[]; let row:string[]=[],cell='',quoted=false,closed=false;
  const push=()=>{row.push(cell);cell='';closed=false;};
  const line=()=>{push();if(row.some(v=>v.trim()))rows.push(row);row=[];};
  const source=input.replace(/^\uFEFF/,'');
  for (let i=0;i<source.length;i++) {
    const c=source[i];
    if(quoted){if(c==='"'){if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c===','){push();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&source[i+1]==='\n')i++;line();continue;}
    if(closed)throw Error('Unexpected character after a quoted CSV field.');
    if(c==='"'){if(cell.length)throw Error('Invalid CSV quote.');quoted=true;continue;}
    cell+=c;
  }
  if(quoted)throw Error('Unclosed CSV field.');
  if(cell.length||row.length||closed)line();
  if(rows.length<2)throw Error('CSV must contain a header and at least one result.');
  const headers=rows.shift()!.map(s=>s.trim());
  if(headers.some(h=>!h)||new Set(headers).size!==headers.length||rows.some(r=>r.length!==headers.length))throw Error('CSV headers must be unique and every row must match the header width.');
  return {headers,rows};
}
export type CsvTable=ReturnType<typeof parseTrackSpeedCsv>;
export type Mapping={athlete:string;distance:string;time:string;session:string;run:string;start:string;mode:string};
export interface ImportConfig {
  mapping:Mapping; athleteValue:string; startValue:string; modeValue:string;
  athleteId:string; protocol:string; distanceM:number; distanceUnit:'m'|'yd'; timeUnit:'s'|'ms';
  phase:GateTrial['phase']; startTrigger:string; conditions:string; confirmed:boolean;
}
export function importTrackSpeed(table:CsvTable,config:ImportConfig):GateTrial[] {
  const {mapping:m}=config;
  const names=Object.values(m);
  if(names.some(n=>!table.headers.includes(n))||new Set(names).size!==names.length)throw Error('Map seven distinct CSV columns.');
  if(!config.confirmed||[config.athleteValue,config.startValue,config.modeValue,config.athleteId,config.protocol,config.startTrigger,config.conditions].some(s=>!s.trim()))throw Error('Confirm athlete, start, mode and (matching) trial conditions.');
  if(!Number.isFinite(config.distanceM)||config.distanceM<=0||!['m','yd'].includes(config.distanceUnit)||!['s','ms'].includes(config.timeUnit)||!['baseline','cones','transfer'].includes(config.phase))throw Error('Invalid import configuration.');
  const col=(r:string[],h:string)=>r[table.headers.indexOf(h)].trim();
  const decimal=(s:string)=>{if(!/^\d+(?:\.\d+)?$/.test(s))throw Error('Distance/time must be plain positive decimal numbers in the selected units.');const n=Number(s);if(!Number.isFinite(n)||n<=0)throw Error('Invalid distance/time.');return n;};
  const out:GateTrial[]=[];
  for(const r of table.rows){
    if(col(r,m.athlete)!==config.athleteValue||col(r,m.start)!==config.startValue||col(r,m.mode)!==config.modeValue)continue;
    const d=decimal(col(r,m.distance))*(config.distanceUnit==='yd'?.9144:1);
    if(Math.abs(d-config.distanceM)>.0001)continue;
    const elapsedS=decimal(col(r,m.time))/(config.timeUnit==='ms'?1000:1);
    const session=col(r,m.session),run=col(r,m.run);
    if(!session||!run)throw Error('Each matching run needs a source session/date and run number.');
    const id='trackspeed:'+JSON.stringify([config.athleteId,session,run]);
    out.push({id,athleteId:config.athleteId,protocol:config.protocol,distanceM:config.distanceM,device:'TrackSpeed CSV',phase:config.phase,startTrigger:config.startTrigger,conditions:config.conditions,valid:true,elapsedS});
  }
  if(!out.length)throw Error('No rows match the selected athlete, distance, start and mode.');
  if(new Set(out.map(r=>r.id)).size!==out.length)throw Error('Duplicate source session/run IDs. Choose unique session and run columns.');
  return out;
}
