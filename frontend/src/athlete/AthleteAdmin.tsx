import { getFaceConsent, setFaceConsent } from './people';
// Coach clean-up UI: add/edit athlete profiles, archive, delete, merge duplicates.

import { useEffect, useState } from 'react';
import type { AthleteRow, Me } from './api';
import { athleteCounts, createAthlete, deleteAthlete, getHeightIn, mergeAthletes, setAthleteStatus, updateAthlete } from './admin';
import type { AthleteInput } from './admin';
import { Btn, Card, Label } from './ui';
import { createPortal } from 'react-dom';
import { sb } from '../proven/cloud';
import { AthleteShell } from './AthleteShell';

const FIELDS: { k: keyof AthleteInput; label: string; type?: string; ph?: string }[] = [
  { k: 'first_name', label: 'First name' }, { k: 'last_name', label: 'Last name' },
  { k: 'sport', label: 'Sport', ph: 'Track, football…' }, { k: 'position', label: 'Event / position', ph: '100 m, WR…' },
  { k: 'date_of_birth', label: 'Date of birth', type: 'date' }, { k: 'school', label: 'School / club' },
  { k: 'level', label: 'Level', ph: 'Youth, HS, college, pro' },
  { k: 'guardian_name', label: 'Parent / guardian' }, { k: 'guardian_contact', label: 'Guardian phone / email' },
];

export function AthleteForm({ me, athlete, onDone, onCancel }: { me: Me; athlete?: AthleteRow | null; onDone: (a: AthleteRow | null) => void; onCancel: () => void }) {
  const [f, setF] = useState<AthleteInput>({
    first_name: athlete?.first_name ?? '', last_name: athlete?.last_name ?? '', sport: athlete?.sport ?? '', position: athlete?.position ?? '',
    date_of_birth: athlete?.date_of_birth ?? '', school: athlete?.school ?? '', level: athlete?.level ?? '',
    guardian_name: athlete?.guardian_name ?? '', guardian_contact: athlete?.guardian_contact ?? '',
  });
  const [height, setHeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (athlete) void getHeightIn(athlete.id).then((h) => h && setHeight(String(h))); }, [athlete]);
  const save = async () => {
    setBusy(true); setErr(null);
    try {
      const h = height ? Number(height) : null;
      if (athlete) { await updateAthlete(athlete.id, f, h); onDone(null); }
      else onDone(await createAthlete(me, f, h));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card className="flex flex-col gap-2">
      <Label>{athlete ? 'Edit profile' : 'New athlete'}</Label>
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map((x) => (
          <label key={x.k} className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">{x.label}
            <input type={x.type ?? 'text'} value={(f[x.k] as string) ?? ''} placeholder={x.ph} onChange={(e) => setF({ ...f, [x.k]: e.target.value })}
              className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm text-zinc-100" />
          </label>
        ))}
        <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">Height (inches) — needed for speed
          <input inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="70"
            className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm text-zinc-100" />
        </label>
      </div>
      {err && <div className="text-xs text-orange-400">{err}</div>}
      <div className="flex gap-2">
        <Btn kind="ghost" onClick={onCancel} disabled={busy}>Cancel</Btn>
        <Btn className="flex-1" onClick={() => void save()} disabled={busy || !f.first_name.trim() || !f.last_name.trim()}>{busy ? 'Saving…' : athlete ? 'Save' : 'Add athlete'}</Btn>
      </div>
    </Card>
  );
}

