import 'server-only'
import { newToken } from '@/lib/crypto'
import { json, type Tx } from '@/lib/db'
import { addDays, today, usd } from '@/lib/format'
import { Problem } from '@/lib/problem'
import { lockJob } from './jobs'
import { log, nextNumber } from './org'

type C = { orgId: string; userId: string | null; tz: string }
const r2 = (n: number) => Math.round(n * 100) / 100
export interface InvoiceLine { description: string; amount: number }

/** Deposit and progress invoices bill part of the job; the final one bills whatever is left. */
export async function createInvoice(tx: Tx, c: C, jobId: string, v: { kind: 'deposit' | 'progress' | 'final'; amount?: number | null; description?: string | null }) {
  const j = await lockJob(tx, jobId)
  if (j.status === 'cancelled') throw new Problem('This job was cancelled.')
  const others = await tx`select number, kind, status, total from invoices where job_id = ${jobId} and status <> 'void' order by number`
  const final = others.find((i) => i.kind === 'final')
  if (final) throw new Problem(`Final invoice #${final.number} already covers the rest of this job.`)
  const draft = others.find((i) => i.status === 'draft')
  if (draft) throw new Problem(`Send or delete draft invoice #${draft.number} first.`)
  const [m] = await tx`select billable_total, revenue from job_money where job_id = ${jobId}`
  const billed = r2(others.reduce((a, i) => a + i.total, 0))
  const left = r2(m.billable_total - billed)

  let lines: InvoiceLine[], subtotal: number, tax = 0, credits = 0
  if (v.kind === 'final') {
    const [o] = await tx`select o.name, e.number from estimates e join estimate_options o on o.id = e.approved_option_id where e.id = ${j.estimate_id}`
    const changes = await tx`select description, amount from job_changes where job_id = ${jobId} order by created_at`
    lines = [{ description: `${j.title}, per approved proposal #${o.number} (${o.name})`, amount: j.contract_subtotal }, ...changes.map((x) => ({ description: x.description as string, amount: x.amount as number }))]
    subtotal = m.revenue; tax = r2(m.billable_total - m.revenue); credits = billed
    if (left < 0) throw new Problem('You’ve already invoiced more than this job is worth. Void an earlier invoice first.')
  } else {
    if (!v.amount || v.amount <= 0) throw new Problem('Enter the amount to bill.', { amount: 'Enter an amount' })
    if (v.amount > left) throw new Problem(`Only ${usd(left)} is left to bill on this job.`, { amount: `${usd(left)} at most` })
    lines = [{ description: v.description || (v.kind === 'deposit' ? `Deposit for ${j.title}` : `Progress payment for ${j.title}`), amount: r2(v.amount) }]
    subtotal = r2(v.amount)
  }
  const [b] = await tx`select invoice_due_days, payment_instructions from business_settings`
  const issued = today(c.tz)
  const [i] = await tx<{ id: string }>`insert into invoices (org_id, number, job_id, customer_id, kind, issued_on, due_on, lines, subtotal, tax, credits, total, notes, public_token)
    values (${c.orgId}, ${await nextNumber(tx, c.orgId, 'invoice')}, ${jobId}, ${j.customer_id}, ${v.kind}, ${issued}, ${addDays(issued, v.kind === 'deposit' ? 0 : b.invoice_due_days)}, ${json(lines)}, ${subtotal}, ${tax}, ${credits},
      ${r2(subtotal + tax - credits)}, ${b.payment_instructions}, ${newToken()}) returning id`
  return i.id
}
const lock = async (tx: Tx, id: string) => {
  const [i] = await tx`select i.*, j.lead_id from invoices i join jobs j on j.id = i.job_id where i.id = ${id} for update of i`
  if (!i) throw new Problem('That invoice no longer exists.')
  return i
}
const say = (tx: Tx, c: C, i: any, body: string) => log(tx, c, { customerId: i.customer_id, leadId: i.lead_id, jobId: i.job_id, invoiceId: i.id, kind: 'system', body })
const paidOn = async (tx: Tx, id: string) => (await tx<{ paid: number }>`select coalesce(sum(amount), 0) as paid from payments where invoice_id = ${id} and voided_at is null`)[0].paid

export async function editInvoice(tx: Tx, id: string, v: { dueOn: string; notes: string | null }) {
  const i = await lock(tx, id)
  if (i.status === 'void') throw new Problem('This invoice is void.')
  if (v.dueOn < i.issued_on) throw new Problem('The due date is before the invoice date.', { dueOn: 'Pick a later date' })
  await tx`update invoices set due_on = ${v.dueOn}, notes = ${v.notes} where id = ${id}`
}
export async function sendInvoice(tx: Tx, c: C, id: string) {
  const i = await lock(tx, id)
  if (i.status !== 'draft') throw new Problem('This invoice was already issued.')
  await tx`update invoices set status = 'sent', sent_at = now() where id = ${id}`
  await say(tx, c, i, `Invoice #${i.number} issued for ${usd(i.total)}`)
}
export async function voidInvoice(tx: Tx, c: C, id: string) {
  const i = await lock(tx, id)
  if (i.status === 'draft') { await tx`delete from invoices where id = ${id}`; return 'deleted' }
  if (i.status === 'void') throw new Problem('This invoice is already void.')
  if ((await paidOn(tx, id)) > 0) throw new Problem('This invoice has payments. Remove those first.')
  await tx`update invoices set status = 'void', voided_at = now() where id = ${id}`
  await say(tx, c, i, `Invoice #${i.number} voided`)
  return 'void'
}
export async function recordPayment(tx: Tx, c: C, id: string, v: { amount: number; method: string; reference: string | null; receivedOn: string }) {
  const i = await lock(tx, id)
  if (i.status !== 'sent') throw new Problem(i.status === 'draft' ? 'Issue this invoice before recording a payment.' : 'This invoice is void.')
  const due = r2(i.total - (await paidOn(tx, id)))
  if (v.amount > due) throw new Problem(`Only ${usd(due)} is due on this invoice.`, { amount: `${usd(due)} at most` })
  if (v.receivedOn > today(c.tz)) throw new Problem('A payment can’t be dated in the future.', { receivedOn: 'Pick today or earlier' })
  await tx`insert into payments (org_id, invoice_id, amount, method, reference, received_on) values (${c.orgId}, ${id}, ${v.amount}, ${v.method}, ${v.reference}, ${v.receivedOn})`
  await say(tx, c, i, `Payment of ${usd(v.amount)} received on invoice #${i.number}`)
  return { left: r2(due - v.amount), jobId: i.job_id as string }
}
export async function voidPayment(tx: Tx, c: C, paymentId: string) {
  const [p] = await tx`update payments set voided_at = now() where id = ${paymentId} and voided_at is null returning invoice_id, amount`
  if (!p) throw new Problem('That payment was already removed.')
  await say(tx, c, await lock(tx, p.invoice_id), `Payment of ${usd(p.amount)} removed`)
}
export const invoiceState = (i: { status: string; balance: number; paid: number; due_on: string; total: number }, now: string) =>
  i.status !== 'sent' ? i.status : i.balance <= 0 ? 'paid' : i.due_on < now ? 'overdue' : i.paid > 0 ? 'partial' : 'sent'
