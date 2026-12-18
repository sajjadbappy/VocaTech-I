// Only a freshly password-authenticated user can delete their own account.
// The admin credential never accompanies the untrusted incoming bearer.
export async function deleteAccount(request, { origin, project, adminKey, apiKey }) {
  const headers = {
    'Cache-Control': 'no-store', 'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type'
  };
  const reply = status => new Response(null, { status, headers });
  if (!origin || origin === '*' || request.headers.get('Origin') !== origin) return reply(403);
  headers['Access-Control-Allow-Origin'] = origin;
  if (request.method === 'OPTIONS') return reply(204);
  if (request.method !== 'POST') return reply(405);
  if (!project || !adminKey || !apiKey) return reply(503);
  const authorization = request.headers.get('Authorization');
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization || '')) return reply(401);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415);
  // Bound the actual stream, including requests without Content-Length.
  const reader=request.body?.getReader();
  if (!reader) return reply(400);
  const bytes=new Uint8Array(1024);
  let body, size=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      if (size+value.length>bytes.length) {
        reader.cancel().catch(()=>{});
        return reply(413);
      }
      bytes.set(value,size);
      size+=value.length;
    }
    body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,size)));
  } catch { return reply(400); }
  if (body?.confirmation !== 'DELETE' || Object.keys(body).length !== 1) return reply(400);
  try {
    const auth = project + '/auth/v1';
    // Verify this exact JWT with Supabase before reading its signed AMR.
    const check = await fetch(auth + '/user', {
      headers: { apikey: apiKey, Authorization: authorization }, redirect: 'error', cache:'no-store'
    });
    if (!check.ok) return reply(401);
    const account = await check.json();
    const payload = authorization.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const claims = JSON.parse(atob(payload));
    const now = Math.floor(Date.now()/1000);
    if (!account.id || !account.email_confirmed_at || account.is_anonymous ||
        claims.sub !== account.id || claims.role !== 'authenticated' ||
        !claims.amr?.some(a => a.method === 'password' && Number.isInteger(a.timestamp)
          && a.timestamp <= now + 5 && a.timestamp >= now - 60)) return reply(403);
    const result = await fetch(auth + '/admin/users/' + encodeURIComponent(account.id), {
      method: 'DELETE', headers: { apikey: adminKey, Authorization: 'Bearer ' + adminKey },
      redirect: 'error'
    });
    return reply(result.ok ? 204 : 502);
  } catch (_) {
    return reply(502);
  }
}
