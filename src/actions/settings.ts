'use server'
import { z } from 'zod'
import { action } from '@/lib/action'
import { checkSecret, hashSecret, newToken, normalizeCode, recoveryCode, sha256 } from '@/lib/crypto'
import { json } from '@/lib/db'
import { STARTER_COLORS, STARTER_DOWNSPOUTS, STARTER_GUTTERS, STARTER_MATERIALS, TEMPLATE_KINDS, isStarterOption, starterProducts, type TemplateKind } from '@/lib/domain'
import { bool, hex, id, num, optEmail, optId, optNum, optPhone, optText, optUrl, text } from '@/lib/fields'
import { Problem } from '@/lib/problem'
import { origin } from '@/lib/session'

const list = z.preprocess((v) => (typeof v === 'string' ? v.split('\n').map((s) => s.trim()).filter(Boolean) : v), z.array(z.string().max(60)).min(1, 'Keep at least one').max(30))

export const saveBusiness = action('owner', z.object({ name: text(120, 'Business name'), phone: optPhone, email: optEmail, website: optUrl, address: optText(300), licenseNumber: optText(80), serviceArea: optText(500), reviewUrl: optUrl, brandColor: hex, timezone: z.string().max(60) }), async (tx, v, c) => {
  try { new Intl.DateTimeFormat('en', { timeZone: v.timezone }) } catch { throw new Problem('Pick a time zone.', { timezone: 'Not a time zone' }) }
  await tx`update organizations set name = ${v.name}, timezone = ${v.timezone} where id = ${c.orgId}`
  await tx`update business_settings set phone = ${v.phone}, email = ${v.email}, website = ${v.website}, address = ${v.address}, license_number = ${v.licenseNumber}, service_area = ${v.serviceArea}, review_url = ${v.reviewUrl}, brand_color = ${v.brandColor}`
  return { message: 'Business details saved' }
})
export const setLogo = action('owner', z.object({ fileId: optId }), async (tx, v) => { await tx`update business_settings set logo_file_id = ${v.fileId}`; return { message: v.fileId ? 'Logo updated' : 'Logo removed' } })
export const saveProposalSettings = action('owner', z.object({ intro: optText(4000), terms: optText(12000), warranty: optText(4000), validDays: num(1, 365, 'Days'), depositPct: optNum(0, 100), showLinePrices: bool, followupDays: num(1, 60, 'Days'), dueDays: num(0, 180, 'Days'), paymentInstructions: optText(2000), leadSources: list, lostReasons: list }), async (tx, v) => {
  await tx`update business_settings set proposal_intro = ${v.intro}, estimate_terms = ${v.terms}, warranty = ${v.warranty}, estimate_valid_days = ${Math.round(v.validDays)}, deposit_pct = ${v.depositPct}, show_line_prices = ${v.showLinePrices},
    followup_days = ${Math.round(v.followupDays)}, invoice_due_days = ${Math.round(v.dueDays)}, payment_instructions = ${v.paymentInstructions}, lead_sources = ${v.leadSources}, lost_reasons = ${v.lostReasons}`
  return { message: 'Saved. New estimates and invoices will use this.' }
})

export const saveRates = action('office', z.object({ laborRate: optNum(0, 10000), materialMarkupPct: optNum(0, 10000), laborMarkupPct: optNum(0, 10000), overheadPct: optNum(0, 1000), wastePct: optNum(0, 100), targetMarginPct: optNum(0, 99), taxRatePct: optNum(0, 50), minJobPrice: optNum(0, 1000000),
  diffName: z.array(z.string().max(60)).default([]), diffPct: z.array(z.string().max(12)).default([]) }), async (tx, v) => {
  const difficulties = v.diffName.map((n, i) => ({ name: n.trim(), pct: Number(v.diffPct[i]) })).filter((d) => d.name)
  if (difficulties.some((d, i) => !v.diffPct[i]?.trim() || Number.isNaN(d.pct) || d.pct < -90 || d.pct > 500)) throw new Problem('Give every labor adjustment a percentage between -90 and 500.')
  await tx`update pricing_settings set labor_rate = ${v.laborRate}, material_markup_pct = ${v.materialMarkupPct}, labor_markup_pct = ${v.laborMarkupPct}, overhead_pct = ${v.overheadPct}, waste_pct = ${v.wastePct},
    target_margin_pct = ${v.targetMarginPct}, tax_rate_pct = ${v.taxRatePct}, min_job_price = ${v.minJobPrice}, difficulties = ${json(difficulties)}, updated_at = now()`
  return { message: 'Rates saved. New estimates will use them.' }
})

