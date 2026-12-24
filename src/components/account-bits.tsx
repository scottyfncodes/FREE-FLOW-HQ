'use client'
import { useState } from 'react'
import { inviteMember, newRecoveryCode } from '@/actions/settings'
import { Choices, Copy, Form, SheetButton, Submit, toast, useAct } from './ui'
export function Invite() {
  const [url, set] = useState('')
  return <SheetButton label="Invite someone" icon="plus" className="btn slim" title="Invite someone">{() => url ? <div className="stack"><p>Send this link to them yourself. It works once and expires in 7 days.</p><p className="code" style={{ fontSize: 14 }}>{url}</p><Copy text={url} className="btn primary block">Copy invite link</Copy><button className="btn quiet" onClick={() => set('')}>Make another</button></div>
    : <Form action={inviteMember} onDone={(r) => set(r.data.url)}><Choices name="role" label="What can they do?" value="crew" options={[['crew', 'Crew'], ['office', 'Office']]} /><p className="note">Crew see the schedule and their jobs, tick off materials, add photos and finish work. They never see prices, costs or profit. Office can do everything except business settings and inviting people.</p><Submit className="block">Create invite link</Submit></Form>}</SheetButton>
}
export function RecoveryCode() {
  const [code, set] = useState('')
  const { run, pending } = useAct()
  return code ? <div className="stack-s"><p className="code">{code}</p><Copy text={code}>Copy code</Copy><p className="small muted">Your old code no longer works. Save this one now, because it won’t be shown again.</p></div> : <button className="btn" disabled={pending} onClick={() => run(newRecoveryCode, {}, (r) => (r.ok ? set(r.data.code) : toast(r.error, true)))}>Make a new recovery code</button>
}
