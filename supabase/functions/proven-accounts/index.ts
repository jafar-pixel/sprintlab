// PROVEN accounts: a coach creates the login for one of their athletes and links it to the
// athlete's record. Only coaches and admins may call it, only for athletes they can already
// open, and only for an athlete with no login yet. The service key never leaves this function.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const url = Deno.env.get('SUPABASE_URL')!;
    const db = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u?.user) return json({ error: 'Sign in first.' }, 401);
    const { data: me } = await db.from('profiles').select('id, role').eq('user_id', u.user.id).maybeSingle();
    if (!me || !['coach', 'admin'].includes(me.role as string)) return json({ error: 'Only a coach can create athlete logins.' }, 403);

    const body = await req.json() as { action?: string; athleteId?: string; email?: string; password?: string };
    if (body.action !== 'create_login') return json({ error: 'Unknown action.' }, 400);
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!EMAIL.test(email)) return json({ error: 'Enter a valid email.' }, 400);
    if (password.length < 8) return json({ error: 'The temporary password needs at least 8 characters.' }, 400);

    // The coach must already be able to open this athlete (row-level security decides, as the coach).
    const { data: a } = await db.from('athletes').select('id, first_name, last_name, profile_id').eq('id', String(body.athleteId ?? '')).maybeSingle();
    if (!a) return json({ error: "You can't open this athlete." }, 403);
    if (a.profile_id) return json({ error: 'This athlete already has a login.' }, 409);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { data: made, error: e1 } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      user_metadata: { role: 'athlete', first_name: a.first_name, last_name: a.last_name },
    });
    if (e1 || !made?.user) return json({ error: /already/i.test(e1?.message ?? '') ? 'That email already has a PROVEN login.' : (e1?.message ?? 'Could not create the login.') }, 400);

    const { data: prof } = await admin.from('profiles').select('id, role').eq('user_id', made.user.id).maybeSingle();
    if (!prof) return json({ error: 'The login was made but its profile was not. Try again in a minute.' }, 500);
    if (prof.role !== 'athlete') await admin.from('profiles').update({ role: 'athlete' }).eq('id', prof.id);
    const { error: e2 } = await admin.from('athletes').update({ profile_id: prof.id }).eq('id', a.id).is('profile_id', null);
    if (e2) return json({ error: e2.message }, 500);
    return json({ ok: true, email });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
