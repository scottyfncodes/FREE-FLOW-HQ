import 'server-only'
import { cache } from 'react'
import { withOrg, withoutOrg, type Tx } from '@/lib/db'
import { today } from '@/lib/format'
import { customerView } from './estimates'

const TOKEN = /^[\w-]{20,80}$/

export async function business(tx: Tx) {
  const [b] = await tx`select o.name, o.timezone, o.is_demo, b.phone, b.email, b.website, b.address, b.license_number, b.brand_color, b.logo_file_id, b.show_line_prices from organizations o join business_settings b on b.org_id = o.id`
  return b
}
/** Opens one proposal for whoever holds its link. The link reaches this proposal and nothing else. */
export const openProposal = cache(async (token: string) => {
  if (!TOKEN.test(token)) return null
  const [r] = await withoutOrg((tx) => tx`select * from public_estimate(${token})`)
  if (!r) return null
  return withOrg(r.org_id, null, async (tx) => {
    const [e] = await tx`select * from estimates where id = ${r.estimate_id}`
    const b = await business(tx)
    const ctx = { orgId: r.org_id as string, userId: null, tz: b.timezone as string }
    const [who] = await tx`select c.name, p.street, p.city, p.state, p.zip from customers c left join properties p on p.id = ${e.property_id} where c.id = ${e.customer_id}`
    const visuals = await tx`select id, name, lines, looks, file_id from visuals where estimate_id = ${e.id} order by created_at`
    const expired = ['sent', 'viewed'].includes(e.status) && !!e.valid_until && e.valid_until < today(b.timezone)
    return { ctx, estimate: e, business: b, who, visuals, expired, view: e.status === 'draft' ? null : await customerView(tx, e) }
  })
})
export const openInvoice = cache(async (token: string) => {
  if (!TOKEN.test(token)) return null
  const [r] = await withoutOrg((tx) => tx`select * from public_invoice(${token})`)
  if (!r) return null
  return withOrg(r.org_id, null, async (tx) => {
    const [i] = await tx`select i.*, b.paid, b.balance from invoices i join invoice_balances b on b.invoice_id = i.id where i.id = ${r.invoice_id}`
    const b = await business(tx)
    const [who] = await tx`select c.name, p.street, p.city, p.state, p.zip from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id where j.id = ${i.job_id}`
    const payments = await tx`select amount, method, received_on from payments where invoice_id = ${i.id} and voided_at is null order by received_on`
    return { ctx: { orgId: r.org_id as string, userId: null, tz: b.timezone as string }, invoice: i, business: b, who, payments }
  })
})
