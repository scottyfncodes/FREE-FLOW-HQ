import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Icon } from '@/components/icon'
import { ProposalPaper } from '@/components/paper'
import { PrintButton } from '@/components/proposal-reply'
import { today } from '@/lib/format'
import { isId } from '@/lib/ids'
import { load } from '@/lib/session'
import { customerView, getEstimate } from '@/server/estimates'
import { business } from '@/server/public'

export const metadata = { title: 'Proposal preview' }
export default async function Preview({ params }: PageProps<'/estimates/[id]/preview'>) {
  const id = isId((await params).id)
  const { e, view, b, who, visuals, ctx } = await load('office', async (tx) => {
    const e = await getEstimate(tx, id)
    if (!e) notFound()
    return { e, view: await customerView(tx, e), b: await business(tx), who: (await tx`select c.name, p.street, p.city, p.state, p.zip from customers c left join properties p on p.id = ${e.property_id} where c.id = ${e.customer_id}`)[0], visuals: await tx`select id, name, lines, looks, file_id from visuals where estimate_id = ${id} order by created_at` }
  })
  return <><div className="between noprint" style={{ marginBottom: 16 }}><Link className="crumb" href={`/estimates/${id}`}><Icon name="back" />Back to estimate</Link><PrintButton /></div>
    <div className="panel"><ProposalPaper view={view} b={b} who={who} visuals={visuals} fileQuery="" sentOn={e.sent_at ? today(ctx.tz, e.sent_at) : today(ctx.tz)} approvedId={e.approved_option_id} note={e.status === 'draft' && <div className="note warn noprint" style={{ marginBottom: 24 }}>Preview of a draft. Your customer can’t see it yet.</div>} /></div></>
}
