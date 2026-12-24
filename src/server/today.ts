import 'server-only'
import type { Tx } from '@/lib/db'
import { addDays, date, dayOf, plural, relative, shortDate, time, today, usd } from '@/lib/format'
import type { TemplateKind } from '@/lib/domain'
import { profitability } from './jobs'

type C = { orgId: string; userId: string | null; tz: string }

export interface Todo {
  key: string
  /** lower comes first */
  rank: number
  kind: 'money' | 'job' | 'lead' | 'estimate' | 'task' | 'review'
  /** Label for a button that opens the thing, when there is no message to send. */
  go?: string
  title: string
  detail: string
  href: string
  tone: 'bad' | 'warn' | 'info'
  message?: { kind: TemplateKind; customerId: string; estimateId?: string; jobId?: string; invoiceId?: string; leadId?: string }
  taskId?: string
}

/** What needs doing, worked out from the records themselves so it can’t go stale. */
export async function todos(tx: Tx, c: C): Promise<Todo[]> {
  const now = today(c.tz)
  const [{ followup_days }] = await tx`select followup_days from business_settings`
  const out: Todo[] = []

  for (const j of await tx`select j.id, j.title, j.status, j.arrival_time, j.scheduled_start, j.scheduled_end, j.customer_id, c.name, p.street, p.city from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id
      where j.status in ('scheduled','in_progress') and j.scheduled_start <= ${now} order by j.arrival_time nulls last`) {
    const late = j.scheduled_end < now
    out.push(late
      ? { key: `job-late-${j.id}`, rank: 20, kind: 'job', tone: 'warn', go: 'Open job', title: `Finish or reschedule ${j.name}`, detail: `Was due to wrap up ${relative(j.scheduled_end, now)}`, href: `/jobs/${j.id}` }
      : { key: `job-today-${j.id}`, rank: 5, kind: 'job', tone: 'info', title: `Install today: ${j.name}`, detail: [time(j.arrival_time), j.street, j.city].filter(Boolean).join(' · ') || 'No address on file', href: `/jobs/${j.id}`,
          ...(j.status === 'scheduled' ? { message: { kind: 'on_my_way' as const, customerId: j.customer_id, jobId: j.id } } : {}) })
  }
  for (const t of await tx`select t.*, c.name from tasks t left join customers c on c.id = t.customer_id where t.done_at is null and t.due_on <= ${now} order by t.due_on, t.due_time nulls last`)
    out.push({ key: `task-${t.id}`, rank: t.due_on < now ? 12 : 15, kind: 'task', tone: t.due_on < now ? 'bad' : 'info', title: t.title, detail: [t.name, t.due_time ? time(t.due_time) : '', t.due_on < now ? `Due ${relative(t.due_on, now)}` : 'Due today'].filter(Boolean).join(' · '),
      href: t.job_id ? `/jobs/${t.job_id}` : t.lead_id ? `/leads/${t.lead_id}` : t.customer_id ? `/customers/${t.customer_id}` : '/schedule', taskId: t.id })
  for (const i of await tx`select b.*, c.name from invoice_balances b join customers c on c.id = b.customer_id where b.status = 'sent' and b.balance > 0 and b.due_on < ${now} order by b.due_on`)
    out.push({ key: `inv-${i.invoice_id}`, rank: 10, kind: 'money', tone: 'bad', title: `${i.name} owes ${usd(i.balance)}`, detail: `Invoice #${i.number} was due ${relative(i.due_on, now)}`, href: `/invoices/${i.invoice_id}`, message: { kind: 'payment_reminder', customerId: i.customer_id, invoiceId: i.invoice_id, jobId: i.job_id } })
  for (const l of await tx`select * from pipeline where stage in ('new','contacted') and estimate_id is null order by created_at`) {
    const day = dayOf(l.created_at, c.tz)
    if (l.stage === 'new') out.push({ key: `lead-${l.lead_id}`, rank: 8, kind: 'lead', tone: 'warn', title: `Call back ${l.customer_name}`, detail: `New lead ${relative(day, now)}${l.need ? ` · ${l.need}` : ''}`, href: `/leads/${l.lead_id}`, message: { kind: 'lead_reply', customerId: l.customer_id, leadId: l.lead_id } })
    else if (l.follow_up_on && l.follow_up_on <= now) out.push({ key: `lead-${l.lead_id}`, rank: 14, kind: 'lead', tone: 'info', title: `Follow up with ${l.customer_name}`, detail: `You planned this for ${relative(l.follow_up_on, now)}`, href: `/leads/${l.lead_id}`, message: { kind: 'lead_reply', customerId: l.customer_id, leadId: l.lead_id } })
  }
  for (const j of await tx`select j.id, j.contract_total, c.name, j.created_at from jobs j join customers c on c.id = j.customer_id where j.status = 'approved' order by j.created_at`)
    out.push({ key: `sched-${j.id}`, rank: 11, kind: 'job', tone: 'warn', title: `Schedule ${j.name}`, detail: `Approved ${relative(dayOf(j.created_at, c.tz), now)} · ${usd(j.contract_total, false)}`, href: `/jobs/${j.id}`, go: 'Pick a date' })
  for (const j of await tx`select j.id, c.name, m.billable_total - m.invoiced as left_to_bill, j.completed_at, (select i.id from invoices i where i.job_id = j.id and i.status = 'draft' limit 1) as draft
      from jobs j join customers c on c.id = j.customer_id join job_money m on m.job_id = j.id where j.status = 'completed' and not m.has_final order by j.completed_at`)
    out.push({ key: `bill-${j.id}`, rank: 9, kind: 'money', tone: 'warn', title: `Invoice ${j.name}`, detail: `Job done ${relative(dayOf(j.completed_at, c.tz), now)} · ${usd(j.left_to_bill)} left to bill`, go: 'Make the invoice', href: j.draft ? `/invoices/${j.draft}` : `/jobs/${j.id}#money` })
  for (const e of await tx`select e.id, e.number, e.sent_at, e.viewed_at, e.valid_until, e.customer_id, e.lead_id, e.status, c.name,
      (select max(a.occurred_at) from activities a where a.customer_id = e.customer_id and a.kind in ('call','text','email','visit') and a.occurred_at > e.sent_at + interval '10 minutes') as last_touch
      from estimates e join customers c on c.id = e.customer_id where e.status in ('sent','viewed') order by e.sent_at`) {
    const quiet = dayOf(e.last_touch ?? e.sent_at, c.tz)
    const msg = { kind: 'estimate_followup' as const, customerId: e.customer_id, estimateId: e.id, leadId: e.lead_id }
    if (e.valid_until && e.valid_until < now) out.push({ key: `est-${e.id}`, rank: 22, kind: 'estimate', tone: 'warn', title: `${e.name}’s proposal expired`, detail: `Extend it, revise it or mark it lost`, go: 'Open it', href: `/estimates/${e.id}` })
    else if (addDays(quiet, followup_days) <= now) out.push({ key: `est-${e.id}`, rank: 13, kind: 'estimate', tone: 'info', title: `Follow up with ${e.name}`, detail: e.viewed_at ? `Opened proposal #${e.number}, hasn’t answered` : `Hasn’t opened proposal #${e.number}, sent ${relative(dayOf(e.sent_at, c.tz), now)}`, href: `/estimates/${e.id}`, message: msg })
    else if (e.valid_until && e.valid_until <= addDays(now, 3)) out.push({ key: `exp-${e.id}`, rank: 16, kind: 'estimate', tone: 'info', title: `${e.name}’s proposal expires ${relative(e.valid_until, now)}`, detail: `Proposal #${e.number}`, href: `/estimates/${e.id}`, message: msg })
  }
  for (const e of await tx`select e.id, e.number, c.name, e.updated_at from estimates e join customers c on c.id = e.customer_id join leads l on l.id = e.lead_id where e.status = 'draft' and l.status <> 'lost' order by e.updated_at`)
    out.push({ key: `draft-${e.id}`, rank: 17, kind: 'estimate', tone: 'info', go: 'Keep going', title: `Finish ${e.name}’s estimate`, detail: `Draft #${e.number}, last touched ${relative(dayOf(e.updated_at, c.tz), now)}`, href: `/estimates/${e.id}` })
  for (const j of await tx`select j.id, j.customer_id, c.name from pipeline p join jobs j on j.id = p.job_id join customers c on c.id = j.customer_id where p.stage = 'paid' and j.review_requested_at is null and j.completed_at > now() - interval '60 days'`)
    out.push({ key: `review-${j.id}`, rank: 25, kind: 'review', tone: 'info', title: `Ask ${j.name} for a review`, detail: 'Paid in full and finished', href: `/jobs/${j.id}`, message: { kind: 'review_request', customerId: j.customer_id, jobId: j.id } })

  const hidden = new Set((await tx`select key from snoozes where until > ${now}`).map((s) => s.key))
  return out.filter((t) => !hidden.has(t.key)).sort((a, b) => a.rank - b.rank)
}

