/**
 * GutterCalc: the one place quantities, costs, prices and profit are worked out.
 * Pure and isomorphic: the builder runs it live, the server runs it again before saving.
 *
 * Two rules hold everywhere:
 *  - null means "not known yet". It is reported as an issue, never treated as 0.
 *  - every number can explain itself (see `explain`).
 */

export type Basis =
  | 'gutter_ft' | 'downspout_ft' | 'downspout_count' | 'inside_corners' | 'outside_corners' | 'corners'
  | 'end_caps' | 'outlets' | 'elbows' | 'guard_ft' | 'removal_ft' | 'job' | 'manual'

export const BASIS_LABEL: Record<Basis, string> = {
  gutter_ft: 'ft of gutter', downspout_ft: 'ft of downspout', downspout_count: 'downspout',
  inside_corners: 'inside corner', outside_corners: 'outside corner', corners: 'corner (inside or outside)',
  end_caps: 'end cap', outlets: 'outlet', elbows: 'elbow', guard_ft: 'ft of guard',
  removal_ft: 'ft of old gutter removed', job: 'job', manual: 'entered by hand',
}

export interface Run { id: string; label: string; feet: number | null }
export interface Drop { id: string; label: string; count: number | null; feet: number | null }
export interface Difficulty { name: string; pct: number }
export interface Measurements {
  runs: Run[]
  drops: Drop[]
  insideCorners: number | null
  outsideCorners: number | null
  endCaps: number | null
  outlets: number | null
  elbows: number | null
  guardFeet: number | null
  removalFeet: number | null
  difficulties: Difficulty[]
  notes: string
}
export const emptyMeasurements = (): Measurements => ({
  runs: [], drops: [], insideCorners: null, outsideCorners: null, endCaps: null, outlets: null,
  elbows: null, guardFeet: null, removalFeet: null, difficulties: [], notes: '',
})

/** The pricing assumptions, copied onto each estimate so later changes never rewrite history. */
export interface Pricing {
  laborRate: number | null
  materialMarkupPct: number | null
  laborMarkupPct: number | null
  overheadPct: number | null
  wastePct: number | null
  targetMarginPct: number | null
  taxRatePct: number | null
  minJobPrice: number | null
}
export const emptyPricing = (): Pricing => ({
  laborRate: null, materialMarkupPct: null, laborMarkupPct: null, overheadPct: null,
  wastePct: null, targetMarginPct: null, taxRatePct: null, minJobPrice: null,
})

export type LineKind = 'product' | 'labor' | 'expense' | 'custom'
export interface Line {
  id: string
  kind: LineKind
  productId: string | null
  category: string | null
  name: string
  description: string
  unit: 'ft' | 'each' | 'hr'
  /** Quantity rule: `calcUnits` of this for every `calcEvery` of the basis. */
  basis: Basis
  calcUnits: number
  calcEvery: number | null
  /** Set when the quantity was typed in; overrides the rule. */
  qtyOverride: number | null
  unitCost: number | null
  wastePct: number | null
  packSize: number | null
  laborMethod: 'none' | 'time' | 'piece'
  /** minutes per unit ('time') or dollars per unit ('piece') */
  laborValue: number | null
  priceMethod: 'set' | 'markup'
  unitPrice: number | null
  markupPct: number | null
  taxable: boolean
  visible: boolean
}
export interface Discount { type: 'none' | 'pct' | 'amount'; value: number }

export type Issue = 'measure' | 'rule' | 'cost' | 'labor' | 'rate' | 'price' | 'markup' | 'waste'
export const ISSUE_TEXT: Record<Issue, string> = {
  measure: 'Measurement missing', rule: 'Quantity rule not set', cost: 'Cost not set', labor: 'Labor amount not set',
  rate: 'Labor rate not set', price: 'Price not set', markup: 'Markup not set', waste: 'Waste allowance not set',
}
/** Issues that stop a proposal going out, as opposed to only making profit uncertain. */
const PRICE_ISSUES: Issue[] = ['measure', 'rule', 'price', 'markup']

