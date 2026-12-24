import 'server-only'
import { computeOption, type Line } from '@/lib/calc'
import { json, type Tx } from '@/lib/db'
import { shortDate, today } from '@/lib/format'
import { Problem } from '@/lib/problem'
import { log, nextNumber } from './org'

type C = { orgId: string; userId: string | null; tz: string }

/** Everything the crew and the books need is copied from the approved option; nothing is re-entered. */
export async function createJob(tx: Tx, c: C, e: any, o: any): Promise<string> {
  const rows = await tx`select spec, total from estimate_lines where option_id = ${o.id} order by sort`
  const lines = rows.map((r) => r.spec as Line)
  const r = computeOption(lines, e.measurements, e.pricing, { type: o.discount_type, value: o.discount_value })
  const scope = lines.filter((l) => l.visible).map((l) => ({ name: l.name, description: l.description, qty: r.lines[l.id].qty, unit: l.unit }))
  const revenue = Math.round((o.subtotal - o.discount) * 100) / 100
  const [j] = await tx<{ id: string }>`insert into jobs (org_id, number, estimate_id, lead_id, customer_id, property_id, title, color_name, color_hex, scope, measurements, contract_subtotal, contract_tax, contract_total,
      tax_rate_pct, deposit_pct, est_material_cost, est_labor_cost, est_other_cost, est_overhead_cost, est_labor_hours, est_cost_complete, overhead_pct)
    values (${c.orgId}, ${await nextNumber(tx, c.orgId, 'job')}, ${e.id}, ${e.lead_id}, ${e.customer_id}, ${e.property_id}, ${e.title}, ${o.color_name}, ${o.color_hex}, ${json(scope)}, ${json(e.measurements)},
      ${revenue}, ${o.tax}, ${o.total}, ${e.pricing.taxRatePct ?? 0}, ${e.deposit_pct}, ${o.material_cost}, ${o.labor_cost}, ${o.other_cost}, ${o.overhead_cost}, ${o.labor_hours}, ${o.cost_complete}, ${e.pricing.overheadPct ?? 0}) returning id`
  const materials = lines.filter((l) => l.kind === 'product' && l.category !== 'removal').map((l, i) => {
    const x = r.lines[l.id]
    return { product_id: l.productId, name: l.name, category: l.category, unit: l.unit, planned_qty: x.buyQty ?? 0, order_qty: x.orderQty ?? 0, planned_unit_cost: l.unitCost, planned_cost: x.materialCost, sort: i }
  })
  if (materials.length) await tx`insert into job_materials (org_id, job_id, product_id, name, category, unit, planned_qty, order_qty, planned_unit_cost, planned_cost, sort)
    select ${c.orgId}::uuid, ${j.id}::uuid, x.* from jsonb_to_recordset(${json(materials)}::jsonb) as x(product_id uuid, name text, category text, unit text, planned_qty numeric, order_qty numeric, planned_unit_cost numeric, planned_cost numeric, sort int)`
  return j.id
}

export async function lockJob(tx: Tx, id: string) {
  const [j] = await tx`select * from jobs where id = ${id} for update`
  if (!j) throw new Problem('That job no longer exists.')
  return j
}
const say = (tx: Tx, c: C, j: any, body: string) => log(tx, c, { customerId: j.customer_id, leadId: j.lead_id, jobId: j.id, kind: 'system', body })