const productSchema = z.object({
  id: optId, category: z.enum(['gutter', 'downspout', 'elbow', 'inside_corner', 'outside_corner', 'end_cap', 'outlet', 'hanger', 'guard', 'accessory', 'removal']),
  name: text(120, 'Name'), description: optText(1000), profile: optText(40), material: optText(40), size: optText(20), unit: z.enum(['ft', 'each']), supplier: optText(80), sku: optText(60),
  unitCost: optNum(0, 1000000), packSize: optNum(0.01, 100000), wastePct: optNum(0, 100), priceMethod: z.enum(['set', 'markup']), unitPrice: optNum(0, 1000000), markupPct: optNum(0, 10000),
  laborMethod: z.enum(['none', 'time', 'piece']), laborValue: optNum(0, 100000),
  basis: z.enum(['gutter_ft', 'downspout_ft', 'downspout_count', 'inside_corners', 'outside_corners', 'corners', 'end_caps', 'outlets', 'elbows', 'guard_ft', 'removal_ft', 'job', 'manual']),
  calcUnits: num(0.001, 10000, 'Quantity'), calcEvery: optNum(0.001, 10000), autoInclude: bool, taxable: bool,
})
export const saveProduct = action('office', productSchema, async (tx, v, c) => {
  if (v.id) {
    await tx`update products set category = ${v.category}, name = ${v.name}, description = ${v.description}, profile = ${v.profile}, material = ${v.material}, size = ${v.size}, unit = ${v.unit}, supplier = ${v.supplier}, sku = ${v.sku},
      cost_updated_at = case when unit_cost is distinct from ${v.unitCost}::numeric then now() else cost_updated_at end, unit_cost = ${v.unitCost}, pack_size = ${v.packSize}, waste_pct = ${v.wastePct}, price_method = ${v.priceMethod}, unit_price = ${v.unitPrice}, markup_pct = ${v.markupPct},
      labor_method = ${v.laborMethod}, labor_value = ${v.laborMethod === 'none' ? null : v.laborValue}, calc_basis = ${v.basis}, calc_units = ${v.calcUnits}, calc_every = ${v.calcEvery}, auto_include = ${v.autoInclude}, taxable = ${v.taxable} where id = ${v.id}`
    return { message: 'Item saved', redirect: '/pricebook' }
  }
  await tx`insert into products (org_id, category, name, description, profile, material, size, unit, supplier, sku, unit_cost, cost_updated_at, pack_size, waste_pct, price_method, unit_price, markup_pct, labor_method, labor_value, calc_basis, calc_units, calc_every, auto_include, taxable)
    values (${c.orgId}, ${v.category}, ${v.name}, ${v.description}, ${v.profile}, ${v.material}, ${v.size}, ${v.unit}, ${v.supplier}, ${v.sku}, ${v.unitCost}, ${v.unitCost === null ? null : new Date()}, ${v.packSize}, ${v.wastePct}, ${v.priceMethod}, ${v.unitPrice}, ${v.markupPct},
      ${v.laborMethod}, ${v.laborMethod === 'none' ? null : v.laborValue}, ${v.basis}, ${v.calcUnits}, ${v.calcEvery}, ${v.autoInclude}, ${v.taxable})`
  return { message: 'Added to your price book', redirect: '/pricebook' }
})
export const archiveProduct = action('office', z.object({ id, restore: z.boolean().optional() }), async (tx, v) => { await tx`update products set active = ${!!v.restore} where id = ${v.id}`; return { message: v.restore ? 'Item restored' : 'Item removed from the price book', redirect: '/pricebook' } })

/** The fast price list: many costs and prices in one save. */
export const savePrices = action('office', z.object({ rows: z.array(z.object({ id, unitCost: optNum(0, 1000000), unitPrice: optNum(0, 1000000), laborValue: optNum(0, 100000), calcEvery: optNum(0.001, 10000) })).max(500) }), async (tx, v) => {
  await tx`update products p set cost_updated_at = case when p.unit_cost is distinct from x.unit_cost then now() else p.cost_updated_at end, unit_cost = x.unit_cost, unit_price = x.unit_price,
      labor_value = case when p.labor_method = 'none' then null else x.labor_value end, calc_every = case when p.calc_basis = 'manual' then p.calc_every else x.calc_every end
    from jsonb_to_recordset(${json(v.rows.map((r) => ({ id: r.id, unit_cost: r.unitCost, unit_price: r.unitPrice, labor_value: r.laborValue, calc_every: r.calcEvery })))}::jsonb) as x(id uuid, unit_cost numeric, unit_price numeric, labor_value numeric, calc_every numeric) where p.id = x.id`
  return { message: 'Price list saved' }
})
export const adjustCosts = action('office', z.object({ ids: z.array(id).min(1, 'Nothing selected').max(500), pct: num(-90, 500, 'Percent'), field: z.enum(['cost', 'price']) }), async (tx, v) => {
  const f = 1 + v.pct / 100
  const r = v.field === 'cost' ? await tx`update products set unit_cost = round(unit_cost * ${f}::numeric, 4), cost_updated_at = now() where id = any(${v.ids}) and unit_cost is not null returning 1` : await tx`update products set unit_price = round(unit_price * ${f}::numeric, 2) where id = any(${v.ids}) and unit_price is not null returning 1`
  return { message: `${r.length} ${v.field === 'cost' ? 'costs' : 'prices'} changed by ${v.pct}%` }
})
export const addStarter = action('office', z.object({ material: z.enum(STARTER_MATERIALS), gutters: z.array(z.string()).default([]), downspouts: z.array(z.string()).default([]), guard: bool, removal: bool, colors: bool }), async (tx, v, c) => {
  const gutters = v.gutters.filter((g) => isStarterOption(STARTER_GUTTERS, g)), downspouts = v.downspouts.filter((d) => isStarterOption(STARTER_DOWNSPOUTS, d))
  if (!gutters.length && !downspouts.length) throw new Problem('Pick at least one gutter or downspout you install.')
  let n = 0
  for (const [i, p] of starterProducts({ ...v, gutters, downspouts }).entries()) {
    const r = await tx`insert into products (org_id, category, name, profile, material, size, unit, calc_basis, calc_every, labor_method, sort)
      select ${c.orgId}, ${p.category}, ${p.name}, ${p.profile}, ${p.material}, ${p.size}, ${p.unit}, ${p.basis}, ${p.every}, ${['gutter', 'downspout', 'guard', 'removal'].includes(p.category) ? 'piece' : 'none'}, ${i}
      where not exists (select 1 from products where name = ${p.name}::text and material is not distinct from ${p.material}::text) returning 1`
    n += r.length
  }
  if (v.colors) for (const [i, [name, h]] of STARTER_COLORS.entries()) await tx`insert into colors (org_id, name, hex, sort) values (${c.orgId}, ${name}, ${h}, ${i}) on conflict (org_id, name) do nothing`
  return { message: `${n} items added. Now fill in your costs and prices.`, redirect: '/pricebook/prices' }
})
export const saveColor = action('office', z.object({ id: optId, name: text(60, 'Name'), hex }), async (tx, v, c) => {
  if (v.id) await tx`update colors set name = ${v.name}, hex = ${v.hex} where id = ${v.id}`
  else await tx`insert into colors (org_id, name, hex, sort) values (${c.orgId}, ${v.name}, ${v.hex}, 99) on conflict (org_id, name) do update set hex = excluded.hex, active = true`
  return { message: 'Color saved' }
})
export const removeColor = action('office', z.object({ id }), async (tx, v) => { await tx`delete from colors where id = ${v.id}`; return { message: 'Color removed' } })

