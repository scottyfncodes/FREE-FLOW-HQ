import 'server-only'
import { z } from 'zod'
import type { Tx } from '@/lib/db'
import { optDay, optEmail, optId, optPhone, optText, text } from '@/lib/fields'
import { Problem } from '@/lib/problem'
import { log } from './org'

type C = { orgId: string; userId: string | null }

export const customerSchema = z.object({ name: text(120, 'Name'), company: optText(120), phone: optPhone, email: optEmail, notes: optText(4000) })
export const propertySchema = z.object({ label: optText(60), street: text(200, 'Street address'), city: optText(100), state: optText(40), zip: optText(20), notes: optText(1000) })
export const leadSchema = z.object({
  customerId: optId, propertyId: optId,
  name: optText(120), phone: optPhone, email: optEmail,
  street: optText(200), city: optText(100), state: optText(40), zip: optText(20),
  source: optText(60), referredBy: optText(120), need: optText(2000), followUpOn: optDay,
}).superRefine((v, c) => {
  if (!v.customerId && !v.name) c.addIssue({ code: 'custom', path: ['name'], message: 'Name is required' })
  if (!v.customerId && !v.phone && !v.email) c.addIssue({ code: 'custom', path: ['phone'], message: 'Add a phone number or an email so you can reach them' })
  if (!v.street && (v.city || v.zip)) c.addIssue({ code: 'custom', path: ['street'], message: 'Add the street address' })
})

export const mustCustomer = async (tx: Tx, id: string) => {
  const [c] = await tx`select * from customers where id = ${id}`
  if (!c) throw new Problem('That customer no longer exists.')
  return c
}

/** People already in the book with the same phone or email. */
export async function matches(tx: Tx, phone: string | null, email: string | null) {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10)
  if (digits.length < 7 && !email) return []
  return tx<{ id: string; name: string; phone: string | null; street: string | null }>`
    select c.id, c.name, c.phone, (select p.street from properties p where p.customer_id = c.id and p.archived_at is null order by p.created_at limit 1) as street
    from customers c where c.archived_at is null and ((${digits.length >= 7} and c.phone_digits = ${digits}) or lower(c.email) = lower(${email ?? ''})) limit 3`
}

export async function createCustomer(tx: Tx, c: C, v: z.output<typeof customerSchema>) {
  const [r] = await tx<{ id: string }>`insert into customers (org_id, name, company, phone, email, notes) values (${c.orgId}, ${v.name}, ${v.company}, ${v.phone}, ${v.email}, ${v.notes}) returning id`
  return r.id
}
export async function createProperty(tx: Tx, c: C, customerId: string, v: z.output<typeof propertySchema>) {
  const [r] = await tx<{ id: string }>`insert into properties (org_id, customer_id, label, street, city, state, zip, notes)
    values (${c.orgId}, ${customerId}, ${v.label}, ${v.street}, ${v.city}, ${v.state}, ${v.zip}, ${v.notes}) returning id`
  return r.id
}

/** One form captures the person, the house and the opportunity. Nothing is typed twice later. */
export async function createLead(tx: Tx, c: C, v: z.output<typeof leadSchema>) {
  const customerId = v.customerId ? (await mustCustomer(tx, v.customerId)).id as string
    : await createCustomer(tx, c, { name: v.name!, company: null, phone: v.phone, email: v.email, notes: null })
  let propertyId = v.propertyId
  if (propertyId) {
    const [p] = await tx`select 1 from properties where id = ${propertyId} and customer_id = ${customerId}`
    if (!p) throw new Problem('That address belongs to a different customer.')
  } else if (v.street) {
    propertyId = await createProperty(tx, c, customerId, { label: null, street: v.street, city: v.city, state: v.state, zip: v.zip, notes: null })
  }
  const [l] = await tx<{ id: string }>`insert into leads (org_id, customer_id, property_id, source, referred_by, need, follow_up_on)
    values (${c.orgId}, ${customerId}, ${propertyId}, ${v.source}, ${v.referredBy}, ${v.need}, ${v.followUpOn}) returning id`
  await log(tx, c, { customerId, leadId: l.id, kind: 'system', body: `New lead${v.source ? ` from ${v.source}` : ''}` })
  return { leadId: l.id, customerId, propertyId }
}

export async function markContacted(tx: Tx, leadId: string) {
  await tx`update leads set status = 'contacted', contacted_at = coalesce(contacted_at, now()) where id = ${leadId} and status = 'new'`
}
export async function loseLead(tx: Tx, c: C, leadId: string, reason: string, notes: string | null) {
  const [l] = await tx`select l.*, exists (select 1 from jobs j where j.lead_id = l.id and j.status <> 'cancelled') as has_job from leads l where id = ${leadId} for update`
  if (!l) throw new Problem('That lead no longer exists.')
  if (l.has_job) throw new Problem('This one already became a job. Cancel the job instead.')
  await tx`update leads set status = 'lost', lost_reason = ${reason}, lost_notes = ${notes}, lost_at = now(), follow_up_on = null where id = ${leadId}`
  await tx`update estimates set status = 'declined', declined_at = now(), decline_reason = ${reason}, version = version + 1 where lead_id = ${leadId} and status in ('sent','viewed')`
  await log(tx, c, { customerId: l.customer_id, leadId, kind: 'system', body: `Marked lost: ${reason}${notes ? `. ${notes}` : ''}` })
}
export async function reopenLead(tx: Tx, c: C, leadId: string) {
  const [l] = await tx`update leads set status = 'contacted', lost_reason = null, lost_notes = null, lost_at = null where id = ${leadId} and status = 'lost' returning customer_id`
  if (l) await log(tx, c, { customerId: l.customer_id, leadId, kind: 'system', body: 'Reopened' })
}
