import { Brand } from '@/components/icon'
import { JoinForm } from '@/components/join-form'
import { sha256 } from '@/lib/crypto'
import { withoutOrg } from '@/lib/db'
export const metadata = { title: 'Set up' }
export const dynamic = 'force-dynamic'
export default async function Join({ params }: PageProps<'/join/[token]'>) {
  const { token } = await params
  const open = token === 'new' && process.env.OPEN_SIGNUP === '1'
  const [i] = open ? [] : await withoutOrg((tx) => tx`select * from invite_peek(${sha256(token)})`)
  return <main className="gate"><Brand sub="Less paperwork. More flow." href="/login" /><div className="gate-card">{i || open ? <JoinForm token={open ? undefined : token} company={i?.org_name ?? null} member={i?.kind === 'member'} />
    : <><h1>This invite has expired</h1><p>Invite links work once and don’t last forever. Ask for a new one, or sign in if you already have an account.</p><a className="btn primary" href="/login">Sign in</a></>}</div></main>
}
