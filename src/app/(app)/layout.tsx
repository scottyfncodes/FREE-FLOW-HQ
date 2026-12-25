import { Nav } from '@/components/nav'
import { Pulse } from '@/components/pulse'
import { requireCtx } from '@/lib/session'

export const dynamic = 'force-dynamic'
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireCtx('crew')
  return <><Pulse /><a className="skip" href="#main">Skip to content</a><div className="shell"><Nav role={ctx.role} org={ctx.orgName} />
    <div>{ctx.isDemo && <div className="demo-bar">Demo. Every name, address and price here is made up, and this sandbox is deleted after two days.</div>}<main className="main" id="main">{children}</main></div></div></>
}
