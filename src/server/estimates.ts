import 'server-only'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { computeOption, emptyMeasurements, type Line, type LineResult, type Measurements, type Pricing, type Product } from '@/lib/calc'
import { newToken } from '@/lib/crypto'
import { json, type Tx } from '@/lib/db'
import { addDays, today } from '@/lib/format'
import { Problem } from '@/lib/problem'
import { createJob } from './jobs'
import { log, nextNumber } from './org'

type C = { orgId: string; userId: string | null; tz: string }

// ── the document the builder edits ────────────────────────────────────────
const q = z.number().min(0).max(100000).nullable()
const cash = z.number().min(0).max(10_000_000).nullable()
const s = (max: number) => z.string().max(max)
const lineSchema = z.object({
  id: z.uuid(), kind: z.enum(['product', 'labor', 'expense', 'custom']), productId: z.uuid().nullable(), category: s(40).nullable(),
  name: s(160), description: s(1000), unit: z.enum(['ft', 'each', 'hr']),
  basis: z.enum(['gutter_ft', 'downspout_ft', 'downspout_count', 'inside_corners', 'outside_corners', 'corners', 'end_caps', 'outlets', 'elbows', 'guard_ft', 'removal_ft', 'job', 'manual']),
  calcUnits: z.number().positive().max(10000), calcEvery: z.number().positive().max(10000).nullable(), qtyOverride: q,
  unitCost: cash, wastePct: z.number().min(0).max(100).nullable(), packSize: z.number().positive().max(100000).nullable(),
  laborMethod: z.enum(['none', 'time', 'piece']), laborValue: cash,
  priceMethod: z.enum(['set', 'markup']), unitPrice: cash, markupPct: z.number().min(0).max(10000).nullable(), taxable: z.boolean(), visible: z.boolean(),
})
const pctN = z.number().min(0).max(10000).nullable()
export const measurementsSchema = z.object({
  runs: z.array(z.object({ id: s(60), label: s(60), feet: q })).max(60), drops: z.array(z.object({ id: s(60), label: s(60), count: q, feet: q })).max(60),
  insideCorners: q, outsideCorners: q, endCaps: q, outlets: q, elbows: q, guardFeet: q, removalFeet: q,
  difficulties: z.array(z.object({ name: s(60), pct: z.number().min(-90).max(500) })).max(12), notes: s(4000),
})
export const docSchema = z.object({
  id: z.uuid(), version: z.number().int(), title: s(120), measurements: measurementsSchema,
  pricing: z.object({ laborRate: cash, materialMarkupPct: pctN, laborMarkupPct: pctN, overheadPct: pctN, wastePct: pctN, targetMarginPct: pctN, taxRatePct: z.number().min(0).max(50).nullable(), minJobPrice: cash }),
  intro: s(4000), terms: s(12000), warranty: s(4000), internalNotes: s(4000),
  depositPct: z.number().min(0).max(100).nullable(), validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  options: z.array(z.object({
    id: z.uuid(), name: s(80), description: s(1000), recommended: z.boolean(), gutterId: z.uuid().nullable(), downspoutId: z.uuid().nullable(), guardId: z.uuid().nullable(),
    colorName: s(60).nullable(), colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable(),
    discount: z.object({ type: z.enum(['none', 'pct', 'amount']), value: z.number().min(0).max(10_000_000) }), lines: z.array(lineSchema).max(120),
  })).min(1).max(6),
})
export type EstimateDoc = z.output<typeof docSchema>
export type OptionDoc = EstimateDoc['options'][number]

export const toPricing = (r: any): Pricing => ({
  laborRate: r.labor_rate, materialMarkupPct: r.material_markup_pct, laborMarkupPct: r.labor_markup_pct, overheadPct: r.overhead_pct,
  wastePct: r.waste_pct, targetMarginPct: r.target_margin_pct, taxRatePct: r.tax_rate_pct, minJobPrice: r.min_job_price,
})
export const toProduct = (r: any): Product => ({
  id: r.id, category: r.category, name: r.name, description: r.description, profile: r.profile, material: r.material, size: r.size, unit: r.unit,
  unitCost: r.unit_cost, packSize: r.pack_size, wastePct: r.waste_pct, priceMethod: r.price_method, unitPrice: r.unit_price, markupPct: r.markup_pct,
  laborMethod: r.labor_method, laborValue: r.labor_value, basis: r.calc_basis, calcUnits: r.calc_units, calcEvery: r.calc_every, autoInclude: r.auto_include, taxable: r.taxable, active: r.active,
})
export async function products(tx: Tx, activeOnly = true): Promise<Product[]> {
  return (await tx`select * from products where active or ${!activeOnly} order by category, sort, name`).map(toProduct)
}
const blankOption = (name: string): OptionDoc => ({ id: randomUUID(), name, description: '', recommended: false, gutterId: null, downspoutId: null, guardId: null, colorName: null, colorHex: null, discount: { type: 'none', value: 0 }, lines: [] })

