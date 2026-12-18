// Issue only the caller's cache key. The request never specifies an account ID.
export async function studyKey(request, { origin, project, apiKey, secret }) {
  const headers = {
    'Cache-Control': 'private, no-store', Vary: 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey'
  };
  const reply = status => new Response(null, { status, headers });
  if (!origin || origin === '*' || request.headers.get('Origin') !== origin) return reply(403);
  headers['Access-Control-Allow-Origin'] = origin;
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  if (!project || !apiKey || !/^[a-f0-9]{64}$/.test(secret || '')) return reply(503);
  const authorization = request.headers.get('Authorization');
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization || '')) return reply(401);
  try {
    const response = await fetch(project + '/auth/v1/user', {
      headers: { apikey: apiKey, Authorization: authorization }, redirect: 'error', cache: 'no-store'
    });
    if (!response.ok) return reply(401);
    const user = await response.json();
    if (!user.id || !user.email_confirmed_at || user.is_anonymous || user.role !== 'authenticated') return reply(403);
    const encode = text => new TextEncoder().encode(text);
    const root = await crypto.subtle.importKey('raw', encode(secret),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const bytes = await crypto.subtle.sign('HMAC', root, encode('vocatech-study-v1:' + user.id));
    return Response.json({ id: user.id, key: btoa(String.fromCharCode(...new Uint8Array(bytes))) }, { headers });
  } catch {
    return reply(503);
  }
}