export interface LineResult {
  qty: number | null
  buyQty: number | null
  orderQty: number | null
  materialCost: number | null
  otherCost: number | null
  laborHours: number | null
  laborCost: number | null
  unitPrice: number | null
  total: number | null
  issues: Issue[]
  explain: string[]
}
export interface OptionResult {
  lines: Record<string, LineResult>
  subtotal: number; discount: number; taxable: number; tax: number; total: number
  materialCost: number; laborCost: number; otherCost: number; directCost: number; overheadCost: number
  laborHours: number
  revenue: number; grossProfit: number; grossMarginPct: number | null; netProfit: number; netMarginPct: number | null
  priceComplete: boolean; costComplete: boolean
  warnings: string[]
}

// ── exact decimal helpers ────────────────────────────────────────────────
const SCALE = 1_000_000n
const big = (n: number) => BigInt(Math.round(n * 1_000_000))
const roundDiv = (a: bigint, b: bigint) => (a >= 0n ? (a + b / 2n) / b : -((-a + b / 2n) / b))
/** Multiply decimals exactly and round half-up to cents. */
export function money(...factors: number[]): number {
  let acc = SCALE
  for (const f of factors) acc = roundDiv(acc * big(f), SCALE)
  return Number(roundDiv(acc, 10_000n)) / 100
}
export const sum = (xs: (number | null | undefined)[]) => xs.reduce<number>((a, x) => a + Math.round((x ?? 0) * 100), 0) / 100
const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000
const n = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 3 })
const $ = (x: number) => x.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 })

const total = (xs: (number | null)[]) => (xs.length === 0 || xs.some((x) => x === null) ? null : r3(xs.reduce<number>((a, x) => a + x!, 0)))

/** What was measured for a basis. null = not measured. */
export function measured(m: Measurements, b: Basis): number | null {
  switch (b) {
    case 'gutter_ft': return total(m.runs.map((r) => r.feet))
    case 'downspout_ft': return total(m.drops.map((d) => (d.count === null || d.feet === null ? null : d.count * d.feet)))
    case 'downspout_count': return total(m.drops.map((d) => d.count))
    case 'inside_corners': return m.insideCorners
    case 'outside_corners': return m.outsideCorners
    case 'corners': return m.insideCorners === null || m.outsideCorners === null ? null : m.insideCorners + m.outsideCorners
    case 'end_caps': return m.endCaps
    case 'outlets': return m.outlets
    case 'elbows': return m.elbows
    case 'guard_ft': return m.guardFeet
    case 'removal_ft': return m.removalFeet
    case 'job': return 1
    case 'manual': return null
  }
}

