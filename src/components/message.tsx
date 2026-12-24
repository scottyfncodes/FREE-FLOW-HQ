'use client'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { getMessage, logMessage } from '@/actions/crm'
import { merge, type TemplateKind } from '@/lib/domain'
import { tel } from '@/lib/format'
import type { MessageRefs, MessageSetup } from '@/server/messages'
import type { IconName } from './icon'
import { Icon } from './icon'
import { Copy, Sheet, toast, useAct } from './ui'

const FIX: Record<string, [string, string]> = { review_link: ['/settings', 'Add your review link in Settings'], proposal_link: ['', 'Send the proposal first so it has a link'], invoice_link: ['', 'Issue the invoice first so it has a link'], install_date: ['', 'Schedule the job first'], address: ['', 'Add an address for this customer'], arrival_time: ['', 'Add an arrival time to the job'], business_phone: ['/settings', 'Add your phone number in Settings'] }

/** Writes the message; the owner’s own Messages or Mail app sends it. Nothing goes out by itself. */
export function MessageButton({ kind, refs, children, icon = 'text', className = 'btn', autoOpen }: { kind: TemplateKind; refs: MessageRefs; children: React.ReactNode; icon?: IconName; className?: string; autoOpen?: boolean }) {
  const [open, setOpen] = useState(false)
  const [setup, set] = useState<MessageSetup | null>(null)
  const { pending, run } = useAct()
  const load = () => { setOpen(true); run(getMessage, refs, (r) => { if (r.ok && r.data) set(r.data as MessageSetup); else { setOpen(false); toast(r.ok ? 'That customer no longer exists.' : r.error, true) } }) }
  return <><button type="button" className={className} onClick={load} autoFocus={autoOpen}><Icon name={icon} />{children}</button>
    <Sheet open={open} onClose={() => { setOpen(false); set(null) }} title={setup ? `Message ${setup.to.name}` : 'Message'}>{setup ? <Composer setup={setup} kind={kind} onSent={() => { setOpen(false); set(null) }} /> : <div className="empty" aria-busy={pending}><i className="spin" /></div>}</Sheet></>
}
function Composer({ setup, kind, onSent }: { setup: MessageSetup; kind: TemplateKind; onSent: () => void }) {
  const mine = setup.templates.filter((t) => t.kind === kind)
  const [pick, setPick] = useState(mine[0]?.id ?? '')
  const t = setup.templates.find((x) => x.id === pick)
  const start = useMemo(() => merge(t?.body ?? '', setup.vars).text, [t, setup.vars])
  const [edited, setEdited] = useState<string | null>(null)
  const [opened, setOpened] = useState<'text' | 'email' | null>(null)
  const { pending, run } = useAct()
  const body = edited ?? start
  const { missing } = merge(body, setup.vars)
  const subject = merge(t?.subject ?? '', setup.vars).text
  const ready = body.trim() && !missing.length
  // iOS wants "&body=", everything else "?body="; "?&body=" works on both.
  const sms = `sms:${tel(setup.to.phone ?? '')}?&body=${encodeURIComponent(body)}`
  const mail = `mailto:${encodeURIComponent(setup.to.email ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const log = (channel: 'text' | 'email') => run(logMessage, { ...setup.refs, channel, body, template: t?.kind ?? kind }, (r) => { if (r.ok) onSent(); else toast(r.error, true) })
  if (opened) return <div className="stack"><p>Your {opened === 'text' ? 'Messages' : 'Mail'} app has the message ready. Did you send it?</p><button className="btn primary block" disabled={pending} onClick={() => log(opened)}>{pending ? <i className="spin" /> : <Icon name="check" />}Yes, add it to their history</button><button className="btn block" onClick={() => setOpened(null)}>Not yet</button></div>
  return <div className="stack">
    <div className="field"><label htmlFor="tpl">Template</label><select id="tpl" className="input" value={pick} onChange={(e) => { setPick(e.target.value); setEdited(null) }}>{!mine.length && <option value="">Blank message</option>}{[...mine, ...setup.templates.filter((x) => x.kind !== kind)].map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
    <div className="field"><label htmlFor="msg">Message</label><textarea id="msg" className="input" rows={6} value={body} onChange={(e) => setEdited(e.target.value)} /></div>
    {missing.length > 0 && <div className="note warn"><b>Not ready to send yet</b>{missing.map((m) => <span key={m}>{FIX[m]?.[0] ? <Link href={FIX[m][0]}>{FIX[m][1]}</Link> : FIX[m]?.[1] ?? `Fill in or remove {${m}}`}</span>)}</div>}
    <div className="grid2">
      {setup.to.phone ? <a className="btn primary" aria-disabled={!ready} href={ready ? sms : undefined} onClick={() => ready && setOpened('text')}><Icon name="text" />Text</a> : <span className="btn" aria-disabled>No phone number</span>}
      {setup.to.email ? <a className="btn" aria-disabled={!ready} href={ready ? mail : undefined} onClick={() => ready && setOpened('email')}><Icon name="mail" />Email</a> : <span className="btn" aria-disabled>No email address</span>}
    </div>
    <Copy text={body} className="btn quiet block">Copy the message instead</Copy>
    <p className="small muted">This opens in your own Messages or Mail app, so replies come straight to you.</p>
  </div>
}
