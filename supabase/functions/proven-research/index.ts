// PROVEN Research — keeps the AI current on sprint & speed coaching.
//   scan:     for each topic, pulls top recent research (OpenAlex), top recent YouTube coaching
//             videos (YouTube Data API, if YOUTUBE_API_KEY is set) and what's trending on the web
//             (Gemini + Google Search). Gemini turns each item into a plain-words summary, a coaching
//             takeaway, method tags, the PROVEN faults it relates to, evidence level and youth safety.
//             Everything lands as PENDING for Coach Jafar to approve.
//   add_link: the coach pastes any link (Instagram, YouTube, article) + a note → saved as approved
//             knowledge (Instagram has no public search API, so coaches bring those in).
// Only coaches/admins can run it. Secrets: GEMINI_API_KEY; optional YOUTUBE_API_KEY, OPENALEX_API_KEY.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Row = Record<string, unknown>;

const FAULT_KEYS = ['popping_up', 'long_contact', 'overstride', 'trunk_control', 'low_knee_drive', 'left_right', 'backside_recovery', 'arm_swing', 'rhythm_break'];
const TOPICS = [
  'sprint acceleration training',
  'maximum velocity sprint training',
  'resisted sled sprint training',
  'plyometric training sprint speed reactive strength',
  'hamstring injury prevention sprinting Nordic',
  'youth athlete speed development',
  'change of direction deceleration training',
  'isometric training sprint performance',
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const gkey = Deno.env.get('GEMINI_API_KEY');
    if (!gkey) return json({ error: 'GEMINI_API_KEY secret missing.' }, 503);
    const auth = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u?.user) return json({ error: 'Sign in first.' }, 401);
    const { data: me } = await db.from('profiles').select('id, role').eq('user_id', u.user.id).maybeSingle();
    if (!me || !['coach', 'admin'].includes(me.role as string)) return json({ error: 'Coaches only.' }, 403);

    const body = await req.json() as { action: 'scan' | 'add_link'; topics?: string[]; url?: string; note?: string };

    if (body.action === 'add_link') {
      const url = String(body.url ?? '').trim();
      if (!/^https?:\/\//.test(url)) return json({ error: 'Paste a full link (https://…).' }, 400);
      const kind = /instagram\.com/.test(url) ? 'instagram' : /youtu\.?be/.test(url) ? 'youtube' : 'web';
      let raw: Row = { url, note: body.note ?? '' };
      if (kind === 'youtube') raw = { ...raw, ...(await youtubeMeta(url)) };
      const [s] = await summarize(gkey, [{ kind, ...raw }], true);
      const row = { kind, url, title: (s?.title as string) || (raw.title as string) || url, source: (raw.channel as string) ?? null, summary: s?.summary ?? body.note ?? null,
        takeaway: s?.takeaway ?? null, method_tags: s?.method_tags ?? [], fault_keys: s?.fault_keys ?? [], evidence_level: s?.evidence_level ?? (kind === 'instagram' ? 'social' : 'practice'),
        youth_safe: s?.youth_safe ?? null, coach_note: body.note ?? null, status: 'approved', reviewed_by: me.id, reviewed_at: new Date().toISOString(), metrics: raw.metrics ?? null };
      const { error } = await db.from('proven_knowledge').upsert(row, { onConflict: 'url' });
      if (error) return json({ error: error.message }, 400);
      return json({ added: 1, item: row });
    }

    // scan
    const topics = (body.topics?.length ? body.topics : TOPICS).slice(0, 10);
    const yt = Deno.env.get('YOUTUBE_API_KEY');
    const found: Row[] = [];
    const notes: string[] = [];
    // All topics at once (keeps the scan well inside the function time limit).
    const per = await Promise.all(topics.map((t) => Promise.all([openalex(t), yt ? youtube(yt, t) : Promise.resolve([] as Row[]), trends(gkey, t)])));
    for (const [papers, vids, web] of per) found.push(...papers, ...vids, ...web);
    if (!yt) notes.push('YouTube is off: add a YOUTUBE_API_KEY secret to include top coaching videos.');
    // Skip what we already have.
    const urls = found.map((f) => f.url as string).filter(Boolean);
    const { data: have } = await db.from('proven_knowledge').select('url').in('url', urls.length ? urls : ['-']);
    const known = new Set((have ?? []).map((h: Row) => h.url));
    const fresh = found.filter((f) => f.url && !known.has(f.url)).slice(0, 40);
    const rows: Row[] = [];
    const batches: Row[][] = [];
    for (let i = 0; i < fresh.length; i += 8) batches.push(fresh.slice(i, i + 8));
    const summed = await Promise.all(batches.map((b) => summarize(gkey, b, false)));
    batches.forEach((batch, bi) => {
      const sums = summed[bi];
      batch.forEach((f, k) => {
        const s = sums[k] ?? {};
        rows.push({ kind: f.kind, url: f.url, title: String(f.title ?? s.title ?? f.url).slice(0, 400), source: f.source ?? null, published_at: f.published_at ?? null,
          summary: s.summary ?? null, takeaway: s.takeaway ?? null, method_tags: s.method_tags ?? [], fault_keys: s.fault_keys ?? [],
          evidence_level: s.evidence_level ?? (f.kind === 'research' ? 'study' : f.kind === 'youtube' ? 'expert' : 'practice'),
          youth_safe: s.youth_safe ?? null, metrics: f.metrics ?? null, status: 'pending' });
      });
    });
    if (rows.length) {
      const { error } = await db.from('proven_knowledge').upsert(rows, { onConflict: 'url', ignoreDuplicates: true });
      if (error) return json({ error: error.message }, 400);
    }
    return json({ scanned: topics.length, found: found.length, added: rows.length, notes });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

// ── sources ────────────────────────────────────────────────────────────────
async function openalex(topic: string): Promise<Row[]> {
  const key = Deno.env.get('OPENALEX_API_KEY');
  const p = new URLSearchParams({ search: topic, filter: 'from_publication_date:2022-01-01,type:article', sort: 'cited_by_count:desc', per_page: '4' });
  if (key) p.set('api_key', key);
  try {
    const r = await fetch(`https://api.openalex.org/works?${p}`);
    if (!r.ok) return [];
    const j = await r.json();
    return (j.results ?? []).map((w: Row) => ({
      kind: 'research', title: w.display_name, url: (w.doi as string) || (w.id as string), source: (w.primary_location as Row)?.source ? ((w.primary_location as Row).source as Row)?.display_name : null,
      published_at: w.publication_date, abstract: abstractOf(w.abstract_inverted_index as Record<string, number[]> | null)?.slice(0, 1500),
      metrics: { citations: w.cited_by_count }, topic,
    }));
  } catch { return []; }
}
function abstractOf(inv: Record<string, number[]> | null) {
  if (!inv) return null;
  const words: string[] = [];
  for (const [w, pos] of Object.entries(inv)) for (const i of pos) words[i] = w;
  return words.join(' ');
}

async function youtube(key: string, topic: string): Promise<Row[]> {
  const after = new Date(Date.now() - 365 * 864e5).toISOString();
  const p = new URLSearchParams({ part: 'snippet', q: `${topic} coach drills`, type: 'video', order: 'viewCount', publishedAfter: after, maxResults: '4', relevanceLanguage: 'en', safeSearch: 'strict', key });
  try {
    const r = await fetch(`https://www.googleapis.com/youtube/v3/search?${p}`);
    if (!r.ok) return [];
    const items = (await r.json()).items ?? [];
    const ids = items.map((i: Row) => (i.id as Row).videoId).join(',');
    const stats = ids ? await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids}&key=${key}`)).json() : { items: [] };
    return items.map((i: Row) => {
      const id = (i.id as Row).videoId as string, s = i.snippet as Row;
      const st = (stats.items ?? []).find((x: Row) => x.id === id)?.statistics ?? {};
      return { kind: 'youtube', title: s.title, url: `https://www.youtube.com/watch?v=${id}`, source: s.channelTitle, published_at: String(s.publishedAt ?? '').slice(0, 10),
        abstract: String(s.description ?? '').slice(0, 800), metrics: { views: +st.viewCount || 0, likes: +st.likeCount || 0 }, topic };
    });
  } catch { return []; }
}

