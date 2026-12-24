'use server'
import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { failure, fromForm } from '@/lib/action'
import { withOrg, withoutOrg } from '@/lib/db'
import { id, optText, text } from '@/lib/fields'
import { Problem, type Result } from '@/lib/problem'
import { clientIp, getCtx } from '@/lib/session'
import { approveEstimate, declineEstimate } from '@/server/estimates'
import { log } from '@/server/org'
import { openInvoice, openProposal } from '@/server/public'

const token = z.string().min(20).max(80)
async function throttle() {
  const [r] = await withoutOrg(async (tx) => tx<{ ok: boolean }>`select auth_throttle(${`public:${await clientIp()}`}, 40, 15) as ok`)
  if (!r.ok) throw new Problem('Too many tries. Please wait a few minutes.')
}
/** Runs from the customer’s browser, so link previews in Messages or Mail don’t count as a view. */
export async function markViewed(kind: 'proposal' | 'invoice', raw: string): Promise<void> {
  const t = token.safeParse(raw)
  if (!t.success) return
  const mine = await getCtx()
  if (kind === 'proposal') {
    const p = await openProposal(t.data)
    if (!p || p.estimate.status !== 'sent' || mine?.orgId === p.ctx.orgId) return
    await withOrg(p.ctx.orgId, null, async (tx) => {
      const [e] = await tx`update estimates set status = 'viewed', viewed_at = now() where id = ${p.estimate.id} and status = 'sent' returning *`
      if (e) await log(tx, p.ctx, { customerId: e.customer_id, leadId: e.lead_id, estimateId: e.id, kind: 'system', body: `Customer opened proposal #${e.number}` })
    })
  } else {
    const i = await openInvoice(t.data)
    if (!i || i.invoice.status !== 'sent' || i.invoice.viewed_at || mine?.orgId === i.ctx.orgId) return
    await withOrg(i.ctx.orgId, null, async (tx) => {
      const [v] = await tx`update invoices set viewed_at = now() where id = ${i.invoice.id} and viewed_at is null returning *`
      if (v) await log(tx, i.ctx, { customerId: v.customer_id, jobId: v.job_id, invoiceId: v.id, kind: 'system', body: `Customer opened invoice #${v.number}` })
    })
  }
}
export async function approveProposal(raw: unknown): Promise<Result> {
  try {
    const v = z.object({ token, optionId: id, revision: z.coerce.number().int(), name: text(120, 'Your full name'), agree: z.literal('on', { error: 'Please tick the box to approve' }) }).parse(fromForm(raw))
    await throttle()
    const p = await openProposal(v.token)
    if (!p) throw new Problem('This proposal is no longer available.')
    const h = await headers(), ip = await clientIp()
    await withOrg(p.ctx.orgId, null, (tx) => approveEstimate(tx, p.ctx, p.estimate.id, { optionId: v.optionId, name: v.name, method: 'online', revision: v.revision, ip, agent: h.get('user-agent') ?? '' }))
    revalidatePath(`/p/${v.token}`)
    return { ok: true }
  } catch (e) { return failure(e) }
}
export async function declineProposal(raw: unknown): Promise<Result> {
  try {
    const v = z.object({ token, reason: optText(500) }).parse(fromForm(raw))
    await throttle()
    const p = await openProposal(v.token)
    if (!p) throw new Problem('This proposal is no longer available.')
    await withOrg(p.ctx.orgId, null, (tx) => declineEstimate(tx, p.ctx, p.estimate.id, v.reason, true))
    revalidatePath(`/p/${v.token}`)
    return { ok: true }
  } catch (e) { return failure(e) }
}