export const saveTemplate = action('office', z.object({ id: optId, kind: z.enum(TEMPLATE_KINDS.map(([k]) => k) as [TemplateKind, ...TemplateKind[]]), name: text(80, 'Name'), subject: z.string().trim().max(200), body: text(4000, 'Message') }), async (tx, v, c) => {
  if (v.id) await tx`update message_templates set kind = ${v.kind}, name = ${v.name}, subject = ${v.subject}, body = ${v.body} where id = ${v.id}`
  else await tx`insert into message_templates (org_id, kind, name, subject, body, sort) values (${c.orgId}, ${v.kind}, ${v.name}, ${v.subject}, ${v.body}, 99)`
  return { message: 'Template saved' }
})
export const deleteTemplate = action('office', z.object({ id }), async (tx, v) => { await tx`delete from message_templates where id = ${v.id}`; return { message: 'Template deleted' } })
export const saveCrew = action('office', z.object({ id: optId, name: text(60, 'Crew name'), members: optText(300) }), async (tx, v, c) => {
  if (v.id) await tx`update crews set name = ${v.name}, members = ${v.members} where id = ${v.id}`
  else await tx`insert into crews (org_id, name, members) values (${c.orgId}, ${v.name}, ${v.members}) on conflict (org_id, name) do update set active = true, members = excluded.members`
  return { message: 'Crew saved' }
})
export const removeCrew = action('office', z.object({ id }), async (tx, v) => { await tx`update crews set active = false where id = ${v.id}`; return { message: 'Crew removed' } })

export const inviteMember = action('owner', z.object({ role: z.enum(['office', 'crew']) }), async (tx, v, c) => {
  const token = newToken()
  await tx`insert into invites (token_hash, kind, org_id, role, expires_at) values (${sha256(token)}, 'member', ${c.orgId}, ${v.role}, now() + interval '7 days')`
  return { data: { url: `${await origin()}/join/${token}` } }
}, { quiet: true })
export const removeMember = action('owner', z.object({ userId: id }), async (tx, v, c) => {
  if (v.userId === c.userId) throw new Problem('You can’t remove yourself.')
  await tx`delete from memberships where org_id = ${c.orgId} and user_id = ${v.userId}`
  return { message: 'Access removed' }
})
export const changePassword = action('crew', z.object({ current: z.string().min(1, 'Enter your current password').max(200), password: z.string().min(10, 'Use at least 10 characters').max(200) }), async (tx, v, c) => {
  const [u] = await tx`select password_hash from users where id = ${c.userId}`
  if (!(await checkSecret(v.current, u.password_hash))) throw new Problem('That isn’t your current password.', { current: 'Doesn’t match' })
  await tx`update users set password_hash = ${await hashSecret(v.password)} where id = ${c.userId}`
  return { message: 'Password changed' }
})
export const newRecoveryCode = action('crew', z.object({}), async (tx, _v, c) => {
  const code = recoveryCode()
  await tx`update users set recovery_hash = ${await hashSecret(normalizeCode(code))} where id = ${c.userId}`
  return { data: { code } }
}, { quiet: true })
