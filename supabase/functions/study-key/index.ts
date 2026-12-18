import { studyKey } from './handler.mjs';

Deno.serve(request => studyKey(request, {
  origin: Deno.env.get('VOCATECH_APP_ORIGIN'),
  project: Deno.env.get('SUPABASE_URL'),
  apiKey: Deno.env.get('SUPABASE_ANON_KEY'),
  secret: Deno.env.get('VOCATECH_STUDY_SECRET')
}));
