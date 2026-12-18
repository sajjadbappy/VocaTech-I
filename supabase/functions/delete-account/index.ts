import { deleteAccount } from './handler.mjs';

Deno.serve((request) => deleteAccount(request, {
  origin: Deno.env.get('VOCATECH_APP_ORIGIN'),
  project: Deno.env.get('SUPABASE_URL'),
  adminKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
  apiKey: Deno.env.get('SUPABASE_ANON_KEY')
}));
