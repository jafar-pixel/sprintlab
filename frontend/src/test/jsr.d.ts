// Edge functions import Supabase from JSR (Deno). The app's tests import their pure logic; this declares the module.
declare module 'jsr:@supabase/supabase-js@2' {
  export { createClient } from '@supabase/supabase-js';
}
