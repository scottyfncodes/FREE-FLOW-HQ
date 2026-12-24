import 'server-only'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { assemble, lineFromProduct, type Line, type Measurements } from '@/lib/calc'
import { hashSecret, newToken } from '@/lib/crypto'
import { json, withOrg, withoutOrg, type Tx } from '@/lib/db'
import { STARTER_COLORS, starterProducts } from '@/lib/domain'
import { addDays, today } from '@/lib/format'
import { deleteFiles, putFile } from '@/lib/storage'
import * as crm from './customers'
import * as est from './estimates'
import * as inv from './invoices'
import * as jobs from './jobs'
import { applyBrand, createOrganization, log } from './org'

/**
 * DEMO DEPLOYMENT ONLY. Every person, address and price here is made up.
 * Each visitor gets a private sandbox that is swept away after two days.
 * Only reachable when DEMO_MODE=1, which production never sets.
 */
export async function openDemo(seed: string) {
  if (process.env.DEMO_MODE !== '1') throw new Error('demo mode is off')
  await withoutOrg(async (tx) => tx<{ demo_sweep: string }>`select demo_sweep()`).then((r) => deleteFiles(r.map((x) => x.demo_sweep))).catch((e) => console.error('demo sweep', e))
  const pw = await hashSecret(newToken())
  const [{ id: userId }] = await withoutOrg((tx) => tx<{ id: string }>`select auth_create_user(${`demo-${seed.toLowerCase()}@example.com`}, 'Demo owner', ${pw}, null) as id`)
  const tz = 'America/Chicago'
  const orgId = await createOrganization({ name: 'Free Flow Gutters (demo)', tz, userId, demo: true })
  await withOrg(orgId, userId, async (tx) => { await applyBrand(tx, orgId, 'free-flow-gutters'); await fill(tx, { orgId, userId, tz }) })
  return { userId, orgId }
}

const COST: Record<string, [cost: number, price: number, labor?: number, pack?: number]> = {
  '5"|gutter': [1.85, 11, 2.4, 1], '6"|gutter': [2.6, 14.5, 2.75, 1], '5"|inside_corner': [7.4, 24], '6"|inside_corner': [9.8, 29], '5"|outside_corner': [7.4, 24], '6"|outside_corner': [9.8, 29],
  '5"|end_cap': [1.1, 6], '6"|end_cap': [1.45, 7.5], '5"|hanger': [0.42, 0, undefined, 100], '6"|hanger': [0.55, 0, undefined, 100], '5"|guard': [2.95, 9.5, 1.1, 4], '6"|guard': [3.4, 11, 1.2, 4],
  '2×3"|downspout': [1.7, 10, 1.9, 10], '3×4"|downspout': [2.35, 12.5, 2.1, 10], '2×3"|elbow': [2.1, 9], '3×4"|elbow': [2.9, 11],
}