/** Merge: pick which profile to keep; everything moves into it. */
export function MergePanel({ group, others, onDone, onCancel }: { group: AthleteRow[]; others?: AthleteRow[]; onDone: () => void; onCancel?: () => void }) {
  const pool = others ?? group;
  const [counts, setCounts] = useState<Record<string, { videos: number; assessments: number; workouts: number }>>({});
  const [keep, setKeep] = useState<string>(group[0].id);
  const [dup, setDup] = useState<string>(pool.find((a) => a.id !== group[0].id)?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all(pool.map(async (a) => [a.id, await athleteCounts(a.id)] as const)).then((xs) => {
      if (!live) return;
      const c = Object.fromEntries(xs);
      setCounts(c);
      if (!others) {
        const score = (a: AthleteRow) => (a.profile_id ? 1000 : 0) + (c[a.id]?.videos ?? 0) + (c[a.id]?.assessments ?? 0) + (c[a.id]?.workouts ?? 0);
        const best = [...group].sort((a, b) => score(b) - score(a))[0];
        setKeep(best.id); setDup(group.find((a) => a.id !== best.id)!.id);
      }
    });
    return () => { live = false; };
  }, [group, pool, others]);
  const label = (a: AthleteRow) => {
    const c = counts[a.id];
    return `${a.first_name} ${a.last_name}${a.sport ? ` · ${a.sport}` : ''}${a.profile_id ? ' · has login' : ''}${c ? ` · ${c.videos} videos, ${c.assessments} assessments, ${c.workouts} workouts` : ''}`;
  };
  const go = async () => {
    const k = pool.find((a) => a.id === keep)!, d = pool.find((a) => a.id === dup)!;
    if (!confirm(`Move everything from\n${label(d)}\ninto\n${label(k)}\nand remove the duplicate?`)) return;
    setBusy(true); setMsg(null);
    try { await mergeAthletes(keep, dup); onDone(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card className="flex flex-col gap-2 border-orange-500/30">
      <Label>Merge duplicate profiles</Label>
      <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">Keep
        <select value={keep} onChange={(e) => { setKeep(e.target.value); if (e.target.value === dup) setDup(pool.find((a) => a.id !== e.target.value)?.id ?? ''); }} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs text-zinc-100">
          {(others ? group : pool).map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">Merge in and remove
        <select value={dup} onChange={(e) => setDup(e.target.value)} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs text-zinc-100">
          {pool.filter((a) => a.id !== keep).map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}
        </select>
      </label>
      <div className="text-[11px] text-[#8A9AB5]">Videos, assessments, programs, workouts, Ask history, cards and analyses all move to the kept profile.</div>
      {msg && <div className="text-xs text-orange-400">{msg}</div>}
      <div className="flex gap-2">
        {onCancel && <Btn kind="ghost" onClick={onCancel} disabled={busy}>Cancel</Btn>}
        <Btn className="flex-1" onClick={() => void go()} disabled={busy || !dup}>{busy ? 'Merging…' : 'Merge'}</Btn>
      </div>
    </Card>
  );
}

/** Profile actions for the coach: edit, merge into another, archive, delete. */
export function ProfileActions({ me, athlete, athletes, onChanged, onDeleted }: { me: Me; athlete: AthleteRow; athletes: AthleteRow[]; onChanged: () => void; onDeleted: () => void }) {
  const [mode, setMode] = useState<'none' | 'edit' | 'merge' | 'login'>('none');
  const [asAthlete, setAsAthlete] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const archived = athlete.status === 'archived';
  if (mode === 'edit') return <AthleteForm me={me} athlete={athlete} onCancel={() => setMode('none')} onDone={() => { setMode('none'); onChanged(); }} />;
  if (mode === 'login') return <LoginPanel athlete={athlete} onCancel={() => setMode('none')} onDone={() => { setMode('none'); onChanged(); }} />;
  if (mode === 'merge') return <MergePanel group={[athlete]} others={athletes} onCancel={() => setMode('none')} onDone={() => { setMode('none'); onChanged(); }} />;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Btn kind="ghost" className="h-8 text-xs" onClick={() => setAsAthlete(true)}>Open athlete app</Btn>
      {!athlete.profile_id && <Btn kind="ghost" className="h-8 text-xs" onClick={() => setMode('login')}>Create login</Btn>}
      {athlete.profile_id && <span className="h-8 px-2 inline-flex items-center text-xs text-[#8ff0b8]">Has a login</span>}
      <Btn kind="ghost" className="h-8 text-xs" onClick={() => setMode('edit')}>Edit profile</Btn>
      <Btn kind="ghost" className="h-8 text-xs" onClick={() => setMode('merge')}>Merge duplicate in</Btn>
      <Btn kind="ghost" className="h-8 text-xs" onClick={async () => { try { await setAthleteStatus(athlete.id, archived ? 'active' : 'archived'); onChanged(); } catch (e) { setErr((e as Error).message); } }}>
        {archived ? 'Restore' : 'Archive'}
      </Btn>
      <Btn kind="danger" className="h-8 text-xs ml-auto" onClick={async () => {
        const c = await athleteCounts(athlete.id);
        const name = `${athlete.first_name} ${athlete.last_name}`;
        const typed = prompt(`Permanently delete ${name}?\nThis also deletes ${c.videos} videos, ${c.assessments} assessments and ${c.workouts} workouts.\nArchive instead if you might need it.\n\nType DELETE to confirm.`);
        if (typed !== 'DELETE') return;
        try { await deleteAthlete(athlete.id); onDeleted(); } catch (e) { setErr((e as Error).message); }
      }}>Delete</Btn>
      {me.role !== 'athlete' && <FaceIdConsent athleteId={athlete.id} />}
      {err && <div className="w-full text-xs text-orange-400">{err}</div>}
      {asAthlete && createPortal(
        <div className="fixed inset-0 z-[60] overflow-y-auto bg-[#040a18]">
          <div className="sticky top-0 z-30 flex items-center gap-3 px-4 h-11 bg-[#FFC233] text-[#1a1200] text-[13px] font-bold">
            <span className="flex-1 truncate">Coach view · {athlete.first_name} {athlete.last_name}'s Athlete App</span>
            <button type="button" onClick={() => setAsAthlete(false)} className="h-8 px-3 rounded-lg bg-[#1a1200] text-white text-[12px]">Back to Coaches App</button>
          </div>
          <AthleteShell me={{ ...me, athlete, name: `${athlete.first_name} ${athlete.last_name}`, coaches: [{ id: me.profileId, name: me.name }] as Me['coaches'] }} />
        </div>, document.body)}
    </div>
  );
}

/** The coach makes the athlete's login: email + a temporary password the coach gives them in person. */
function LoginPanel({ athlete, onDone, onCancel }: { athlete: AthleteRow; onDone: () => void; onCancel: () => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const go = async () => {
    if (!sb) return;
    setBusy(true); setMsg(null);
    const { data, error } = await sb.functions.invoke('proven-accounts', { body: { action: 'create_login', athleteId: athlete.id, email, password: pw } });
    setBusy(false);
    const e = (data as { error?: string } | null)?.error ?? (error ? (await (error as { context?: Response }).context?.json?.().catch(() => null))?.error ?? error.message : null);
    if (e) { setMsg(e); return; }
    setMade(email); setPw('');
  };
  if (made) return (
    <Card className="flex flex-col gap-2">
      <Label>Login created</Label>
      <div className="text-sm">{athlete.first_name} signs in at <b>app.proven.jl-stream.com</b> with <b>{made}</b> and the temporary password you set. Give it to them in person.</div>
      <Btn onClick={onDone}>Done</Btn>
    </Card>
  );
  return (
    <Card className="flex flex-col gap-2">
      <Label>Create {athlete.first_name}'s login</Label>
      <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Athlete's email" aria-label="Athlete's email" autoComplete="off"
        className="h-10 rounded-lg bg-[#02060f] border border-[#2D7BFF]/45 px-3 text-sm text-white" />
      <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Temporary password (8+ characters)" aria-label="Temporary password" autoComplete="new-password"
        className="h-10 rounded-lg bg-[#02060f] border border-[#2D7BFF]/45 px-3 text-sm text-white" />
      <div className="text-xs text-zinc-400">Give the password to {athlete.first_name} in person. For an athlete under 18, use a parent's email or have a parent with them.</div>
      {msg && <div className="text-xs text-orange-400">{msg}</div>}
      <div className="flex gap-2">
        <Btn kind="ghost" onClick={onCancel} disabled={busy}>Cancel</Btn>
        <Btn className="flex-1" onClick={() => void go()} disabled={busy || !/@/.test(email) || pw.length < 8}>{busy ? 'Creating…' : 'Create login'}</Btn>
      </div>
    </Card>
  );
}

/** Coach switch: the parents signed the media release, so faces can name this athlete in training clips. */
function FaceIdConsent({ athleteId }: { athleteId: string }) {
  const [st, setSt] = useState<{ consent: boolean; faces: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void getFaceConsent(athleteId).then(setSt); }, [athleteId]);
  if (!st) return null;
  const flip = async () => {
    const next = !st.consent;
    if (!next && st.faces && !confirm('Turn off Face ID? This deletes the face data kept for this athlete.')) return;
    try { await setFaceConsent(athleteId, next); setSt({ consent: next, faces: next ? st.faces : 0 }); setErr(null); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div className="w-full flex items-center gap-2 mt-1 px-2 py-1.5 rounded-lg border border-[#1C2A42] text-xs">
      <button type="button" onClick={() => void flip()} className={`w-9 h-5 rounded-full relative transition-colors ${st.consent ? 'bg-emerald-500' : 'bg-zinc-700'}`} aria-pressed={st.consent}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${st.consent ? 'left-[18px]' : 'left-0.5'}`} />
      </button>
      <span className="font-bold">Face ID</span>
      <span className="text-zinc-400">{st.consent ? `on · media release signed · ${st.faces ? `${st.faces} face samples` : 'learns their face when you name them in a clip'}` : 'off · they stay a number until you name them'}</span>
      {err && <span className="text-orange-400">{err}</span>}
    </div>
  );
}
