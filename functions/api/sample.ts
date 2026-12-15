// GET /api/sample -> { name, pages, result } | 404
// The saved analysis of the sample contract. Open to everyone, no login, no AI call.
import { Env, json } from './_lib'

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const row = await env.DB.prepare('SELECT name, pages_json, result_json FROM sample_cache WHERE id = ?')
    .bind('default').first<{ name: string; pages_json: string; result_json: string }>()
  if (!row) return json({ error: 'no_sample' }, 404)
  return json({ name: row.name, pages: JSON.parse(row.pages_json), result: JSON.parse(row.result_json) })
}
