// PROVEN Assessment Flow panel — lives in the Telemetry sidebar (first tab).
import { Upload, Play, Download, Repeat, Bot, Check, AlertTriangle, CheckCircle2, Crosshair, RotateCcw } from 'lucide-react';
import { BATTERY, CAMERAS } from './battery';
import type { ProvenFlow } from './useProvenFlow';

const STEPS = ['Setup', 'Clip', 'Analyze', 'Report'] as const;

function stepIndex(f: ProvenFlow): number {
  if (f.phase === 'report') return 3;
  if (f.phase === 'analyzing') return 2;
  if (f.athlete.trim() && (f.heightM || f.usePoles)) return 1;
  return 0;
}

const label = 'text-[10px] uppercase tracking-widest text-zinc-500';
const input =
  'h-8 px-2 rounded-sm bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 focus:border-sky-500 outline-none text-sm';

export function ProvenFlowPanel({ flow }: { flow: ProvenFlow | null }) {
  if (!flow) {
    return <div className="p-4 text-xs text-zinc-500 font-mono uppercase tracking-widest">Loading…</div>;
  }
  const f = flow;
  const active = stepIndex(f);
  const cam = CAMERAS[f.test.camera];

  return (
    <div className="flex flex-col text-xs text-zinc-700 dark:text-zinc-300 font-sans">
      {/* Stepper */}
      <div className="flex px-3 pt-3 pb-2 gap-1 border-b border-zinc-200 dark:border-zinc-800">
        {STEPS.map((s, i) => (
          <div key={s} className="flex-1 flex flex-col items-center gap-1">
            <div className={`h-1 w-full rounded-full ${i < active ? 'bg-sky-500' : i === active ? 'bg-sky-300' : 'bg-zinc-300 dark:bg-zinc-700'}`} />
            <span className={`text-[9px] uppercase tracking-wider ${i === active ? 'text-sky-500' : 'text-zinc-500'}`}>
              {i + 1}. {s}
            </span>
          </div>
        ))}
      </div>


      {/* What the AI did */}
      {f.phase !== 'setup' && f.actions.length > 0 && (
        <div className="mx-3 mt-3 rounded-sm border border-sky-500/40 bg-sky-500/5 px-2 py-1.5 flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[10px] uppercase tracking-widest text-sky-500">
            <Bot className="w-3 h-3" /> AI actions
          </span>
          {f.actions.map((x, i) => (
            <span key={i} className="flex gap-1.5">
              <Check className="w-3 h-3 shrink-0 mt-0.5 text-sky-500" />
              <span>
                {x.label}
                {x.detail && <span className="text-zinc-500"> · {x.detail}</span>}
              </span>
            </span>
          ))}
          {f.phase === 'analyzing' && <span className="text-zinc-500 pl-4">Working…</span>}
        </div>
      )}

      {/* ── Setup ────────────────────────────────────────────── */}
      {f.phase === 'setup' && (
        <div className="px-3 py-3 flex flex-col gap-3">
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <label className="flex flex-col gap-1">
              <span className={label}>Athlete</span>
              <input value={f.athlete} onChange={(e) => f.setAthlete(e.target.value)} placeholder="Name" className={input} />
            </label>
            <label className="flex flex-col gap-1">
              <span className={label}>Height</span>
              <input
                value={f.heightText}
                onChange={(e) => f.setHeightText(e.target.value)}
                placeholder="ft'in"
                className={`${input} placeholder:text-zinc-400/60 dark:placeholder:text-zinc-600 ${
                  f.heightText && !f.heightM ? 'border-red-500' : !f.heightText && f.athlete.trim() ? 'border-amber-500' : ''
                }`}
              />
            </label>
          </div>

          {!f.usePoles && (!f.heightText || !f.heightM) && (
            <span className={`text-[11px] -mt-1 ${f.heightText ? 'text-red-500' : 'text-amber-500'}`}>
              {f.heightText
                ? "Height not recognized. Type it like 5'10, 70 (inches) or 178cm."
                : "Type the athlete's height, like 5'10. The AI uses it to measure distances."}
            </span>
          )}

          <div className="flex flex-col gap-1">
            <span className={label}>Test</span>
            {BATTERY.map((t) => (
              <button
                key={t.id}
                disabled={!t.available}
                onClick={() => f.setTestId(t.id)}
                className={`text-left px-2 py-1.5 rounded-sm border transition-colors ${
                  f.testId === t.id
                    ? 'border-sky-500 bg-sky-500/10 text-sky-600 dark:text-sky-200'
                    : t.available
                      ? 'border-zinc-300 dark:border-zinc-700 hover:border-zinc-500 cursor-pointer'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-400 dark:text-zinc-600 cursor-not-allowed'
                }`}
              >
                {t.name}
                {!t.available && <span className="block text-[10px]">Module in progress</span>}
              </button>
            ))}
            <span className="text-[11px] text-zinc-500 mt-0.5">
              {cam.label}: {cam.where}
            </span>
          </div>

          <button
            onClick={f.loadClip}
            className="flex items-center justify-center gap-1.5 h-8 rounded-sm border border-zinc-400 dark:border-zinc-600 hover:border-sky-500 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> {f.hasVideo ? 'Replace clip' : 'Load clip'}
          </button>
          {f.videoTitle && <span className="text-zinc-500 truncate -mt-2">{f.videoTitle}</span>}

          <button
            onClick={f.kickOff}
            disabled={!f.canStart}
            className={`flex items-center justify-center gap-2 h-10 rounded-sm text-sm uppercase tracking-widest ${
              f.canStart ? 'bg-sky-500 text-zinc-950 hover:bg-sky-400 cursor-pointer' : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
            }`}
          >
            <Play className="w-4 h-4" /> Start analysis
          </button>
          {!f.canStart && f.missing.length > 0 && (
            <span className="text-[11px] text-zinc-500 -mt-2">Needs {f.missing.join(', ')}.</span>
          )}

          {/* Optional precision upgrade (sprint tests only: jumps are timed, not measured off lines) */}
          {!f.isJump && (<>
          <details className="rounded-sm border border-zinc-200 dark:border-zinc-800 px-2 py-1.5">
            <summary className="cursor-pointer text-zinc-500">
              Exact distances (optional){f.usePoles ? ': poles marked' : ''}
            </summary>
            <div className="flex flex-col gap-1.5 pt-2">
              <span className="text-zinc-500">
                Without poles, the AI sizes distances from the athlete's height. For exact distances, mark this
                camera's poles once per session (the {f.test.lines[0]} and {f.test.lines[1]} yd lines,{' '}
                {f.zoneMeters.toFixed(2)} m apart).
              </span>
              {f.station && f.stationMatchesVideo ? (
                <span className="flex items-center gap-1 text-emerald-500">
                  <CheckCircle2 className="w-3 h-3" /> Poles marked; used for every clip.
                  <button onClick={f.resetStation} className="ml-auto text-zinc-500 hover:text-zinc-300 cursor-pointer" title="Clear and re-mark">
                    <RotateCcw className="w-3 h-3" />
                  </button>
                </span>
              ) : f.markingStation ? (
                <span className="text-sky-500">
                  On the video: click the <b>{f.test.lines[0]}-yd</b> pole at hip height, then the <b>{f.test.lines[1]}-yd</b> pole.
                  Enter <b>{f.zoneMeters.toFixed(2)}</b> m.
                </span>
              ) : (
                <button
                  onClick={f.markStation}
                  disabled={!f.hasVideo}
                  className="flex items-center justify-center gap-1.5 h-7 rounded-sm border border-sky-600 text-sky-500 hover:bg-sky-500/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Crosshair className="w-3.5 h-3.5" /> Mark the poles
                </button>
              )}
            </div>
          </details>
          </>)}
        </div>
      )}

      {/* ── Analyzing ────────────────────────────────────────── */}
      {f.phase === 'analyzing' && (
        <div className="px-3 py-4 flex flex-col gap-2">
          <span className="text-sky-500">
            {f.athlete || 'Athlete'} · {f.test.short}
          </span>
          {f.poseError ? (
            <span className="text-red-500">Pose server not reachable. Check that PROVEN Lab is running.</span>
          ) : (
            <>
              <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                <div className="h-full bg-sky-500 transition-all" style={{ width: `${f.posePct ?? 2}%` }} />
              </div>
              <span className="text-zinc-500">
                {f.posePct === null ? 'Uploading clip…' : `Tracking pose ${f.posePct.toFixed(0)}%`}
              </span>
              <span className="text-zinc-500">
                When tracking finishes, the AI sets the scale, places the start and finish lines, finds the direction and
                first movement, and measures every step.
              </span>
            </>
          )}
        </div>
      )}

      {/* ── Report ───────────────────────────────────────────── */}
      {f.phase === 'report' && f.failure && (
        <div className="px-3 py-3 flex flex-col gap-2">
          <span className="flex gap-1.5 text-red-500">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {f.failure}
          </span>
          <button onClick={f.nextClip} className="h-8 rounded-sm border border-zinc-400 dark:border-zinc-600 cursor-pointer">
            Load another clip
          </button>
        </div>
      )}

      {f.phase === 'report' && !f.report && !f.failure && (
        <div className="px-3 py-4 text-zinc-500">Measuring…</div>
      )}

      {f.phase === 'report' && f.report && (
        <div className="px-3 py-3 flex flex-col gap-2">
          <div className="flex flex-col">
            <span className="text-sm text-zinc-900 dark:text-zinc-100">{f.report.athlete}</span>
            <span className="text-zinc-500">{f.report.testName}</span>
          </div>

          <table className="w-full">
            <tbody>
              {f.report.metrics.map((m) => (
                <tr key={m.label} className="border-b border-zinc-200 dark:border-zinc-800 align-top">
                  <td className="py-1 pr-2 text-zinc-500">
                    {m.label}
                    {m.note && <span className="block text-[10px] text-zinc-400 dark:text-zinc-600">{m.note}</span>}
                  </td>
                  <td className="py-1 text-right font-mono tabular-nums text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{m.value}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {f.report.steps.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                Steps ({f.report.steps.length}) · {f.report.stepSource}
              </span>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-zinc-500 text-left">
                    <th className="font-normal">#</th><th className="font-normal">Foot</th>
                    <th className="font-normal text-right">Contact</th><th className="font-normal text-right">Flight</th>
                    <th className="font-normal text-right">Length</th><th />
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {f.report.steps.map((st) => (
                    <tr key={st.n} className="border-t border-zinc-200 dark:border-zinc-800">
                      <td>{st.n}</td>
                      <td className={st.foot === 'left' ? 'text-green-500' : 'text-orange-400'}>{st.foot === 'left' ? 'L' : 'R'}</td>
                      <td className="text-right">{st.contactMs} ms</td>
                      <td className="text-right">{st.flightMs != null ? `${st.flightMs} ms` : '—'}</td>
                      <td className="text-right">{st.lengthM != null ? `${st.lengthM.toFixed(2)} m` : '—'}</td>
                      <td className="text-right"><button onClick={() => f.seek(st.frame)} className="text-sky-500 cursor-pointer">Go</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {f.report.reps && f.report.reps.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                {f.report.reps.length > 1 ? `Reps (${f.report.reps.length})` : 'Jump'} · {f.report.stepSource}
              </span>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="text-zinc-500 text-left">
                    <th className="font-normal">#</th>
                    <th className="font-normal text-right">Contact</th><th className="font-normal text-right">Flight</th>
                    <th className="font-normal text-right">Height</th><th className="font-normal text-right">RSI</th><th />
                  </tr>
                </thead>
                <tbody className="font-mono tabular-nums">
                  {f.report.reps.map((r) => (
                    <tr key={r.n} className="border-t border-zinc-200 dark:border-zinc-800">
                      <td>{r.n}</td>
                      <td className="text-right">{r.contactMs != null ? `${r.contactMs.toFixed(0)} ms` : '—'}</td>
                      <td className="text-right">{r.flightMs.toFixed(0)} ms</td>
                      <td className="text-right">{r.heightCm.toFixed(1)} cm</td>
                      <td className="text-right">{r.rsi != null ? r.rsi.toFixed(2) : '—'}</td>
                      <td className="text-right"><button onClick={() => f.seek(r.frame)} className="text-sky-500 cursor-pointer">Go</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {f.report.limiters.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-widest text-zinc-500">
                Limiters ({f.report.limiters.filter((l) => l.hit).length} of {f.report.limiters.length})
              </span>
              {f.report.limiters.map((l) => (
                <div
                  key={l.ruleId}
                  className={`p-1.5 rounded-sm border ${l.hit ? 'border-red-400 dark:border-red-800' : 'border-emerald-300 dark:border-emerald-900'}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[9px] px-1 rounded-sm uppercase tracking-wider ${l.hit ? 'bg-red-500/15 text-red-500' : 'bg-emerald-500/15 text-emerald-500'}`}>
                      {l.hit ? 'Limiter' : 'Pass'}
                    </span>
                    <span className="flex-1">{l.label} <span className="text-zinc-500">({l.measuredAt})</span></span>
                    <span className="font-mono tabular-nums">{l.value}</span>
                  </div>
                  <span className="block text-[10px] text-zinc-500 mt-0.5">
                    Rule {l.rule}{l.hit ? ` · ${l.description}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {f.report.flags.length === 0 ? (
            <span className="flex items-center gap-1 text-emerald-500">
              <CheckCircle2 className="w-3 h-3" /> No flags. Review and save.
            </span>
          ) : (
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-widest text-amber-500">For coach review ({f.report.flags.length})</span>
              {f.report.flags.map((fl, i) => (
                <div
                  key={i}
                  className={`flex gap-1.5 p-1.5 rounded-sm border ${fl.level === 'error' ? 'border-red-400 dark:border-red-800 text-red-600 dark:text-red-300' : 'border-amber-300 dark:border-amber-900/70 text-amber-700 dark:text-amber-200'}`}
                >
                  <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                  <span className="flex-1">{fl.message}</span>
                  {fl.frame !== undefined && (
                    <button onClick={() => f.seek(fl.frame!)} className="shrink-0 text-sky-500 hover:text-sky-400 cursor-pointer">
                      Go
                    </button>
                  )}
                </div>
              ))}
              <span className="text-[10px] text-zinc-500">Fix contacts with Annotate; the report updates.</span>
            </div>
          )}

          <button onClick={f.replay} className="flex items-center justify-center gap-1.5 h-8 rounded-sm border border-zinc-400 dark:border-zinc-600 hover:border-sky-500 cursor-pointer">
            <Repeat className="w-3.5 h-3.5" /> Replay at ¼ speed
          </button>

          <div className="flex gap-2 pt-1">
            <button onClick={f.downloadReport} className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-sm border border-zinc-400 dark:border-zinc-600 hover:border-sky-500 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Save report
            </button>
            <button onClick={f.nextClip} className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-sm bg-sky-500 text-zinc-950 hover:bg-sky-400 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Next clip
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