export async function getEstimate(tx: Tx, id: string) {
  const [e] = await tx`select e.*, (e.status in ('sent','viewed') and e.valid_until < (now() at time zone o.timezone)::date) as expired
    from estimates e join organizations o on o.id = e.org_id where e.id = ${id}`
  return e
}
export async function readDoc(tx: Tx, e: any): Promise<EstimateDoc> {
  const options = await tx`select * from estimate_options where estimate_id = ${e.id} order by sort`
  const lines = await tx`select l.option_id, l.spec from estimate_lines l join estimate_options o on o.id = l.option_id where o.estimate_id = ${e.id} order by l.sort`
  return {
    id: e.id, version: e.version, title: e.title, measurements: { ...emptyMeasurements(), ...e.measurements }, pricing: e.pricing,
    intro: e.intro ?? '', terms: e.terms ?? '', warranty: e.warranty ?? '', internalNotes: e.internal_notes ?? '', depositPct: e.deposit_pct, validUntil: e.valid_until,
    options: options.map((o) => ({
      id: o.id, name: o.name, description: o.description ?? '', recommended: o.recommended, gutterId: o.gutter_id, downspoutId: o.downspout_id, guardId: o.guard_id,
      colorName: o.color_name, colorHex: o.color_hex, discount: { type: o.discount_type, value: o.discount_value }, lines: lines.filter((l) => l.option_id === o.id).map((l) => l.spec as Line),
    })),
  }
}

export async function createEstimate(tx: Tx, c: C, v: { leadId?: string | null; customerId?: string | null; propertyId?: string | null }) {
  let lead: any
  if (v.leadId) [lead] = await tx`select * from leads where id = ${v.leadId}`
  else if (v.customerId) {
    const [cust] = await tx`select id from customers where id = ${v.customerId}`
    if (!cust) throw new Problem('That customer no longer exists.')
    // An estimate always belongs to an opportunity, so it shows up in the pipeline.
    ;[lead] = await tx`insert into leads (org_id, customer_id, property_id, status, contacted_at, source)
      values (${c.orgId}, ${v.customerId}, ${v.propertyId ?? null}, 'contacted', now(),
        case when exists (select 1 from jobs where customer_id = ${v.customerId}) then 'Repeat customer' end) returning *`
  }
  if (!lead) throw new Problem('Choose who the estimate is for.')
  const [b] = await tx`select * from business_settings`
  const [p] = await tx`select * from pricing_settings`
  const [e] = await tx<{ id: string }>`insert into estimates (org_id, number, lead_id, customer_id, property_id, measurements, pricing, intro, terms, warranty, deposit_pct, valid_until, public_token)
    values (${c.orgId}, ${await nextNumber(tx, c.orgId, 'estimate')}, ${lead.id}, ${lead.customer_id}, ${lead.property_id}, ${json(emptyMeasurements())}, ${json(toPricing(p))},
      ${b.proposal_intro}, ${b.estimate_terms}, ${b.warranty}, ${b.deposit_pct}, ${addDays(today(c.tz), b.estimate_valid_days)}, ${newToken()}) returning id`
  await writeOptions(tx, c.orgId, e.id, [blankOption('Option 1')], emptyMeasurements(), toPricing(p))
  if (lead.status !== 'contacted') await tx`update leads set status = 'contacted', lost_reason = null, lost_notes = null, lost_at = null, contacted_at = coalesce(contacted_at, now()) where id = ${lead.id}`
  return e.id
}

