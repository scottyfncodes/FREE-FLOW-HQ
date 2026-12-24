'use server'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { failure, fromForm } from '@/lib/action'
import { checkSecret, hashSecret, newToken, normalizeCode, recoveryCode, sha256 } from '@/lib/crypto'
import { withOrg, withoutOrg } from '@/lib/db'
import { email, text } from '@/lib/fields'
import { Problem, type Result } from '@/lib/problem'
import { clientIp, endSession, startSession } from '@/lib/session'
import { applyBrand, createOrganization } from '@/server/org'

const password = z.string({ error: 'Choose a password' }).min(10, 'Use at least 10 characters').max(200)
const tooMany = 'Too many tries. Wait 15 minutes and try again.'
async function throttle(key: string, max: number) {
  const [r] = await withoutOrg((tx) => tx<{ ok: boolean }>`select auth_throttle(${key}, ${max}, 15) as ok`)
  if (!r.ok) throw new Problem(tooMany)
}
const tzOk = (tz: string) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false } }

export async function login(raw: unknown): Promise<Result> {
  try {
    const v = z.object({ email, password: z.string().min(1, 'Enter your password').max(200) }).parse(fromForm(raw))
    await throttle(`ip:${await clientIp()}`, 30)
    await throttle(`login:${v.email}`, 8)
    const [u] = await withoutOrg((tx) => tx`select * from auth_find_user(${v.email})`)
    if (!(await checkSecret(v.password, u?.password_hash))) throw new Problem('That email and password don’t match.')
    const [m] = await withOrg('00000000-0000-0000-0000-000000000000', u.id, (tx) => tx`select org_id, role from memberships where user_id = ${u.id} order by created_at limit 1`)
    if (!m) throw new Problem('This account isn’t part of a company any more. Ask the owner for a new invite.')
    await withoutOrg((tx) => tx`select auth_clear(${`login:${v.email}`})`)
    await startSession(u.id, m.org_id)
    return { ok: true, redirect: m.role === 'crew' ? '/schedule' : '/' }
  } catch (e) { return failure(e) }
}

/** Accepts an invite: opens a new company, or joins an existing one. Returns the recovery code once. */
export async function join(raw: unknown): Promise<Result<{ code: string; next: string }>> {
  try {
    const v = z.object({ token: z.string().max(100).optional(), company: z.string().trim().max(120).optional(), name: text(120, 'Your name'), email, password, tz: z.string().max(60) }).parse(fromForm(raw))
    await throttle(`ip:${await clientIp()}`, 30)
    const hash = v.token ? sha256(v.token) : null
    const [inv] = hash ? await withoutOrg((tx) => tx`select * from invite_peek(${hash})`) : []
    if (hash && !inv) throw new Problem('This invite link has expired or was already used. Ask for a new one.')
    if (!hash && process.env.OPEN_SIGNUP !== '1') throw new Problem('You need an invite link to create an account.')
    const company = v.company || inv?.org_name
    if (inv?.kind !== 'member' && !company) throw new Problem('Enter your company name.', { company: 'Company name is required' })
    const [taken] = await withoutOrg((tx) => tx`select id from auth_find_user(${v.email})`)
    if (taken) throw new Problem('There is already an account with that email.', { email: 'Already in use' })

    const code = recoveryCode()
    const [pw, rec] = await Promise.all([hashSecret(v.password), hashSecret(normalizeCode(code))])
    const userId = await withoutOrg(async (tx) => {
      if (hash) { const [u] = await tx<{ ok: boolean }>`select invite_use(${hash}) as ok`; if (!u.ok) throw new Problem('This invite link was already used.') }
      const [u] = await tx<{ id: string }>`select auth_create_user(${v.email}, ${v.name}, ${pw}, ${rec}) as id`
      return u.id
    })
    let orgId: string
    if (inv?.kind === 'member') {
      orgId = inv.org_id
      await withOrg(orgId, userId, (tx) => tx`insert into memberships (org_id, user_id, role) values (${orgId}, ${userId}, ${inv.role})`)
    } else {
      orgId = await createOrganization({ name: company!, tz: tzOk(v.tz) ? v.tz : 'UTC', userId })
      // The account is already open, so a storage hiccup here only means adding the logo by hand.
      if (inv?.brand) await withOrg(orgId, userId, (tx) => applyBrand(tx, orgId, inv.brand)).catch((e) => console.error('brand', e))
    }
    await startSession(userId, orgId)
    return { ok: true, data: { code, next: inv?.role === 'crew' ? '/schedule' : '/' } }
  } catch (e) { return failure(e) }
}

export async function recover(raw: unknown): Promise<Result<{ code: string }>> {
  try {
    const v = z.object({ email, code: text(60, 'Recovery code'), password }).parse(fromForm(raw))
    await throttle(`ip:${await clientIp()}`, 30)
    await throttle(`recover:${v.email}`, 5)
    const [u] = await withoutOrg((tx) => tx`select * from auth_find_user(${v.email})`)
    if (!(await checkSecret(normalizeCode(v.code), u?.recovery_hash))) throw new Problem('That email and recovery code don’t match.')
    const code = recoveryCode()
    const [pw, rec] = await Promise.all([hashSecret(v.password), hashSecret(normalizeCode(code))])
    await withoutOrg((tx) => tx`select auth_reset_password(${u.id}, ${pw}, ${rec}), auth_clear(${`login:${v.email}`})`)
    return { ok: true, data: { code } }
  } catch (e) { return failure(e) }
}

export async function logout() { await endSession(); redirect('/login') }

export async function enterDemo(): Promise<Result> {
  if (process.env.DEMO_MODE !== '1') return { ok: false, error: 'The demo isn’t available here.' }
  try {
    await throttle(`demo:${await clientIp()}`, 12)
    const { openDemo } = await import('@/server/demo')
    const { userId, orgId } = await openDemo(newToken())
    await startSession(userId, orgId)
  } catch (e) { return failure(e) }
  return { ok: true, redirect: '/' }
}
