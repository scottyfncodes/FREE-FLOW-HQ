import Link from 'next/link'
import { finishTask } from '@/actions/crm'
import { Head, Panel, Swatch } from '@/components/bits'
import { Icon } from '@/components/icon'
import { ActButton } from '@/components/ui'
import { CalendarHelp } from '@/components/calendar-help'
import { addDays, dayOf, shortDate, time, today, usd } from '@/lib/format'
import { load, origin } from '@/lib/session'
export const metadata = { title: 'Schedule' }
const wd = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(new Date(`${d}T12:00:00Z`))
export default async function Schedule({ searchParams }: PageProps<'/schedule'>) {
  const f = (await searchParams).from
  const { ctx, jobs, tasks, waiting, late, token, from, now } = await load('crew', async (tx, c) => {
    const now = today(c.tz), from = typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f)) ? f : now, to = addDays(from, 13), office = c.role !== 'crew'
    return { now, from, jobs: await tx`select j.id, j.number, j.status, j.scheduled_start, j.scheduled_end, j.arrival_time, j.color_hex, c.name, p.street, p.city, w.name as crew from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id left join crews w on w.id = j.crew_id where j.status in ('scheduled','in_progress','completed') and j.scheduled_start <= ${to} and j.scheduled_end >= ${from} order by j.arrival_time nulls last`,
      tasks: office ? await tx`select t.*, c.name, p.street, p.city from tasks t left join customers c on c.id = t.customer_id left join lateral (select street, city from properties where customer_id = t.customer_id and archived_at is null order by created_at limit 1) p on true where t.done_at is null and t.due_on between ${from} and ${to} order by t.due_time nulls last` : [],
      waiting: office ? await tx`select j.id, j.contract_total, j.created_at, c.name, p.city from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id where j.status = 'approved' order by j.created_at` : [], late: await tx`select j.id, c.name, j.scheduled_end from jobs j join customers c on c.id = j.customer_id where j.status in ('scheduled','in_progress') and j.scheduled_end < ${now} order by j.scheduled_end`,
      token: office ? (await tx`select calendar_token from business_settings`)[0].calendar_token as string : '' }
  })
  const url = token ? `${await origin()}/api/calendar/${token}` : ''
  return <><Head title="Schedule" sub={`${shortDate(from)} to ${shortDate(addDays(from, 13))}`}><Link className="btn" href={`/schedule?from=${addDays(from, -14)}`} aria-label="Earlier two weeks"><Icon name="back" /></Link>{from !== now && <Link className="btn" href="/schedule">Today</Link>}<Link className="btn" href={`/schedule?from=${addDays(from, 14)}`} aria-label="Later two weeks"><Icon name="go" /></Link></Head>
    <div className="cols side"><Panel><div>{Array.from({ length: 14 }, (_, i) => addDays(from, i)).map((day) => { const js = jobs.filter((j) => j.scheduled_start <= day && j.scheduled_end >= day), ts = tasks.filter((t) => t.due_on === day), empty = !js.length && !ts.length
      return <div key={day} className={`day ${day === now ? 'now' : ''}`}><div className="when"><span>{wd(day, { weekday: 'short' })}</span><b>{Number(day.slice(8))}</b>{(day.endsWith('-01') || day === from) && <span>{wd(day, { month: 'short' })}</span>}</div><div className="stack-s" style={{ alignContent: 'center' }}>{js.map((j) => <Link key={j.id} className={`event ${j.status === 'completed' ? 'done' : ''}`} href={`/jobs/${j.id}`}><span className="between"><b>{j.name}</b><Swatch hex={j.color_hex} /></span><small>{[j.arrival_time && j.scheduled_start === day ? time(j.arrival_time) : '', j.scheduled_start !== j.scheduled_end ? `Day ${Math.round((Date.parse(day) - Date.parse(j.scheduled_start)) / 864e5) + 1}` : '', [j.street, j.city].filter(Boolean).join(', '), j.crew, j.status === 'completed' ? 'Done' : ''].filter(Boolean).join(' · ')}</small></Link>)}
        {ts.map((t) => <div key={t.id} className="event visit"><span className="between"><Link href={t.job_id ? `/jobs/${t.job_id}` : t.lead_id ? `/leads/${t.lead_id}` : t.customer_id ? `/customers/${t.customer_id}` : '/schedule'}><b>{t.title}</b></Link><ActButton act={finishTask} input={{ id: t.id }} className="icon-btn" icon="check" label={`Mark “${t.title}” done`} /></span><small>{[time(t.due_time), t.name, [t.street, t.city].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</small></div>)}{empty && <span className="small muted">Open</span>}</div></div> })}</div></Panel>
      <div className="stack-l">{late.length > 0 && <Panel title="Past their date"><div className="rows">{late.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}`}><span className="grow"><b>{j.name}</b><small>Was due {shortDate(j.scheduled_end)}</small></span><Icon name="go" className="go" /></Link>)}</div></Panel>}
        {ctx.role !== 'crew' && <><Panel title="Needs a date">{waiting.length ? <div className="rows">{waiting.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}`}><span className="grow"><b>{j.name}</b><small>{[j.city, `sold ${shortDate(dayOf(j.created_at, ctx.tz))}`].filter(Boolean).join(' · ')}</small></span><span className="num strong">{usd(j.contract_total, false)}</span><Icon name="go" className="go" /></Link>)}</div> : <p className="panel-body muted">Every sold job is on the calendar.</p>}</Panel>
        <CalendarHelp url={url} /></>}</div></div></>
}
