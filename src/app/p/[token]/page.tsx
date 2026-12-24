import type { Metadata } from 'next'
import { ProposalPaper, paperStyle, Letterhead, PaperFoot } from '@/components/paper'
import { PickOption, PickRadio, PrintButton, Reply, Seen } from '@/components/proposal-reply'
import { date, dayOf, phone, tel } from '@/lib/format'
import { openProposal } from '@/server/public'

export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: PageProps<'/p/[token]'>): Promise<Metadata> {
  const p = await openProposal((await params).token)
  return { title: { absolute: p ? `Proposal from ${p.business.name}` : 'Proposal' }, description: p ? `Your gutter proposal from ${p.business.name}` : undefined, manifest: null, referrer: 'no-referrer' }
}
const Gone = ({ title, children }: { title: string; children: React.ReactNode }) => <main className="gate"><div className="gate-card"><h1>{title}</h1><p>{children}</p></div></main>
export default async function Proposal({ params }: PageProps<'/p/[token]'>) {
  const { token } = await params
  const p = await openProposal(token)
  if (!p) return <Gone title="This proposal isn’t available">The link may be incomplete, or the proposal was removed. Please ask your contractor for a new link.</Gone>
  const { estimate: e, business: b, view, expired, ctx } = p
  if (!view) return <div className="paper" style={paperStyle(b.brand_color)}><main className="paper-inner"><Letterhead b={b} fileQuery="?none" /><section className="lead"><h1>Your proposal is being updated</h1><p style={{ marginTop: 12 }}>{b.name} is making changes. This same link will show the new version as soon as it’s ready.</p></section><PaperFoot b={b} /></main></div>
  const open = ['sent', 'viewed'].includes(e.status) && !expired
  const start = view.options.length === 1 ? view.options[0].id : ''
  const contact = b.phone ? <a href={`tel:${tel(b.phone)}`}>{phone(b.phone)}</a> : b.email ? <a href={`mailto:${b.email}`}>{b.email}</a> : b.name
  return <main><PickOption initial={start}>
    {open && <Seen kind="proposal" token={token} />}
    <ProposalPaper view={view} b={b} who={p.who} visuals={p.visuals} fileQuery={`?p=${token}`} sentOn={dayOf(e.sent_at, ctx.tz)} approvedId={e.approved_option_id} pick={open && view.options.length > 1 ? (id) => <PickRadio id={id} /> : undefined}
      note={e.status === 'approved' ? <div className="note good" style={{ marginBottom: 24 }}><b>Approved by {e.approved_by_name} on {date(dayOf(e.approved_at, ctx.tz))}</b><span>Thank you. {b.name} will be in touch to set a date.</span></div> : e.status === 'declined' ? <div className="note" style={{ marginBottom: 24 }}><b>This proposal was declined</b><span>Changed your mind? Contact {contact}.</span></div> : expired ? <div className="note warn" style={{ marginBottom: 24 }}><b>This proposal expired on {date(e.valid_until)}</b><span>Prices may have changed. Contact {contact} for an updated one.</span></div> : undefined}>
      {open ? <Reply token={token} revision={e.revision} company={b.name} hasTerms={!!view.terms} options={view.options.map((o) => ({ id: o.id, name: o.name, total: o.total }))} /> : <section className="noprint"><PrintButton /></section>}
    </ProposalPaper></PickOption></main>
}
