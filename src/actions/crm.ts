'use server'
import { z } from 'zod'
import { action } from '@/lib/action'
import { day, id, optDay, optEmail, optId, optPhone, optText, optTime, text } from '@/lib/fields'
import { addDays, today } from '@/lib/format'
import { Problem } from '@/lib/problem'
import { origin } from '@/lib/session'
import * as crm from '@/server/customers'
import { messageSetup, type MessageSetup } from '@/server/messages'
import { log } from '@/server/org'

export const findMatches = action('office', z.object({ phone: z.string().max(40).nullable(), email: z.string().max(200).nullable() }), async (tx, v) => ({ data: await crm.matches(tx, v.phone, v.email) }), { quiet: true })
export const searchCustomers = action('office', z.object({ q: z.string().max(100) }), async (tx, { q }) => ({
  data: await tx<{ id: string; name: string; phone: string | null; properties: { id: string; street: string; city: string | null }[] }>`select c.id, c.name, c.phone,
    coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'street', p.street, 'city', p.city) order by p.created_at) from properties p where p.customer_id = c.id and p.archived_at is null), '[]') as properties
    from customers c where c.archived_at is null and (c.name ilike ${`%${q}%`} or c.phone ilike ${`%${q}%`} or exists (select 1 from properties p where p.customer_id = c.id and p.street ilike ${`%${q}%`})) order by c.updated_at desc limit 8` }), { quiet: true })

export const createLead = action('office', crm.leadSchema, async (tx, v, c) => ({ message: 'Lead saved', redirect: `/leads/${(await crm.createLead(tx, c, v)).leadId}` }))
export const updateLead = action('office', z.object({ id, source: optText(60), referredBy: optText(120), need: optText(2000), followUpOn: optDay, propertyId: optId }), async (tx, v) => {
  if (v.propertyId) {
    const [ok] = await tx`select 1 from leads l join properties p on p.customer_id = l.customer_id where l.id = ${v.id} and p.id = ${v.propertyId}`
    if (!ok) throw new Problem('That address belongs to a different customer.')
  }
  await tx`update leads set source = ${v.source}, referred_by = ${v.referredBy}, need = ${v.need}, follow_up_on = ${v.followUpOn}, property_id = ${v.propertyId} where id = ${v.id}`
  return { message: 'Saved' }
})
export const markContacted = action('office', z.object({ id }), async (tx, v) => { await crm.markContacted(tx, v.id); return { message: 'Marked contacted' } })
export const loseLead = action('office', z.object({ id, reason: text(60, 'A reason'), notes: optText(1000) }), async (tx, v, c) => { await crm.loseLead(tx, c, v.id, v.reason, v.notes); return { message: 'Marked lost' } })
export const reopenLead = action('office', z.object({ id }), async (tx, v, c) => { await crm.reopenLead(tx, c, v.id); return { message: 'Reopened' } })

export const createCustomer = action('office', crm.customerSchema.extend({ street: optText(200), city: optText(100), state: optText(40), zip: optText(20) }), async (tx, v, c) => {
  const customerId = await crm.createCustomer(tx, c, v)
  if (v.street) await crm.createProperty(tx, c, customerId, { label: null, street: v.street, city: v.city, state: v.state, zip: v.zip, notes: null })
  return { message: 'Customer saved', redirect: `/customers/${customerId}` }
})
export const updateCustomer = action('office', crm.customerSchema.extend({ id }), async (tx, v) => {
  await crm.mustCustomer(tx, v.id)
  await tx`update customers set name = ${v.name}, company = ${v.company}, phone = ${v.phone}, email = ${v.email}, notes = ${v.notes}, updated_at = now() where id = ${v.id}`
  return { message: 'Customer updated' }
})
export const archiveCustomer = action('office', z.object({ id, restore: z.boolean().optional() }), async (tx, v) => {
  if (v.restore) { await tx`update customers set archived_at = null where id = ${v.id}`; return { message: 'Customer restored' } }
  const [open] = await tx`select 1 from jobs j join job_money m on m.job_id = j.id where j.customer_id = ${v.id} and (j.status in ('approved','scheduled','in_progress') or m.balance > 0) limit 1`
  if (open) throw new Problem('This customer has an open job or an unpaid balance.')
  await tx`update customers set archived_at = now() where id = ${v.id}`
  return { message: 'Customer archived', redirect: '/customers' }
})
export const saveProperty = action('office', crm.propertySchema.extend({ id: optId, customerId: id }), async (tx, v, c) => {
  await crm.mustCustomer(tx, v.customerId)
  if (v.id) await tx`update properties set label = ${v.label}, street = ${v.street}, city = ${v.city}, state = ${v.state}, zip = ${v.zip}, notes = ${v.notes} where id = ${v.id} and customer_id = ${v.customerId}`
  else {
    const p = await crm.createProperty(tx, c, v.customerId, v)
    // A lead waiting for an address gets the first one added.
    await tx`update leads set property_id = ${p} where customer_id = ${v.customerId} and property_id is null`
    await tx`update estimates set property_id = ${p} where customer_id = ${v.customerId} and property_id is null and status <> 'approved'`
  }
  return { message: 'Address saved' }
})
export const archiveProperty = action('office', z.object({ id }), async (tx, v) => { await tx`update properties set archived_at = now() where id = ${v.id}`; return { message: 'Address removed' } })

