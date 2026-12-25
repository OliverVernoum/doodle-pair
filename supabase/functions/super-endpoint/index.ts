// Saves a drawing as the signed-in person, then nudges the partner's phone.
import { importPKCS8, SignJWT } from 'npm:jose@6';

const base = Deno.env.get('SUPABASE_URL')!;
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')!).default;
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default;
const google = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? 'null');

const rpc = (name: string, args: object, headers: Record<string, string>) =>
  fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(args),
  });

async function nudge(sender: string) {
  const token = await (await rpc('partner_push_token', { of_user: sender }, { apikey: secret })).json();
  if (typeof token !== 'string') return;

  // An iPhone on a free Apple account can't get push itself, so the free ntfy app shows the notification.
  if (token.startsWith('ntfy:')) {
    const sent = await fetch('https://ntfy.sh', {
      method: 'POST',
      body: JSON.stringify({ topic: token.slice(5), title: 'New doodle', message: 'Tap to open', click: 'doodlepair://' }),
    });
    if (!sent.ok) throw new Error(`ntfy ${sent.status}: ${await sent.text()}`);
    return;
  }
  if (!google) return;

  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(google.client_email)
    .setAudience(google.token_uri)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(await importPKCS8(google.private_key, 'RS256'));
  const login = await fetch(google.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  const { access_token } = await login.json();

  const push = await fetch(`https://fcm.googleapis.com/v1/projects/${google.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ message: { token, android: { priority: 'HIGH' }, data: { type: 'drawing' } } }),
  });
  if (push.status === 404) await rpc('forget_push_token', { dead: token }, { apikey: secret });
  else if (!push.ok) throw new Error(`FCM ${push.status}: ${await push.text()}`);
}

Deno.serve(async (request) => {
  const authorization = request.headers.get('authorization') ?? '';
  const { png } = await request.json().catch(() => ({}));

  // The database checks who this is, that they are paired, and that the image is valid.
  const saved = await rpc('send_drawing', { png_base64: png ?? null }, { apikey: publishable, authorization });
  if (!saved.ok) {
    const { message } = await saved.json().catch(() => ({ message: 'failed' }));
    return Response.json({ error: message }, { status: saved.status });
  }

  // The drawing is safe now, so a failed push must not look like a failed send.
  try {
    // The token was verified by the database call above, so its payload can be trusted here.
    const payload = authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    await nudge(JSON.parse(atob(payload)).sub);
  } catch (error) {
    console.error('push failed', error);
  }
  return Response.json({ ok: true });
});