async function youtubeMeta(url: string): Promise<Row> {
  const key = Deno.env.get('YOUTUBE_API_KEY');
  const id = /(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/.exec(url)?.[1];
  if (!key || !id) return {};
  try {
    const j = await (await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${id}&key=${key}`)).json();
    const v = j.items?.[0];
    return v ? { title: v.snippet.title, channel: v.snippet.channelTitle, abstract: String(v.snippet.description).slice(0, 800), metrics: { views: +v.statistics.viewCount || 0 } } : {};
  } catch { return {}; }
}

/** What coaches and researchers are talking about right now (Gemini + Google Search). */
async function trends(key: string, topic: string): Promise<Row[]> {
  const out = await gemini(key, {
    contents: [{ role: 'user', parts: [{ text: `What are the most current, credible sprint/speed coaching ideas about "${topic}" from the last 12–18 months (research, respected coaches, governing bodies)? Name the specific ideas in 4-6 short bullets.` }] }],
    tools: [{ google_search: {} }], generationConfig: { temperature: 0.4, maxOutputTokens: 2048 },
  });
  if (!out) return [];
  const cand = out.candidates?.[0];
  const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
  const chunks = (cand?.groundingMetadata?.groundingChunks ?? []).map((c: { web?: { uri: string; title: string } }) => c.web).filter(Boolean).slice(0, 3);
  return chunks.map((c: { uri: string; title: string }) => ({ kind: 'web', title: c.title, url: c.uri, source: c.title, abstract: text.slice(0, 1200), topic }));
}

// ── AI summary ─────────────────────────────────────────────────────────────
const ITEM_SCHEMA = {
  type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: {
    title: { type: 'string' },
    summary: { type: 'string', description: 'What it says, 2-3 plain sentences. Only what the source supports.' },
    takeaway: { type: 'string', description: 'What a youth/HS speed coach should DO with it, 1-2 sentences. Say if evidence is weak.' },
    method_tags: { type: 'array', items: { type: 'string' } },
    fault_keys: { type: 'array', items: { type: 'string', enum: FAULT_KEYS } },
    evidence_level: { type: 'string', enum: ['meta_analysis', 'rct', 'study', 'expert', 'practice', 'social'] },
    youth_safe: { type: 'boolean' },
  }, required: ['summary', 'takeaway', 'method_tags', 'fault_keys', 'evidence_level', 'youth_safe'] } } }, required: ['items'],
};

async function summarize(key: string, items: Row[], single: boolean): Promise<Row[]> {
  const list = items.map((it, i) => `#${i} [${it.kind}] ${it.title ?? ''} — ${it.source ?? ''} ${it.published_at ?? ''}\nURL: ${it.url}\n${it.abstract ?? ''}${it.note ? `\nCoach note: ${it.note}` : ''}`).join('\n\n');
  const out = await gemini(key, {
    systemInstruction: { parts: [{ text: `You curate sprint & speed coaching knowledge for PROVEN (JL Speed · The Benchmark Method). Be accurate and skeptical: separate evidence (meta-analysis, RCT, study) from expert opinion, coaching practice and social media. Never overstate. PROVEN faults: ${FAULT_KEYS.join(', ')}.` }] },
    contents: [{ role: 'user', parts: [{ text: `Return one item per source, in the same order (${items.length} items).${single ? ' If you cannot read the link, rely on the coach note and say so.' : ''}\n\n${list}` }] }],
    generationConfig: { temperature: 0.3, maxOutputTokens: 8192, responseMimeType: 'application/json', responseSchema: ITEM_SCHEMA },
  });
  try {
    const text = (out?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
    return JSON.parse(text).items ?? [];
  } catch { return []; }
}

async function gemini(key: string, req: Row) {
  for (const model of [Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean) as string[]) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(req),
    });
    if (r.status === 404) continue;
    if (!r.ok) return null;
    return await r.json();
  }
  return null;
}
