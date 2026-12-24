import Link from 'next/link'
import { Scroller } from '@/components/scroller'
import { Empty, Head, Panel, Swatch, Tag } from '@/components/bits'
import { plural, shortDate, time, usd } from '@/lib/format'
import { load } from '@/lib/session'
export const metadata = { title: 'Jobs' }
const VIEWS = [['active', 'Active'], ['approved', 'Needs a date'], ['completed', 'Completed'], ['cancelled', 'Cancelled']] as const
export default async function Jobs({ searchParams }: PageProps<'/jobs'>) {
  const q = (await searchParams).show
  const at = VIEWS.find(([k]) => k === q)?.[0] ?? 'active'
  const { rows, n, ctx } = await load('crew', async (tx) => ({
    rows: await tx`select j.id, j.number, j.title, j.status, j.scheduled_start, j.arrival_time, j.color_hex, j.contract_total, c.name, p.street, p.city, w.name as crew, m.balance, m.has_final, m.billable_total from jobs j join customers c on c.id = j.customer_id join job_money m on m.job_id = j.id left join properties p on p.id = j.property_id left join crews w on w.id = j.crew_id
      where case when ${at} = 'active' then j.status in ('approved','scheduled','in_progress') else j.status = ${at} end order by case when j.status = 'completed' then null else j.scheduled_start end nulls last, j.completed_at desc nulls last, j.created_at desc limit 200`,
    n: (await tx`select count(*) filter (where status in ('approved','scheduled','in_progress')) as active, count(*) filter (where status = 'approved') as approved, count(*) filter (where status = 'completed') as completed, count(*) filter (where status = 'cancelled') as cancelled from jobs`)[0] }))
  const money = ctx.role !== 'crew'
  return <><Head title="Jobs" sub={plural(n.active, 'active job')} /><div className="stack"><Scroller aria-label="Filter">{VIEWS.map(([k, l]) => <Link key={k} className="chip" href={k === 'active' ? '/jobs' : `/jobs?show=${k}`} aria-current={at === k ? 'page' : undefined}>{l} <span className="num">{n[k]}</span></Link>)}</Scroller>
    <Panel>{rows.length ? <div className="rows">{rows.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}`}><Swatch hex={j.color_hex} /><span className="grow"><b>{j.name}</b><small>{[j.street, j.city].filter(Boolean).join(', ') || j.title}</small><small>{j.scheduled_start ? `${shortDate(j.scheduled_start)}${j.arrival_time ? `, ${time(j.arrival_time)}` : ''}` : 'Not scheduled'}{j.crew ? ` · ${j.crew}` : ''}</small></span><span className="end">{money && <span className="num strong">{usd(j.billable_total, false)}</span>}<Tag s={j.status} />{money && j.status === 'completed' && (!j.has_final ? <span className="small muted">Not invoiced</span> : j.balance > 0 && <span className="small muted">{usd(j.balance, false)} owed</span>)}</span></Link>)}</div>
      : <Empty icon="job" title={at === 'active' ? 'No active jobs' : 'Nothing here'}>{at === 'active' ? 'A job is created by itself the moment a proposal is approved.' : 'Jobs show up here as they reach this point.'}</Empty>}</Panel></div></>
}
