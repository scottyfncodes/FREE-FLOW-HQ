import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { emptyMeasurements } from '@/lib/calc'
import { hashSecret, newToken } from '@/lib/crypto'
import { withOrg, withoutOrg, type Tx } from '@/lib/db'
import { addDays, today } from '@/lib/format'
import * as crm from '@/server/customers'
import * as est from '@/server/estimates'
import * as inv from '@/server/invoices'
import * as jobs from '@/server/jobs'
import { createOrganization } from '@/server/org'
import { openInvoice, openProposal } from '@/server/public'
import { dashboard, todos } from '@/server/today'

type C = { orgId: string; userId: string; tz: string }
async function company(name: string): Promise<C> {
  const pw = await hashSecret('correct horse battery')
  const [u] = await withoutOrg((tx) => tx<{ id: string }>`select auth_create_user(${`${randomUUID()}@example.com`}, 'Owner', ${pw}, null) as id`)
  return { orgId: await createOrganization({ name, tz: 'America/New_York', userId: u.id }), userId: u.id, tz: 'America/New_York' }
}
let a: C, b: C
const A = <T,>(fn: (tx: Tx) => Promise<T>) => withOrg(a.orgId, a.userId, fn)
const B = <T,>(fn: (tx: Tx) => Promise<T>) => withOrg(b.orgId, b.userId, fn)
const person = { customerId: null, propertyId: null, name: 'Pat Doe', phone: '555-010-1234', email: null, street: '1 Test St', city: 'Testville', state: null, zip: null, source: 'Google', referredBy: null, need: 'Leaks', followUpOn: null }
const gutter = { kind: 'product' as const, productId: null, category: 'gutter', name: '5" gutter', description: '', unit: 'ft' as const, basis: 'gutter_ft' as const, calcUnits: 1, calcEvery: 1, qtyOverride: null, unitCost: 2, wastePct: null, packSize: null,
  laborMethod: 'time' as const, laborValue: 6, priceMethod: 'set' as const, unitPrice: 12, markupPct: null, taxable: true, visible: true }

async function draft(tx: Tx, c: C, leadId: string) {
  await tx`update pricing_settings set labor_rate = 40, waste_pct = 5, overhead_pct = 10, tax_rate_pct = 8`
  const id = await est.createEstimate(tx, c, { leadId })
  const d = await est.readDoc(tx, await est.getEstimate(tx, id))
  d.measurements = { ...emptyMeasurements(), runs: [{ id: 'r', label: 'Front', feet: 100 }] }
  d.options[0].lines = [{ id: randomUUID(), ...gutter }]
  await est.saveDoc(tx, c, d)
  return id
}
const stage = async (tx: Tx, leadId: string) => (await tx`select stage from pipeline where lead_id = ${leadId}`)[0]?.stage

beforeAll(async () => { a = await company('Alpha Gutters'); b = await company('Beta Gutters') })

