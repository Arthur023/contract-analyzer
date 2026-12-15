// GET /api/auth/me -> { user: { email, runs_allowed, runs_used, is_admin } | null }
import { Env, json, getUser } from '../_lib'

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const user = await getUser(env, request)
  if (!user) return json({ user: null })
  return json({ user: { email: user.email, runs_allowed: user.runs_allowed, runs_used: user.runs_used, is_admin: user.is_admin } })
}
