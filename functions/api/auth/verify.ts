// POST /api/auth/verify { email, code }
// Checks the latest login code; on success creates the user if new (1 free run),
// opens a session and sets the signed httpOnly cookie.
import {
  Env, json, nowS, isValidEmail, normalizeEmail, sha256hex, safeEqual, randomId,
  makeSessionCookie, isSecureRequest, SESSION_TTL_S, MAX_ATTEMPTS,
} from '../_lib'

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  let body: { email?: string; code?: string }
  try { body = await request.json() } catch { return json({ error: 'bad_request' }, 400) }
  const email = normalizeEmail(body.email ?? '')
  const code = (body.code ?? '').trim()
  if (!isValidEmail(email) || !/^\d{6}$/.test(code)) return json({ error: 'invalid_request' }, 400)

  const row = await env.DB.prepare(
    `SELECT id, code_hash, expires_at, used_at, attempts FROM login_codes
     WHERE email = ? ORDER BY created_at DESC LIMIT 1`,
  ).bind(email).first<{ id: string; code_hash: string; expires_at: number; used_at: number | null; attempts: number }>()

  if (!row || row.used_at || row.expires_at < nowS() || row.attempts >= MAX_ATTEMPTS) {
    return json({ error: 'invalid_code' }, 401)
  }
  if (!safeEqual(await sha256hex(code), row.code_hash)) {
    await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').bind(row.id).run()
    return json({ error: 'invalid_code' }, 401)
  }

  await env.DB.prepare('UPDATE login_codes SET used_at = ? WHERE id = ?').bind(nowS(), row.id).run()

  let user = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{ id: string }>()
  if (!user) {
    user = { id: randomId() }
    await env.DB.prepare('INSERT INTO users (id, email, last_login_at) VALUES (?, ?, ?)')
      .bind(user.id, email, nowS()).run()
  } else {
    await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(nowS(), user.id).run()
  }

  const sessionId = randomId()
  await env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(sessionId, user.id, nowS() + SESSION_TTL_S).run()

  return json({ ok: true }, 200, { 'set-cookie': await makeSessionCookie(env, sessionId, isSecureRequest(request)) })
}
