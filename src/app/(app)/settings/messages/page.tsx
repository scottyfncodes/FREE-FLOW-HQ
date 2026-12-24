import { deleteTemplate, saveTemplate } from '@/actions/settings'
import { Panel } from '@/components/bits'
import { SettingsHead } from '@/components/settings-tabs'
import { ConfirmButton, Field, FormSheet } from '@/components/ui'
import { MERGE_FIELDS, TEMPLATE_KINDS } from '@/lib/domain'
import { load } from '@/lib/session'
export const metadata = { title: 'Messages' }
const Fields = ({ t, kind }: { t?: any; kind: string }) => <><Field name="kind" label="Used for" defaultValue={t?.kind ?? kind} options={TEMPLATE_KINDS} /><Field name="name" label="Name" defaultValue={t?.name ?? ''} /><Field name="subject" label="Email subject" optional defaultValue={t?.subject ?? ''} /><Field name="body" type="textarea" label="Message" defaultValue={t?.body ?? ''} /><details><summary className="small strong" style={{ minHeight: 44, cursor: 'pointer' }}>Words that fill themselves in</summary><p className="small muted break">{MERGE_FIELDS.map((f) => `{${f}}`).join('  ')}</p></details></>
export default async function Messages() {
  const { rows, ctx } = await load('office', async (tx) => ({ rows: await tx`select * from message_templates order by sort, name` }))
  return <><SettingsHead at="messages" role={ctx.role} /><div className="stack-l" style={{ maxWidth: 760 }}><div className="note info"><b>You press send, always</b><span>Free Flow HQ writes the message and opens it in your own Messages or Mail app. Nothing is ever sent to a customer on its own.</span></div>
    {TEMPLATE_KINDS.map(([k, l]) => { const list = rows.filter((t) => t.kind === k); return <Panel key={k} title={l} action={<FormSheet label="Add" icon="plus" className="btn slim" title={l} action={saveTemplate} submit="Save template"><Fields kind={k} /></FormSheet>}><div className="rows">{list.length ? list.map((t) => <div key={t.id} className="row"><span className="grow"><b>{t.name}</b><small>{t.body}</small></span><FormSheet label={<span className="sr">Edit {t.name}</span>} icon="edit" className="icon-btn" title="Edit template" action={saveTemplate} hidden={{ id: t.id }} submit="Save template"><Fields t={t} kind={k} /></FormSheet><ConfirmButton act={deleteTemplate} input={{ id: t.id }} className="icon-btn" icon="trash" label={`Delete ${t.name}`} title="Delete this template?" body={t.name} yes="Delete" /></div>) : <p className="row muted">No template, so this message starts blank.</p>}</div></Panel> })}</div></>
}