async function writeOptions(tx: Tx, orgId: string, estimateId: string, options: OptionDoc[], m: Measurements, p: Pricing) {
  await tx`delete from estimate_options where estimate_id = ${estimateId}`
  const outOptions: unknown[] = [], outLines: unknown[] = []
  options.forEach((o, sort) => {
    const r = computeOption(o.lines, m, p, o.discount)
    outOptions.push({
      id: o.id, name: o.name.trim() || `Option ${sort + 1}`, description: o.description, recommended: o.recommended, sort, gutter_id: o.gutterId, downspout_id: o.downspoutId, guard_id: o.guardId,
      color_name: o.colorName, color_hex: o.colorHex, discount_type: o.discount.type, discount_value: o.discount.value, subtotal: r.subtotal, discount: r.discount, tax: r.tax, total: r.total,
      material_cost: r.materialCost, labor_cost: r.laborCost, other_cost: r.otherCost, overhead_cost: r.overheadCost, labor_hours: r.laborHours, price_complete: r.priceComplete, cost_complete: r.costComplete,
    })
    o.lines.forEach((l, i) => {
      const x: LineResult = r.lines[l.id]
      outLines.push({ id: l.id, option_id: o.id, kind: l.kind, product_id: l.productId, category: l.category, name: l.name.trim() || 'Untitled item', description: l.description, unit: l.unit, qty: x.qty, spec: l,
        material_cost: x.materialCost, labor_cost: x.laborCost, other_cost: x.otherCost, labor_hours: x.laborHours, unit_price: x.unitPrice, total: x.total, visible: l.visible, sort: i })
    })
  })
  await tx`insert into estimate_options (org_id, estimate_id, id, name, description, recommended, sort, gutter_id, downspout_id, guard_id, color_name, color_hex, discount_type, discount_value,
      subtotal, discount, tax, total, material_cost, labor_cost, other_cost, overhead_cost, labor_hours, price_complete, cost_complete)
    select ${orgId}::uuid, ${estimateId}::uuid, x.* from jsonb_to_recordset(${json(outOptions)}::jsonb) as x(id uuid, name text, description text, recommended boolean, sort int, gutter_id uuid, downspout_id uuid, guard_id uuid,
      color_name text, color_hex text, discount_type text, discount_value numeric, subtotal numeric, discount numeric, tax numeric, total numeric, material_cost numeric, labor_cost numeric, other_cost numeric,
      overhead_cost numeric, labor_hours numeric, price_complete boolean, cost_complete boolean)`
  if (outLines.length) await tx`insert into estimate_lines (org_id, id, option_id, kind, product_id, category, name, description, unit, qty, spec, material_cost, labor_cost, other_cost, labor_hours, unit_price, total, visible, sort)
    select ${orgId}::uuid, x.* from jsonb_to_recordset(${json(outLines)}::jsonb) as x(id uuid, option_id uuid, kind text, product_id uuid, category text, name text, description text, unit text, qty numeric, spec jsonb,
      material_cost numeric, labor_cost numeric, other_cost numeric, labor_hours numeric, unit_price numeric, total numeric, visible boolean, sort int)`
}

const lock = async (tx: Tx, id: string) => {
  const [e] = await tx`select * from estimates where id = ${id} for update`
  if (!e) throw new Problem('That estimate no longer exists.')
  return e
}

/** Saves a draft. The server recomputes every figure; the browser's totals are never trusted. */
export async function saveDoc(tx: Tx, c: C, d: EstimateDoc) {
  const e = await lock(tx, d.id)
  if (e.status !== 'draft') throw new Problem('This estimate was already sent. Choose “Revise” to change it.')
  if (e.version !== d.version) throw new Problem('This estimate was changed somewhere else. Reload to get the latest version.')
  await writeOptions(tx, c.orgId, d.id, d.options, d.measurements, d.pricing)
  await tx`update estimates set title = ${d.title.trim() || 'Gutter installation'}, measurements = ${json(d.measurements)}, pricing = ${json(d.pricing)}, intro = ${d.intro || null}, terms = ${d.terms || null},
    warranty = ${d.warranty || null}, internal_notes = ${d.internalNotes || null}, deposit_pct = ${d.depositPct}, valid_until = ${d.validUntil}, version = version + 1, updated_at = now() where id = ${d.id}`
  return e.version + 1
}