export async function dashboard(tx: Tx, c: C) {
  const now = today(c.tz)
  const monthStart = `${now.slice(0, 7)}-01`
  const stages = await tx<{ stage: string; count: number; value: number; unpriced: number }>`
    select stage, count(*) as count, coalesce(sum(coalesce(contract_total, estimate_value)), 0) as value, count(*) filter (where coalesce(contract_total, estimate_value, 0) = 0) as unpriced
    from pipeline where stage <> 'completed' and stage <> 'paid' or completed_at >= (${monthStart}::date::timestamp at time zone ${c.tz}) group by stage`
  const [owed] = await tx`select coalesce(sum(balance), 0) as balance, count(*) filter (where balance > 0) as count, coalesce(sum(balance) filter (where due_on < ${now}), 0) as overdue from invoice_balances where status = 'sent'`
  const [cash] = await tx`select coalesce(sum(p.amount) filter (where p.received_on >= ${monthStart}), 0) as month from payments p where p.voided_at is null`
  const upcoming = await tx`select j.id, j.number, j.title, j.status, j.scheduled_start, j.scheduled_end, j.arrival_time, j.color_name, j.color_hex, c.name, p.street, p.city, w.name as crew
    from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id left join crews w on w.id = j.crew_id
    where j.status in ('scheduled','in_progress') and j.scheduled_end >= ${now} order by j.scheduled_start, j.arrival_time nulls last limit 5`
  const done = await tx`select j.*, m.* from jobs j join job_money m on m.job_id = j.id where j.status = 'completed' and j.completed_at >= (${monthStart}::date::timestamp at time zone ${c.tz})`
  const profits = done.map((j) => profitability(j, j))
  const known = profits.filter((p) => p.complete)
  return {
    now, stages: Object.fromEntries(stages.map((s) => [s.stage, s])), owed, cashMonth: cash.month as number, upcoming,
    completed: { count: done.length, revenue: profits.reduce((a, p) => a + p.revenue, 0), known: known.length, knownRevenue: known.reduce((a, p) => a + p.revenue, 0), gross: known.reduce((a, p) => a + p.act.gross, 0) },
  }
}

