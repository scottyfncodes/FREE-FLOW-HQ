import Link from 'next/link'
import { notFound } from 'next/navigation'
import { declineEstimate, extendEstimate, recordApproval, reviseEstimate, undoApproval } from '@/actions/estimates'
import { Head, Panel, Swatch, Tag } from '@/components/bits'
import { Builder } from '@/components/builder'
import { Contact } from '@/components/contact'
import { History, Reminders, loadHistory } from '@/components/history'
import { Icon } from '@/components/icon'
import { MessageButton } from '@/components/message'
import { ActButton, Choices, ConfirmButton, Copy, Field, FormSheet } from '@/components/ui'
import { APPROVAL_METHODS, label } from '@/lib/domain'
import { addDays, address, date, num, pct, stamp, today, usd } from '@/lib/format'
import { isId } from '@/lib/ids'
import { load, origin } from '@/lib/session'
import { getEstimate, products, readDoc, toPricing } from '@/server/estimates'

export const metadata = { title: 'Estimate' }
export default async function Estimate({ params }: PageProps<'/estimates/[id]'>) {
  const id = isId((await params).id)
  const d = await load('office', async (tx) => {
    const e = await getEstimate(tx, id)
    if (!e) notFound()
    const [c] = await tx`select * from customers where id = ${e.customer_id}`
    const [prop] = await tx`select * from properties where id = ${e.property_id}`
    const visuals = await tx`select id, name, file_id, jsonb_array_length(lines) as lines, jsonb_array_length(looks) as looks from visuals where estimate_id = ${id} order by created_at`
    const draft = e.status === 'draft'
    return { e, c, prop, visuals, h: await loadHistory(tx, { leadId: e.lead_id }), doc: await readDoc(tx, e),
      list: draft ? await products(tx) : [], colors: draft ? await tx`select name, hex from colors where active order by sort, name` : [], rates: draft ? (await tx`select * from pricing_settings`)[0] : null,
      options: draft ? [] : await tx`select * from estimate_options where estimate_id = ${id} order by sort`, job: (await tx`select id, number, status from jobs where estimate_id = ${id}`)[0], reasons: (await tx`select lost_reasons from business_settings`)[0].lost_reasons as string[] }
  })
  const { e, c, prop, visuals, h, ctx } = d
  const back: [string, string] = ['/estimates', 'Estimates'], refs = { customerId: c.id, leadId: e.lead_id, estimateId: id }
  const colorPanel = <Panel title="Color previews" action={<Link className="btn slim" href={`/vision?new=1&estimate=${id}`}><Icon name="camera" />Add</Link>}><div className="rows">{visuals.length ? visuals.map((v) => <Link key={v.id} className="row" href={`/vision/${v.id}`}><img src={`/api/files/${v.file_id}`} alt="" width={64} height={48} style={{ objectFit: 'cover', borderRadius: 4, height: 48 }} /><span className="grow"><b>{v.name}</b><small>{v.lines && v.looks ? `${v.looks} ${v.looks === 1 ? 'color' : 'colors'}, shown on the proposal` : 'Not finished, so not shown yet'}</small></span><Icon name="go" className="go" /></Link>) : <p className="row muted">Show them the color on their own house.</p>}</div></Panel>
  if (e.status === 'draft') return <><Head title={c.name} back={back} sub={<span className="inline"><Tag s="draft" /><span>#{e.number}{e.revision > 1 ? `, revision ${e.revision}` : ''}</span>{prop && <span>{prop.street}</span>}</span>}><Contact c={c as any} address={address(prop)} /></Head>
    {!prop && <div className="note warn" style={{ marginBottom: 16 }}><b>No property on this estimate</b><span>Set it on the <Link href={`/leads/${e.lead_id}`}>lead</Link> so the address shows on the proposal and the job.</span></div>}
    <Builder key={e.revision} doc={d.doc} products={d.list} colors={d.colors as any} difficulties={d.rates!.difficulties} rates={toPricing(d.rates)} customer={c as any} number={e.number}>{colorPanel}</Builder></>

  const open = ['sent', 'viewed'].includes(e.status), url = `${await origin()}/p/${e.public_token}`, now = today(ctx.tz)
  const state = e.expired ? 'expired' : e.status
  return <><Head title={c.name} back={back} sub={<span className="inline"><Tag s={state} /><span>#{e.number}{e.revision > 1 ? `, revision ${e.revision}` : ''}</span><span>{e.title}</span></span>}><Contact c={c as any} address={address(prop)} />{d.job && <Link className="btn primary" href={`/jobs/${d.job.id}`}><Icon name="job" />Open job #{d.job.number}</Link>}</Head>
    <div className="cols side"><div className="stack-l">
      {open && <Panel title={e.expired ? `Expired ${date(e.valid_until)}` : e.viewed_at ? 'They’ve opened it' : 'Ready to share'}><div className="panel-body stack">
        <p>{e.expired ? 'The customer can still read it but can’t approve it. Extend the date, or revise the prices.' : e.viewed_at ? `First opened ${stamp(e.viewed_at, ctx.tz)}. They can approve it from the link.` : 'Send the link from your own phone. You’ll see here when they open it.'}</p>
        <div className="actions">{e.expired ? <FormSheet label="Extend the date" icon="calendar" className="btn primary" title="Extend this proposal" action={extendEstimate} hidden={{ id }} submit="Save new date"><Field name="until" type="date" label="Good until" defaultValue={addDays(now, 14)} min={now} /></FormSheet>
          : <MessageButton kind={e.viewed_at ? 'estimate_followup' : 'estimate_send'} refs={refs} className="btn primary">{e.viewed_at ? 'Follow up' : 'Send proposal'}</MessageButton>}<Copy text={url} /><a className="btn" href={url} target="_blank" rel="noreferrer"><Icon name="eye" />View</a></div></div>
        <div className="panel-foot actions"><FormSheet label="They said yes" icon="check" className="btn" title="Record their approval" action={recordApproval} hidden={{ id }} submit="Approve & create job" intro={<p>This locks the proposal and opens a job with everything already filled in.</p>}>
            <Choices name="optionId" label="Which option?" value={d.options.length === 1 ? d.options[0].id : undefined} options={d.options.map((o) => [o.id, `${o.name}, ${usd(o.total)}`] as const)} /><Field name="name" label="Who approved it?" defaultValue={c.name} /><Choices name="method" label="How?" value="in_person" options={APPROVAL_METHODS} /><Field name="note" label="Note" optional /></FormSheet>
          <FormSheet label="They said no" icon="x" className="btn" title="Mark it declined" action={declineEstimate} hidden={{ id }} submit="Mark declined"><Field name="reason" label="Why?" defaultValue=""><option value="">Not sure</option>{d.reasons.map((r) => <option key={r}>{r}</option>)}</Field></FormSheet>
          <ConfirmButton act={reviseEstimate} input={{ id }} icon="edit" className="btn quiet" title="Revise this proposal?" body="It goes back to draft and the customer’s link shows that it’s being updated. The version they saw is kept on record." yes="Start revising">Revise</ConfirmButton></div></Panel>}
      {e.status === 'approved' && <div className="note good"><b>Approved by {e.approved_by_name}</b><span>{stamp(e.approved_at, ctx.tz)}, {e.approval_method === 'online' ? 'signed online' : label(APPROVAL_METHODS, e.approval_method).toLowerCase()}{e.approval_note ? `. ${e.approval_note}` : ''}</span>{d.job?.status === 'approved' && <ConfirmButton act={undoApproval} input={{ id }} className="btn slim" icon="undo" title="Undo this approval?" body="The job is deleted and the proposal goes back to waiting. This only works before any work, photos or invoices are added." yes="Undo approval">Approved by mistake</ConfirmButton>}</div>}
      {e.status === 'declined' && <div className="note bad"><b>Declined {date(today(ctx.tz, e.declined_at))}</b><span>{e.decline_reason ?? 'No reason given'}</span><ActButton act={reviseEstimate} input={{ id }} className="btn slim" icon="edit">Revise and try again</ActButton></div>}
      <Panel title={d.options.length > 1 ? 'Options' : 'What you quoted'}><div className="table-wrap"><table className="compare fold"><thead><tr><th>Option</th><th className="r">Customer pays</th><th className="r">Your cost</th><th className="r">Profit</th></tr></thead><tbody>{d.options.map((o) => { const rev = o.subtotal - o.discount, cost = o.material_cost + o.labor_cost + o.other_cost; return <tr key={o.id}><td><span className="inline"><Swatch hex={o.color_hex} />{o.name}</span>{e.approved_option_id === o.id && <Tag s="approved" />}</td><td className="r num" data-l="Customer pays">{usd(o.total)}</td><td className="r num" data-l="Your cost">{o.cost_complete ? usd(cost) : '—'}</td><td className="r num" data-l="Profit">{o.cost_complete ? <span>{usd(rev - cost)}<br /><span className="small muted">{pct(rev > 0 ? ((rev - cost) / rev) * 100 : null)}</span></span> : 'Costs missing'}</td></tr> })}</tbody></table></div>
        <div className="panel-foot small muted">{num(d.doc.measurements.runs.reduce((a, r) => a + (r.feet ?? 0), 0))} ft of gutter. Costs and profit are never shown to the customer. <Link href={`/estimates/${id}/preview`}>See their view</Link></div></Panel>
      <History activities={h.activities} refs={refs} tz={ctx.tz} /></div>
      <div className="stack-l"><Panel title="Details"><div className="panel-body stack"><dl className="kv"><div><dt>Customer</dt><dd><Link href={`/customers/${c.id}`}>{c.name}</Link></dd></div><div><dt>Property</dt><dd>{address(prop) || 'Not set'}</dd></div><div><dt>Good until</dt><dd>{date(e.valid_until)}</dd></div><div><dt>Deposit</dt><dd>{e.deposit_pct ? `${num(e.deposit_pct)}%` : 'None'}</dd></div></dl>{e.internal_notes && <p className="note pre break">{e.internal_notes}</p>}{d.doc.measurements.notes && <p className="note pre break">{d.doc.measurements.notes}</p>}</div></Panel>
        {colorPanel}<Reminders tasks={h.tasks} refs={refs} tz={ctx.tz} /></div></div></>
}
