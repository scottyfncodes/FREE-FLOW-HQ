import Link from 'next/link'
import { Empty, Head, Panel, Tag } from '@/components/bits'
import { Icon } from '@/components/icon'
import { STAGES, STAGE_LABEL } from '@/lib/domain'
import { dayOf, plural, relative, shortDate, today, usd } from '@/lib/format'
import { load } from '@/lib/session'

export const metadata = { title: 'Pipeline' }
export default async function Pipeline({ searchParams }: PageProps<'/pipeline'>) {
  const closed = (await searchParams).show === 'closed'
  const { ctx, rows, out } = await load('office', async (tx) => ({
    rows: await tx`select * from pipeline where stage not in ('lost','declined') and (stage <> 'paid' or completed_at > now() - interval '60 days') order by coalesce(sent_at, created_at) desc`,
    out: await tx`select p.*, l.lost_reason, (select decline_reason from estimates e where e.id = p.estimate_id) as decline_reason from pipeline p join leads l on l.id = p.lead_id where stage in ('lost','declined') order by p.created_at desc limit 200` }))
  const now = today(ctx.tz)
  const href = (r: any) => (r.job_id ? `/jobs/${r.job_id}` : r.estimate_id ? `/estimates/${r.estimate_id}` : `/leads/${r.lead_id}`)
  const line = (r: any) => { switch (r.stage) {
    case 'new': return `Came in ${relative(dayOf(r.created_at, ctx.tz), now)}`
    case 'contacted': return r.estimate_id ? `Estimate #${r.estimate_number} in draft` : r.follow_up_on ? `Follow up ${relative(r.follow_up_on, now)}` : 'No estimate yet'
    case 'estimate_sent': return r.valid_until && r.valid_until < now ? 'Expired, extend or revise' : r.viewed_at ? `Opened ${relative(dayOf(r.viewed_at, ctx.tz), now)}` : `Sent ${relative(dayOf(r.sent_at, ctx.tz), now)}`
    case 'approved': return 'Needs a date'
    case 'scheduled': case 'in_progress': return shortDate(r.scheduled_start)
    case 'completed': return 'Finished, not fully paid'
    default: return 'Paid in full' } }
  return <>
    <Head title="Pipeline" sub={closed ? `${plural(out.length, 'opportunity', 'opportunities')} that didn’t go ahead` : `${plural(rows.filter((r) => !['completed', 'paid'].includes(r.stage)).length, 'open opportunity', 'open opportunities')}`}>
      <Link className="chip" href={closed ? '/pipeline' : '/pipeline?show=closed'}>{closed ? 'Back to open work' : `Declined & lost (${out.length})`}</Link><Link className="btn primary" href="/leads/new"><Icon name="plus" />New lead</Link></Head>
    {closed ? <Panel>{out.length ? <div className="rows">{out.map((r) => <Link key={r.lead_id} className="row" href={r.estimate_id ? `/estimates/${r.estimate_id}` : `/leads/${r.lead_id}`}><span className="grow"><b>{r.customer_name}</b><small>{r.lost_reason ?? r.decline_reason ?? 'No reason recorded'}</small></span><span className="end">{r.estimate_value ? <span className="num strong">{usd(r.estimate_value, false)}</span> : null}<Tag s={r.stage} /></span></Link>)}</div> : <Empty icon="check" title="Nothing lost">Leads you mark lost and proposals customers decline are kept here with the reason.</Empty>}</Panel>
      : !rows.length ? <Panel><Empty icon="pipeline" title="Your pipeline starts with a call" action={<Link className="btn primary" href="/leads/new"><Icon name="plus" />Add your first lead</Link>}>Add a lead and it moves through here by itself: estimate, approval, install, payment.</Empty></Panel>
      : <div className="board">{STAGES.map(([k]) => { const col = rows.filter((r) => r.stage === k); const value = col.reduce((a, r) => a + (r.contract_total ?? r.estimate_value ?? 0), 0)
        return <section key={k} className="col" id={k} aria-label={STAGE_LABEL[k]}><header><h2>{STAGE_LABEL[k]} <span className="muted num">{col.length}</span></h2>{value > 0 && <span className="num small muted">{usd(value, false)}</span>}</header>
          {col.map((r) => <Link key={r.lead_id} className="deal" href={href(r)}><span className="between"><b>{r.customer_name}</b><span className="num strong">{r.contract_total ?? r.estimate_value ? usd(r.contract_total ?? r.estimate_value, false) : ''}</span></span><small>{[r.street, r.city].filter(Boolean).join(', ') || r.need || 'No address yet'}</small><small>{line(r)}</small></Link>)}
          {!col.length && <p className="small muted" style={{ padding: '2px' }}>None right now</p>}</section> })}</div>}
  </>
}