/** What the customer sees, and nothing else: no cost, markup, margin or internal note ever leaves in this shape. */
export async function customerView(tx: Tx, e: any) {
  const options = await tx`select * from estimate_options where estimate_id = ${e.id} order by sort`
  const lines = await tx`select l.option_id, l.name, l.description, l.qty, l.unit, l.total, l.visible from estimate_lines l join estimate_options o on o.id = l.option_id where o.estimate_id = ${e.id} order by l.sort`
  return {
    number: e.number as number, revision: e.revision as number, title: e.title as string, intro: e.intro as string | null, terms: e.terms as string | null, warranty: e.warranty as string | null,
    depositPct: e.deposit_pct as number | null, validUntil: e.valid_until as string | null, taxRatePct: (e.pricing?.taxRatePct ?? null) as number | null,
    options: options.map((o) => ({
      id: o.id as string, name: o.name as string, description: (o.description ?? '') as string, recommended: o.recommended as boolean, colorName: o.color_name as string | null, colorHex: o.color_hex as string | null,
      subtotal: o.subtotal as number, discount: o.discount as number, tax: o.tax as number, total: o.total as number,
      lines: lines.filter((l) => l.option_id === o.id && l.visible).map((l) => ({ name: l.name as string, description: (l.description ?? '') as string, qty: l.qty as number, unit: l.unit as string, total: l.total as number })),
    })),
  }
}
export type CustomerView = Awaited<ReturnType<typeof customerView>>

export async function sendEstimate(tx: Tx, c: C, id: string) {
  const e = await lock(tx, id)
  if (e.status !== 'draft') throw new Problem('This estimate was already sent.')
  const options = await tx`select name, total, price_complete from estimate_options where estimate_id = ${id} order by sort`
  const bad = options.filter((o) => !o.price_complete)
  if (bad.length) throw new Problem(`${bad.map((o) => o.name).join(' and ')} still ${bad.length === 1 ? 'has' : 'have'} missing measurements or prices. Finish or remove ${bad.length === 1 ? 'it' : 'them'} first.`)
  if (e.valid_until && e.valid_until < today(c.tz)) throw new Problem('The “valid until” date has passed. Pick a later one first.')
  await tx`update estimates set status = 'sent', sent_at = now(), viewed_at = null, declined_at = null, decline_reason = null, version = version + 1, updated_at = now() where id = ${id}`
  await tx`insert into estimate_snapshots (org_id, estimate_id, revision, event, data) values (${c.orgId}, ${id}, ${e.revision}, 'sent', ${json(await customerView(tx, e))})`
  await log(tx, c, { customerId: e.customer_id, leadId: e.lead_id, estimateId: id, kind: 'system', body: `Proposal #${e.number}${e.revision > 1 ? ` (revision ${e.revision})` : ''} made available to the customer` })
}

export async function reviseEstimate(tx: Tx, c: C, id: string) {
  const e = await lock(tx, id)
  if (e.status === 'draft') return
  if (e.status === 'approved') throw new Problem('An approved estimate is a contract. Add a change order on the job instead, or undo the approval.')
  await tx`update estimates set status = 'draft', revision = revision + 1, version = version + 1, viewed_at = null, declined_at = null, decline_reason = null,
    valid_until = greatest(valid_until, ${addDays(today(c.tz), 7)}::date), updated_at = now() where id = ${id}`
  await tx`update leads set status = 'contacted', lost_reason = null, lost_notes = null, lost_at = null where id = ${e.lead_id} and status = 'lost'`
  await log(tx, c, { customerId: e.customer_id, leadId: e.lead_id, estimateId: id, kind: 'system', body: `Started revision ${e.revision + 1} of proposal #${e.number}` })
}

