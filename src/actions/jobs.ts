'use server'
import { z } from 'zod'
import { action } from '@/lib/action'
import { day, id, num, optDay, optId, optNum, optText, optTime, text } from '@/lib/fields'
import { Problem } from '@/lib/problem'
import * as inv from '@/server/invoices'
import * as jobs from '@/server/jobs'

export const scheduleJob = action('office', z.object({ id, start: day, end: optDay, time: optTime, crewId: optId, instructions: optText(4000) }), async (tx, v, c) => { await jobs.scheduleJob(tx, c, v.id, v); return { message: 'On the schedule' } })
export const unscheduleJob = action('office', z.object({ id }), async (tx, v, c) => { await jobs.unscheduleJob(tx, c, v.id); return { message: 'Taken off the schedule' } })
export const startJob = action('crew', z.object({ id }), async (tx, v, c) => { await jobs.startJob(tx, c, v.id); return { message: 'Job started' } })
export const completeJob = action('crew', z.object({ id, notes: optText(4000), signoff: optText(120), confirm: z.literal('on', { error: 'Tick the box to confirm the work is finished' }) }), async (tx, v, c) => { await jobs.completeJob(tx, c, v.id, v); return { message: 'Job complete' } })
export const reopenJob = action('office', z.object({ id }), async (tx, v, c) => { await jobs.reopenJob(tx, c, v.id); return { message: 'Job reopened' } })
export const cancelJob = action('office', z.object({ id, reason: text(300, 'A reason') }), async (tx, v, c) => { await jobs.cancelJob(tx, c, v.id, v.reason); return { message: 'Job cancelled' } })
export const saveJobNotes = action('crew', z.object({ id, notes: optText(8000) }), async (tx, v) => { await tx`update jobs set notes = ${v.notes}, updated_at = now() where id = ${v.id}`; return { message: 'Notes saved' } })

