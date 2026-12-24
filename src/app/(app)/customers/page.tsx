import Form from 'next/form'
import Link from 'next/link'
import { Empty, Head, Panel } from '@/components/bits'
import { Icon } from '@/components/icon'
import { phone, plural, usd } from '@/lib/format'
import { load } from '@/lib/session'
export const metadata = { title: 'Customers' }
export default async function Customers({ searchParams }: PageProps<'/customers'>) {
  const sp = await searchParams, q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 100) : '', archived = sp.show === 'archived'
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`, digits = q.replace(/\D/g, '')
  const { rows, total } = await load('office', async (tx) => ({
    rows: await tx`select c.id, c.name, c.company, c.phone, p.street, p.city, coalesce(b.balance, 0) as balance, exists (select 1 from jobs j where j.customer_id = c.id and j.status <> 'cancelled') as bought
      from customers c left join lateral (select street, city from properties where customer_id = c.id and archived_at is null order by created_at limit 1) p on true left join lateral (select sum(balance) as balance from invoice_balances where customer_id = c.id) b on true
      where (c.archived_at is not null) = ${archived} and (${q} = '' or c.name ilike ${like} or c.company ilike ${like} or c.email ilike ${like} or (length(${digits}) >= 3 and c.phone_digits like ${`%${digits}%`}) or exists (select 1 from properties x where x.customer_id = c.id and (x.street ilike ${like} or x.city ilike ${like}))) order by lower(c.name) limit 200`,
    total: (await tx`select count(*) as n from customers where archived_at is null`)[0].n as number }))
  return <><Head title={archived ? 'Archived customers' : 'Customers'} sub={archived ? undefined : plural(total, 'person', 'people')}><Link className="btn primary" href="/customers/new"><Icon name="plus" />New customer</Link></Head>
    <div className="stack"><Form action="/customers" role="search" className="inline" style={{ flexWrap: 'nowrap' }}><label className="sr" htmlFor="q">Search customers</label><input id="q" name="q" type="search" className="input" placeholder="Name, phone, street or email" defaultValue={q} autoComplete="off" /><button className="btn"><Icon name="search" />Search</button></Form>
      <Panel>{rows.length ? <div className="rows">{rows.map((c) => <Link key={c.id} className="row" href={`/customers/${c.id}`}><span className="grow"><b>{c.name}{c.company ? `, ${c.company}` : ''}</b><small>{[c.street, c.city].filter(Boolean).join(', ') || phone(c.phone) || 'No address yet'}</small></span><span className="end">{c.balance > 0 ? <span className="tag warn">Owes {usd(c.balance, false)}</span> : !c.bought && <span className="small muted">Prospect</span>}</span><Icon name="go" className="go" /></Link>)}</div>
        : <Empty icon="people" title={q ? `No match for “${q}”` : archived ? 'No archived customers' : 'No customers yet'} action={!q && !archived && <Link className="btn primary" href="/leads/new"><Icon name="plus" />Add a lead</Link>}>{q ? 'Try part of the name, the street or the last digits of the phone number.' : 'Everyone you add as a lead lands here automatically.'}</Empty>}</Panel>
      <Link className="small" href={archived ? '/customers' : '/customers?show=archived'}>{archived ? 'Back to customers' : 'Show archived customers'}</Link></div></>
}