export function computeLine(line: Line, m: Measurements, p: Pricing): LineResult {
  const issues: Issue[] = []
  const explain: string[] = []
  const unit = line.unit === 'each' ? '' : ` ${line.unit}`

  // Quantity
  let qty: number | null = null
  if (line.qtyOverride !== null) {
    qty = line.qtyOverride
    explain.push(`Quantity: ${n(qty)}${unit}, entered by hand`)
  } else if (line.basis === 'manual') {
    issues.push('measure')
  } else {
    const base = measured(m, line.basis)
    if (base === null) issues.push('measure')
    else if (line.calcEvery === null) issues.push('rule')
    else {
      const raw = (base * line.calcUnits) / line.calcEvery
      qty = line.unit === 'each' ? Math.ceil(r3(raw)) : r3(raw)
      explain.push(line.calcUnits === 1 && line.calcEvery === 1
        ? `Quantity: ${n(qty)}${unit} measured`
        : `Quantity: ${n(base)} ${BASIS_LABEL[line.basis]} × ${n(line.calcUnits)} per ${n(line.calcEvery)} = ${n(r3(raw))}${qty !== r3(raw) ? `, rounded up to ${n(qty)}` : ''}`)
    }
  }

  // Material or other cost. Waste applies to what you buy, never to what the customer is charged for.
  let buyQty: number | null = null, orderQty: number | null = null
  let materialCost: number | null = null, otherCost: number | null = null
  const isMaterial = line.kind === 'product' && line.category !== 'removal'
  if (line.kind === 'labor') { materialCost = 0; otherCost = 0 }
  else {
    const waste = !isMaterial ? 0 : line.wastePct ?? (line.unit === 'ft' ? p.wastePct : 0)
    if (waste === null) issues.push('waste')
    if (line.unitCost === null) issues.push('cost')
    if (qty !== null) {
      buyQty = r3(qty * (1 + (waste ?? 0) / 100))
      orderQty = line.packSize ? r3(Math.ceil(r3(buyQty / line.packSize)) * line.packSize) : line.unit === 'each' ? Math.ceil(buyQty) : buyQty
      if (line.unitCost !== null) {
        const c = money(qty, 1 + (waste ?? 0) / 100, line.unitCost)
        if (isMaterial) { materialCost = c; otherCost = 0 } else { otherCost = c; materialCost = 0 }
        explain.push(`${isMaterial ? 'Material' : 'Cost'}: ${n(qty)}${unit}${waste ? ` + ${n(waste)}% waste = ${n(buyQty)}${unit}` : ''} × ${$(line.unitCost)} = ${$(c)}`)
      }
    }
  }

  // Labor
  const factor = 1 + m.difficulties.reduce((a, d) => a + d.pct, 0) / 100
  const hard = m.difficulties.length ? ` × ${n(factor)} difficulty` : ''
  let laborHours: number | null = 0, laborCost: number | null = 0
  if (line.kind === 'labor') {
    laborHours = qty
    const rate = line.unitCost ?? p.laborRate
    if (rate === null) { issues.push('rate'); laborCost = null }
    else if (qty === null) laborCost = null
    else { laborCost = money(qty, rate); explain.push(`Labor: ${n(qty)} hr × ${$(rate)} = ${$(laborCost)}`) }
  } else if (line.laborMethod !== 'none') {
    if (line.laborValue === null) { issues.push('labor'); laborHours = null; laborCost = null }
    else if (qty === null) { laborHours = null; laborCost = null }
    else if (line.laborMethod === 'piece') {
      laborCost = money(qty, line.laborValue, factor)
      explain.push(`Labor: ${n(qty)}${unit} × ${$(line.laborValue)}${hard} = ${$(laborCost)}`)
    } else {
      laborHours = r3((qty * line.laborValue * factor) / 60)
      if (p.laborRate === null) { issues.push('rate'); laborCost = null }
      else {
        laborCost = money(laborHours, p.laborRate)
        explain.push(`Labor: ${n(qty)}${unit} × ${n(line.laborValue)} min${hard} = ${n(laborHours)} hr × ${$(p.laborRate)} = ${$(laborCost)}`)
      }
    }
  }

  // Price
  let unitPrice: number | null = null, lineTotal: number | null = null
  if (line.priceMethod === 'set') {
    unitPrice = line.unitPrice
    if (unitPrice === null) issues.push('price')
    else if (qty !== null) { lineTotal = money(qty, unitPrice); explain.push(`Price: ${n(qty)}${unit} × ${$(unitPrice)} = ${$(lineTotal)}`) }
  } else {
    const matMk = line.markupPct ?? p.materialMarkupPct
    const labMk = line.markupPct ?? p.laborMarkupPct
    const goods = materialCost === null || otherCost === null ? null : materialCost + otherCost
    if ((matMk === null && goods !== 0) || (labMk === null && laborCost !== 0)) issues.push('markup')
    else if (goods === null || laborCost === null) issues.push('price')
    else if (qty !== null) {
      const over = 1 + (p.overheadPct ?? 0) / 100
      lineTotal = sum([money(goods, over, 1 + (matMk ?? 0) / 100), money(laborCost, over, 1 + (labMk ?? 0) / 100)])
      unitPrice = qty > 0 ? Math.round((lineTotal / qty) * 10000) / 10000 : 0
      explain.push(`Price: ${[
        goods ? `${$(goods)} goods${over !== 1 ? ` + ${n(p.overheadPct!)}% overhead` : ''} + ${n(matMk ?? 0)}% markup` : '',
        laborCost ? `${$(laborCost)} labor${over !== 1 ? ` + ${n(p.overheadPct!)}% overhead` : ''} + ${n(labMk ?? 0)}% markup` : '',
      ].filter(Boolean).join(', plus ') || 'no cost'} = ${$(lineTotal)}`)
    }
  }

  return { qty, buyQty, orderQty, materialCost, otherCost, laborHours, laborCost, unitPrice, total: lineTotal, issues, explain }
}

