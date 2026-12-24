import { saveProposalSettings } from '@/actions/settings'
import { Panel } from '@/components/bits'
import { SettingsHead } from '@/components/settings-tabs'
import { Field, Form, Submit } from '@/components/ui'
import { load } from '@/lib/session'
export const metadata = { title: 'Proposal settings' }
export default async function Proposals() {
  const { b, ctx } = await load('owner', async (tx) => ({ b: (await tx`select * from business_settings`)[0] }))
  const v = (k: string) => b[k] ?? ''
  return <><SettingsHead at="proposals" role={ctx.role} /><div style={{ maxWidth: 680 }}><Form action={saveProposalSettings} className="stack-l">
    <Panel title="Proposals" sub="Every new estimate starts with these. You can change them on each one."><div className="panel-body stack"><Field name="intro" type="textarea" label="Opening note" optional defaultValue={v('proposal_intro')} /><Field name="terms" type="textarea" label="Terms" optional hint="What’s included, payment, changes, cancellation. Have someone who knows your state’s rules look it over." defaultValue={v('estimate_terms')} /><Field name="warranty" type="textarea" label="Warranty" optional defaultValue={v('warranty')} />
      <div className="grid2"><Field name="validDays" type="number" label="Prices good for" post="days" defaultValue={b.estimate_valid_days} /><Field name="depositPct" type="number" label="Usual deposit" post="%" optional defaultValue={v('deposit_pct')} /></div><Field name="followupDays" type="number" label="Remind me to follow up after" post="days" defaultValue={b.followup_days} /><label className="check"><input type="checkbox" name="showLinePrices" defaultChecked={b.show_line_prices} />Show a price next to each item</label></div></Panel>
    <Panel title="Invoices"><div className="panel-body stack"><Field name="dueDays" type="number" label="Payment due after" post="days" hint="0 means due on receipt" defaultValue={b.invoice_due_days} /><Field name="paymentInstructions" type="textarea" label="How to pay you" optional placeholder="Who to make checks out to, Zelle number…" defaultValue={v('payment_instructions')} /></div></Panel>
    <Panel title="Your lists" sub="One per line."><div className="panel-body grid2"><Field name="leadSources" type="textarea" label="Where leads come from" defaultValue={b.lead_sources.join('\n')} /><Field name="lostReasons" type="textarea" label="Why work is lost" defaultValue={b.lost_reasons.join('\n')} /></div></Panel><Submit icon="check">Save</Submit></Form></div></>
}
