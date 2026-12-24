'use client'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { approveProposal, declineProposal, markViewed } from '@/actions/public'
import { usd } from '@/lib/format'
import { Icon } from './icon'
import { Field, Form, SheetButton, Submit } from './ui'

const Pick = createContext<[string, (id: string) => void]>(['', () => {}])
export function PickOption({ initial, children }: { initial: string; children: ReactNode }) { const s = useState(initial); return <Pick value={s}>{children}</Pick> }
export function PickRadio({ id }: { id: string }) { const [at, set] = useContext(Pick); return <label className="pick noprint"><input type="radio" name="option" checked={at === id} onChange={() => set(id)} />{at === id ? 'This is my choice' : 'Choose this option'}</label> }
export function Seen({ kind, token }: { kind: 'proposal' | 'invoice'; token: string }) { useEffect(() => { const t = setTimeout(() => markViewed(kind, token), 1500); return () => clearTimeout(t) }, [kind, token]); return null }
export function PrintButton() { return <button type="button" className="btn noprint" onClick={() => window.print()}><Icon name="print" />Save or print</button> }

export function Reply({ token, revision, options, company, hasTerms }: { token: string; revision: number; options: { id: string; name: string; total: number }[]; company: string; hasTerms: boolean }) {
  const [at] = useContext(Pick)
  const o = options.find((x) => x.id === at)
  return <section className="noprint" id="approve"><h2>Ready to go ahead?</h2>{o ? <Form action={approveProposal} hidden={{ token, optionId: o.id, revision: String(revision) }}>
    <p>You’re approving <b>{options.length > 1 ? `${o.name}, ` : ''}{usd(o.total)}</b>.</p><Field name="name" label="Type your full name to sign" autoComplete="name" required />
    <label className="check" style={{ alignItems: 'flex-start' }}><input type="checkbox" name="agree" />{hasTerms ? `I accept this proposal and its terms, and authorize ${company} to do the work.` : `I accept this proposal and authorize ${company} to do the work.`}</label><Submit className="block" icon="check">Approve proposal</Submit></Form> : <p className="note">Choose one of the options above first.</p>}
    <div className="actions" style={{ marginTop: 16 }}><PrintButton /><SheetButton label="Not for me" className="btn quiet" title="Decline this proposal?">{(close) => <Form action={declineProposal} hidden={{ token }} onDone={close}><p>{company} will see that you’ve decided against it.</p><Field name="reason" type="textarea" label="Anything they should know?" optional /><Submit className="block">Decline proposal</Submit></Form>}</SheetButton></div></section>
}
