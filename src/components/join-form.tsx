'use client'
import { useState } from 'react'
import { join, recover } from '@/actions/auth'
import { Copy, Field, Form, Submit } from './ui'

function Code({ code, next }: { code: string; next: string }) {
  const [kept, set] = useState(false)
  return <div className="stack"><h1>Save your recovery code</h1><p>If you ever forget your password, this code is the way back in. Keep it somewhere safe, like your phone’s notes. We can’t show it again.</p>
    <p className="code">{code}</p><Copy text={code} className="btn block">Copy code</Copy><label className="check"><input type="checkbox" checked={kept} onChange={(e) => set(e.target.checked)} />I’ve saved this code</label>
    <button className="btn primary block" disabled={!kept} onClick={() => { window.location.href = next }}>Continue</button></div>
}
/** Creating the account spends the invite and refreshes the page, so the recovery code has to outlive `valid` turning false. */
export function JoinForm({ token, company, member, valid }: { token?: string; company: string | null; member: boolean; valid: boolean }) {
  const [done, set] = useState<{ code: string; next: string } | null>(null)
  if (done) return <Code {...done} />
  if (!valid) return <><h1>This invite has expired</h1><p>Invite links work once and don’t last forever. Ask for a new one, or sign in if you already have an account.</p><a className="btn primary" href="/login">Sign in</a></>
  return <><div className="stack-s"><h1>{member ? `Join ${company}` : company ? `Set up ${company}` : 'Set up your company'}</h1><p className="muted">{member ? 'Create your own sign-in.' : 'Create the owner’s sign-in. You can add your team later.'}</p></div>
    <Form action={(fd: FormData) => { fd.set('tz', Intl.DateTimeFormat().resolvedOptions().timeZone); return join(fd) }} hidden={token ? { token } : {}} onDone={(r) => set(r.data)}>
      {!member && <Field name="company" label="Company name" defaultValue={company ?? ''} autoComplete="organization" required />}<Field name="name" label="Your name" autoComplete="name" required /><Field name="email" type="email" label="Email" autoComplete="username" required />
      <Field name="password" type="password" label="Password" hint="At least 10 characters" autoComplete="new-password" required /><Submit className="block">Create account</Submit></Form></>
}
export function RecoverForm() {
  const [code, set] = useState('')
  if (code) return <Code code={code} next="/login" />
  return <><div className="stack-s"><h1>Reset your password</h1><p className="muted">Use the recovery code you saved when you set up your account. No code? The company owner can send you a new invite.</p></div>
    <Form action={recover} onDone={(r) => set(r.data.code)}><Field name="email" type="email" label="Email" autoComplete="username" required /><Field name="code" label="Recovery code" autoComplete="off" autoCapitalize="characters" required /><Field name="password" type="password" label="New password" hint="At least 10 characters" autoComplete="new-password" required /><Submit className="block">Reset password</Submit></Form><a className="small" href="/login">Back to sign in</a></>
}
