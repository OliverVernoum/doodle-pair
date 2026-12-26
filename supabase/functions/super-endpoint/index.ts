// Saves a drawing as the signed-in person, then nudges the partner's phone.
import { importPKCS8, SignJWT } from 'npm:jose@6';

const base = Deno.env.get('SUPABASE_URL')!;
const publishable = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')!).default;
const secret = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')!).default;
const google = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') ?? 'null');
const telegramBot = Deno.env.get('TELEGRAM_BOT_TOKEN')?.trim();
// shortcut: "<topic> <chat id>" for one iPhone, store chat IDs in the database if more people want Telegram.
// Matching the unguessable topic stops strangers with the app's public key from messaging that chat.
const [telegramTopic, telegramChat] = (Deno.env.get('TELEGRAM_TO') ?? '').trim().split(/\s+/);

const rpc = (name: string, args: object, headers: Record<string, string>) =>
  fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(args),
  });

/** Returns the ntfy topic when the sender's phone has to post the alert. */
async function nudge(sender: string) {
  const token = await (await rpc('partner_push_token', { of_user: sender }, { apikey: secret })).json();
  if (typeof token !== 'string') return;

  // An iPhone on a free Apple account gets its alert through Telegram if that is set up, or else ntfy. The sender's phone posts it, because
  // ntfy's free daily limit is per address and Supabase's shared ones have used it up.
  if (token.startsWith('ntfy:')) {
    const topic = token.slice(5);
    if (!telegramBot || topic !== telegramTopic) return topic;
    const sent = await fetch(`https://api.telegram.org/bot${telegramBot}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: telegramChat, text: 'New doodle' }),
    }).catch(() => null); // the error would put the bot's token in the logs
    if (sent?.ok) return;
    console.error('telegram failed', sent?.status, await sent?.text());
    return topic;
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
  let ntfy: string | undefined;
  try {
    // The token was verified by the database call above, so its payload can be trusted here.
    const payload = authorization.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    ntfy = await nudge(JSON.parse(atob(payload)).sub);
  } catch (error) {
    console.error('push failed', error);
  }
  return Response.json({ ok: true, ntfy });
});
