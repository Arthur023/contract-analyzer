// Admin only.
// GET  /api/admin/users -> users with access status and usage
// POST /api/admin/users { user_id, upload_access, daily_limit } -> update a user;
//      granting access for the first time emails the user.
import { Env, json, getUser, nowS, sendEmail } from '../_lib'

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const me = await getUser(env, request)
  if (!me?.is_admin) return json({ error: 'forbidden' }, 403)
  const { results } = await env.DB.prepare(
    `SELECT u.id, u.email, u.upload_access, u.daily_limit, u.access_requested_at, u.access_granted_at,
            u.created_at, u.last_login_at,
            (SELECT COUNT(*) FROM runs r WHERE r.user_id = u.id) AS runs_total,
            (SELECT COUNT(*) FROM runs r WHERE r.user_id = u.id AND r.created_at > ?) AS runs_today,
            (SELECT MAX(created_at) FROM runs r WHERE r.user_id = u.id) AS last_run_at,
            (SELECT COALESCE(SUM(input_tokens), 0) FROM runs r WHERE r.user_id = u.id) AS input_tokens,
            (SELECT COALESCE(SUM(output_tokens), 0) FROM runs r WHERE r.user_id = u.id) AS output_tokens
     FROM users u
     ORDER BY (u.access_requested_at IS NOT NULL AND u.upload_access = 0) DESC, u.created_at DESC LIMIT 500`,
  ).bind(nowS() - 86400).all()
  return json({ users: results })
}

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  const me = await getUser(env, request)
  if (!me?.is_admin) return json({ error: 'forbidden' }, 403)
  let body: { user_id?: string; upload_access?: boolean; daily_limit?: number }
  try { body = await request.json() } catch { return json({ error: 'bad_request' }, 400) }
  const limit = Number(body.daily_limit)
  if (!body.user_id || !Number.isInteger(limit) || limit < 0 || limit > 100) return json({ error: 'bad_request' }, 400)

  const before = await env.DB.prepare('SELECT email, upload_access FROM users WHERE id = ?')
    .bind(body.user_id).first<{ email: string; upload_access: number }>()
  if (!before) return json({ error: 'not_found' }, 404)

  const grant = !!body.upload_access
  await env.DB.prepare(
    `UPDATE users SET upload_access = ?, daily_limit = ?,
       access_granted_at = CASE WHEN ? = 1 AND upload_access = 0 THEN ? ELSE access_granted_at END
     WHERE id = ?`,
  ).bind(grant ? 1 : 0, limit, grant ? 1 : 0, nowS(), body.user_id).run()

  if (grant && !before.upload_access) {
    const origin = new URL(request.url).origin
    try {
      await sendEmail(env, before.email, 'Accès accordé : analyse de vos propres contrats',
        `Bonjour,\n\nVous pouvez maintenant analyser vos propres PDF sur ${origin} ` +
        `(${limit} analyses par jour au maximum).\n\nMerci de ne pas utiliser de contrats confidentiels réels : c'est une démo.\n\n` +
        `Arthur Van de Velde\n\n---\nYou can now analyse your own PDFs on ${origin} (up to ${limit} per day).`)
    } catch (e) {
      console.error('[admin] grant email failed', e)
    }
  }
  return json({ ok: true })
}
