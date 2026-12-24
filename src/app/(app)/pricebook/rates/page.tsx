import { Head } from '@/components/bits'
import { RatesForm } from '@/components/rates-form'
import { load } from '@/lib/session'
export const metadata = { title: 'Labor & rates' }
export default async function Rates() {
  const { p } = await load('office', async (tx) => ({ p: (await tx`select * from pricing_settings`)[0] }))
  return <div style={{ maxWidth: 680 }}><Head title="Labor & rates" back={['/pricebook', 'Price book']} sub="Blank means not set, and estimates will tell you when they need it." /><RatesForm p={p} /></div>
}
