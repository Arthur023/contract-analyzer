// Shared helpers: passwordless email-code auth (adapted from Sunset Atlas),
// sessions, JSON responses. Files starting with "_" are not routes.

export interface Env {
  DB: D1Database
  AUTH_COOKIE_SECRET?: string   // HMAC key for signing the session cookie
  RESEND_API_KEY?: string       // transactional email; if absent, the code is logged (dev)
  AUTH_EMAIL_FROM?: string      // e.g. "Arthur Van de Velde <login@sunsetatlas.ch>"
  ANTHROPIC_API_KEY?: string    // Claude API key (secret)
  ADMIN_EMAIL?: string          // this email is admin (can grant runs)
  DAILY_RUN_CAP?: string        // max analyses per day for all non-admin users together (default 25)
}

export const CODE_TTL_S = 600
export const SESSION_TTL_S = 30 * 86400
export const MAX_ATTEMPTS = 5
export const MAX_CODES_PER_EMAIL_HOUR = 5
export const MAX_CODES_PER_IP_HOUR = 5
export const MAX_CODES_PER_IP_DAY = 20
export const COOKIE_NAME = 'contract_demo_session'

const enc = new TextEncoder()

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  })
}

export function nowS(): number { return Math.floor(Date.now() / 1000) }

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function sha256hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', enc.encode(input)))
}

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function hmacB64(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export function randomId(): string { return crypto.randomUUID() }

export function generateCode(): string {
  const a = new Uint32Array(1)
  crypto.getRandomValues(a)
  return (a[0] % 1_000_000).toString().padStart(6, '0')
}

export function normalizeEmail(raw: string): string { return raw.trim().toLowerCase() }

export function isValidEmail(email: string): boolean {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export async function hashIp(env: Env, ip: string): Promise<string | null> {
  if (!env.AUTH_COOKIE_SECRET || !ip) return null
  return (await hmacB64(env.AUTH_COOKIE_SECRET, `ip|${ip}`)).slice(0, 22)
}

function cookieSecret(env: Env): string {
  if (env.AUTH_COOKIE_SECRET) return env.AUTH_COOKIE_SECRET
  console.warn('[auth] AUTH_COOKIE_SECRET not set: using an INSECURE dev fallback.')
  return 'dev-insecure-fallback-secret-change-me'
}

export function isSecureRequest(request: Request): boolean {
  try { return new URL(request.url).protocol === 'https:' } catch { return true }
}

export async function makeSessionCookie(env: Env, sessionId: string, secure: boolean): Promise<string> {
  const sig = await hmacB64(cookieSecret(env), sessionId)
  const s = secure ? '; Secure' : ''
  return `${COOKIE_NAME}=${sessionId}.${sig}; Path=/; HttpOnly${s}; SameSite=Lax; Max-Age=${SESSION_TTL_S}`
}

export function clearSessionCookie(secure: boolean): string {
  const s = secure ? '; Secure' : ''
  return `${COOKIE_NAME}=; Path=/; HttpOnly${s}; SameSite=Lax; Max-Age=0`
}

export async function readSessionId(env: Env, request: Request): Promise<string | null> {
  const cookie = request.headers.get('cookie') ?? ''
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`))
  if (!m) return null
  const raw = decodeURIComponent(m[1])
  const dot = raw.lastIndexOf('.')
  if (dot < 0) return null
  const sessionId = raw.slice(0, dot)
  return safeEqual(raw.slice(dot + 1), await hmacB64(cookieSecret(env), sessionId)) ? sessionId : null
}

export interface User {
  id: string
  email: string
  is_admin: boolean
  upload_access: boolean
  daily_limit: number
  access_requested_at: number | null
}

export async function getUser(env: Env, request: Request): Promise<User | null> {
  const sessionId = await readSessionId(env, request)
  if (!sessionId) return null
  const row = await env.DB.prepare(
    `SELECT s.expires_at, s.revoked_at, u.id, u.email, u.is_admin, u.upload_access, u.daily_limit, u.access_requested_at
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`,
  ).bind(sessionId).first<{ expires_at: number; revoked_at: number | null; id: string; email: string; is_admin: number; upload_access: number; daily_limit: number; access_requested_at: number | null }>()
  if (!row || row.revoked_at || row.expires_at < nowS()) return null
  const isAdmin = !!row.is_admin || (!!env.ADMIN_EMAIL && normalizeEmail(env.ADMIN_EMAIL) === row.email)
  return {
    id: row.id, email: row.email, is_admin: isAdmin,
    upload_access: isAdmin || !!row.upload_access, daily_limit: row.daily_limit,
    access_requested_at: row.access_requested_at,
  }
}

/** Runs by this user in the last 24 hours (own PDFs only; the sample is never counted). */
export async function runsLast24h(env: Env, userId: string): Promise<number> {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM runs WHERE user_id = ? AND created_at > ?')
    .bind(userId, nowS() - 86400).first<{ n: number }>()
  return r?.n ?? 0
}

/** Send a plain-text email through Resend. Without RESEND_API_KEY (dev) it is logged instead. */
export async function sendEmail(env: Env, to: string, subject: string, text: string): Promise<void> {
  if (!env.RESEND_API_KEY) {
    console.log(`[email] (dev) to ${to}: ${subject}\n${text}`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.AUTH_EMAIL_FROM || 'Arthur Van de Velde <login@sunsetatlas.ch>', to: [to], subject, text }),
  })
  if (!res.ok) throw new Error(`Resend send failed: ${res.status} ${await res.text().catch(() => '')}`)
}

export async function sendLoginCode(env: Env, email: string, code: string): Promise<void> {
  if (!env.RESEND_API_KEY) console.log(`[auth] (dev) login code for ${email}: ${code}`)
  await sendEmail(env, email, `Votre code de connexion : ${code}`,
    `Votre code de connexion à la démo d'analyse de contrats est ${code}\n\nIl expire dans 10 minutes. ` +
    `Si vous n'avez rien demandé, ignorez cet e-mail.\n\nYour login code for the contract analysis demo is ${code}. ` +
    `It expires in 10 minutes.`)
}
