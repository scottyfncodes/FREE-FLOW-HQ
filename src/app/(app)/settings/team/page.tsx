import { removeCrew, removeMember, saveCrew } from '@/actions/settings'
import { Panel } from '@/components/bits'
import { Invite } from '@/components/account-bits'
import { CalendarHelp } from '@/components/calendar-help'
import { SettingsHead } from '@/components/settings-tabs'
import { ConfirmButton, Field, FormSheet } from '@/components/ui'
import { load, origin } from '@/lib/session'
export const metadata = { title: 'Team' }
const ROLE = { owner: 'Owner', office: 'Office', crew: 'Crew' } as Record<string, string>
export default async function Team() {
  const { people, crews, token, ctx } = await load('office', async (tx) => ({ people: await tx`select u.id, u.name, u.email, m.role from memberships m join users u on u.id = m.user_id order by m.created_at`, crews: await tx`select * from crews where active order by name`, token: (await tx`select calendar_token from business_settings`)[0].calendar_token }))
  const F = ({ c }: { c?: any }) => <><Field name="name" label="Crew name" defaultValue={c?.name ?? ''} /><Field name="members" label="Who’s on it?" optional defaultValue={c?.members ?? ''} /></>
  return <><SettingsHead at="team" role={ctx.role} /><div className="stack-l" style={{ maxWidth: 680 }}><Panel title="People who can sign in" action={ctx.role === 'owner' && !ctx.isDemo ? <Invite /> : undefined}><div className="rows">{people.map((p) => <div key={p.id} className="row"><span className="grow"><b>{p.name}{p.id === ctx.userId ? ' (you)' : ''}</b><small>{ROLE[p.role]}{ctx.isDemo ? '' : ` · ${p.email}`}</small></span>{ctx.role === 'owner' && p.id !== ctx.userId && <ConfirmButton act={removeMember} input={{ userId: p.id }} className="btn slim quiet" title={`Remove ${p.name}?`} body="They lose access right away. Anything they recorded stays." yes="Remove access">Remove</ConfirmButton>}</div>)}</div></Panel>
    <Panel title="Install crews" sub="Assign these to jobs. They don’t need a sign-in." action={<FormSheet label="Add" icon="plus" className="btn slim" title="Add a crew" action={saveCrew} submit="Save crew"><F /></FormSheet>}><div className="rows">{crews.length ? crews.map((c) => <div key={c.id} className="row"><span className="grow"><b>{c.name}</b>{c.members && <small>{c.members}</small>}</span><FormSheet label={<span className="sr">Edit {c.name}</span>} icon="edit" className="icon-btn" title="Edit crew" action={saveCrew} hidden={{ id: c.id }} submit="Save crew"><F c={c} /></FormSheet><ConfirmButton act={removeCrew} input={{ id: c.id }} className="icon-btn" icon="x" label={`Remove ${c.name}`} title={`Remove ${c.name}?`} body="Past jobs keep the crew’s name." yes="Remove crew" /></div>) : <p className="row muted">No crews yet. Skip this if it’s just you.</p>}</div></Panel>
    <CalendarHelp url={`${await origin()}/api/calendar/${token}`} /></div></>
}