async function fill(tx: Tx, c: { orgId: string; userId: string; tz: string }) {
  const now = today(c.tz)
  const at = (days: number, h = 15) => new Date(Date.parse(`${addDays(now, days)}T${String(h).padStart(2, '0')}:20:00Z`))
  await tx`update business_settings set phone = '(555) 010-0142', email = 'hello@example.com', address = '100 Sample Street, Demo City', service_area = 'Demo City and nearby towns', review_url = 'https://example.com/review', deposit_pct = 30, invoice_due_days = 7,
    proposal_intro = 'Thank you for having us out. Here is what we recommend for your home, with everything measured on site.',
    estimate_terms = ${'Price includes materials, labor and cleanup.\nDeposit due on approval, balance due on completion.\nHidden wood damage found during the work is quoted separately before we go on.'},
    warranty = 'Demo text: your own warranty wording goes here.', payment_instructions = 'Demo text: how customers should pay you goes here.'`
  await tx`update pricing_settings set labor_rate = 32, material_markup_pct = 45, labor_markup_pct = 45, overhead_pct = 12, waste_pct = 5, target_margin_pct = 45, min_job_price = 400, difficulties = ${json([{ name: 'Second story', pct: 20 }, { name: 'Steep or hard access', pct: 15 }])}`
  for (const [i, [name, hex]] of STARTER_COLORS.entries()) await tx`insert into colors (org_id, name, hex, sort) values (${c.orgId}, ${name}, ${hex}, ${i})`
  const book = starterProducts({ material: 'Aluminum', gutters: ['K-style|5"', 'K-style|6"'], downspouts: ['Rectangular|2×3"', 'Rectangular|3×4"'], guard: true, removal: true })
  for (const [i, p] of book.entries()) {
    const [cost, price, labor, pack] = p.category === 'outlet' ? [2.2, 8] : p.category === 'removal' ? [0.35, 2, 0.75] : COST[`${p.size}|${p.category}`]
    await tx`insert into products (org_id, category, name, profile, material, size, unit, calc_basis, calc_every, supplier, unit_cost, cost_updated_at, pack_size, price_method, unit_price, labor_method, labor_value, sort)
      values (${c.orgId}, ${p.category}, ${p.name}, ${p.profile}, ${p.material}, ${p.size}, ${p.unit}, ${p.basis}, ${p.category === 'hanger' ? 2 : p.every}, 'Sample Supply Co.', ${cost}, now(), ${pack && pack > 1 ? pack : null}, 'set', ${price}, ${labor ? 'piece' : 'none'}, ${labor ?? null}, ${i})`
  }
  await tx`insert into crews (org_id, name, members) values (${c.orgId}, 'Second crew', 'Sample helper')`
  const products = await est.products(tx)
  const pick = (cat: string, size: string) => products.find((p) => p.category === cat && p.size === size)!.id

  const person = async (name: string, phone: string, street: string, source: string, need: string, daysAgo: number, extra: Partial<Record<'referredBy' | 'followUpOn', string>> = {}) => {
    const r = await crm.createLead(tx, c, { customerId: null, propertyId: null, name, phone, email: `${name.toLowerCase().split(' ')[0]}@example.com`, street, city: 'Demo City', state: null, zip: '00000', source, need, referredBy: extra.referredBy ?? null, followUpOn: extra.followUpOn ?? null })
    await tx`update leads set created_at = ${at(-daysAgo)} where id = ${r.leadId}`
    await tx`update customers set created_at = ${at(-daysAgo)} where id = ${r.customerId}`
    await tx`update activities set occurred_at = ${at(-daysAgo)} where customer_id = ${r.customerId}`
    return r
  }
  const measure = (runs: [string, number][], drops: [number, number], inside: number, outside: number, caps: number, guard = 0, removal = 0, hard = false): Measurements => ({
    runs: runs.map(([label, feet]) => ({ id: randomUUID(), label, feet })), drops: [{ id: randomUUID(), label: 'Downspouts', count: drops[0], feet: drops[1] }], insideCorners: inside, outsideCorners: outside, endCaps: caps,
    outlets: drops[0], elbows: drops[0] * 3, guardFeet: guard, removalFeet: removal, difficulties: hard ? [{ name: 'Second story', pct: 20 }] : [], notes: '',
  })
  const option = (name: string, description: string, size: '5"' | '6"', guard: boolean, m: Measurements, color: [string, string], recommended = false): est.OptionDoc => {
    const sel = { gutterId: pick('gutter', size), downspoutId: pick('downspout', size === '5"' ? '2×3"' : '3×4"'), guardId: guard ? pick('guard', size) : null }
    const lines: Line[] = assemble(products, sel, guard ? m : { ...m, guardFeet: 0 }).parts.map((p) => lineFromProduct(p, randomUUID()))
    return { id: randomUUID(), name, description, recommended, ...sel, colorName: color[0], colorHex: color[1], discount: { type: 'none', value: 0 }, lines }
  }
  const quote = async (leadId: string, title: string, m: Measurements, options: est.OptionDoc[], sentDaysAgo: number | null) => {
    const id = await est.createEstimate(tx, c, { leadId })
    const doc = await est.readDoc(tx, await est.getEstimate(tx, id))
    await est.saveDoc(tx, c, { ...doc, title, measurements: m, options })
    if (sentDaysAgo !== null) {
      await est.sendEstimate(tx, c, id)
      await tx`update estimates set sent_at = ${at(-sentDaysAgo)}, created_at = ${at(-sentDaysAgo - 1)}, valid_until = ${addDays(now, 30 - sentDaysAgo)} where id = ${id}`
      await tx`update activities set occurred_at = ${at(-sentDaysAgo)} where estimate_id = ${id}`
    }
    return id
  }
  const sell = async (estimateId: string, name: string, daysAgo: number) => {
    const [o] = await tx`select id from estimate_options where estimate_id = ${estimateId} order by recommended desc, sort limit 1`
    const jobId = await est.approveEstimate(tx, c, estimateId, { optionId: o.id, name, method: 'in_person' })
    await tx`update estimates set approved_at = ${at(-daysAgo)} where id = ${estimateId}`
    await tx`update jobs set created_at = ${at(-daysAgo)} where id = ${jobId}`
    await tx`update activities set occurred_at = ${at(-daysAgo)} where customer_id = (select customer_id from jobs where id = ${jobId}) and occurred_at > now() - interval '1 hour'`
    return jobId
  }
  const white: [string, string] = ['White', '#F4F4F0'], bronze: [string, string] = ['Bronze', '#3C332B'], charcoal: [string, string] = ['Charcoal', '#4A4E51'], clay: [string, string] = ['Clay', '#B8A88F']

  // Finished work over the past months, with real recorded costs so the profit figures mean something.
  const past: [string, string, string, number, Measurements, '5"' | '6"', [string, string], number, number, number][] = [
    ['Dana Whitfield', '14 Sample Oak Lane', 'Referral', 158, measure([['Front', 48], ['Back', 52]], [4, 10], 0, 2, 4, 0, 100), '5"', white, 1.02, 11, 0],
    ['Luis Ortega', '902 Example Ridge', 'Google', 124, measure([['Front', 60], ['Back', 64], ['Garage', 24]], [6, 12], 2, 4, 4, 0, 148, true), '6"', bronze, 1.08, 19, 85],
    ['Priya Raman', '37 Placeholder Court', 'Yard sign', 92, measure([['Front', 44], ['Back', 40]], [4, 11], 1, 1, 4), '5"', charcoal, 0.98, 8.5, 0],
    ['Marcus Bell', '221 Demo Hollow', 'Google', 57, measure([['All sides', 186]], [7, 12], 3, 5, 2, 0, 186, true), '6"', clay, 1.05, 24, 140],
    ['Joan Fischer', '8 Sample Mill Road', 'Repeat customer', 26, measure([['Front', 38], ['Porch', 18]], [3, 10], 1, 2, 4, 0, 56), '5"', white, 1, 6.5, 0],
  ]
  for (const [name, street, source, ago, m, size, color, over, hours, extra] of past) {
    const l = await person(name, `(555) 010-0${100 + ago}`, street, source, 'Replace old gutters', ago + 14, source === 'Referral' ? { referredBy: 'Joan Fischer' } : {})
    const e = await quote(l.leadId, 'Gutter replacement', m, [option('Full replacement', 'New seamless gutters and downspouts, old ones hauled away.', size, false, m, color)], ago + 10)
    const j = await sell(e, name, ago + 7)
    await jobs.scheduleJob(tx, c, j, { start: addDays(now, -ago), end: null, time: '08:00', crewId: null, instructions: null })
    await jobs.startJob(tx, c, j)
    await tx`update job_materials set actual_qty = round(planned_qty * ${over}::numeric, 1), actual_unit_cost = planned_unit_cost where job_id = ${j}`
    await tx`insert into job_labor (org_id, job_id, worker, worked_on, hours, hourly_cost, amount) values (${c.orgId}, ${j}, 'Main crew', ${addDays(now, -ago)}, ${hours}, 32, ${hours * 32})`
    if (extra) await tx`insert into job_expenses (org_id, job_id, category, description, amount, spent_on) values (${c.orgId}, ${j}, 'equipment', 'Lift rental', ${extra}, ${addDays(now, -ago)})`
    await jobs.completeJob(tx, c, j, { notes: null, signoff: name })
    await tx`update jobs set completed_at = ${at(-ago, 21)}, started_at = ${at(-ago, 13)}, review_requested_at = ${ago > 30 ? at(-ago + 2) : null} where id = ${j}`
    const i = await inv.createInvoice(tx, c, j, { kind: 'final' })
    await inv.sendInvoice(tx, c, i)
    const [{ total }] = await tx`update invoices set issued_on = ${addDays(now, -ago)}, due_on = ${addDays(now, -ago + 7)}, sent_at = ${at(-ago)} where id = ${i} returning total`
    await inv.recordPayment(tx, c, i, { amount: total, method: 'check', reference: null, receivedOn: addDays(now, -ago + 4) })
  }

  // Finished, but the balance is late.
  const kim = await person('Harper Kim', '(555) 010-0177', '510 Example Terrace', 'Facebook', 'Gutters overflow at the back corner', 40)
  const kimM = measure([['Back', 46], ['Side', 22]], [3, 11], 1, 1, 2, 68, 68)
  const kimJob = await sell(await quote(kim.leadId, 'Back and side gutters with guards', kimM, [option('6-inch with guards', 'Larger gutters with guards for the tree side.', '6"', true, kimM, charcoal, true)], 34), 'Harper Kim', 31)
  await jobs.scheduleJob(tx, c, kimJob, { start: addDays(now, -16), end: null, time: '08:30', crewId: null, instructions: null })
  await jobs.startJob(tx, c, kimJob); await jobs.completeJob(tx, c, kimJob, { notes: 'Added a splash block at the back corner.', signoff: 'Harper Kim' })
  await tx`update jobs set started_at = ${at(-16, 13)}, completed_at = ${at(-15, 21)} where id = ${kimJob}`
  const kimInv = await inv.createInvoice(tx, c, kimJob, { kind: 'final' }); await inv.sendInvoice(tx, c, kimInv)
  await tx`update invoices set issued_on = ${addDays(now, -15)}, due_on = ${addDays(now, -8)} where id = ${kimInv}`

  // Today’s install, with a paid deposit.
  const reed = await person('Tom Reed', '(555) 010-0119', '66 Placeholder Avenue', 'Google', 'New gutters all round, second story', 21)
  const reedM = measure([['Front', 56], ['Back', 58], ['Garage', 22]], [5, 18], 1, 4, 4, 0, 136, true)
  const reedJob = await sell(await quote(reed.leadId, 'Whole-house gutters', reedM, [option('6-inch whole house', 'Seamless 6-inch gutters with oversized downspouts.', '6"', false, reedM, bronze, true)], 16), 'Tom Reed', 12)
  await jobs.scheduleJob(tx, c, reedJob, { start: now, end: null, time: '08:00', crewId: null, instructions: 'Dog in the back yard, call before opening the gate. Ladder access on the left side only.' })
  const [{ contract_total }] = await tx`select contract_total from jobs where id = ${reedJob}`
  const dep = await inv.createInvoice(tx, c, reedJob, { kind: 'deposit', amount: Math.round(contract_total * 30) / 100, description: 'Deposit (30%)' }); await inv.sendInvoice(tx, c, dep)
  const [{ total: depTotal }] = await tx`select total from invoices where id = ${dep}`
  await tx`update invoices set issued_on = ${addDays(now, -11)}, due_on = ${addDays(now, -4)} where id = ${dep}`
  await inv.recordPayment(tx, c, dep, { amount: depTotal, method: 'check', reference: '1042', receivedOn: addDays(now, -5) })

  // Scheduled later, and approved but not on the calendar yet.
  const cole = await person('Nadia Cole', '(555) 010-0126', '19 Sample Orchard Way', 'Referral', 'Gutters and guards', 18, { referredBy: 'Dana Whitfield' })
  const coleM = measure([['Front', 40], ['Back', 44]], [4, 10], 0, 2, 4, 84, 84)
  const coleJob = await sell(await quote(cole.leadId, 'Gutters with guards', coleM, [option('5-inch with guards', 'Seamless gutters with full guard coverage.', '5"', true, coleM, white, true)], 13), 'Nadia Cole', 8)
  await jobs.scheduleJob(tx, c, coleJob, { start: addDays(now, 5), end: addDays(now, 6), time: '09:00', crewId: null, instructions: null })
  const grant = await person('Eli Grant', '(555) 010-0133', '73 Demo Creek Drive', 'Yard sign', 'Front gutters are pulling away', 9)
  const grantM = measure([['Front', 52]], [2, 11], 0, 1, 3, 0, 52)
  await sell(await quote(grant.leadId, 'Front gutters', grantM, [option('Front replacement', 'New front run and downspouts.', '5"', false, grantM, white, true)], 6), 'Eli Grant', 1)

  // Proposals out: one opened with three options and a visual, one unopened.
  const vega = await person('Sofia Vega', '(555) 010-0151', '340 Example Heights', 'Google', 'Wants black or bronze, asked about guards', 10)
  const vegaM = measure([['Front', 54], ['Back', 50], ['Porch', 16]], [5, 11], 2, 3, 4, 120, 120)
  const vegaE = await quote(vega.leadId, 'Whole-house gutters', vegaM, [
    option('Essential', '5-inch seamless gutters and new downspouts.', '5"', false, vegaM, charcoal),
    option('High-flow', '6-inch gutters and oversized downspouts, better for the steep front roof.', '6"', false, vegaM, charcoal, true),
    option('High-flow with guards', 'Everything in High-flow, plus guards on every run.', '6"', true, vegaM, charcoal),
  ], 5)
  await tx`update estimates set status = 'viewed', viewed_at = ${at(-4)} where id = ${vegaE}`
  const abbott = await person('Ray Abbott', '(555) 010-0164', '5 Placeholder Point', 'Facebook', 'Garage only', 7)
  const abbottM = measure([['Garage', 44]], [2, 9], 0, 0, 4)
  await quote(abbott.leadId, 'Garage gutters', abbottM, [option('Garage gutters', 'Both eaves on the garage.', '5"', false, abbottM, white)], 1)

  // New and in conversation, plus one that got away.
  await person('Grace Lindqvist', '(555) 010-0188', '88 Sample Harbor Street', 'Google', 'Water coming over the front door', 0)
  const hall = await person('Omar Hall', '(555) 010-0190', '412 Demo Prairie Lane', 'Yard sign', 'New build, needs gutters by spring', 4, { followUpOn: now })
  await crm.markContacted(tx, hall.leadId)
  await tx`insert into tasks (org_id, customer_id, lead_id, kind, title, due_on, due_time) values (${c.orgId}, ${hall.customerId}, ${hall.leadId}, 'visit', 'Measure at Omar’s new build', ${addDays(now, 2)}, '16:30')`
  const lost = await person('Beth Nolan', '(555) 010-0107', '27 Example Bend', 'Facebook', 'Price check', 45)
  await quote(lost.leadId, 'Gutter replacement', grantM, [option('Replacement', '', '5"', false, grantM, white)], 40)
  await crm.loseLead(tx, c, lost.leadId, 'Price', null)
  await tx`update activities set occurred_at = ${at(-31)} where lead_id = ${lost.leadId} and body like 'Marked lost%'`
  const monroe = await person('Iris Monroe', '(555) 010-0171', '64 Example Terrace', 'Google', 'Gutters for the new porch and garage', 3)
  await crm.markContacted(tx, monroe.leadId)
  const monroeM = measure([['Porch', 28], ['Garage', 36]], [3, 10], 0, 1, 4)
  await quote(monroe.leadId, 'Porch and garage gutters', monroeM, [option('Seamless 5-inch', 'Both runs, with a downspout at each corner.', '5"', false, monroeM, charcoal)], null)

  // The services stamp history with the present, so put each event on the day it stands for.
  await tx`update activities a set occurred_at = case when a.body like 'Scheduled%' then j.created_at + interval '1 hour' when a.body like 'Work started%' then j.started_at when a.body like 'Job completed%' then j.completed_at else a.occurred_at end
    from jobs j where a.job_id = j.id and a.occurred_at > now() - interval '1 hour' and coalesce(j.started_at, now()) <= now()`
  await tx`update activities a set occurred_at = i.issued_on + time '22:00' from invoices i where a.invoice_id = i.id and a.body like 'Invoice%'`
  await tx`update activities a set occurred_at = p.received_on + time '22:30' from payments p where a.invoice_id = p.invoice_id and a.body like 'Payment%'`

  // GutterVision sample.
  const photo = await readFile(path.join(process.cwd(), 'db/demo/house.jpg')).catch(() => null)
  if (photo) {
    const key = `${c.orgId}/${randomUUID()}.jpg`
    await putFile(key, photo, 'image/jpeg')
    const [f] = await tx`insert into files (org_id, storage_key, name, mime, size, kind, customer_id) values (${c.orgId}, ${key}, 'Sample house.jpg', 'image/jpeg', ${photo.length}, 'vision', ${vega.customerId}) returning id`
    const g = (points: [number, number][], w0 = 0.017, w1 = w0, kind = 'gutter') => ({ id: randomUUID(), kind, points, w0, w1 })
    await tx`insert into visuals (org_id, customer_id, estimate_id, file_id, name, lines, looks) values (${c.orgId}, ${vega.customerId}, ${vegaE}, ${f.id}, 'Front of the house', ${json(HOUSE_LINES.map(([kind, pts, w]) => g(pts, w, w, kind)))},
      ${json([['Charcoal', '#4A4E51'], ['Bronze', '#3C332B'], ['White', '#F4F4F0']].map(([name, hex]) => ({ id: randomUUID(), name, hex, profile: 'k', guard: false })))})`
  }
  await log(tx, c, { customerId: vega.customerId, leadId: vega.leadId, estimateId: vegaE, kind: 'call', body: 'Asked whether bronze matches the front door. Sent the color preview.', at: at(-4, 18).toISOString() })
}

/** Traced over db/demo/house.jpg. */
const HOUSE_LINES: ['gutter' | 'downspout', [number, number][], number][] = [
  ['gutter', [[0.0885, 0.4475], [0.5635, 0.4475]], 0.0165],
  ['gutter', [[0.5865, 0.5935], [0.9365, 0.5935]], 0.0165],
  ['downspout', [[0.1125, 0.462], [0.1125, 0.826]], 0.0125],
  ['downspout', [[0.9115, 0.608], [0.9115, 0.826]], 0.0125],
]
