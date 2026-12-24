import { describe, expect, it } from 'vitest'
import { assemble, computeLine, computeOption, emptyMeasurements, emptyPricing, lineFromProduct, measured, money, type Line, type Product } from '@/lib/calc'

const m = () => ({
  ...emptyMeasurements(),
  runs: [{ id: 'a', label: 'Front', feet: 42 }, { id: 'b', label: 'Back', feet: 58 }],
  drops: [{ id: 'c', label: '', count: 4, feet: 11 }],
  insideCorners: 1, outsideCorners: 3, endCaps: 4, outlets: 4, elbows: 12, removalFeet: 0,
})
const p = () => ({ ...emptyPricing(), laborRate: 40, materialMarkupPct: 50, laborMarkupPct: 25, overheadPct: 10, wastePct: 5, targetMarginPct: 40, taxRatePct: 8 })
const line = (x: Partial<Line> = {}): Line => ({
  id: 'l', kind: 'product', productId: null, category: 'gutter', name: 'Gutter', description: '', unit: 'ft', basis: 'gutter_ft', calcUnits: 1, calcEvery: 1,
  qtyOverride: null, unitCost: 2, wastePct: null, packSize: null, laborMethod: 'time', laborValue: 6, priceMethod: 'set', unitPrice: 12, markupPct: null,
  taxable: true, visible: true, ...x,
})

describe('money', () => {
  it('rounds half up without float drift', () => {
    expect(money(1.005, 1)).toBe(1.01)
    expect(money(3, 0.335)).toBe(1.01)
    expect(money(142.5, 1.07, 2.1375)).toBe(325.92) // 142.5×1.07=152.475 ×2.1375=325.9153
    expect(money(-1.005)).toBe(-1.01)
  })
})

describe('measurements', () => {
  it('adds runs and drops', () => {
    expect(measured(m(), 'gutter_ft')).toBe(100)
    expect(measured(m(), 'downspout_ft')).toBe(44)
    expect(measured(m(), 'corners')).toBe(4)
  })
  it('is unknown, not zero, when anything is blank', () => {
    expect(measured(emptyMeasurements(), 'gutter_ft')).toBeNull()
    expect(measured({ ...m(), runs: [{ id: 'a', label: '', feet: 10 }, { id: 'b', label: '', feet: null }] }, 'gutter_ft')).toBeNull()
  })
})

describe('a line', () => {
  it('prices a set-price gutter: 100 ft', () => {
    const r = computeLine(line(), m(), p())
    expect(r).toMatchObject({ qty: 100, buyQty: 105, materialCost: 210, laborHours: 10, laborCost: 400, total: 1200, issues: [] })
  })
  it('prices cost-plus with overhead then markup', () => {
    // goods 210 ×1.1×1.5 = 346.50; labor 400 ×1.1×1.25 = 550
    expect(computeLine(line({ priceMethod: 'markup' }), m(), p()).total).toBe(896.5)
  })
  it('spaces hangers and rounds up', () => {
    const r = computeLine(line({ category: 'hanger', unit: 'each', calcEvery: 1.5, packSize: 50, unitCost: 0.4, laborMethod: 'none' }), m(), p())
    expect(r.qty).toBe(67) // 66.67 → 67
    expect(r.buyQty).toBe(67) // default waste is for footage only
    expect(r.orderQty).toBe(100)
    expect(r.materialCost).toBe(26.8)
  })
  it('applies difficulty to labor only', () => {
    const r = computeLine(line(), { ...m(), difficulties: [{ name: 'Second story', pct: 20 }] }, p())
    expect(r).toMatchObject({ laborHours: 12, laborCost: 480, materialCost: 210, total: 1200 })
  })
  it('supports piece-rate labor', () => expect(computeLine(line({ laborMethod: 'piece', laborValue: 3.25 }), m(), p()).laborCost).toBe(325))
  it('uses a typed quantity over the rule', () => expect(computeLine(line({ qtyOverride: 80 }), m(), p()).total).toBe(960))
  it('never invents missing numbers', () => {
    expect(computeLine(line({ unitCost: null }), m(), p())).toMatchObject({ materialCost: null, issues: ['cost'] })
    expect(computeLine(line({ unitPrice: null }), m(), p())).toMatchObject({ total: null, issues: ['price'] })
    expect(computeLine(line({ calcEvery: null }), m(), p())).toMatchObject({ qty: null, issues: ['rule'] })
    expect(computeLine(line(), emptyMeasurements(), p())).toMatchObject({ qty: null, total: null, issues: ['measure'] })
    expect(computeLine(line(), m(), emptyPricing()).issues).toEqual(['waste', 'rate'])
    expect(computeLine(line({ priceMethod: 'markup' }), m(), { ...p(), materialMarkupPct: null }).issues).toEqual(['markup'])
  })
  it('explains itself', () => expect(computeLine(line(), m(), p()).explain).toEqual([
    'Quantity: 100 ft measured', 'Material: 100 ft + 5% waste = 105 ft × $2.00 = $210.00',
    'Labor: 100 ft × 6 min = 10 hr × $40.00 = $400.00', 'Price: 100 ft × $12.00 = $1,200.00',
  ]))
})

