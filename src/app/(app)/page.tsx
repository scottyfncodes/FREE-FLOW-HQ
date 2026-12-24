import Link from 'next/link'
import { finishTask, snooze } from '@/actions/crm'
import { Empty, Head, Panel, Swatch, Tag } from '@/components/bits'
import { Icon, type IconName } from '@/components/icon'
import { MessageButton } from '@/components/message'
import { ActButton } from '@/components/ui'
import { first, longDate, plural, shortDate, time, usd } from '@/lib/format'
import { load } from '@/lib/session'
import { dashboard, setup, todos, type Todo } from '@/server/today'

export const metadata = { title: 'Today' }
const ICON: Record<Todo['kind'], IconName> = { money: 'money', job: 'job', lead: 'phone', estimate: 'doc', task: 'clock', review: 'star' }
const MSG: Record<string, string> = { payment_reminder: 'Send reminder', lead_reply: 'Reply', estimate_followup: 'Check in', on_my_way: 'On my way', review_request: 'Ask' }

export default async function Today() {
  const { ctx, list, d, s } = await load('office', async (tx, c) => ({ list: await todos(tx, c), d: await dashboard(tx, c), s: await setup(tx) }))
  const st = (k: string) => (d.stages[k] as { count: number; value: number; unpriced: number } | undefined) ?? { count: 0, value: 0, unpriced: 0 }
  const leads = { count: st('new').count + st('contacted').count, value: st('new').value + st('contacted').value }
  const run = [['Leads', leads, 'new'], ['Estimates out', st('estimate_sent'), 'estimate_sent'], ['Approved', st('approved'), 'approved'], ['Scheduled', st('scheduled'), 'scheduled'], ['In progress', st('in_progress'), 'in_progress']] as const
  const most = Math.max(1, ...run.map(([, v]) => v.count))
  const pipe = leads.value + st('estimate_sent').value
  const shown = list.slice(0, 8), more = list.slice(8)
  const item = (t: Todo) => <li className="todo" key={t.key}><Link href={t.href}><span className={`badge ${t.tone}`}><Icon name={ICON[t.kind]} /></span><span><b>{t.title}</b><small>{t.detail}</small></span></Link>
    <div className="do">{t.taskId && <ActButton act={finishTask} input={{ id: t.taskId }} className="btn slim" icon="check">Done</ActButton>}{t.go && <Link href={t.href} className="btn slim">{t.go}</Link>}{t.message && <MessageButton kind={t.message.kind} refs={t.message} className="btn slim">{MSG[t.message.kind] ?? 'Message'}</MessageButton>}<ActButton act={snooze} input={{ key: t.key, days: 1 }} className="btn slim quiet" label={`Put off “${t.title}” until tomorrow`}>Not today</ActButton></div></li>
  return <>
    <Head title={longDate(d.now)} sub={list.length ? `${plural(list.length, 'thing needs', 'things need')} you, ${first(ctx.userName)}.` : s.left > 0 && !ctx.isDemo ? `Welcome, ${first(ctx.userName)}. A few things first.` : 'You’re all caught up.'} />
    <div className="cols side">
      <div className="stack-l">
        {s.left > 0 && !ctx.isDemo && <Panel title="Get set up" sub={`${s.steps.length - s.left} of ${s.steps.length} done. Estimates can’t be trusted until your real costs and prices are in.`}><div className="rows">{s.steps.filter((x) => !x.done).map((x) => <Link key={x.id} className="row" href={x.href}><span className="grow"><b>{x.title}</b><small>{x.detail}</small></span><Icon name="go" className="go" /></Link>)}</div></Panel>}
        <Panel title="Do next">{list.length ? <ul className="rows">{shown.map(item)}{more.length > 0 && <li><details><summary className="row strong" style={{ cursor: 'pointer' }}>Show {more.length} more</summary><ul className="rows" style={{ borderTop: '1px solid var(--line)' }}>{more.map(item)}</ul></details></li>}</ul>
          : <Empty icon="check" title="Nothing waiting on you" action={<Link className="btn primary" href="/leads/new"><Icon name="plus" />Add a lead</Link>}>New leads, follow-ups, installs and unpaid invoices show up here on the day they matter.</Empty>}</Panel>
      </div>
      <div className="stack-l">
        <Panel title="What’s in the gutter" sub={pipe > 0 ? `${usd(pipe, false)} priced and waiting on an answer` : 'Work by stage, from first call to install'} action={<Link href="/pipeline" className="btn slim quiet">Pipeline</Link>}>
          <div className="panel-body"><div className="trough">{run.map(([name, v, key]) => { const h = v.count ? 46 + (v.count / most) * 38 : 0; return <Link key={key} href={`/pipeline#${key}`} aria-label={`${name}: ${v.count}, ${usd(v.value, false)}`}><div className="cell"><div className="water" style={{ height: `${h}%` }} /><span className={`count ${h ? 'wet' : ''}`}>{v.count}</span></div><strong>{name}</strong><small className="num">{v.value ? usd(v.value, false) : '\u00a0'}</small></Link> })}</div></div>
          <div className="figures">
            <Link className="figure" href="/invoices"><span>Waiting to be paid</span><b>{usd(d.owed.balance, false)}</b><small>{d.owed.overdue > 0 ? `${usd(d.owed.overdue, false)} overdue` : plural(d.owed.count, 'open invoice')}</small></Link>
            <Link className="figure" href="/invoices?show=paid"><span>Collected this month</span><b>{usd(d.cashMonth, false)}</b></Link>
            <Link className="figure" href="/jobs?show=completed"><span>Finished this month</span><b>{plural(d.completed.count, 'job')}</b><small>{usd(d.completed.revenue, false)} of work</small></Link>
            <Link className="figure" href="/numbers"><span>Gross profit this month</span><b>{d.completed.known ? usd(d.completed.gross, false) : '—'}</b><small>{d.completed.known ? `${Math.round((d.completed.gross / d.completed.knownRevenue) * 100)}% on ${d.completed.known} of ${plural(d.completed.count, 'job')}` : d.completed.count ? 'Record job costs to see it' : 'No finished jobs yet'}</small></Link>
          </div></Panel>
        <Panel title="Coming up" action={<Link href="/schedule" className="btn slim quiet">Schedule</Link>}>{d.upcoming.length ? <div className="rows">{d.upcoming.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}`}><span className="grow"><b>{j.name}</b><small>{j.scheduled_start <= d.now ? 'Today' : shortDate(j.scheduled_start)}{j.arrival_time ? `, ${time(j.arrival_time)}` : ''}{j.city ? ` · ${j.city}` : ''}</small></span><Swatch hex={j.color_hex} /><Tag s={j.status} /></Link>)}</div>
          : <Empty icon="calendar" title="No installs booked">Approved jobs appear here once you give them a date.</Empty>}</Panel>
      </div>
    </div></>
}