export interface Approval { optionId: string; name: string; method: 'online' | 'in_person' | 'phone' | 'text' | 'email'; note?: string | null; ip?: string; agent?: string; revision?: number }
/** Records approval and opens the job in the same transaction, so one can never exist without the other. */
export async function approveEstimate(tx: Tx, c: C, id: string, a: Approval) {
  const e = await lock(tx, id)
  if (e.status === 'approved') throw new Problem('This proposal is already approved.')
  if (e.status !== 'sent' && e.status !== 'viewed') throw new Problem(a.method === 'online' ? 'This proposal is being updated. Please check back or contact us.' : 'Send the proposal before recording an approval.')
  if (a.revision !== undefined && a.revision !== e.revision) throw new Problem('This proposal changed since you opened it. Please reload and review it again.')
  if (a.method === 'online' && e.valid_until && e.valid_until < today(c.tz)) throw new Problem('This proposal has expired. Please contact us for an updated one.')
  const [o] = await tx`select * from estimate_options where id = ${a.optionId} and estimate_id = ${id}`
  if (!o) throw new Problem('Choose one of the options.')
  const [done] = await tx`update estimates set status = 'approved', approved_at = now(), approved_option_id = ${o.id}, approved_by_name = ${a.name}, approval_method = ${a.method}, approval_note = ${a.note ?? null},
    approval_ip = ${a.ip ?? null}, approval_agent = ${a.agent?.slice(0, 300) ?? null}, version = version + 1, updated_at = now() where id = ${id} returning *`
  await tx`update leads set status = 'contacted', lost_reason = null, lost_notes = null, lost_at = null, follow_up_on = null, contacted_at = coalesce(contacted_at, now()) where id = ${e.lead_id}`
  await tx`insert into estimate_snapshots (org_id, estimate_id, revision, event, data) values (${c.orgId}, ${id}, ${e.revision}, 'approved', ${json({ ...(await customerView(tx, e)), approvedOptionId: o.id, approvedBy: a.name })})`
  await log(tx, c, { customerId: e.customer_id, leadId: e.lead_id, estimateId: id, kind: 'system', body: `${a.name} approved proposal #${e.number}, ${o.name}${a.method === 'online' ? ', online' : ''}` })
  return createJob(tx, c, done, o)
}

/** Only for a mistake caught straight away: refuses once any real work hangs off the job. */
export async function undoApproval(tx: Tx, c: C, id: string) {
  const e = await lock(tx, id)
  if (e.status !== 'approved') throw new Problem('This estimate isn’t approved.')
  const [j] = await tx`select j.id, j.status, exists (select 1 from invoices i where i.job_id = j.id) or exists (select 1 from job_expenses x where x.job_id = j.id) or exists (select 1 from job_labor x where x.job_id = j.id)
    or exists (select 1 from job_changes x where x.job_id = j.id) or exists (select 1 from files f where f.job_id = j.id) as used from jobs j where j.estimate_id = ${id} for update`
  if (j && (j.used || j.status !== 'approved')) throw new Problem('The job already has a schedule, photos, costs or invoices. Cancel the job instead.')
  if (j) await tx`delete from jobs where id = ${j.id}`
  await tx`update estimates set status = 'sent', approved_at = null, approved_option_id = null, approved_by_name = null, approval_method = null, approval_note = null, approval_ip = null, approval_agent = null, version = version + 1 where id = ${id}`
  await log(tx, c, { customerId: e.customer_id, leadId: e.lead_id, estimateId: id, kind: 'system', body: `Approval of proposal #${e.number} undone` })
}

export async function declineEstimate(tx: Tx, c: C, id: string, reason: string | null, online: boolean) {
  const e = await lock(tx, id)
  if (e.status !== 'sent' && e.status !== 'viewed') throw new Problem('This proposal can no longer be declined.')
  await tx`update estimates set status = 'declined', declined_at = now(), decline_reason = ${reason}, version = version + 1 where id = ${id}`
  await log(tx, c, { customerId: e.customer_id, leadId: e.lead_id, estimateId: id, kind: 'system', body: `Proposal #${e.number} declined${online ? ' online' : ''}${reason ? `: ${reason}` : ''}` })
}
export async function extendEstimate(tx: Tx, c: C, id: string, until: string) {
  const e = await lock(tx, id)
  if (!['sent', 'viewed'].includes(e.status)) throw new Problem('Only a sent proposal can be extended.')
  if (until < today(c.tz)) throw new Problem('Pick a date that hasn’t passed.', { until: 'Pick a later date' })
  await tx`update estimates set valid_until = ${until} where id = ${id}`
}
export async function deleteDraft(tx: Tx, id: string) {
  const e = await lock(tx, id)
  if (e.status !== 'draft' || e.revision > 1) throw new Problem('Only a draft that was never sent can be deleted.')
  await tx`delete from estimates where id = ${id}`
}
