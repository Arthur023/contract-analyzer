// Admin only.
// GET  /api/admin/users                          -> list users with usage
// POST /api/admin/users { user_id, runs_allowed } -> set a user's quota
import { Env, json, getUser } from '../_lib'

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const me = await getUser(env, request)
  if (!me?.is_admin) return json({ error: 'forbidden' }, 403)
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.runs_allowed, u.runs_used, u.created_at, u.last_login_at,
            (SELECT MAX(created_at) FROM runs r WHERE r.user_id = u.id) AS last_run_at,
            (SELECT COALESCE(SUM(input_tokens), 0) FROM runs r WHERE r.user_id = u.id) AS input_tokens,
            (SELECT COALESCE(SUM(output_tokens), 0) FROM runs r WHERE r.user_id = u.id) AS output_tokens
     FROM users u ORDER BY u.created_at DESC LIMIT 500`,
  ).all()
  return json({ users: results })
}

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  const me = await getUser(env, request)
  if (!me?.is_admin) return json({ error: 'forbidden' }, 403)
  let body: { user_id?: string; runs_allowed?: number }
  try { body = await request.json() } catch { return json({ error: 'bad_request' }, 400) }
  const runs = Number(body.runs_allowed)
  if (!body.user_id || !Number.isInteger(runs) || runs < 0 || runs > 1000) return json({ error: 'bad_request' }, 400)
  await env.DB.prepare('UPDATE users SET runs_allowed = ? WHERE id = ?').bind(runs, body.user_id).run()
  return json({ ok: true })
}
