import Link from 'next/link'
import { logout } from '@/actions/auth'
import { Head, Panel } from '@/components/bits'
import { Icon, type IconName } from '@/components/icon'
import { requireCtx } from '@/lib/session'

export const metadata = { title: 'More' }
const A: [string, string, string, IconName][] = [['/customers', 'Customers', 'People, addresses and history', 'people'], ['/estimates', 'Estimates', 'Drafts and proposals', 'doc'], ['/jobs', 'Jobs', 'Everything you’ve sold', 'job'], ['/invoices', 'Invoices', 'What’s owed and what’s paid', 'money'], ['/vision', 'GutterVision', 'Show colors on their house', 'eye'], ['/numbers', 'Numbers', 'Win rate, revenue and profit', 'chart']]
const B: [string, string, string, IconName][] = [['/pricebook', 'Price book', 'Products, costs, prices and rates', 'book'], ['/settings', 'Settings', 'Business, proposals, messages and team', 'gear']]
export default async function Menu() {
  const ctx = await requireCtx()
  const row = ([href, t, d, icon]: (typeof A)[number]) => <Link key={href} href={href} className="row"><Icon name={icon} /><span className="grow"><b>{t}</b><small>{d}</small></span><Icon name="go" className="go" /></Link>
  return <><Head title="More" /><div className="stack"><Panel><div className="rows">{A.map(row)}</div></Panel><Panel><div className="rows">{B.map(row)}</div></Panel>
    <form action={logout}><button className="btn block"><Icon name="out" />Sign out {ctx.userName}</button></form></div></>
}