export function computeOption(lines: Line[], m: Measurements, p: Pricing, discount: Discount): OptionResult {
  const results: Record<string, LineResult> = {}
  for (const l of lines) results[l.id] = computeLine(l, m, p)
  const all = lines.map((l) => ({ l, r: results[l.id] }))

  const subtotal = sum(all.map(({ r }) => r.total))
  const wanted = discount.type === 'pct' ? money(subtotal, Math.min(discount.value, 100) / 100) : discount.type === 'amount' ? discount.value : 0
  const disc = Math.min(wanted, subtotal)
  const revenue = sum([subtotal, -disc])
  const taxableGross = sum(all.filter(({ l }) => l.taxable).map(({ r }) => r.total))
  // A discount reduces the taxable amount in proportion.
  const taxable = subtotal > 0 ? Math.round((taxableGross * revenue * 100) / subtotal) / 100 : 0
  const tax = p.taxRatePct ? money(taxable, p.taxRatePct / 100) : 0

  const materialCost = sum(all.map(({ r }) => r.materialCost))
  const laborCost = sum(all.map(({ r }) => r.laborCost))
  const otherCost = sum(all.map(({ r }) => r.otherCost))
  const directCost = sum([materialCost, laborCost, otherCost])
  const overheadCost = p.overheadPct ? money(directCost, p.overheadPct / 100) : 0
  const grossProfit = sum([revenue, -directCost])
  const netProfit = sum([grossProfit, -overheadCost])
  const pct = (x: number) => (revenue > 0 ? Math.round((x / revenue) * 1000) / 10 : null)

  const has = (set: (i: Issue) => boolean) => all.some(({ r }) => r.issues.some(set))
  const priceComplete = lines.length > 0 && !has((i) => PRICE_ISSUES.includes(i))
  const noLabor = lines.length > 0 && laborCost === 0 && !has((i) => i === 'labor' || i === 'rate')
  const costComplete = lines.length > 0 && !noLabor && !has((i) => i !== 'price' && i !== 'markup')

  const warnings: string[] = []
  if (noLabor) warnings.push('No labor cost is included, so profit looks higher than it is.')
  if (discount.type !== 'none' && wanted > subtotal) warnings.push('The discount is larger than the price and was capped.')
  if (p.minJobPrice !== null && priceComplete && revenue < p.minJobPrice) warnings.push(`Below your minimum job price of ${$(p.minJobPrice)}.`)
  const margin = pct(grossProfit)
  if (priceComplete && costComplete && p.targetMarginPct !== null && margin !== null && margin < p.targetMarginPct)
    warnings.push(`Margin is under your ${n(p.targetMarginPct)}% target.`)

  return {
    lines: results, subtotal, discount: disc, taxable, tax, total: sum([revenue, tax]),
    materialCost, laborCost, otherCost, directCost, overheadCost, laborHours: r3(all.reduce((a, { r }) => a + (r.laborHours ?? 0), 0)),
    revenue, grossProfit, grossMarginPct: margin, netProfit, netMarginPct: pct(netProfit),
    priceComplete, costComplete, warnings,
  }
}

