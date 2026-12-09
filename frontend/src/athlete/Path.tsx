// Path to growth: Assessment → limiters → development (drills, workouts, videos) → reassessment.

import { useEffect, useState } from 'react';
import { BATTERY } from '../proven/battery';
import { FAULTS } from '../proven/faults';
import { TestMapView } from '../proven/testMaps';
import { listVideos, loadGrowth, usePrescribed } from './api';
import type { Growth, Me, Video } from './api';
import { betterOf } from './metrics';
import { BLUE, CYAN, Card, Label, ORANGE, fmtDate, plural } from './ui';
import { GuideCards } from './Cards';
import { DrillLink } from './DrillCard';

const KEY_METRICS: Record<string, { key: string; label: string; unit: string; digits: number }[]> = {
  start10: [{ key: 'gate_total', label: '40 yd', unit: 's', digits: 2 }, { key: 'gate_split0_10', label: '10 yd', unit: 's', digits: 2 }],
  fly20: [{ key: 'gate_total', label: '30 m fly', unit: 's', digits: 2 }],
  cmj: [{ key: 'heightCm', label: 'Vertical', unit: 'cm', digits: 1 }],
  drop12: [{ key: 'rsi', label: 'Drop RSI', unit: '', digits: 2 }],
  hops: [{ key: 'bestRsi', label: 'Hop RSI', unit: '', digits: 2 }],
  broad: [{ key: 'distanceM', label: 'Broad', unit: 'm', digits: 2 }],
  agility5105: [{ key: 'totalS', label: '5-10-5', unit: 's', digits: 2 }],
};

