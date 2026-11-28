/**
 * Shared bits for the optional quiz after the email box.
 *
 * After a sign-up, /api/subscribe sets a signed token in a 1-hour HttpOnly
 * cookie (never in the web address). /api/quiz checks it and saves each answer
 * onto that person's Resend contact as a property.
 */

export const QUESTIONS = {
  q_records: ['sales calls', 'team meetings', 'client calls', 'interviews', 'videos to camera', 'something else'],
  q_team_size: ['just me', '2 to 10', '11 to 50', 'more than 50'],
  q_notes_to: ['a CRM', 'Notion', 'Google Docs', 'Slack', 'email', 'nowhere yet'],
};

export const COOKIE = 'et_quiz';
const HOUR = 3600;
const enc = new TextEncoder();
const LIVE_HOSTS = ['transcribe.easiernow.co', 'easier-transcribe.pages.dev'];

export const isLive = (request) => LIVE_HOSTS.includes(new URL(request.url).hostname);

// Live needs its own QUIZ_SECRET. Previews store nothing, so a fixed one is fine there.
export const secretFor = (request, env) => env.QUIZ_SECRET || (isLive(request) ? null : 'preview-only-not-a-secret');

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sign(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
}

export async function makeCookie(secret, email) {
  const exp = Math.floor(Date.now() / 1000) + HOUR;
  const data = `${b64url(enc.encode(email))}.${exp}`;
  const token = `${data}.${await sign(secret, data)}`;
  return `${COOKIE}=${token}; Max-Age=${HOUR}; Path=/api/quiz; HttpOnly; Secure; SameSite=Strict`;
}

export async function readCookie(secret, request) {
  const raw = (request.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`));
  if (!raw) return null;
  const [mail, exp, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!mail || !exp || !sig) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  const good = await sign(secret, `${mail}.${exp}`);
  if (good.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < good.length; i++) diff |= good.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  const b = mail.replace(/-/g, '+').replace(/_/g, '/');
  return new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
}