describe('lead to paid', () => {
  let leadId: string, estimateId: string, jobId: string, optionId: string, token: string, invoiceToken: string
  it('captures a lead, its customer and property once', async () => {
    await A(async (tx) => {
      ({ leadId } = await crm.createLead(tx, a, person))
      expect(await stage(tx, leadId)).toBe('new')
      expect(await crm.matches(tx, '(555) 010 1234', null)).toHaveLength(1)
      expect((await todos(tx, a)).map((t) => t.title)).toContain('Call back Pat Doe')
    })
  })
  it('refuses to send an unfinished estimate, then prices it exactly', async () => {
    await A(async (tx) => {
      estimateId = await est.createEstimate(tx, a, { leadId })
      await expect(est.sendEstimate(tx, a, estimateId)).rejects.toThrow('missing measurements or prices')
      await est.deleteDraft(tx, estimateId)
      estimateId = await draft(tx, a, leadId)
      const [o] = await tx`select * from estimate_options where estimate_id = ${estimateId}`
      expect(o).toMatchObject({ subtotal: 1200, tax: 96, total: 1296, material_cost: 210, labor_cost: 400, overhead_cost: 61, labor_hours: 10, price_complete: true, cost_complete: true })
      optionId = o.id
    })
  })
  it('rejects a stale save and any edit after sending', async () => {
    await A(async (tx) => {
      const d = await est.readDoc(tx, await est.getEstimate(tx, estimateId))
      await expect(est.saveDoc(tx, a, { ...d, version: d.version - 1 })).rejects.toThrow('changed somewhere else')
      await est.sendEstimate(tx, a, estimateId)
      await expect(est.saveDoc(tx, a, d)).rejects.toThrow('already sent')
      expect(await stage(tx, leadId)).toBe('estimate_sent')
      token = (await est.getEstimate(tx, estimateId)).public_token
    })
  })
  it('shows the customer prices but never cost or profit', async () => {
    const p = await openProposal(token)
    expect(p!.view!.options[0].total).toBe(1296)
    expect(JSON.stringify(p!.view)).not.toMatch(/cost|markup|margin|labor|overhead|unitCost/i)
    expect(await openProposal('x'.repeat(32))).toBeNull()
  })
  it('blocks approval of an outdated revision, then approves once and opens the job', async () => {
    await expect(A((tx) => est.approveEstimate(tx, a, estimateId, { optionId, name: 'Pat', method: 'online', revision: 9 }))).rejects.toThrow('changed since')
    await A(async (tx) => {
      jobId = await est.approveEstimate(tx, a, estimateId, { optionId, name: 'Pat Doe', method: 'online', revision: 1 })
      const [j] = await tx`select * from jobs where id = ${jobId}`
      expect(j).toMatchObject({ status: 'approved', contract_subtotal: 1200, contract_total: 1296, est_material_cost: 210, est_labor_hours: 10 })
      expect(await tx`select planned_qty, planned_cost from job_materials where job_id = ${jobId}`).toEqual([{ planned_qty: 105, planned_cost: 210 }])
      expect(await stage(tx, leadId)).toBe('approved')
    })
    await expect(A((tx) => est.approveEstimate(tx, a, estimateId, { optionId, name: 'Pat', method: 'online' }))).rejects.toThrow('already approved')
    await expect(A((tx) => est.reviseEstimate(tx, a, estimateId))).rejects.toThrow('change order')
  })
  it('schedules, starts, records costs and completes', async () => {
    await A(async (tx) => {
      const d = today(a.tz)
      await expect(jobs.scheduleJob(tx, a, jobId, { start: d, end: addDays(d, -1), time: null, crewId: null, instructions: null })).rejects.toThrow('before the first')
      await jobs.scheduleJob(tx, a, jobId, { start: d, end: null, time: '08:00', crewId: null, instructions: null })
      expect(await stage(tx, leadId)).toBe('scheduled')
      expect((await todos(tx, a)).map((t) => t.title)).toContain('Install today: Pat Doe')
      await jobs.startJob(tx, a, jobId)
      await jobs.addChange(tx, a, jobId, { description: 'Extra downspout', amount: 100, agreedBy: 'Pat' })
      await tx`update job_materials set actual_qty = 110, actual_unit_cost = 2 where job_id = ${jobId}`
      await tx`insert into job_labor (org_id, job_id, worker, worked_on, hours, hourly_cost, amount) values (${a.orgId}, ${jobId}, 'Sam', ${d}, 9, 40, 360)`
      await tx`insert into job_expenses (org_id, job_id, category, description, amount, spent_on) values (${a.orgId}, ${jobId}, 'disposal', 'Dump', 50, ${d})`
      await jobs.completeJob(tx, a, jobId, { notes: null, signoff: 'Pat' })
      const [r] = await tx`select j.*, m.* from jobs j join job_money m on m.job_id = j.id where j.id = ${jobId}`
      const p = jobs.profitability(r, r)
      expect(p).toMatchObject({ revenue: 1300, complete: true, est: { cost: 610, gross: 590 }, act: { cost: 630, gross: 670, margin: 51.5, net: 607 } })
      expect(await stage(tx, leadId)).toBe('completed')
    })
  })
  it('bills deposit then the exact remainder, and tracks payment to zero', async () => {
    await A(async (tx) => {
      const dep = await inv.createInvoice(tx, a, jobId, { kind: 'deposit', amount: 300 })
      await expect(inv.createInvoice(tx, a, jobId, { kind: 'final' })).rejects.toThrow('draft invoice')
      await inv.sendInvoice(tx, a, dep)
      const fin = await inv.createInvoice(tx, a, jobId, { kind: 'final' })
      const [i] = await tx`select * from invoices where id = ${fin}`
      expect(i).toMatchObject({ subtotal: 1300, tax: 104, credits: 300, total: 1104 })
      await expect(jobs.addChange(tx, a, jobId, { description: 'x', amount: 5, agreedBy: null })).rejects.toThrow('Final invoice')
      await expect(inv.recordPayment(tx, a, fin, { amount: 10, method: 'cash', reference: null, receivedOn: today(a.tz) })).rejects.toThrow('Issue this invoice')
      await inv.sendInvoice(tx, a, fin)
      await expect(inv.recordPayment(tx, a, fin, { amount: 1104.01, method: 'cash', reference: null, receivedOn: today(a.tz) })).rejects.toThrow('Only $1,104.00')
      await inv.recordPayment(tx, a, fin, { amount: 1000, method: 'cash', reference: null, receivedOn: today(a.tz) })
      let d = await dashboard(tx, a)
      expect(d.owed).toMatchObject({ balance: 404, count: 2 })
      expect(d.cashMonth).toBe(1000)
      expect(d.completed).toMatchObject({ count: 1, revenue: 1300, known: 1, gross: 670 })
      await inv.recordPayment(tx, a, fin, { amount: 104, method: 'check', reference: '7', receivedOn: today(a.tz) })
      await inv.recordPayment(tx, a, dep, { amount: 300, method: 'check', reference: '8', receivedOn: today(a.tz) })
      expect(await stage(tx, leadId)).toBe('paid')
      d = await dashboard(tx, a)
      expect(d.owed.balance).toBe(0); expect(d.cashMonth).toBe(1404)
      expect((await todos(tx, a)).some((t) => t.title.startsWith('Ask Pat Doe'))).toBe(true)
      invoiceToken = i.public_token
    })
    expect((await openInvoice(invoiceToken))!.invoice).toMatchObject({ balance: 0, paid: 1104 })
  })
  it('refuses to void a paid invoice or cancel a finished job', async () => {
    await A(async (tx) => {
      const [i] = await tx`select id from invoices where kind = 'final'`
      await expect(inv.voidInvoice(tx, a, i.id)).rejects.toThrow('has payments')
      await expect(jobs.cancelJob(tx, a, jobId, 'x')).rejects.toThrow('already closed')
    })
  })
})

