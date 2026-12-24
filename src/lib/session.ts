import 'server-only'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { newToken, sha256 } from './crypto'
import { withOrg, withoutOrg, type Tx } from './db'

const COOKIE = 'ffhq_session'
const DAYS = 60
export type Role = 'owner' | 'office' | 'crew'
export interface Ctx { orgId: string; userId: string; role: Role; userName: string; email: string; orgName: string; tz: string; isDemo: boolean }

export const getCtx = cache(async (): Promise<Ctx | null> => {
  const token = (await cookies()).get(COOKIE)?.value
  if (!token) return null
  const [s] = await withoutOrg((tx) => tx`select * from auth_session(${sha256(token)})`)
  return s ? { orgId: s.org_id, userId: s.user_id, role: s.role, userName: s.user_name, email: s.email, orgName: s.org_name, tz: s.timezone, isDemo: s.is_demo } : null
})

export async function startSession(userId: string, orgId: string) {
  const token = newToken()
  await withOrg(orgId, userId, async (tx) => {
    await tx`delete from sessions where expires_at < now()`
    await tx`insert into sessions (token_hash, user_id, org_id, expires_at) values (${sha256(token)}, ${userId}, ${orgId}, now() + make_interval(days => ${DAYS}))`
  })
  ;(await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' && !process.env.INSECURE_COOKIES, path: '/', maxAge: DAYS * 86400 })
}
export async function endSession() {
  const jar = await cookies()
  const token = jar.get(COOKIE)?.value
  const ctx = await getCtx()
  if (token && ctx) await withOrg(ctx.orgId, ctx.userId, (tx) => tx`delete from sessions where token_hash = ${sha256(token)}`)
  jar.delete(COOKIE)
}

/** For pages. Crew members only reach the pages that ask for 'crew'. */
export async function requireCtx(level: 'crew' | 'office' | 'owner' = 'office'): Promise<Ctx> {
  const ctx = await getCtx()
  if (!ctx) redirect('/login')
  if (!allowed(ctx.role, level)) redirect(ctx.role === 'crew' ? '/schedule' : '/')
  return ctx
}
export const allowed = (role: Role, level: 'crew' | 'office' | 'owner') =>
  level === 'crew' || role === 'owner' || (level === 'office' && role === 'office')

/** Load page data as the signed-in member. */
export async function load<T>(level: 'crew' | 'office' | 'owner', fn: (tx: Tx, ctx: Ctx) => Promise<T>): Promise<T & { ctx: Ctx }> {
  const ctx = await requireCtx(level)
  const data = await withOrg(ctx.orgId, ctx.userId, (tx) => fn(tx, ctx))
  return { ...data, ctx }
}

export async function clientIp() {
  const h = await headers()
  return h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local'
}
export async function origin() {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000'
  return `${h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')}://${host}`
}
