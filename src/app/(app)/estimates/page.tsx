import Link from 'next/link'
import { Scroller } from '@/components/scroller'
import { Empty, Head, Panel, Tag } from '@/components/bits'
import { Icon } from '@/components/icon'
import { StartEstimate } from '@/components/start-estimate'
import { dayOf, relative, today, usd } from '@/lib/format'
import { load } from '@/lib/session'

export const metadata = { title: 'Estimates' }
const VIEWS = [['open', 'Waiting on them'], ['draft', 'Drafts'], ['approved', 'Approved'], ['closed', 'Declined & expired'], ['all', 'All']] as const
export default async function Estimates({ searchParams }: PageProps<'/estimates'>) {
  const sp = await searchParams
  const { rows, leads, ctx } = await load('office', async (tx) => ({
    rows: await tx`select e.id, e.number, e.title, e.status, e.sent_at, e.viewed_at, e.updated_at, e.valid_until, e.revision, e.approved_at, c.name, p.street, (select total from estimate_options o where o.estimate_id = e.id order by (o.id = e.approved_option_id) desc nulls last, recommended desc, sort limit 1) as total, (select count(*) from estimate_options o where o.estimate_id = e.id) as options
      from estimates e join customers c on c.id = e.customer_id left join properties p on p.id = e.property_id order by e.updated_at desc limit 500`,
    leads: await tx`select p.lead_id as id, p.customer_name as name, p.need, p.street from pipeline p where p.stage in ('new','contacted') and p.estimate_id is null order by p.created_at desc limit 30` }))
  const now = today(ctx.tz)
  const kind = (e: any) => (e.status === 'draft' ? 'draft' : e.status === 'approved' ? 'approved' : e.status === 'declined' || (e.valid_until && e.valid_until < now) ? 'closed' : 'open')
  const count = (k: string) => rows.filter((e) => k === 'all' || kind(e) === k).length
  const at = VIEWS.find(([k]) => k === sp.show)?.[0] ?? (count('open') || !count('draft') ? 'open' : 'draft')
  const list = rows.filter((e) => at === 'all' || kind(e) === at)
  const waiting = rows.filter((e) => kind(e) === 'open').reduce((a, e) => a + e.total, 0)
  return <><Head title="Estimates" sub={waiting > 0 ? `${usd(waiting, false)} waiting on an answer` : undefined}><StartEstimate leads={leads as any} open={sp.new === '1'} /></Head>
    <div className="stack"><Scroller aria-label="Filter">{VIEWS.map(([k, l]) => <Link key={k} className="chip" href={`/estimates?show=${k}`} aria-current={at === k ? 'page' : undefined}>{l} <span className="num">{count(k)}</span></Link>)}</Scroller>
      <Panel>{list.length ? <div className="rows">{list.map((e) => { const s = kind(e) === 'closed' && e.status !== 'declined' ? 'expired' : e.status; return <Link key={e.id} className="row" href={`/estimates/${e.id}`}><span className="grow"><b>{e.name}</b><small>#{e.number}{e.revision > 1 ? ` rev. ${e.revision}` : ''} · {e.street ?? e.title}{e.options > 1 ? ` · ${e.options} options` : ''}</small><small>{s === 'draft' ? `Edited ${relative(dayOf(e.updated_at, ctx.tz), now)}` : s === 'approved' ? `Approved ${relative(dayOf(e.approved_at, ctx.tz), now)}` : s === 'viewed' ? `Opened ${relative(dayOf(e.viewed_at, ctx.tz), now)}` : `Sent ${relative(dayOf(e.sent_at, ctx.tz), now)}`}</small></span><span className="end"><span className="num strong">{e.total > 0 ? usd(e.total) : 'Not priced'}</span><Tag s={s} /></span></Link> })}</div>
        : <Empty icon="doc" title={rows.length ? 'Nothing here right now' : 'No estimates yet'} action={!rows.length && <Link className="btn primary" href="/leads/new"><Icon name="plus" />Add a lead</Link>}>{rows.length ? 'Try another filter.' : 'Start one from a lead or a customer, and it builds itself from your measurements and price book.'}</Empty>}</Panel></div></>
}