/** What still has to be supplied before estimates can be trusted. */
export async function setup(tx: Tx) {
  const [b] = await tx`select phone, email, estimate_terms, review_url from business_settings`
  const [p] = await tx`select labor_rate, waste_pct, material_markup_pct, labor_markup_pct, overhead_pct, target_margin_pct from pricing_settings`
  const [k] = await tx`select count(*) as total, count(*) filter (where unit_cost is null) as no_cost,
    count(*) filter (where price_method = 'set' and unit_price is null) as no_price, count(*) filter (where calc_every is null and calc_basis <> 'manual') as no_rule,
    count(*) filter (where price_method = 'markup' and markup_pct is null) as uses_markup, count(*) filter (where labor_method = 'time') as uses_time from products where active`
  const steps = [
    { id: 'products', title: 'Add what you install', detail: k.total ? `${plural(k.total, 'item')} in your price book` : 'Gutters, downspouts and parts you carry', done: k.total > 0, href: '/pricebook' },
    { id: 'prices', title: 'Fill in your costs and prices', detail: !k.total ? 'After you add products' : [k.no_cost && `${k.no_cost} without a cost`, k.no_price && `${k.no_price} without a price`, k.no_rule && `${k.no_rule} without a spacing rule`].filter(Boolean).join(', ') || 'Every item has a cost and a price', done: k.total > 0 && !k.no_cost && !k.no_price && !k.no_rule, href: '/pricebook/prices' },
    { id: 'rates', title: 'Set labor rate and waste', detail: 'Needed to know what a job really costs you', done: p.labor_rate !== null && p.waste_pct !== null && (!k.uses_markup || p.material_markup_pct !== null), href: '/pricebook/rates' },
    { id: 'contact', title: 'Add your business contact details', detail: 'Shown on proposals and invoices', done: !!b.phone || !!b.email, href: '/settings' },
    { id: 'terms', title: 'Write your estimate terms', detail: 'Payment terms, warranty, what’s included', done: !!b.estimate_terms, href: '/settings/proposals' },
    { id: 'review', title: 'Add your review link', detail: 'So you can ask happy customers for a review', done: !!b.review_url, href: '/settings' },
  ]
  return { steps, left: steps.filter((s) => !s.done).length }
}

