import Link from 'next/link'
import { notFound } from 'next/navigation'
import { archiveCustomer, archiveProperty, saveProperty, updateCustomer } from '@/actions/crm'
import { createEstimate } from '@/actions/estimates'
import { Empty, Head, Panel, Tag } from '@/components/bits'
import { Contact } from '@/components/contact'
import { History, Reminders, loadHistory } from '@/components/history'
import { Icon } from '@/components/icon'
import { MessageButton } from '@/components/message'
import { Photos } from '@/components/photos'
import { ActButton, ConfirmButton, Field, FormSheet } from '@/components/ui'
import { address, mapUrl, phone, shortDate, usd } from '@/lib/format'
import { isId } from '@/lib/ids'
import { load } from '@/lib/session'

export const metadata = { title: 'Customer' }
const PropertyFields = ({ p }: { p?: any }) => <><Field name="label" label="Nickname" optional placeholder="Home, rental, office" defaultValue={p?.label ?? ''} /><Field name="street" label="Street address" defaultValue={p?.street ?? ''} /><div className="grid3"><Field name="city" label="City" defaultValue={p?.city ?? ''} /><Field name="state" label="State" defaultValue={p?.state ?? ''} /><Field name="zip" label="ZIP" inputMode="numeric" defaultValue={p?.zip ?? ''} /></div><Field name="notes" type="textarea" label="Access notes" optional placeholder="Gate code, dog, where to park" defaultValue={p?.notes ?? ''} /></>
export default async function Customer({ params }: PageProps<'/customers/[id]'>) {
  const id = isId((await params).id)
  const { c, props, leads, estimates, jobs, files, money, h, ctx } = await load('office', async (tx) => {
    const [c] = await tx`select * from customers where id = ${id}`
    if (!c) notFound()
    return { c, props: await tx`select * from properties where customer_id = ${id} and archived_at is null order by created_at`,
      leads: await tx`select lead_id, need, stage from pipeline where customer_id = ${id} and estimate_id is null and job_id is null order by created_at desc`,
      estimates: await tx`select e.id, e.number, e.title, e.status, (select total from estimate_options o where o.estimate_id = e.id order by (o.id = e.approved_option_id) desc nulls last, recommended desc, sort limit 1) as total from estimates e where customer_id = ${id} order by created_at desc`,
      jobs: await tx`select j.id, j.number, j.title, j.status, j.scheduled_start, j.contract_total, m.balance from jobs j join job_money m on m.job_id = j.id where j.customer_id = ${id} order by j.created_at desc`,
      files: await tx`select id, name, mime, kind, caption, created_at from files where customer_id = ${id} or job_id in (select id from jobs where customer_id = ${id}) order by created_at desc limit 60`,
      money: (await tx`select coalesce(sum(paid) filter (where status = 'sent'), 0) as paid, coalesce(sum(balance), 0) as balance from invoice_balances where customer_id = ${id}`)[0], h: await loadHistory(tx, { customerId: id }) }
  })
  return <>
    <Head title={c.name} back={['/customers', 'Customers']} sub={[c.company, phone(c.phone), c.email].filter(Boolean).join(' · ') || 'No contact details yet'}><Contact c={c as any} address={address(props[0])} /><MessageButton kind="general" refs={{ customerId: id }}>Message</MessageButton></Head>
    {c.archived_at && <div className="note warn between" style={{ marginBottom: 24 }}><span>This customer is archived.</span><ActButton act={archiveCustomer} input={{ id, restore: true }} className="btn slim">Restore</ActButton></div>}
    <div className="cols side"><div className="stack-l">
      <Panel title="Work" action={<FormSheet label="New estimate" icon="plus" className="btn slim" title="New estimate" action={createEstimate} hidden={{ customerId: id }} submit="Start estimate"><Field name="propertyId" label="Which property?" defaultValue={props[0]?.id ?? ''}>{props.map((p) => <option key={p.id} value={p.id}>{p.street}</option>)}<option value="">Not decided yet</option></Field></FormSheet>}>
        {jobs.length + estimates.length + leads.length ? <div className="rows">{leads.map((l) => <Link key={l.lead_id} className="row" href={`/leads/${l.lead_id}`}><Icon name="phone" /><span className="grow"><b>Lead</b><small>{l.need ?? 'No details'}</small></span><Tag s={l.stage} /></Link>)}
          {jobs.map((j) => <Link key={j.id} className="row" href={`/jobs/${j.id}`}><Icon name="job" /><span className="grow"><b>Job #{j.number}, {j.title}</b><small>{j.scheduled_start ? shortDate(j.scheduled_start) : 'Not scheduled'}{j.balance > 0 ? ` · ${usd(j.balance)} owed` : ''}</small></span><span className="end"><span className="num strong">{usd(j.contract_total)}</span><Tag s={j.status} /></span></Link>)}
          {estimates.map((e) => <Link key={e.id} className="row" href={`/estimates/${e.id}`}><Icon name="doc" /><span className="grow"><b>Estimate #{e.number}</b><small>{e.title}</small></span><span className="end">{e.total > 0 && <span className="num strong">{usd(e.total)}</span>}<Tag s={e.status} /></span></Link>)}</div> : <Empty icon="doc" title="No work yet">Start an estimate when you’re ready to price something.</Empty>}</Panel>
      <Panel title="Photos & documents"><div className="panel-body"><Photos files={files as any} upload={{ customerId: id }} kinds={[['site', 'Site photo'], ['document', 'Document']]} canDelete /></div></Panel>
      <History activities={h.activities} refs={{ customerId: id }} tz={ctx.tz} /></div>
      <div className="stack-l">
        <Panel title="Details" action={<FormSheet label="Edit" icon="edit" className="btn slim" title="Edit customer" action={updateCustomer} hidden={{ id }} submit="Save"><Field name="name" label="Name" defaultValue={c.name} /><Field name="company" label="Company" optional defaultValue={c.company ?? ''} /><Field name="phone" type="tel" label="Phone" optional defaultValue={c.phone ?? ''} /><Field name="email" type="email" label="Email" optional defaultValue={c.email ?? ''} /><Field name="notes" type="textarea" label="Notes" optional defaultValue={c.notes ?? ''} /></FormSheet>}>
          <div className="panel-body stack"><dl className="kv"><div><dt>Phone</dt><dd>{phone(c.phone) || '—'}</dd></div><div><dt>Email</dt><dd>{c.email ?? '—'}</dd></div><div><dt>Paid to date</dt><dd className="num">{usd(money.paid)}</dd></div><div><dt>Owes</dt><dd className="num">{usd(money.balance)}</dd></div></dl>{c.notes && <p className="note pre break">{c.notes}</p>}</div></Panel>
        <Panel title="Properties" action={<FormSheet label="Add" icon="plus" className="btn slim" title="Add a property" action={saveProperty} hidden={{ customerId: id }} submit="Save address"><PropertyFields /></FormSheet>}>
          <div className="rows">{props.length ? props.map((p) => <div key={p.id} className="row"><span className="grow"><b>{p.label ?? p.street}</b><small><a href={mapUrl(address(p))} target="_blank" rel="noreferrer">{address(p)}</a></small>{p.notes && <small className="pre">{p.notes}</small>}</span><FormSheet label={<span className="sr">Edit {p.street}</span>} icon="edit" className="icon-btn" title="Edit property" action={saveProperty} hidden={{ customerId: id, id: p.id }} submit="Save address"><PropertyFields p={p} /></FormSheet>
            <ConfirmButton act={archiveProperty} input={{ id: p.id }} className="icon-btn" icon="x" label={`Remove ${p.street}`} title="Remove this address?" body={`${p.street} won’t be offered for new work. Past estimates and jobs keep it.`} yes="Remove address" /></div>) : <p className="row muted">No address yet.</p>}</div></Panel>
        <Reminders tasks={h.tasks} refs={{ customerId: id }} tz={ctx.tz} />
        {!c.archived_at && <ConfirmButton act={archiveCustomer} input={{ id }} className="btn quiet" title={`Archive ${c.name}?`} body="They’ll disappear from your customer list. Their history is kept, and you can restore them any time." yes="Archive">Archive customer</ConfirmButton>}</div></div></>
}