describe('other paths', () => {
  it('undoes a mistaken approval, revises, and a lost lead closes its proposal', async () => {
    await A(async (tx) => {
      const { leadId } = await crm.createLead(tx, a, { ...person, name: 'Lee Roe', phone: '555-010-9999' })
      const id = await draft(tx, a, leadId)
      await est.sendEstimate(tx, a, id)
      const [o] = await tx`select id from estimate_options where estimate_id = ${id}`
      await est.approveEstimate(tx, a, id, { optionId: o.id, name: 'Lee', method: 'phone' })
      await est.undoApproval(tx, a, id)
      expect(await stage(tx, leadId)).toBe('estimate_sent')
      expect(await tx`select 1 from jobs where estimate_id = ${id}`).toHaveLength(0)
      await est.reviseEstimate(tx, a, id)
      await expect(est.approveEstimate(tx, a, id, { optionId: o.id, name: 'Lee', method: 'online' })).rejects.toThrow('being updated')
      await est.sendEstimate(tx, a, id)
      await crm.loseLead(tx, a, leadId, 'Price', null)
      expect(await stage(tx, leadId)).toBe('lost')
      await expect(est.approveEstimate(tx, a, id, { optionId: o.id, name: 'Lee', method: 'online' })).rejects.toThrow()
      expect((await tx`select revision from estimates where id = ${id}`)[0].revision).toBe(2)
    })
  })
  it('will not approve an expired proposal online', async () => {
    await A(async (tx) => {
      const { leadId } = await crm.createLead(tx, a, { ...person, name: 'Old Quote' })
      const id = await draft(tx, a, leadId)
      await est.sendEstimate(tx, a, id)
      await tx`update estimates set valid_until = ${addDays(today(a.tz), -1)} where id = ${id}`
      const [o] = await tx`select id from estimate_options where estimate_id = ${id}`
      await expect(est.approveEstimate(tx, a, id, { optionId: o.id, name: 'Q', method: 'online' })).rejects.toThrow('expired')
    })
  })
})

