// Ask PROVEN Coach: the athlete's AI tutor. It knows their journey (assessments,
// limiters, pose numbers, program, workouts), searches Google when it helps, and
// changes how it teaches when they're confused.

import { useEffect, useRef, useState } from 'react';
import { sb } from '../proven/cloud';
import type { Me } from './api';
import { Btn, Card } from './ui';

interface Msg { role: 'user' | 'model'; content: string; mode?: string | null; sources?: { uri: string; title: string }[] | null }

const STYLES: { id: string; label: string }[] = [
  { id: 'simpler', label: "I don't get it" },
  { id: 'analogy', label: 'Give me an analogy' },
  { id: 'picture', label: 'Show me in slow motion' },
  { id: 'drill', label: 'How do I feel it?' },
  { id: 'deeper', label: 'Go deeper' },
  { id: 'quiz', label: 'Quiz me' },
];

const STARTERS = [
  'What is my biggest limiter and why?',
  'Why do I pop up out of my start?',
  'What does my ground contact time mean?',
  'How do I get faster in my 10-yard split?',
];

export function Ask({ me, athleteId, docked = false }: { me: Me; athleteId?: string | null; docked?: boolean }) {
  const aid = athleteId ?? me.athlete?.id ?? null;
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sb || !aid) return;
    void sb.from('proven_coach_messages').select('role, content, mode, sources').eq('athlete_id', aid).order('created_at', { ascending: false }).limit(30)
      .then(({ data }) => setMsgs(((data ?? []) as Msg[]).reverse()));
  }, [aid]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs.length, busy]);

  async function send(message: string, mode?: string) {
    if (!sb || busy || (!message.trim() && !mode)) return;
    setErr(null); setBusy(true);
    const shown = message.trim() || STYLES.find((s) => s.id === mode)?.label || '';
    setMsgs((m) => [...m, { role: 'user', content: shown, mode }]);
    setText('');
    try {
      const { data, error } = await sb.functions.invoke('proven-coach', { body: { message: message.trim(), mode, athleteId: aid } });
      if (error) {
        let msg = error.message;
        try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg; } catch { /* keep */ }
        throw new Error(msg);
      }
      setMsgs((m) => [...m, { role: 'model', content: data.reply, sources: data.sources }]);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!aid) return <Card className="text-sm text-zinc-400">Your account isn't linked to an athlete profile yet.</Card>;
  const lastIsModel = msgs.length > 0 && msgs[msgs.length - 1].role === 'model';

  return (
    <div className="flex flex-col gap-3 pb-24">
      {!msgs.length && (
        <Card className="bg-gradient-to-br from-proven/15 to-transparent">
          <div className="text-sm font-semibold">Ask PROVEN Coach</div>
          <div className="text-xs text-zinc-400 mt-1">Ask anything about your speed, your numbers or your training. It knows your assessments, your videos and your program, and it can search the web.</div>
          <div className="mt-3 flex flex-col gap-1.5">
            {STARTERS.map((s) => (
              <button key={s} type="button" onClick={() => void send(s)} className="text-left text-sm px-3 py-2 rounded-lg border border-[#1C2A42] text-zinc-200 active:bg-[#111E33]">{s}</button>
            ))}
          </div>
        </Card>
      )}

      {msgs.map((m, i) => (
        <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${m.role === 'user' ? 'bg-proven text-white rounded-br-md' : 'bg-[#111E33] border border-[#1C2A42] text-zinc-100 rounded-bl-md'}`}>
            <Rich text={m.content} />
            {m.sources && m.sources.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {m.sources.map((s, k) => (
                  <a key={k} href={s.uri} target="_blank" rel="noreferrer" className="text-[10px] px-2 py-0.5 rounded-full bg-black/40 text-[#FF9A4A] truncate max-w-[180px]">{s.title || 'source'}</a>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
      {busy && <div className="text-xs text-[#FF9A4A] animate-pulse">PROVEN Coach is thinking…</div>}
      {err && <div className="text-xs text-orange-400">{err}</div>}

      {lastIsModel && !busy && (
        <div className="flex gap-1.5 overflow-x-auto -mx-1 px-1 pb-1">
          {STYLES.map((s) => (
            <button key={s.id} type="button" onClick={() => void send('', s.id)}
              className="shrink-0 h-8 px-3 rounded-full text-xs border border-[#2A3A56] text-zinc-300 active:bg-[#111E33]">{s.label}</button>
          ))}
        </div>
      )}
      <div ref={end} />

      <div className={docked ? 'sticky bottom-16 md:bottom-0 z-10 bg-black/90 backdrop-blur border-t border-[#1C2A42] -mx-1' : 'fixed bottom-16 inset-x-0 z-10 bg-black/90 backdrop-blur border-t border-[#1C2A42] pb-[env(safe-area-inset-bottom)]'}>
        <div className={`${docked ? '' : 'max-w-xl mx-auto '}flex gap-2 p-2`}>
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void send(text)}
            placeholder="Ask PROVEN Coach…" className="flex-1 h-11 rounded-full bg-[#111E33] border border-[#1C2A42] px-4 text-sm" />
          <Btn onClick={() => void send(text)} disabled={busy || !text.trim()} className="rounded-full">Ask</Btn>
        </div>
      </div>
      <div className="text-[10px] text-zinc-600 text-center">PROVEN Coach can make mistakes. Your coach decides your training. Hurt? Stop and tell your coach and a parent.</div>
    </div>
  );
}

/** **bold** and bullet lines, nothing else (no HTML from the model). */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i) => {
        const bullet = /^\s*[-*•]\s+/.test(line);
        const body = line.replace(/^\s*[-*•]\s+/, '');
        const parts = body.split(/(\*\*[^*]+\*\*)/g).map((p, k) => (p.startsWith('**') && p.endsWith('**') ? <strong key={k}>{p.slice(2, -2)}</strong> : <span key={k}>{p}</span>));
        return <div key={i} className={bullet ? 'pl-3 relative before:content-["•"] before:absolute before:left-0' : ''}>{parts}{!body && ' '}</div>;
      })}
    </>
  );
}