export async function numbers(tx: Tx, c: C) {
  const now = today(c.tz)
  const from = `${Number(now.slice(0, 4)) - (now.slice(5, 7) === '12' ? 0 : 1)}-${String((Number(now.slice(5, 7)) % 12) + 1).padStart(2, '0')}-01`
  const months = await tx`with m as (select generate_series(${from}::date, ${now}::date, interval '1 month')::date as month)
    select m.month,
      (select coalesce(sum(p.amount), 0) from payments p where p.voided_at is null and date_trunc('month', p.received_on) = m.month) as collected,
      (select count(*) from leads l where date_trunc('month', l.created_at at time zone ${c.tz}) = m.month) as leads
    from m order by m.month`
  const [conv] = await tx`select count(*) as sent, count(*) filter (where e.status = 'approved') as won, count(*) filter (where e.status = 'declined') as lost,
      count(*) filter (where e.status in ('sent','viewed')) as open,
      avg(extract(epoch from e.approved_at - e.sent_at) / 86400) filter (where e.status = 'approved') as days
    from estimates e where e.sent_at is not null and e.sent_at >= (${from}::date::timestamp at time zone ${c.tz})`
  const sources = await tx`select coalesce(l.source, 'Not recorded') as source, count(*) as leads, count(p.job_id) filter (where p.stage not in ('lost','declined')) as won, coalesce(sum(p.contract_total) filter (where p.stage not in ('lost','declined')), 0) as value
    from leads l join pipeline p on p.lead_id = l.id where l.created_at >= (${from}::date::timestamp at time zone ${c.tz}) group by 1 order by won desc, leads desc`
  const referrers = await tx`select referred_by as name, count(*) as leads from leads where referred_by is not null group by 1 order by 2 desc, 1 limit 8`
  const lost = await tx`select reason, count(*) as n from (
      select lost_reason as reason from leads where status = 'lost' and lost_at >= (${from}::date::timestamp at time zone ${c.tz})
      union all select coalesce(e.decline_reason, 'No reason given') from estimates e join leads l on l.id = e.lead_id where e.status = 'declined' and l.status <> 'lost' and e.declined_at >= (${from}::date::timestamp at time zone ${c.tz})) x group by 1 order by 2 desc`
  const jobs = (await tx`select j.*, m.*, c.name from jobs j join job_money m on m.job_id = j.id join customers c on c.id = j.customer_id
    where j.status = 'completed' and j.completed_at >= (${from}::date::timestamp at time zone ${c.tz}) order by j.completed_at desc limit 200`).map((j) => ({
    id: j.id as string, number: j.number as number, name: j.name as string, day: dayOf(j.completed_at, c.tz), estHours: j.est_labor_hours as number, actHours: j.actual_hours as number | null, ...profitability(j, j) }))
  return { months: months.map((m) => ({ month: m.month as string, collected: m.collected as number, leads: m.leads as number })), conv, sources, referrers, lost, jobs }
}
export { shortDate, date }
