import Link from 'next/link'
import { Scroller } from '@/components/scroller'
import { Empty, Head, Panel, Tag } from '@/components/bits'
import { date, today, usd } from '@/lib/format'
import { load } from '@/lib/session'
import { invoiceState } from '@/server/invoices'
export const metadata = { title: 'Invoices' }
const VIEWS = [['open', 'Unpaid'], ['draft', 'Drafts'], ['paid', 'Paid'], ['all', 'All']] as const
export default async function Invoices({ searchParams }: PageProps<'/invoices'>) {
  const sp = await searchParams
  const { rows, toBill, ctx } = await load('office', async (tx) => ({ rows: await tx`select b.*, c.name from invoice_balances b join customers c on c.id = b.customer_id order by b.due_on desc, b.number desc limit 500`, toBill: await tx`select j.id, c.name, m.billable_total - m.invoiced as remaining from jobs j join customers c on c.id = j.customer_id join job_money m on m.job_id = j.id where j.status = 'completed' and not m.has_final and not exists (select 1 from invoices i where i.job_id = j.id and i.status = 'draft') order by j.completed_at` }))
  const now = today(ctx.tz), all = rows.map((r) => ({ ...r, state: invoiceState(r as any, now) }) as any)
  const kind = (s: string) => (['sent', 'overdue', 'partial'].includes(s) ? 'open' : s)
  const at = VIEWS.find(([k]) => k === sp.show)?.[0] ?? 'open', list = all.filter((i) => at === 'all' || kind(i.state) === at)
  if (at === 'open') list.sort((a, b) => a.due_on.localeCompare(b.due_on))
  const owed = all.reduce((a, i) => a + i.balance, 0), over = all.filter((i) => i.state === 'overdue').reduce((a, i) => a + i.balance, 0)
  return <><Head title="Invoices" sub={owed > 0 ? `${usd(owed)} waiting to be paid${over > 0 ? `, ${usd(over)} overdue` : ''}` : 'Nothing is owed right now'} /><div className="stack">
    {toBill.length > 0 && <Panel title="Finished, not invoiced"><div className="rows">{toBill.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}#money`}><span className="grow"><b>{j.name}</b><small>Open the job to invoice it</small></span><span className="num strong">{usd(j.remaining)}</span></Link>)}</div></Panel>}
    <Scroller aria-label="Filter">{VIEWS.map(([k, l]) => <Link key={k} className="chip" href={`/invoices?show=${k}`} aria-current={at === k ? 'page' : undefined}>{l} <span className="num">{all.filter((i) => k === 'all' || kind(i.state) === k).length}</span></Link>)}</Scroller>
    <Panel>{list.length ? <div className="rows">{list.map((i) => <Link key={i.invoice_id} className="row" href={`/invoices/${i.invoice_id}`}><span className="grow"><b>{i.name}</b><small>#{i.number} · {i.state === 'paid' ? `issued ${date(i.issued_on)}` : `due ${date(i.due_on)}`}</small></span><span className="end"><span className="num strong">{usd(kind(i.state) === 'open' ? i.balance : i.total)}</span><Tag s={i.state} /></span></Link>)}</div> : <Empty icon="money" title={at === 'open' ? 'Everyone’s paid up' : 'Nothing here'}>{rows.length ? 'Try another filter.' : 'Invoices start from a job, already filled in from the approved proposal.'}</Empty>}</Panel></div></>
}
