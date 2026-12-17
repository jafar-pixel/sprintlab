import { lazy, Suspense, useEffect, useState } from 'react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { useMe, signIn, signOut, listMyAthletes } from '../athlete/api';
import type { AthleteRow, Me } from '../athlete/api';
import { canUseCoachTools } from './access';
import { ConeSpacingPanel } from './ConeSpacingPanel';

const AnalysisTab = lazy(() => import('../athlete/WorkspaceTabs').then(m => ({ default: m.AnalysisTab })));
const button = 'rounded-xl border border-[#2A3A56] px-4 py-2 text-sm font-semibold text-[#D6DEEB] hover:border-[#FF7A1A]';
const field = 'w-full rounded-xl border border-[#2A3A56] bg-[#111E33] p-3 text-white';

export default function CoachApp() {
  const {ready,me,error}=useMe();
  return <div className="min-h-dvh bg-[#070E1A] text-zinc-100">
    <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-[#1C2A42] bg-[#070E1A]/95 px-4 py-3 backdrop-blur">
      <ProvenLockup height={30}/>
      <span className="border-l border-[#2A3A56] pl-3 text-sm font-bold text-[#FF9A4A]">Coach Tools</span>
      <div className="ml-auto flex flex-wrap items-center gap-2"><a className={button} href="/">Command Center</a>{me&&<button type="button" className={button} onClick={()=>void signOut()}>Sign out</button>}</div>
    </header>
    <main className="mx-auto max-w-6xl p-4 sm:p-6">
      {!ready?<p>Loading…</p>:!me?<CoachSignIn error={error}/>:!canUseCoachTools(me.role)?<section className="rounded-2xl border border-[#2A3A56] p-6"><h1 className="text-xl font-bold">Coach access required</h1><p className="my-3 text-[#8A9AB5]">This workspace is reserved for coaches and administrators.</p><a href="/athlete/" className={button}>Return to athlete app</a></section>:<CoachTraining key={me.userId} me={me}/>}
    </main>
  </div>;
}

function CoachSignIn({error}:{error:string|null}) {
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  return <form className="mx-auto mt-10 flex max-w-md flex-col gap-3 rounded-2xl border border-[#2A3A56] bg-[#0D1728] p-6" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{await signIn(email.trim(),password);}catch(e){setMessage((e as Error).message);}finally{setBusy(false);}}}>
    <h1 className="text-xl font-bold">Coach sign in</h1>
    <label>Email<input className={field} type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label>Password<input className={field} type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {(message||error)&&<p role="alert" className="text-orange-300">{message||error}</p>}
    <button disabled={busy} className="rounded-xl bg-[#FF7A1A] p-3 font-bold text-black">{busy?'Signing in…':'Sign in'}</button>
  </form>;
}

function CoachTraining({me}:{me:Me}) {
  const [athletes,setAthletes]=useState<AthleteRow[]>([]);
  const [rosterError,setRosterError]=useState('');
  const [selected,setSelected]=useState('');
  const [tab,setTab]=useState<'cones'|'video'>('cones');
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{let live=true;void listMyAthletes().then(a=>{if(live)setAthletes(a.filter(x=>x.status!=='archived'));}).catch(e=>{if(live)setRosterError((e as Error).message);});return()=>{live=false;};},[]);
  const athlete=athletes.find(a=>a.id===selected);
  return <div className="flex flex-col gap-4">
    <div><h1 className="text-3xl font-black">Training</h1><p className="mt-1 text-sm text-[#8A9AB5]">Prepare the lane, measure the session and refine coaching decisions.</p></div>
    <label className="max-w-md text-sm">Athlete (optional)<select className={field} value={selected} onChange={e=>{setSelected(e.target.value);setTab('cones');}}><option value="">Unassigned training setup</option>{athletes.map(a=><option key={a.id} value={a.id}>{a.first_name} {a.last_name}</option>)}</select></label>
    {rosterError&&<p role="alert" className="text-sm text-orange-300">Roster unavailable: {rosterError}. Unassigned setup still works.</p>}
    <nav aria-label="Training tools" className="flex flex-wrap gap-2">
      <button type="button" aria-pressed={tab==='cones'} className={button+(tab==='cones'?' bg-[#FF7A1A] text-black':'')} onClick={()=>setTab('cones')}>Cone Strides</button>
      <button type="button" aria-pressed={tab==='video'} disabled={!athlete} className={button+' disabled:opacity-40'+(tab==='video'?' bg-[#FF7A1A] text-black':'')} onClick={()=>setTab('video')}>Video evidence</button>
    </nav>
    {!athlete&&<p className="text-xs text-[#8A9AB5]">Start with standing height only. Select an athlete to optionally attach video or timing evidence to the local calculation.</p>}
    <div hidden={tab!=='cones'}><ConeSpacingPanel key={athlete?.id??'unassigned-training'} athleteId={athlete?.id??'unassigned-training'} allowAthleteEvidence={!!athlete}/></div>
    {tab==='video'&&athlete&&<Suspense fallback={<p>Loading video workspace…</p>}><AnalysisTab key={athlete.id} me={me} athlete={athlete} athletes={athletes} seed={null} refreshKey={refresh} onChanged={()=>setRefresh(r=>r+1)} coachTools/></Suspense>}
  </div>;
}
