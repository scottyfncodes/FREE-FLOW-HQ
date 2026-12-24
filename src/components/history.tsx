import { addActivity, deleteTask, finishTask, saveTask } from '@/actions/crm'
import type { Tx } from '@/lib/db'
import { addDays, relative, stamp, time, today } from '@/lib/format'
import type { MessageRefs } from '@/server/messages'
import { Panel } from './bits'
import { Icon, type IconName } from './icon'
import { ActButton, Choices, Field, FormSheet } from './ui'

const ICON: Record<string, IconName> = { note: 'edit', call: 'phone', text: 'text', email: 'mail', visit: 'pin', system: 'clock' }
export async function loadHistory(tx: Tx, by: { customerId?: string; leadId?: string; jobId?: string }) {
  const { customerId = null, leadId = null, jobId = null } = by
  const activities = await tx`select a.id, a.kind, a.body, a.occurred_at, u.name as who from activities a left join users u on u.id = a.user_id
    where (${customerId}::uuid is null or a.customer_id = ${customerId}) and (${leadId}::uuid is null or a.lead_id = ${leadId}) and (${jobId}::uuid is null or a.job_id = ${jobId}) order by a.occurred_at desc limit 100`
  const tasks = await tx`select id, kind, title, due_on, due_time from tasks where done_at is null and (${customerId}::uuid is null or customer_id = ${customerId}) and (${leadId}::uuid is null or lead_id = ${leadId}) and (${jobId}::uuid is null or job_id = ${jobId}) order by due_on, due_time nulls last`
  return { activities, tasks }
}
export function Reminders({ tasks, refs, tz }: { tasks: any[]; refs: Partial<MessageRefs>; tz: string }) {
  const now = today(tz)
  return <Panel title="Reminders & visits" action={<FormSheet label="Add" icon="plus" className="btn slim" title="Add a reminder or visit" action={saveTask} submit="Save" hidden={{ customerId: refs.customerId, leadId: refs.leadId, jobId: refs.jobId }}>
    <Choices name="kind" label="What is it?" value="follow_up" options={[['follow_up', 'Follow up'], ['visit', 'Site visit'], ['todo', 'To do']]} /><Field name="title" label="What needs doing" placeholder="Call about gutter guards" /><div className="grid2"><Field name="dueOn" type="date" label="Date" defaultValue={addDays(now, 1)} /><Field name="dueTime" type="time" label="Time" optional /></div></FormSheet>}>
    <div className="rows">{tasks.length ? tasks.map((t) => <div className="row" key={t.id}><Icon name={t.kind === 'visit' ? 'pin' : 'clock'} /><span className="grow"><b>{t.title}</b><small>{t.due_on < now ? 'Was due' : 'Due'} {relative(t.due_on, now)}{t.due_time ? ` at ${time(t.due_time)}` : ''}</small></span><ActButton act={finishTask} input={{ id: t.id }} className="icon-btn" icon="check" label={`Mark “${t.title}” done`} /><ActButton act={deleteTask} input={{ id: t.id }} className="icon-btn" icon="x" label={`Remove “${t.title}”`} /></div>) : <p className="row muted">Nothing planned.</p>}</div></Panel>
}
export function History({ activities, refs, tz }: { activities: any[]; refs: MessageRefs; tz: string }) {
  return <Panel id="history" title="History" action={<FormSheet label="Add note" icon="edit" className="btn slim" title="Add to history" action={addActivity} submit="Add" hidden={{ ...refs }}>
    <Choices name="kind" label="What happened?" value="note" options={[['note', 'Note'], ['call', 'Call'], ['text', 'Text'], ['email', 'Email'], ['visit', 'Visit']]} /><Field name="body" type="textarea" label="Details" /></FormSheet>}>
    <ol className="rows">{activities.length ? activities.map((a) => <li className="row" key={a.id} style={{ alignItems: 'flex-start' }}><Icon name={ICON[a.kind]} /><div className="grow"><p className="pre break">{a.body}</p><small>{stamp(a.occurred_at, tz)}{a.who && a.kind !== 'system' ? ` · ${a.who}` : ''}</small></div></li>) : <li className="row muted">Nothing yet.</li>}</ol></Panel>
}
