import { redirect } from 'next/navigation'
import { enterDemo, login } from '@/actions/auth'
import { Brand } from '@/components/icon'
import { Pulse } from '@/components/pulse'
import { ActButton, Field, Form, Submit } from '@/components/ui'
import { getCtx } from '@/lib/session'

export const metadata = { title: 'Sign in' }
export const dynamic = 'force-dynamic'
export default async function Login() {
  if (await getCtx()) redirect('/')
  const demo = process.env.DEMO_MODE === '1'
  return (
    <main className="gate"><Pulse /><Brand sub="Less paperwork. More flow." href="/login" />
      {demo ? <div className="gate-card"><div className="stack-s"><h1>Take it for a spin</h1><p>This opens your own private sandbox of a made-up gutter company, with leads, proposals, jobs and invoices already in motion. Change anything you like.</p></div>
        <ActButton act={enterDemo} className="btn primary block">Open the demo</ActButton><p className="small muted">Nothing here is real, and nothing you type is kept longer than two days.</p></div>
        : <div className="gate-card"><h1>Sign in</h1><Form action={login}><Field name="email" type="email" label="Email" autoComplete="username" required /><Field name="password" type="password" label="Password" autoComplete="current-password" required /><Submit className="block">Sign in</Submit></Form>
          <p className="small"><a href="/recover">Forgot your password?</a></p>{process.env.OPEN_SIGNUP === '1' && <p className="small"><a href="/join/new">Set up your company</a></p>}</div>}
    </main>
  )
}
