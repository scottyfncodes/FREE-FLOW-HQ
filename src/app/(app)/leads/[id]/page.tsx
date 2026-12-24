import Link from 'next/link'
import { notFound } from 'next/navigation'
import { loseLead, markContacted, reopenLead, updateLead } from '@/actions/crm'
import { createEstimate } from '@/actions/estimates'
import { Head, Panel, Tag } from '@/components/bits'
import { Contact } from '@/components/contact'
import { History, Reminders, loadHistory } from '@/components/history'
import { Icon } from '@/components/icon'
import { MessageButton } from '@/components/message'
import { ActButton, Choices, Field, FormSheet } from '@/components/ui'
import { address, date, phone, relative, today, usd } from '@/lib/format'
import { load } from '@/lib/session'
import { isId } from '@/lib/ids'

export const metadata = { title: 'Lead' }
export default async function Lead({ params }: PageProps<'/leads/[id]'>) {
  const id = isId((await params).id)
  const r = await load('office', async (tx) => {
    const [l] = await tx`select l.*, p.stage, p.job_id from leads l join pipeline p on p.lead_id = l.id where l.id = ${id}`
    if (!l) notFound()
    const [c] = await tx`select * from customers where id = ${l.customer_id}`
    const props = await tx`select * from properties where customer_id = ${l.customer_id} and archived_at is null order by created_at`
    const estimates = await tx`select e.id, e.number, e.status, e.title, (select total from estimate_options o where o.estimate_id = e.id order by (o.id = e.approved_option_id) desc nulls last, recommended desc, sort limit 1) as total from estimates e where e.lead_id = ${id} order by e.created_at desc`
    const [b] = await tx`select lead_sources, lost_reasons from business_settings`
    return { l, c, props, estimates, b, h: await loadHistory(tx, { leadId: id }) }
  })
  const { l, c, props, estimates, b, h, ctx } = r
  const prop = props.find((p) => p.id === l.property_id)
  const refs = { customerId: c.id, leadId: id }
  return <>
    <Head title={c.name} back={['/pipeline', 'Pipeline']} sub={<span className="inline"><Tag s={l.stage} />{l.source && <span>{l.source}{l.referred_by ? `, from ${l.referred_by}` : ''}</span>}</span>}>
      <Contact c={c as any} address={address(prop)} /><MessageButton kind="lead_reply" refs={refs}>Message</MessageButton></Head>
    <div className="cols side"><div className="stack-l">
      {l.stage === 'lost' && <div className="note bad between"><span><b>Lost: {l.lost_reason}</b>{l.lost_notes && <><br />{l.lost_notes}</>}</span><ActButton act={reopenLead} input={{ id }} className="btn slim" icon="undo">Reopen</ActButton></div>}
      <Panel title="Next step"><div className="panel-body stack">
        {l.need && <p className="pre break">“{l.need}”</p>}
        {l.job_id ? <Link className="btn primary" href={`/jobs/${l.job_id}`}><Icon name="job" />Open the job</Link>
          : <div className="actions"><ActButton act={createEstimate} input={{ leadId: id }} className="btn primary" icon="doc">{estimates.length ? 'Another estimate' : 'Start an estimate'}</ActButton>{l.stage === 'new' && <ActButton act={markContacted} input={{ id }} icon="check">I’ve contacted them</ActButton>}
            {l.stage !== 'lost' && <FormSheet label="Mark lost" title="Mark this lead lost" className="btn quiet" action={loseLead} hidden={{ id }} submit="Mark lost" intro={estimates.some((e) => ['sent', 'viewed'].includes(e.status)) && <div className="note warn">Their open proposal will be closed too.</div>}><Choices name="reason" label="Why?" options={(b.lost_reasons as string[]).map((x) => [x, x] as const)} /><Field name="notes" type="textarea" label="Anything worth remembering" optional /></FormSheet>}</div>}
      </div>{estimates.length > 0 && <div className="rows" style={{ borderTop: '1px solid var(--line)' }}>{estimates.map((e) => <Link key={e.id} className="row" href={`/estimates/${e.id}`}><span className="grow"><b>Estimate #{e.number}</b><small>{e.title}</small></span><span className="end">{e.total > 0 && <span className="num strong">{usd(e.total)}</span>}<Tag s={e.status} /></span></Link>)}</div>}</Panel>
      <History activities={h.activities} refs={refs} tz={ctx.tz} /></div>
      <div className="stack-l"><Panel title="Details" action={<FormSheet label="Edit" icon="edit" className="btn slim" title="Edit lead" action={updateLead} hidden={{ id }} submit="Save">
        <Field name="propertyId" label="Property" defaultValue={l.property_id ?? ''}><option value="">Not set</option>{props.map((p) => <option key={p.id} value={p.id}>{p.street}</option>)}</Field><Field name="need" type="textarea" label="What they need" optional defaultValue={l.need ?? ''} />
        <Field name="source" label="Source" defaultValue={l.source ?? ''}><option value="">Not recorded</option>{[...new Set([...(b.lead_sources as string[]), l.source].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}</Field><Field name="referredBy" label="Referred by" optional defaultValue={l.referred_by ?? ''} /><Field name="followUpOn" type="date" label="Follow up on" optional defaultValue={l.follow_up_on ?? ''} /></FormSheet>}>
        <div className="panel-body"><dl className="kv"><div><dt>Phone</dt><dd>{phone(c.phone) || '—'}</dd></div><div><dt>Email</dt><dd>{c.email ?? '—'}</dd></div><div><dt>Property</dt><dd>{address(prop) || 'Not added yet'}</dd></div><div><dt>Follow up</dt><dd>{l.follow_up_on ? relative(l.follow_up_on, today(ctx.tz)) : 'Not set'}</dd></div><div><dt>Added</dt><dd>{date(today(ctx.tz, l.created_at))}</dd></div></dl></div>
        <div className="panel-foot"><Link href={`/customers/${c.id}`}>Open customer record</Link></div></Panel>
        <Reminders tasks={h.tasks} refs={refs} tz={ctx.tz} /></div></div></>
}
