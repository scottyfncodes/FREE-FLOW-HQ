import type { Metadata } from 'next'
import { InvoicePaper } from '@/components/invoice-paper'
import { PrintButton, Seen } from '@/components/proposal-reply'
import { today } from '@/lib/format'
import { openInvoice } from '@/server/public'
export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: PageProps<'/i/[token]'>): Promise<Metadata> { const i = await openInvoice((await params).token); return { title: { absolute: i ? `Invoice from ${i.business.name}` : 'Invoice' }, manifest: null, referrer: 'no-referrer' } }
export default async function Invoice({ params }: PageProps<'/i/[token]'>) {
  const { token } = await params
  const x = await openInvoice(token)
  if (!x || x.invoice.status === 'draft') return <main className="gate"><div className="gate-card"><h1>This invoice isn’t available</h1><p>The link may be incomplete, or the invoice was removed. Please ask your contractor for a new link.</p></div></main>
  const { invoice: i } = x
  return <main>{i.status === 'sent' && <Seen kind="invoice" token={token} />}<InvoicePaper i={i} b={x.business} who={x.who} payments={x.payments} fileQuery={`?i=${token}`} overdue={i.status === 'sent' && i.balance > 0 && i.due_on < today(x.ctx.tz)}><section className="noprint"><PrintButton /></section></InvoicePaper></main>
}