describe('an option', () => {
  const lines = () => [line({ id: 'g' }), line({ id: 'x', kind: 'expense', category: null, name: 'Lift', unit: 'each', basis: 'manual', qtyOverride: 1, unitCost: 150, laborMethod: 'none', unitPrice: 200, taxable: false })]
  it('totals, discounts, taxes and profits', () => {
    const r = computeOption(lines(), m(), p(), { type: 'pct', value: 10 })
    expect(r).toMatchObject({ subtotal: 1400, discount: 140, revenue: 1260, taxable: 1080, tax: 86.4, total: 1346.4,
      materialCost: 210, laborCost: 400, otherCost: 150, directCost: 760, overheadCost: 76, grossProfit: 500, grossMarginPct: 39.7, netProfit: 424,
      priceComplete: true, costComplete: true })
    expect(r.warnings).toEqual(['Margin is under your 40% target.'])
  })
  it('caps a discount at the price', () => {
    const r = computeOption(lines(), m(), p(), { type: 'amount', value: 9999 })
    expect(r.total).toBe(0); expect(r.warnings.join()).toContain('capped')
  })
  it('flags unknown cost and missing labor', () => {
    expect(computeOption([line({ unitCost: null })], m(), p(), { type: 'none', value: 0 })).toMatchObject({ priceComplete: true, costComplete: false })
    const r = computeOption([line({ laborMethod: 'none' })], m(), p(), { type: 'none', value: 0 })
    expect(r.costComplete).toBe(false); expect(r.warnings[0]).toContain('No labor cost')
  })
  it('an empty option is never complete', () => expect(computeOption([], m(), p(), { type: 'none', value: 0 }).priceComplete).toBe(false))
})

describe('assembling from the price book', () => {
  const prod = (x: Partial<Product>): Product => ({ id: 'p', category: 'gutter', name: '', description: null, profile: 'K-style', material: 'Aluminum', size: '5"', unit: 'ft',
    unitCost: 1, packSize: null, wastePct: null, priceMethod: 'set', unitPrice: 1, markupPct: null, laborMethod: 'none', laborValue: null, basis: 'gutter_ft', calcUnits: 1, calcEvery: 1,
    autoInclude: true, taxable: true, active: true, ...x })
  const book = [prod({ id: 'g5' }), prod({ id: 'g6', size: '6"' }), prod({ id: 'cap5', category: 'end_cap', basis: 'end_caps' }), prod({ id: 'cap6', size: '6"', category: 'end_cap', basis: 'end_caps' }),
    prod({ id: 'd', category: 'downspout', basis: 'downspout_ft', profile: 'Rectangular', size: '2x3"' }), prod({ id: 'el', category: 'elbow', basis: 'elbows', profile: null, size: '2x3"' }),
    prod({ id: 'corner', category: 'inside_corner', basis: 'corners' }), prod({ id: 'rm', category: 'removal', basis: 'removal_ft', size: null, profile: null, material: null })]
  it('matches parts to the chosen size and names what it cannot match', () => {
    const { parts, missing } = assemble(book, { gutterId: 'g5', downspoutId: 'd', guardId: null }, m())
    expect(parts.map((x) => x.id)).toEqual(['g5', 'd', 'cap5', 'el', 'corner'])
    expect(missing).toEqual(['outlets'])
  })
  it('reports missing corners for a size with none', () => {
    const { missing } = assemble(book, { gutterId: 'g6', downspoutId: 'd', guardId: null }, m())
    expect(missing).toEqual(['inside corners', 'outside corners', 'outlets'])
  })
  it('copies the product onto the line', () => expect(lineFromProduct(book[0], 'z')).toMatchObject({ id: 'z', productId: 'g5', basis: 'gutter_ft', unitPrice: 1 }))
})