export const toggleLoaded = action('crew', z.object({ id, loaded: z.boolean() }), async (tx, v) => { await tx`update job_materials set loaded = ${v.loaded} where id = ${v.id}` })
export const recordMaterial = action('office', z.object({ id, qty: optNum(0, 100000), unitCost: optNum(0, 1000000) }), async (tx, v) => {
  const [m] = await tx`select job_id from job_materials where id = ${v.id}`
  if (!m) throw new Problem('That item no longer exists.')
  await jobs.openForCosts(tx, m.job_id)
  if ((v.qty === null) !== (v.unitCost === null)) throw new Problem('Enter both the quantity used and what it cost.', v.qty === null ? { qty: 'Required' } : { unitCost: 'Required' })
  await tx`update job_materials set actual_qty = ${v.qty}, actual_unit_cost = ${v.unitCost} where id = ${v.id}`
  return { message: v.qty === null ? 'Cleared' : 'Recorded' }
})
/** An explicit “it went as planned”; items with no known cost are left for the owner to fill in. */
export const materialsAsPlanned = action('office', z.object({ id }), async (tx, v) => {
  await jobs.openForCosts(tx, v.id)
  await tx`update job_materials set actual_qty = planned_qty, actual_unit_cost = planned_unit_cost where job_id = ${v.id} and actual_qty is null and planned_unit_cost is not null`
  const [{ n }] = await tx<{ n: number }>`select count(*) as n from job_materials where job_id = ${v.id} and actual_qty is null`
  return { message: n ? `Recorded. ${n} still need a cost.` : 'Materials recorded as planned' }
})
export const addMaterial = action('office', z.object({ jobId: id, name: text(120, 'Item'), unit: z.enum(['ft', 'each']), qty: num(0.001, 100000, 'Quantity'), unitCost: num(0, 1000000, 'Cost') }), async (tx, v, c) => {
  await jobs.openForCosts(tx, v.jobId)
  await tx`insert into job_materials (org_id, job_id, name, unit, actual_qty, actual_unit_cost, sort) values (${c.orgId}, ${v.jobId}, ${v.name}, ${v.unit}, ${v.qty}, ${v.unitCost}, 999)`
  return { message: 'Material added' }
})
export const addLabor = action('office', z.object({ jobId: id, worker: text(80, 'Who worked'), workedOn: day, hours: optNum(0.01, 1000), hourlyCost: optNum(0, 10000), amount: optNum(0, 1000000) }), async (tx, v, c) => {
  await jobs.openForCosts(tx, v.jobId)
  const amount = v.hours !== null && v.hourlyCost !== null ? Math.round(v.hours * v.hourlyCost * 100) / 100 : v.amount
  if (amount === null) throw new Problem('Enter hours and an hourly cost, or a flat amount.', { hours: 'Hours and rate, or a flat amount' })
  await tx`insert into job_labor (org_id, job_id, worker, worked_on, hours, hourly_cost, amount) values (${c.orgId}, ${v.jobId}, ${v.worker}, ${v.workedOn}, ${v.hours}, ${v.hourlyCost}, ${amount})`
  return { message: 'Labor recorded' }
})
export const addExpense = action('office', z.object({ jobId: id, category: z.enum(['equipment', 'disposal', 'subcontractor', 'permit', 'travel', 'other']), description: text(200, 'What it was for'), amount: num(0.01, 1000000, 'Amount'), spentOn: day, receiptFileId: optId }), async (tx, v, c) => {
  await jobs.openForCosts(tx, v.jobId)
  await tx`insert into job_expenses (org_id, job_id, category, description, amount, spent_on, receipt_file_id) values (${c.orgId}, ${v.jobId}, ${v.category}, ${v.description}, ${v.amount}, ${v.spentOn}, ${v.receiptFileId})`
  return { message: 'Expense recorded' }
})
export const deleteCost = action('office', z.object({ id, table: z.enum(['labor', 'expense', 'material']) }), async (tx, v) => {
  if (v.table === 'labor') await tx`delete from job_labor where id = ${v.id}`
  else if (v.table === 'expense') await tx`delete from job_expenses where id = ${v.id}`
  else await tx`delete from job_materials where id = ${v.id} and planned_qty = 0`
  return { message: 'Removed' }
})
export const addChange = action('office', z.object({ jobId: id, description: text(200, 'What changed'), amount: num(-1000000, 1000000, 'Amount').refine((n) => n !== 0, 'Enter an amount'), agreedBy: optText(120) }), async (tx, v, c) => { await jobs.addChange(tx, c, v.jobId, v); return { message: 'Change order added' } })
export const deleteChange = action('office', z.object({ id }), async (tx, v) => {
  const [x] = await tx`select job_id from job_changes where id = ${v.id}`
  if (x) { await jobs.blockIfFinal(tx, x.job_id); await tx`delete from job_changes where id = ${v.id}` }
  return { message: 'Change order removed' }
})

export const createInvoice = action('office', z.object({ jobId: id, kind: z.enum(['deposit', 'progress', 'final']), amount: optNum(0.01, 10_000_000), description: optText(200) }), async (tx, v, c) => ({ message: 'Invoice drafted', redirect: `/invoices/${await inv.createInvoice(tx, c, v.jobId, v)}` }))
export const editInvoice = action('office', z.object({ id, dueOn: day, notes: optText(4000) }), async (tx, v) => { await inv.editInvoice(tx, v.id, v); return { message: 'Invoice updated' } })
export const sendInvoice = action('office', z.object({ id }), async (tx, v, c) => { await inv.sendInvoice(tx, c, v.id); return { message: 'Invoice issued' } })
export const voidInvoice = action('office', z.object({ id }), async (tx, v, c) => (await inv.voidInvoice(tx, c, v.id)) === 'deleted' ? { message: 'Draft deleted', redirect: '/invoices' } : { message: 'Invoice voided' })
export const recordPayment = action('office', z.object({ id, amount: num(0.01, 10_000_000, 'Amount'), method: z.enum(['cash', 'check', 'card', 'transfer', 'zelle', 'venmo', 'financing', 'other']), reference: optText(120), receivedOn: day }), async (tx, v, c) => {
  const r = await inv.recordPayment(tx, c, v.id, v)
  return { message: r.left > 0 ? 'Payment recorded' : 'Paid in full' }
})
export const voidPayment = action('office', z.object({ id }), async (tx, v, c) => { await inv.voidPayment(tx, c, v.id); return { message: 'Payment removed' } })
