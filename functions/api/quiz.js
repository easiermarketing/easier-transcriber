/**
 * POST /api/quiz   { "question": "q_team_size", "answer": "2 to 10" }
 *
 * Saves one optional quiz answer onto the Resend contact named in the signed
 * et_quiz cookie that /api/subscribe set. Only the listed questions and
 * answers are accepted. Previews check everything and store nothing.
 */
import { QUESTIONS, readCookie, secretFor } from './_quiz.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function onRequestPost({ request, env }) {
  const secret = secretFor(request, env);
  if (!secret) return json({ error: 'Questions are closed.' }, 503);

  const email = await readCookie(secret, request);
  if (!email) return json({ error: 'This has timed out. Thanks anyway.' }, 401);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Bad answer.' }, 400);
  }
  const { question, answer } = body || {};
  if (!Object.hasOwn(QUESTIONS, question) || !QUESTIONS[question].includes(answer)) {
    return json({ error: 'Bad answer.' }, 400);
  }

  if (!env.RESEND_API_KEY) return json({ ok: true, stored: false });

  const response = await fetch(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ properties: { [question]: answer } }),
  });
  if (!response.ok) {
    console.error('quiz save refused', response.status);
    return json({ error: "That didn't save. You can skip it." }, 502);
  }
  return json({ ok: true, stored: true });
}
