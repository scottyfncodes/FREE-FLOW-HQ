import Link from 'next/link'
import { Empty, Head, Panel } from '@/components/bits'
import { PriceList, type PriceRow } from '@/components/price-list'
import { load } from '@/lib/session'
export const metadata = { title: 'Costs & prices' }
export default async function Prices() {
  const { rows } = await load('office', async (tx) => ({ rows: await tx`select id, category, name, unit, price_method as method, labor_method as labor, calc_basis as basis, unit_cost, unit_price, labor_value, calc_every from products where active order by sort, name` }))
  return <><Head title="Costs & prices" back={['/pricebook', 'Price book']} sub="Your cost before waste, and what you charge. Leave a box blank if you don’t know yet, and enter 0 only if it’s really free." />
    {rows.length ? <PriceList rows={rows.map((r) => ({ id: r.id, category: r.category, name: r.name, unit: r.unit, method: r.method, labor: r.labor, basis: r.basis, unitCost: r.unit_cost, unitPrice: r.unit_price, laborValue: r.labor_value, calcEvery: r.calc_every }) as PriceRow)} /> : <Panel><Empty icon="book" title="Nothing to price yet" action={<Link className="btn primary" href="/pricebook">Open price book</Link>}>Add what you install first.</Empty></Panel>}</>
}
