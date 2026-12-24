import 'server-only'
import type { Tx } from '@/lib/db'
import type { MergeVars, TemplateKind } from '@/lib/domain'
import { address, date, first, longDate, time, usd } from '@/lib/format'

export interface MessageRefs { customerId: string; leadId?: string | null; estimateId?: string | null; jobId?: string | null; invoiceId?: string | null }
export interface MessageSetup {
  to: { id: string; name: string; phone: string | null; email: string | null }
  vars: MergeVars
  templates: { id: string; kind: TemplateKind; name: string; subject: string; body: string }[]
  refs: MessageRefs
}
/** Everything a message to this customer could mention, filled from the records. */
export async function messageSetup(tx: Tx, base: string, refs: MessageRefs): Promise<MessageSetup | null> {
  const [c] = await tx`select id, name, phone, email from customers where id = ${refs.customerId}`
  if (!c) return null
  const [b] = await tx`select b.phone, b.review_url, o.name from business_settings b join organizations o on o.id = b.org_id`
  const vars: MergeVars = { first_name: first(c.name), business_name: b.name, business_phone: b.phone, review_link: b.review_url }
  let propertyId: string | null = null
  if (refs.estimateId) {
    const [e] = await tx`select e.status, e.public_token, e.valid_until, e.property_id, (select total from estimate_options o where o.estimate_id = e.id order by (o.id = e.approved_option_id) desc nulls last, recommended desc, sort limit 1) as total from estimates e where id = ${refs.estimateId}`
    if (e && e.status !== 'draft') Object.assign(vars, { proposal_link: `${base}/p/${e.public_token}`, proposal_total: usd(e.total), valid_until: e.valid_until ? date(e.valid_until) : null })
    propertyId = e?.property_id
  }
  if (refs.jobId) {
    const [j] = await tx`select scheduled_start, arrival_time, property_id from jobs where id = ${refs.jobId}`
    if (j) { Object.assign(vars, { install_date: j.scheduled_start ? longDate(j.scheduled_start) : null, arrival_time: j.arrival_time ? time(j.arrival_time) : null }); propertyId = j.property_id }
  }
  if (refs.invoiceId) {
    const [i] = await tx`select i.number, i.public_token, i.due_on, i.status, b.balance from invoices i join invoice_balances b on b.invoice_id = i.id where i.id = ${refs.invoiceId}`
    if (i && i.status === 'sent') Object.assign(vars, { invoice_link: `${base}/i/${i.public_token}`, invoice_number: `#${i.number}`, balance_due: usd(i.balance), due_date: date(i.due_on) })
  }
  if (propertyId) { const [p] = await tx`select * from properties where id = ${propertyId}`; vars.address = address(p) || null }
  const templates = await tx`select id, kind, name, subject, body from message_templates order by sort, name`
  return { to: c as MessageSetup['to'], vars, templates: templates as MessageSetup['templates'], refs }
}
