import Link from 'next/link'
import { notFound } from 'next/navigation'
import { editInvoice, recordPayment, sendInvoice, voidInvoice, voidPayment } from '@/actions/jobs'
import { Head, Panel, Tag } from '@/components/bits'
import { Contact } from '@/components/contact'
import { Icon } from '@/components/icon'
import { InvoicePaper } from '@/components/invoice-paper'
import { MessageButton } from '@/components/message'
import { ActButton, Choices, ConfirmButton, Copy, Field, FormSheet } from '@/components/ui'
import { PAYMENT_METHODS, label } from '@/lib/domain'
import { date, stamp, today, usd } from '@/lib/format'
import { isId } from '@/lib/ids'
import { load, origin } from '@/lib/session'
import { invoiceState } from '@/server/invoices'
import { business } from '@/server/public'
export const metadata = { title: 'Invoice' }
export default async function Invoice({ params }: PageProps<'/invoices/[id]'>) {
  const id = isId((await params).id)
  const { i, c, who, b, payments, ctx } = await load('office', async (tx) => {
    const [i] = await tx`select i.*, b.paid, b.balance, j.number as job_number from invoices i join invoice_balances b on b.invoice_id = i.id join jobs j on j.id = i.job_id where i.id = ${id}`
    if (!i) notFound()
    return { i, c: (await tx`select * from customers where id = ${i.customer_id}`)[0], who: (await tx`select c.name, p.street, p.city, p.state, p.zip from jobs j join customers c on c.id = j.customer_id left join properties p on p.id = j.property_id where j.id = ${i.job_id}`)[0], b: await business(tx), payments: await tx`select * from payments where invoice_id = ${id} and voided_at is null order by received_on` }
  })
  const now = today(ctx.tz), state = invoiceState(i as any, now), url = `${await origin()}/i/${i.public_token}`, refs = { customerId: c.id, jobId: i.job_id, invoiceId: id }, late = state === 'overdue'
  return <><Head title={`Invoice #${i.number}`} back={['/invoices', 'Invoices']} sub={<span className="inline"><Tag s={state} /><Link href={`/customers/${c.id}`}>{c.name}</Link><Link href={`/jobs/${i.job_id}`}>Job #{i.job_number}</Link></span>}><Contact c={c as any} /></Head>
    <div className="cols side"><div className="stack-l">
      {i.status === 'draft' && <Panel title="Check it, then issue it"><div className="panel-body stack"><p>The customer can’t see this yet. Once it’s issued, the amounts are locked and it counts as money owed.</p>{!i.notes && <div className="note warn"><b>No payment instructions</b><span>Say how you like to be paid. <Link href="/settings/proposals">Add it once in settings</Link>, or edit this invoice.</span></div>}<div className="actions"><ActButton act={sendInvoice} input={{ id }} className="btn primary" icon="check">Issue invoice</ActButton><ConfirmButton act={voidInvoice} input={{ id }} className="btn quiet" icon="trash" title="Delete this draft?" body="You can draft it again from the job any time." yes="Delete draft">Delete draft</ConfirmButton></div></div></Panel>}
      {i.status === 'sent' && <Panel title={i.balance > 0 ? `${usd(i.balance)} to collect` : 'Paid in full'} sub={i.viewed_at ? `Opened by the customer ${stamp(i.viewed_at, ctx.tz)}` : i.balance > 0 ? 'The customer hasn’t opened it yet' : undefined}><div className="panel-body actions">{i.balance > 0 ? <><FormSheet label="Record payment" icon="money" className="btn primary" title="Record a payment" action={recordPayment} hidden={{ id }} submit="Save payment"><Field name="amount" type="number" label="Amount received" pre="$" defaultValue={i.balance.toFixed(2)} /><Choices name="method" label="How did they pay?" value="check" options={PAYMENT_METHODS} /><div className="grid2"><Field name="receivedOn" type="date" label="Date" defaultValue={now} max={now} /><Field name="reference" label="Check # or note" optional /></div></FormSheet>
        <MessageButton kind={late ? 'payment_reminder' : 'invoice_send'} refs={refs} className="btn">{late ? 'Send reminder' : 'Send invoice'}</MessageButton></> : <MessageButton kind="review_request" refs={refs} icon="star" className="btn primary">Ask for a review</MessageButton>}<Copy text={url} /><a className="btn" href={url} target="_blank" rel="noreferrer"><Icon name="eye" />View</a></div></Panel>}
      <div className="panel"><InvoicePaper i={i} b={b} who={who} payments={payments} fileQuery="" overdue={late} /></div></div>
      <div className="stack-l">{payments.length > 0 && <Panel title="Payments"><div className="rows">{payments.map((p) => <div key={p.id} className="row"><span className="grow"><b className="num">{usd(p.amount)}</b><small>{label(PAYMENT_METHODS, p.method)}{p.reference ? ` ${p.reference}` : ''}, {date(p.received_on)}</small></span><ConfirmButton act={voidPayment} input={{ id: p.id }} className="icon-btn" icon="x" label={`Remove ${usd(p.amount)} payment`} title="Remove this payment?" body={`${usd(p.amount)} goes back to being owed. The removal is kept in the history.`} yes="Remove payment" /></div>)}</div></Panel>}
        {i.status !== 'void' && <Panel title="Due date & payment note" action={<FormSheet label="Edit" icon="edit" className="btn slim" title="Edit invoice" action={editInvoice} hidden={{ id }} submit="Save"><Field name="dueOn" type="date" label="Due" defaultValue={i.due_on} min={i.issued_on} /><Field name="notes" type="textarea" label="How to pay" optional defaultValue={i.notes ?? ''} /></FormSheet>}><div className="panel-body stack-s"><p>Due {date(i.due_on)}</p>{i.notes && <p className="muted pre">{i.notes}</p>}</div></Panel>}
        {i.status === 'sent' && i.paid === 0 && <ConfirmButton act={voidInvoice} input={{ id }} className="btn quiet" title={`Void invoice #${i.number}?`} body="The customer’s link will say it was cancelled. You can then bill the job again." yes="Void invoice">Void invoice</ConfirmButton>}</div></div></>
}
