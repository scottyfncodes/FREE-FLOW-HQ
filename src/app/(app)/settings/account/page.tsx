import { logout } from '@/actions/auth'
import { changePassword } from '@/actions/settings'
import { Panel } from '@/components/bits'
import { RecoveryCode } from '@/components/account-bits'
import { Icon } from '@/components/icon'
import { SettingsHead } from '@/components/settings-tabs'
import { Field, Form, Submit } from '@/components/ui'
import { requireCtx } from '@/lib/session'
export const metadata = { title: 'Your account' }
export default async function Account() {
  const ctx = await requireCtx('crew')
  return <><SettingsHead at="account" role={ctx.role} /><div className="stack-l" style={{ maxWidth: 560 }}><Panel title={ctx.userName} sub={ctx.email}><div className="panel-body"><form action={logout}><button className="btn"><Icon name="out" />Sign out</button></form></div></Panel>
    {!ctx.isDemo && <><Panel title="Change password"><div className="panel-body"><Form action={changePassword} reset><Field name="current" type="password" label="Current password" autoComplete="current-password" /><Field name="password" type="password" label="New password" hint="At least 10 characters" autoComplete="new-password" /><Submit>Change password</Submit></Form></div></Panel><Panel title="Recovery code" sub="The way back in if you forget your password."><div className="panel-body"><RecoveryCode /></div></Panel></>}</div></>
}
