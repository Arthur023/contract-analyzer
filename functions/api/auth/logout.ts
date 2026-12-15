// POST /api/auth/logout: revokes the session and clears the cookie.
import { Env, json, nowS, readSessionId, clearSessionCookie, isSecureRequest } from '../_lib'

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  const sessionId = await readSessionId(env, request)
  if (sessionId) await env.DB.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ?').bind(nowS(), sessionId).run()
  return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie(isSecureRequest(request)) })
}