export async function scheduleJob(tx: Tx, c: C, id: string, v: { start: string; end: string | null; time: string | null; crewId: string | null; instructions: string | null }) {
  const j = await lockJob(tx, id)
  if (['completed', 'cancelled'].includes(j.status)) throw new Problem('This job is closed, so it can’t be rescheduled.')
  const end = v.end ?? v.start
  if (end < v.start) throw new Problem('The last day is before the first day.', { end: 'Pick a later day' })
  await tx`update jobs set scheduled_start = ${v.start}, scheduled_end = ${end}, arrival_time = ${v.time}, crew_id = ${v.crewId}, instructions = ${v.instructions},
    status = case when status = 'approved' then 'scheduled' else status end, updated_at = now() where id = ${id}`
  if (j.scheduled_start !== v.start || j.scheduled_end !== end) await say(tx, c, j, `${j.scheduled_start ? 'Rescheduled to' : 'Scheduled for'} ${shortDate(v.start)}${end !== v.start ? ` to ${shortDate(end)}` : ''}`)
}
export async function unscheduleJob(tx: Tx, c: C, id: string) {
  const j = await lockJob(tx, id)
  if (j.status !== 'scheduled') throw new Problem('Only a scheduled job that hasn’t started can be taken off the calendar.')
  await tx`update jobs set status = 'approved', scheduled_start = null, scheduled_end = null, arrival_time = null, updated_at = now() where id = ${id}`
  await say(tx, c, j, 'Taken off the schedule')
}
export async function startJob(tx: Tx, c: C, id: string) {
  const j = await lockJob(tx, id)
  if (!['approved', 'scheduled'].includes(j.status)) throw new Problem('This job has already started.')
  await tx`update jobs set status = 'in_progress', started_at = now(), scheduled_start = coalesce(scheduled_start, ${today(c.tz)}::date), scheduled_end = coalesce(scheduled_end, ${today(c.tz)}::date), updated_at = now() where id = ${id}`
  await say(tx, c, j, 'Work started')
}
export async function completeJob(tx: Tx, c: C, id: string, v: { notes: string | null; signoff: string | null }) {
  const j = await lockJob(tx, id)
  if (!['approved', 'scheduled', 'in_progress'].includes(j.status)) throw new Problem('This job is already closed.')
  await tx`update jobs set status = 'completed', completed_at = now(), started_at = coalesce(started_at, now()), completion_notes = ${v.notes}, signoff_name = ${v.signoff}, updated_at = now() where id = ${id}`
  await say(tx, c, j, `Job completed${v.signoff ? `, confirmed with ${v.signoff}` : ''}`)
}
export async function reopenJob(tx: Tx, c: C, id: string) {
  const j = await lockJob(tx, id)
  if (j.status !== 'completed') throw new Problem('Only a completed job can be reopened.')
  await tx`update jobs set status = 'in_progress', completed_at = null, updated_at = now() where id = ${id}`
  await say(tx, c, j, 'Job reopened')
}
export async function cancelJob(tx: Tx, c: C, id: string, reason: string) {
  const j = await lockJob(tx, id)
  if (['completed', 'cancelled'].includes(j.status)) throw new Problem('This job is already closed.')
  const [m] = await tx`select balance, (select count(*) from invoices where job_id = ${id} and status = 'draft') as drafts from job_money where job_id = ${id}`
  if (m.balance > 0 || m.drafts > 0) throw new Problem('This job has an open invoice. Void it or record the payment first.')
  await tx`update jobs set status = 'cancelled', cancelled_at = now(), cancel_reason = ${reason}, updated_at = now() where id = ${id}`
  await say(tx, c, j, `Job cancelled: ${reason}`)
}
/** Costs may be corrected after completion, but not on a cancelled job. */
export async function openForCosts(tx: Tx, id: string) {
  const j = await lockJob(tx, id)
  if (j.status === 'cancelled') throw new Problem('This job was cancelled.')
  return j
}
export async function addChange(tx: Tx, c: C, id: string, v: { description: string; amount: number; agreedBy: string | null }) {
  const j = await openForCosts(tx, id)
  await blockIfFinal(tx, id)
  const [m] = await tx`select billable_total, invoiced from job_money where job_id = ${id}`
  if (m.billable_total + v.amount * (1 + j.tax_rate_pct / 100) < m.invoiced - 0.004) throw new Problem('That would take the job below what you’ve already invoiced.', { amount: 'Too large a credit' })
  await tx`insert into job_changes (org_id, job_id, description, amount, agreed_by) values (${c.orgId}, ${id}, ${v.description}, ${v.amount}, ${v.agreedBy})`
  await say(tx, c, j, `Change order: ${v.description}`)
}
export async function blockIfFinal(tx: Tx, jobId: string) {
  const [f] = await tx`select number from invoices where job_id = ${jobId} and kind = 'final' and status <> 'void'`
  if (f) throw new Problem(`Final invoice #${f.number} already covers this job. Void it first, then make the change.`)
}

/** Estimated against actual, saying plainly what has and hasn't been recorded. */
export function profitability(j: any, m: any) {
  const r2 = (n: number) => Math.round(n * 100) / 100
  const materialsKnown = m.material_rows === 0 || m.recorded_rows === m.material_rows
  const laborKnown = m.actual_labor !== null
  const actual = r2((m.actual_material ?? 0) + (m.actual_labor ?? 0) + m.actual_other)
  const est = r2(j.est_material_cost + j.est_labor_cost + j.est_other_cost)
  const margin = (p: number, rev: number) => (rev > 0 ? Math.round((p / rev) * 1000) / 10 : null)
  const over = (cost: number) => r2((cost * j.overhead_pct) / 100)
  return {
    revenue: m.revenue as number, estRevenue: j.contract_subtotal as number,
    est: { material: j.est_material_cost, labor: j.est_labor_cost, other: j.est_other_cost, cost: est, gross: r2(j.contract_subtotal - est), margin: margin(j.contract_subtotal - est, j.contract_subtotal), net: r2(j.contract_subtotal - est - over(est)), complete: j.est_cost_complete as boolean },
    act: { material: m.actual_material as number | null, labor: m.actual_labor as number | null, other: m.actual_other as number, cost: actual, gross: r2(m.revenue - actual), margin: margin(m.revenue - actual, m.revenue), net: r2(m.revenue - actual - over(actual)) },
    materialsKnown, laborKnown, complete: materialsKnown && laborKnown,
    missing: [!materialsKnown && `materials (${m.recorded_rows} of ${m.material_rows} recorded)`, !laborKnown && 'labor'].filter(Boolean) as string[],
  }
}
