// POST /api/auth/request-code { email }
// Emails a 6-digit login code; stores only its hash. Always answers { ok: true }
// (even when throttled) so the endpoint can't be used to probe accounts.
import {
  Env, json, nowS, isValidEmail, normalizeEmail, generateCode, sha256hex,
  randomId, hashIp, sendLoginCode, CODE_TTL_S, MAX_CODES_PER_EMAIL_HOUR, MAX_CODES_PER_IP_HOUR, MAX_CODES_PER_IP_DAY,
} from '../_lib'

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  let body: { email?: string }
  try { body = await request.json() } catch { return json({ error: 'bad_request' }, 400) }
  const email = normalizeEmail(body.email ?? '')
  if (!isValidEmail(email)) return json({ error: 'invalid_email' }, 400)

  const recent = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND created_at > ?',
  ).bind(email, nowS() - 3600).first<{ n: number }>()
  if ((recent?.n ?? 0) >= MAX_CODES_PER_EMAIL_HOUR) return json({ ok: true })

  // Throttle per IP as well (hashed, never stored raw): limits email spam and mass sign-ups.
  const ipHash = await hashIp(env, request.headers.get('cf-connecting-ip') ?? '')
  if (ipHash) {
    const perIp = await env.DB.prepare(
      `SELECT SUM(created_at > ?) AS hour, COUNT(*) AS day FROM login_codes
       WHERE request_ip_hash = ? AND created_at > ?`,
    ).bind(nowS() - 3600, ipHash, nowS() - 86400).first<{ hour: number | null; day: number }>()
    if ((perIp?.hour ?? 0) >= MAX_CODES_PER_IP_HOUR || (perIp?.day ?? 0) >= MAX_CODES_PER_IP_DAY) return json({ ok: true })
  }

  const code = generateCode()
  await env.DB.prepare(
    'INSERT INTO login_codes (id, email, code_hash, expires_at, request_ip_hash) VALUES (?, ?, ?, ?, ?)',
  ).bind(randomId(), email, await sha256hex(code), nowS() + CODE_TTL_S, ipHash).run()

  await env.DB.prepare(
    `DELETE FROM login_codes WHERE email = ? AND id NOT IN (
       SELECT id FROM login_codes WHERE email = ? ORDER BY created_at DESC, rowid DESC LIMIT 2)`,
  ).bind(email, email).run()

  try {
    await sendLoginCode(env, email, code)
  } catch (e) {
    console.error('[auth] sendLoginCode failed', e)
    return json({ error: 'email_failed' }, 502)
  }
  return json({ ok: true })
}
