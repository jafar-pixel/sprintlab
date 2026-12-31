// Edit an athlete's profile in one place: who they are, student or adult (and level), sport,
// birthday, sex, height (in) and weight (lb), school and parent for youth.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { sb } from '../../proven/cloud';
import type { AthleteRow } from '../api';
import { ADULT_LEVELS, ageOn, levelText, typeOf } from '../questionnaire';
import type { AdultLevel, AthleteType } from '../questionnaire';

const IN = 'h-10 w-full rounded-md bg-[#0A1322] border border-[#26354B] px-3 text-[14px] text-white placeholder:text-[#6F84AD]';
const L = 'block text-[12px] font-semibold text-[#C8D6EA] mb-1';
const chip = (on: boolean) => `h-10 px-3 rounded-md border text-[13px] font-semibold ${on ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#E3EAF6] hover:bg-[#182A43]'}`;

export function ProfileEditor({ athlete, onClose, onSaved }: { athlete: AthleteRow & { sex?: string | null }; onClose: () => void; onSaved: () => void }) {
  const t = typeOf(athlete.level);
  const [f, setF] = useState({
    first_name: athlete.first_name, last_name: athlete.last_name, sport: athlete.sport ?? '', position: athlete.position ?? '',
    school: athlete.school ?? '', date_of_birth: athlete.date_of_birth ?? '', sex: (athlete.sex ?? '') as '' | 'male' | 'female',
    guardian_name: athlete.guardian_name ?? '', guardian_contact: athlete.guardian_contact ?? '',
  });
  const [type, setType] = useState<AthleteType>(t.type ?? 'student');
  const [level, setLevel] = useState<AdultLevel | null>(t.level);
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!sb) return;
    void sb.from('athletes').select('sex').eq('id', athlete.id).maybeSingle().then(({ data }) => { if (data?.sex) setF((x) => ({ ...x, sex: data.sex })); });
    void sb.from('proven_athlete_body').select('height_in, body_weight_lb').eq('athlete_id', athlete.id).maybeSingle().then(({ data }) => {
      if (data?.height_in) setHeight(String(+data.height_in));
      if (data?.body_weight_lb) setWeight(String(+data.body_weight_lb));
    });
  }, [athlete.id]);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const age = ageOn(f.date_of_birth);
  const minor = age != null && age < 18;

  const save = async () => {
    if (!sb) return;
    if (!f.first_name.trim() || !f.last_name.trim()) { setErr('First and last name are needed.'); return; }
    const h = Number(height), w = Number(weight);
    if (height && !(h >= 36 && h <= 96)) { setErr('Height is in inches, for example 66.'); return; }
    setBusy(true); setErr(null);
    try {
      const t2 = (s: string) => s.trim() || null;
      const up = await sb.from('athletes').update({
        first_name: f.first_name.trim(), last_name: f.last_name.trim(), sport: t2(f.sport), position: type === 'student' ? t2(f.position) : null,
        school: type === 'student' ? t2(f.school) : null, date_of_birth: f.date_of_birth || null, sex: f.sex || null,
        guardian_name: minor ? t2(f.guardian_name) : null, guardian_contact: minor ? t2(f.guardian_contact) : null,
        level: levelText(type, type === 'adult' ? level : null),
      }).eq('id', athlete.id);
      if (up.error) throw up.error;
      if (height || weight) {
        const row: Record<string, unknown> = { athlete_id: athlete.id };
        if (height) row.height_in = h;
        if (w > 0) row.body_weight_lb = w;
        const b = await sb.from('proven_athlete_body').upsert(row, { onConflict: 'athlete_id' });
        if (b.error) throw new Error(`Saved the profile, but not height/weight: ${b.error.message}`);
      }
      onSaved();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-start justify-center overflow-y-auto p-3 pt-[5vh]" onClick={onClose}>
      <div role="dialog" aria-label="Edit profile" className="w-full max-w-[560px] rounded-lg border border-[#4A6687] bg-[#111D30] text-[#E3EAF6]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center h-12 px-4 border-b border-[#26354B]">
          <strong className="flex-1 text-[15px] text-white">Edit profile</strong>
          <button type="button" onClick={onClose} aria-label="Close" className="w-8 h-8 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43]"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 flex flex-col gap-3.5">
          <div className="grid grid-cols-2 gap-3">
            <label><span className={L}>First name</span><input className={IN} value={f.first_name} onChange={(e) => set({ first_name: e.target.value })} /></label>
            <label><span className={L}>Last name</span><input className={IN} value={f.last_name} onChange={(e) => set({ last_name: e.target.value })} /></label>
          </div>
          <div>
            <span className={L}>Athlete type</span>
            <div className="flex gap-1.5">
              <button type="button" className={chip(type === 'student')} onClick={() => setType('student')}>Student athlete</button>
              <button type="button" className={chip(type === 'adult')} onClick={() => setType('adult')}>Adult</button>
            </div>
          </div>
          {type === 'adult' && (
            <div>
              <span className={L}>Level</span>
              <div className="flex flex-wrap gap-1.5">
                {([1, 2, 3, 4, 5] as AdultLevel[]).map((n) => <button key={n} type="button" className={chip(level === n)} onClick={() => setLevel(n)}>{n} · {ADULT_LEVELS[n].name}</button>)}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label><span className={L}>{type === 'adult' ? 'Sport (optional)' : 'Sport'}</span><input className={IN} value={f.sport} onChange={(e) => set({ sport: e.target.value })} /></label>
            {type === 'student' && <label><span className={L}>Position / event</span><input className={IN} value={f.position} onChange={(e) => set({ position: e.target.value })} /></label>}
            <label><span className={L}>Birthday</span><input type="date" className={IN} value={f.date_of_birth} onChange={(e) => set({ date_of_birth: e.target.value })} /></label>
            <div><span className={L}>Sex</span><div className="flex gap-1.5">
              <button type="button" className={chip(f.sex === 'female')} onClick={() => set({ sex: 'female' })}>Female</button>
              <button type="button" className={chip(f.sex === 'male')} onClick={() => set({ sex: 'male' })}>Male</button>
            </div></div>
            <label><span className={L}>Height (inches)</span><input inputMode="decimal" className={IN} value={height} onChange={(e) => setHeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="66" /></label>
            <label><span className={L}>Weight (lb)</span><input inputMode="decimal" className={IN} value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.]/g, ''))} placeholder="150" /></label>
            {type === 'student' && <label className="col-span-2"><span className={L}>School / club</span><input className={IN} value={f.school} onChange={(e) => set({ school: e.target.value })} /></label>}
          </div>
          {minor && (
            <div className="grid grid-cols-2 gap-3">
              <label><span className={L}>Parent / guardian</span><input className={IN} value={f.guardian_name} onChange={(e) => set({ guardian_name: e.target.value })} /></label>
              <label><span className={L}>Parent phone / email</span><input className={IN} value={f.guardian_contact} onChange={(e) => set({ guardian_contact: e.target.value })} /></label>
            </div>
          )}
          {err && <div className="text-[13px] text-[#E3B85F]">{err}</div>}
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="h-11 px-4 rounded-md border border-[#26354B] text-[14px] font-semibold">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void save()} className="flex-1 h-11 rounded-md bg-[#FF842B] text-[#10131A] text-[14px] font-bold disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