const nice = (m: string) => m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export function Path({ me }: { me: Me }) {
  const athleteId = me.athlete?.id;
  const [g, setG] = useState<Growth | null>(null);
  const [videos, setVideos] = useState<Video[]>([]);
  const prescribed = usePrescribed(athleteId);
  useEffect(() => {
    if (!athleteId) return;
    void loadGrowth(athleteId).then(setG);
    void listVideos(me, 'mine').then(setVideos).catch(() => {});
  }, [athleteId, me]);

  if (!athleteId) return <Card className="text-sm text-zinc-400">Your account isn't linked to an athlete profile yet. Ask your coach to link you.</Card>;
  if (!g) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;

  const A = g.assessments;
  const first = A[0], last = A[A.length - 1];
  const weak = g.muscles.filter((m) => m.state === 'weak');
  const strong = g.muscles.filter((m) => m.state === 'active' || m.state === 'progressive');
  const since = (d: string | undefined) => (x: { completed_at?: string; created_at?: string; recorded_on?: string | null }) =>
    !d || (x.completed_at ?? x.recorded_on ?? x.created_at ?? '') >= d;
  const devWorkouts = g.workouts.filter(since(last?.date)).length;
  const devVideos = videos.filter((v) => v.self_recorded).filter(since(last?.date)).length;

  return (
    <div className="flex flex-col gap-3">
      {/* Headline progress */}
      <Card className="bg-gradient-to-br from-proven/15 to-transparent">
        <Label>My path</Label>
        {!A.length && <div className="text-sm text-zinc-300 mt-1">Your first PROVEN assessment sets your starting line. Ask your coach to book it.</div>}
        {A.length > 0 && (
          <div className="mt-1 text-sm text-zinc-200">
            {A.length === 1 ? `Assessed ${fmtDate(first.date)}. Next: develop your limiters, then reassess.` : `${A.length} assessments since ${fmtDate(first.date)}.`}
          </div>
        )}
        {A.length > 1 && <Changes a={first} b={last} title="Since my first assessment" />}
      </Card>

      {/* Body: limiters and strengths */}
      {(weak.length > 0 || strong.length > 0) && (
        <Card className="flex flex-col gap-2">
          <Label>My body</Label>
          {weak.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[11px] text-orange-400 w-full">Limiters (build these)</span>
              {weak.map((m) => <span key={m.muscle} className="text-xs px-2 py-1 rounded-full border border-orange-500/50 text-orange-300">{nice(m.muscle)}</span>)}
            </div>
          )}
          {strong.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <span className="text-[11px] text-[#FF9A4A] w-full">Strengths</span>
              {strong.map((m) => <span key={m.muscle} className="text-xs px-2 py-1 rounded-full border border-proven/50 text-sky-200">{nice(m.muscle)}</span>)}
            </div>
          )}
        </Card>
      )}

      <TestMaps tested={A.length ? Object.keys(A[A.length - 1].values) : []} latest={A.length ? A[A.length - 1] : null} />
      <GuideCards athleteId={athleteId} />

      {/* Timeline */}
      <div className="relative pl-6">
        <div className="absolute left-2 top-2 bottom-2 w-px bg-gradient-to-b from-proven via-cyan-400/60 to-zinc-800" />
        {A.map((a, i) => (
          <div key={a.id} className="relative mb-3">
            <Dot color={BLUE} />
            <Card>
              <div className="flex items-baseline gap-2">
                <div className="text-sm font-semibold">{i === 0 ? 'Assessment' : 'Reassessment'}</div>
                <div className="text-[11px] text-[#8A9AB5]">{fmtDate(a.date)}</div>
              </div>
              <Results a={a} />
              {a.faults.length > 0 && (
                <div className="mt-2 flex flex-col gap-1">
                  <span className="text-[11px] text-orange-400">Limiters found</span>
                  {a.faults.map((f) => <div key={f} className="text-xs text-zinc-300">• {FAULTS[f]?.name ?? nice(f)}</div>)}
                </div>
              )}
              {i > 0 && <Changes a={A[i - 1]} b={a} title="Since last time" />}
            </Card>
            {i < A.length - 1 && (
              <div className="relative mt-3">
                <Dot color={CYAN} />
                <Card className="text-xs text-zinc-400">
                  Development block · {plural(g.workouts.filter((w) => w.completed_at >= a.date && w.completed_at < A[i + 1].date).length, 'workout')} logged
                </Card>
              </div>
            )}
          </div>
        ))}

        {/* Now */}
        <div className="relative mb-3">
          <Dot color={CYAN} pulse />
          <Card className="border-cyan-500/40">
            <div className="text-sm font-semibold">Now: development</div>
            <div className="text-[11px] text-[#8A9AB5]">{plural(devWorkouts, 'workout')} · {plural(devVideos, 'video')} since {last ? 'your last assessment' : 'you started'}</div>
            {prescribed.length > 0 && (
              <div className="mt-2 flex flex-col gap-1">
                <span className="text-[11px] text-zinc-400">My drills</span>
                {prescribed.slice(0, 8).map((d) => {
                  const n = videos.filter((v) => v.drill === d.key).length;
                  return (
                    <div key={d.key} className="flex items-center gap-2 text-xs">
                      <DrillLink name={d.name} className="flex-1 text-zinc-200" />
                      {d.fault && <span className="text-[10px] text-orange-300/80 truncate max-w-[40%]">{d.fault}</span>}
                      <span className={`tabular-nums ${n ? 'text-[#FF9A4A]' : 'text-zinc-600'}`}>{n} 🎥</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
        <div className="relative">
          <Dot color="#3f3f46" />
          <Card className="text-xs text-[#8A9AB5]">Next: reassessment — your coach retests the battery and the path updates.</Card>
        </div>
      </div>
    </div>
  );
}

function Dot({ color, pulse }: { color: string; pulse?: boolean }) {
  return <span className={`absolute -left-[22px] top-3 w-3 h-3 rounded-full ${pulse ? 'animate-pulse' : ''}`} style={{ background: color, boxShadow: `0 0 10px ${color}` }} />;
}

function Results({ a }: { a: Growth['assessments'][number] }) {
  const items = BATTERY.flatMap((t) => (KEY_METRICS[t.id] ?? []).map((m) => ({ ...m, v: a.values[t.id]?.[m.key] }))).filter((x) => typeof x.v === 'number');
  if (!items.length) return null;
  return (
    <div className="mt-2 grid grid-cols-3 gap-1.5">
      {items.map((x) => (
        <div key={x.label} className="rounded-md bg-[#111E33] px-2 py-1.5">
          <div className="text-[10px] text-[#8A9AB5]">{x.label}</div>
          <div className="text-sm font-semibold tabular-nums">{(x.v as number).toFixed(x.digits)}<span className="text-[10px] text-[#8A9AB5] ml-0.5">{x.unit}</span></div>
        </div>
      ))}
    </div>
  );
}

function Changes({ a, b, title }: { a: Growth['assessments'][number]; b: Growth['assessments'][number]; title: string }) {
  const rows = BATTERY.flatMap((t) => (KEY_METRICS[t.id] ?? []).flatMap((m) => {
    const x = a.values[t.id]?.[m.key], y = b.values[t.id]?.[m.key];
    const dir = betterOf(m.key);
    if (typeof x !== 'number' || typeof y !== 'number' || !dir || x === y) return [];
    const better = dir === 'lower' ? y < x : y > x;
    return [{ ...m, d: y - x, better }];
  }));
  if (!rows.length) return null;
  return (
    <div className="mt-2 flex flex-col gap-0.5">
      <span className="text-[11px] text-zinc-400">{title}</span>
      {rows.map((r) => (
        <div key={r.label} className="flex text-xs">
          <span className="flex-1 text-zinc-300">{r.label}</span>
          <span className="tabular-nums" style={{ color: r.better ? BLUE : ORANGE }}>
            {r.d > 0 ? '+' : ''}{r.d.toFixed(r.digits)} {r.unit} {r.better ? '▲' : '▼'}
          </span>
        </div>
      ))}
    </div>
  );
}

/** The PROVEN tests with Coach Jafar's muscle maps: what each test measures and the muscles it works. */
function TestMaps({ tested, latest }: { tested: string[]; latest: Growth['assessments'][number] | null }) {
  const ids = BATTERY.map((t) => t.id);
  const order = [...ids.filter((id) => tested.includes(id)), ...ids.filter((id) => !tested.includes(id))];
  const [sel, setSel] = useState(order[0]);
  return (
    <Card className="flex flex-col gap-2">
      <Label>Your tests · muscle maps</Label>
      <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
        {order.map((id) => (
          <button key={id} type="button" onClick={() => setSel(id)}
            className={`shrink-0 h-8 px-3 rounded-full text-xs border ${sel === id ? 'border-proven bg-proven/20 text-white' : 'border-[#1C2A42] text-zinc-400'}`}>
            {BATTERY.find((t) => t.id === id)?.name.split(' · ')[0]}{tested.includes(id) ? ' ✓' : ''}
          </button>
        ))}
      </div>
      <TestMapView testId={sel} data={latest?.values[sel] ?? null} faults={latest?.faults ?? []} />
    </Card>
  );
}
