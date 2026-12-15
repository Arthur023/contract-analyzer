// POST /api/access/request { message? }
// A signed-in user asks for permission to analyse their own PDFs. The admin gets an email.
import { Env, json, getUser, nowS, sendEmail } from '../_lib'

export const onRequestPost: PagesFunction<Env> = async ({ env, request }) => {
  const user = await getUser(env, request)
  if (!user) return json({ error: 'not_signed_in' }, 401)
  if (user.upload_access) return json({ ok: true, already: true })

  let body: { message?: string } = {}
  try { body = await request.json() } catch { /* no message */ }
  const message = (body.message ?? '').trim().slice(0, 500)

  // Only one email per user per 24 h, however often the button is pressed.
  const alreadyAsked = user.access_requested_at && user.access_requested_at > nowS() - 86400
  await env.DB.prepare('UPDATE users SET access_requested_at = ? WHERE id = ?').bind(nowS(), user.id).run()
  if (alreadyAsked || !env.ADMIN_EMAIL) return json({ ok: true })

  const origin = new URL(request.url).origin
  try {
    await sendEmail(env, env.ADMIN_EMAIL, `Demande d'accès à la démo : ${user.email}`,
      `${user.email} demande l'accès pour analyser ses propres PDF.\n\n` +
      (message ? `Message :\n${message}\n\n` : '') +
      `Accorder l'accès : ${origin}/admin.html`)
  } catch (e) {
    console.error('[access] admin email failed', e)
  }
  return json({ ok: true })
}