const refs = z.object({ customerId: id, leadId: optId, estimateId: optId, jobId: optId, invoiceId: optId })
export const addActivity = action('office', refs.extend({ kind: z.enum(['note', 'call', 'text', 'email', 'visit']), body: text(4000, 'A note') }), async (tx, v, c) => {
  await crm.mustCustomer(tx, v.customerId)
  await log(tx, c, v)
  if (v.leadId && v.kind !== 'note') await crm.markContacted(tx, v.leadId)
  return { message: 'Added to history' }
})
export const getMessage = action('office', refs, async (tx, v): Promise<{ data?: MessageSetup }> => ({ data: (await messageSetup(tx, await origin(), v)) ?? undefined }), { quiet: true })
/** The owner’s own phone sends the message; this keeps the record of it. */
export const logMessage = action('office', refs.extend({ channel: z.enum(['text', 'email']), body: text(4000, 'A message'), template: z.string().max(40) }), async (tx, v, c) => {
  await log(tx, c, { ...v, kind: v.channel })
  if (v.leadId) await crm.markContacted(tx, v.leadId)
  if (v.template === 'review_request' && v.jobId) await tx`update jobs set review_requested_at = now() where id = ${v.jobId}`
  return { message: 'Logged to history' }
})

export const saveTask = action('office', z.object({ customerId: optId, leadId: optId, jobId: optId, kind: z.enum(['follow_up', 'visit', 'todo']), title: text(200, 'What to do'), dueOn: day, dueTime: optTime }), async (tx, v, c) => {
  await tx`insert into tasks (org_id, customer_id, lead_id, job_id, kind, title, due_on, due_time) values (${c.orgId}, ${v.customerId}, ${v.leadId}, ${v.jobId}, ${v.kind}, ${v.title}, ${v.dueOn}, ${v.dueTime})`
  return { message: v.kind === 'visit' ? 'Visit added to the schedule' : 'Reminder set' }
})
export const finishTask = action('office', z.object({ id, undo: z.boolean().optional() }), async (tx, v) => { await tx`update tasks set done_at = ${v.undo ? null : new Date()} where id = ${v.id}`; return { message: v.undo ? 'Back on the list' : 'Done' } })
export const deleteTask = action('office', z.object({ id }), async (tx, v) => { await tx`delete from tasks where id = ${v.id}`; return { message: 'Removed' } })
export const snooze = action('office', z.object({ key: z.string().regex(/^[a-z]+(-[a-z]+)?-[0-9a-f-]{36}$/), days: z.number().int().min(1).max(30) }), async (tx, v, c) => {
  const until = addDays(today(c.tz), v.days)
  const t = v.key.startsWith('task-') ? v.key.slice(5) : null
  if (t) await tx`update tasks set due_on = ${until} where id = ${t}`
  else await tx`insert into snoozes (org_id, key, until) values (${c.orgId}, ${v.key}, ${until}) on conflict (org_id, key) do update set until = excluded.until`
  return { message: v.days === 1 ? 'Back tomorrow' : `Back in ${v.days} days` }
})