describe('tenant isolation', () => {
  it('company B sees none of A, in any table or view', async () => {
    const tables = (await A((tx) => tx<{ t: string }>`select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'org_id' and table_name not in ('sessions','invites')`)).map((r) => r.t)
    expect(tables.length).toBeGreaterThan(25)
    await B(async (tx) => {
      for (const t of tables) {
        const raw = tx as unknown as (s: TemplateStringsArray) => Promise<any[]>
        const rows = await raw(Object.assign([`select org_id from ${t}`], { raw: [] }) as unknown as TemplateStringsArray)
        expect(rows.every((r) => r.org_id === b.orgId), t).toBe(true)
      }
      expect(await tx`select id from organizations`).toHaveLength(1)
      expect(await tx`select id from users`).toHaveLength(1)
    })
  })
  it('B cannot read, change, delete or attach to A’s records even with their ids', async () => {
    const ids = await A(async (tx) => ({ customer: (await tx`select id from customers limit 1`)[0].id, estimate: (await tx`select id from estimates limit 1`)[0].id, job: (await tx`select id from jobs limit 1`)[0].id }))
    await B(async (tx) => {
      await expect(crm.mustCustomer(tx, ids.customer)).rejects.toThrow('no longer exists')
      await expect(est.sendEstimate(tx, b, ids.estimate)).rejects.toThrow('no longer exists')
      await expect(jobs.startJob(tx, b, ids.job)).rejects.toThrow('no longer exists')
      expect(await tx`update customers set name = 'hacked' where id = ${ids.customer} returning 1`).toHaveLength(0)
      expect(await tx`delete from customers where id = ${ids.customer} returning 1`).toHaveLength(0)
    })
    await expect(B((tx) => tx`insert into properties (org_id, customer_id, street) values (${b.orgId}, ${ids.customer}, 'x')`)).rejects.toThrow('foreign key')
    await expect(B((tx) => tx`insert into customers (org_id, name) values (${a.orgId}, 'x')`)).rejects.toThrow('row-level security')
    await expect(B((tx) => tx`insert into memberships (org_id, user_id, role) values (${a.orgId}, ${b.userId}, 'owner')`)).rejects.toThrow('row-level security')
  })
  it('without a company in context, nothing is visible', async () => {
    await withoutOrg(async (tx) => {
      for (const n of [await tx`select 1 from customers`, await tx`select 1 from users`, await tx`select 1 from sessions`, await tx`select 1 from organizations`]) expect(n).toHaveLength(0)
      await expect(tx`select 1 from auth_attempts`).rejects.toThrow('permission denied')
    })
  })
  it('sessions resolve only while the member still belongs', async () => {
    const hash = newToken()
    await A((tx) => tx`insert into sessions (token_hash, user_id, org_id, expires_at) values (${hash}, ${a.userId}, ${a.orgId}, now() + interval '1 hour')`)
    expect(await withoutOrg((tx) => tx`select * from auth_session(${hash})`)).toHaveLength(1)
    await expect(A((tx) => tx`insert into sessions (token_hash, user_id, org_id, expires_at) values ('x', ${b.userId}, ${a.orgId}, now())`)).rejects.toThrow('row-level security')
  })
})

describe('demo sandbox', () => {
  it('builds a full sample company through the same services', async () => {
    process.env.DEMO_MODE = '1'
    const { openDemo } = await import('@/server/demo')
    const d = await openDemo(newToken())
    await withOrg(d.orgId, d.userId, async (tx) => {
      const c = { ...d, tz: 'America/Chicago' }
      const s = await dashboard(tx, c)
      expect(Object.keys(s.stages).sort()).toEqual(expect.arrayContaining(['approved', 'contacted', 'estimate_sent', 'lost', 'new', 'scheduled']))
      expect((await todos(tx, c)).length).toBeGreaterThan(5)
    })
    delete process.env.DEMO_MODE
    await expect(openDemo('x')).rejects.toThrow('off')
  })
})