// ── assembling an option from the price book ─────────────────────────────
export interface Product {
  id: string; category: string; name: string; description: string | null
  profile: string | null; material: string | null; size: string | null
  unit: 'ft' | 'each'; unitCost: number | null; packSize: number | null; wastePct: number | null
  priceMethod: 'set' | 'markup'; unitPrice: number | null; markupPct: number | null
  laborMethod: 'none' | 'time' | 'piece'; laborValue: number | null
  basis: Basis; calcUnits: number; calcEvery: number | null
  autoInclude: boolean; taxable: boolean; active: boolean
}
export const lineFromProduct = (p: Product, id: string): Line => ({
  id, kind: 'product', productId: p.id, category: p.category, name: p.name, description: p.description ?? '', unit: p.unit,
  basis: p.basis, calcUnits: p.calcUnits, calcEvery: p.calcEvery, qtyOverride: null,
  unitCost: p.unitCost, wastePct: p.wastePct, packSize: p.packSize, laborMethod: p.laborMethod, laborValue: p.laborValue,
  priceMethod: p.priceMethod, unitPrice: p.unitPrice, markupPct: p.markupPct, taxable: p.taxable, visible: p.category !== 'hanger',
})

const fits = (part: Product, host: Product | undefined) => {
  if (!host) return !part.size && !part.profile
  const same = (a: string | null, b: string | null) => !a || !b || a.toLowerCase() === b.toLowerCase()
  return same(part.size, host.size) && same(part.profile, host.profile) && same(part.material, host.material)
}
/** Parts that hang off the downspout rather than the gutter. */
const onDownspout = (p: Product) => p.category === 'elbow' || p.basis === 'downspout_ft' || p.basis === 'downspout_count' || p.basis === 'elbows'

export interface Selection { gutterId: string | null; downspoutId: string | null; guardId: string | null }

/** Chooses the parts that match a system. Reports measured things it has no part for, rather than dropping them. */
export function assemble(products: Product[], sel: Selection, m: Measurements): { parts: Product[]; missing: string[] } {
  const by = (id: string | null) => products.find((p) => p.id === id)
  const gutter = by(sel.gutterId), down = by(sel.downspoutId), guard = by(sel.guardId)
  const parts: Product[] = [gutter, down, guard].filter((p): p is Product => !!p)
  const extras = products.filter((p) => p.active && p.autoInclude && !['gutter', 'downspout', 'guard'].includes(p.category))
  for (const p of extras) {
    if (p.basis === 'manual') continue
    if (!fits(p, onDownspout(p) ? down : gutter)) continue
    if (!sel.gutterId && p.basis === 'gutter_ft') continue
    const q = measured(m, p.basis)
    if (q === 0 || (q === null && p.basis !== 'gutter_ft')) continue
    parts.push(p)
  }
  const missing: string[] = []
  const need: [Basis, Basis[], string][] = [
    ['gutter_ft', ['gutter_ft'], 'a gutter'], ['downspout_ft', ['downspout_ft'], 'a downspout'],
    ['inside_corners', ['inside_corners', 'corners'], 'inside corners'], ['outside_corners', ['outside_corners', 'corners'], 'outside corners'],
    ['end_caps', ['end_caps'], 'end caps'], ['outlets', ['outlets'], 'outlets'], ['elbows', ['elbows'], 'elbows'],
    ['guard_ft', ['guard_ft'], 'a gutter guard'], ['removal_ft', ['removal_ft'], 'old gutter removal'],
  ]
  for (const [b, ok, label] of need) {
    if ((measured(m, b) ?? 0) > 0 && !parts.some((p) => ok.includes(p.basis))) missing.push(label)
  }
  return { parts, missing }
}
