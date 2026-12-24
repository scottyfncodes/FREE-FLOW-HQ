import { withOrg, withoutOrg } from '@/lib/db'
import { addDays, address, time } from '@/lib/format'

const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')
/** RFC 5545 lines are at most 75 bytes; longer ones continue on the next line after a space. */
const fold = (l: string) => { const out: string[] = []; let cur = '', size = 0; for (const ch of l) { const n = Buffer.byteLength(ch); if (size + n > 74) { out.push(cur); cur = ' '; size = 1 } cur += ch; size += n } return [...out, cur].join('\r\n') }
const d = (s: string) => s.replace(/-/g, '')

export async function GET(req: Request, { params }: RouteContext<'/api/calendar/[token]'>) {
  const token = (await params).token.replace(/\.ics$/, '')
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404 })
  const [r] = await withoutOrg((tx) => tx<{ org: string | null }>`select public_calendar(${token}) as org`)
  if (!r?.org) return new Response(null, { status: 404 })
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? 'free-flow-hq'
  const { org, jobs, tasks } = await withOrg(r.org, null, async (tx) => ({ org: (await tx`select name, timezone from organizations`)[0],
    jobs: await tx`select j.id, j.number, j.scheduled_start, j.scheduled_end, j.arrival_time, j.instructions, j.color_name, j.updated_at, c.name, c.phone, p.street, p.city, p.state, p.zip from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id where j.status in ('scheduled','in_progress','completed') and j.scheduled_end > current_date - 60`,
    tasks: await tx`select t.id, t.title, t.due_on, t.due_time, t.created_at, c.name, p.street, p.city, p.state, p.zip from tasks t left join customers c on c.id = t.customer_id left join lateral (select * from properties where customer_id = t.customer_id and archived_at is null order by created_at limit 1) p on true where t.done_at is null and t.kind = 'visit' and t.due_on > current_date - 60` }))
  const utc = (x: Date | string) => new Date(x).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Free Flow HQ//Schedule//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(org.name)}`, `X-WR-TIMEZONE:${org.timezone}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H']
  for (const j of jobs) out.push('BEGIN:VEVENT', `UID:job-${j.id}@${host}`, `DTSTAMP:${utc(j.updated_at)}`, `DTSTART;VALUE=DATE:${d(j.scheduled_start)}`, `DTEND;VALUE=DATE:${d(addDays(j.scheduled_end, 1))}`, `SUMMARY:${esc(`${j.arrival_time ? `${time(j.arrival_time)} ` : ''}Install: ${j.name}`)}`,
    ...(j.street ? [`LOCATION:${esc(address(j as any))}`] : []), `DESCRIPTION:${esc([`Job #${j.number}`, j.color_name, j.phone, j.instructions].filter(Boolean).join('\n'))}`, `URL:https://${host}/jobs/${j.id}`, 'END:VEVENT')
  // Floating local times: the visit is at 9:00 wherever the house is.
  for (const t of tasks) { const s = t.due_time ? `${d(t.due_on)}T${t.due_time.slice(0, 5).replace(':', '')}00` : null; out.push('BEGIN:VEVENT', `UID:task-${t.id}@${host}`, `DTSTAMP:${utc(t.created_at)}`, ...(s ? [`DTSTART:${s}`, 'DURATION:PT1H'] : [`DTSTART;VALUE=DATE:${d(t.due_on)}`]), `SUMMARY:${esc([t.title, t.name].filter(Boolean).join(', '))}`, ...(t.street ? [`LOCATION:${esc(address(t as any))}`] : []), 'END:VEVENT') }
  out.push('END:VCALENDAR')
  return new Response(out.map(fold).join('\r\n') + '\r\n', { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=300', 'Content-Disposition': 'inline; filename="schedule.ics"' } })
}
