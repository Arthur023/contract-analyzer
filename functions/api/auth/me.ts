// GET /api/auth/me -> { user: { email, is_admin, upload_access, daily_limit, runs_today, access_requested } | null }
import { Env, json, getUser, runsLast24h } from '../_lib'

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const user = await getUser(env, request)
  if (!user) return json({ user: null })
  return json({
    user: {
      email: user.email,
      is_admin: user.is_admin,
      upload_access: user.upload_access,
      daily_limit: user.daily_limit,
      runs_today: await runsLast24h(env, user.id),
      access_requested: !!user.access_requested_at,
    },
  })
}
