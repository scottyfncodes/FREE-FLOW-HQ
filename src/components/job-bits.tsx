'use client'
import { useOptimistic, useState, useTransition } from 'react'
import { addExpense, createInvoice, recordMaterial, toggleLoaded } from '@/actions/jobs'
import { EXPENSE_CATEGORIES } from '@/lib/domain'
import { num, usd } from '@/lib/format'
import { UploadButton } from './photos'
import { Choices, Field, Form, SheetButton, Submit, toast } from './ui'

export function Loaded({ id, on, children }: { id: string; on: boolean; children: React.ReactNode }) {
  const [v, set] = useOptimistic(on)
  const [, start] = useTransition()
  return <label className="row check"><input type="checkbox" checked={v} onChange={(e) => { const next = e.target.checked; start(async () => { set(next); const r = await toggleLoaded({ id, loaded: next }).catch(() => null); if (!r?.ok) toast(r?.error ?? 'No connection, so that tick wasn’t saved.', true) }) }} /><span className="grow">{children}</span></label>
}
export function RecordMaterial({ m }: { m: { id: string; name: string; unit: string; planned_qty: number; planned_unit_cost: number | null; actual_qty: number | null; actual_unit_cost: number | null } }) {
  return <SheetButton label={m.actual_qty === null ? 'Record' : 'Edit'} title={m.name} className="btn slim">{(close) => <Form action={recordMaterial} hidden={{ id: m.id }} onDone={close}><p className="muted">Planned {num(m.planned_qty)}{m.unit === 'each' ? '' : ` ${m.unit}`}{m.planned_unit_cost !== null ? ` at ${usd(m.planned_unit_cost)}` : ', cost not set'}</p>
    <div className="grid2"><Field name="qty" type="number" label="Used" post={m.unit === 'each' ? '' : m.unit} defaultValue={m.actual_qty ?? m.planned_qty ?? ''} /><Field name="unitCost" type="number" label="Cost each" pre="$" defaultValue={m.actual_unit_cost ?? m.planned_unit_cost ?? ''} /></div><p className="small muted">Count what you bought for this job, including waste. Clear both boxes to undo.</p><Submit className="block">Save</Submit></Form>}</SheetButton>
}
export function AddExpense({ jobId, today }: { jobId: string; today: string }) {
  const [receipt, set] = useState('')
  return <SheetButton label="Expense" icon="plus" title="Add an expense" className="btn slim">{(close) => <Form action={addExpense} hidden={{ jobId, receiptFileId: receipt }} onDone={() => { set(''); close() }}><Choices name="category" label="Type" options={EXPENSE_CATEGORIES} value="equipment" /><Field name="description" label="What for?" placeholder="Lift rental" /><div className="grid2"><Field name="amount" type="number" label="Amount" pre="$" /><Field name="spentOn" type="date" label="Date" defaultValue={today} /></div>
    <UploadButton fields={{ kind: 'receipt', jobId }} accept="image/*,application/pdf" onDone={set}>{receipt ? 'Receipt added, replace it' : 'Add receipt photo'}</UploadButton><Submit className="block">Save expense</Submit></Form>}</SheetButton>
}
export function NewInvoice({ jobId, left, deposit, billed, done }: { jobId: string; left: number; deposit: number | null; billed: boolean; done: boolean }) {
  const start = done || (billed && left > 0) ? 'final' : deposit && !billed ? 'deposit' : 'final'
  const [kind, set] = useState(start)
  return <SheetButton label="New invoice" icon="plus" title="New invoice" className={`btn slim ${done ? 'primary' : ''}`}>{() => <Form action={createInvoice} hidden={{ jobId }}>
    <Choices name="kind" label="What are you billing?" value={start} onChange={set} options={[...(!billed ? [['deposit', 'Deposit'] as const] : []), ['progress', 'Part of the job'], ['final', billed ? 'Everything left' : 'The whole job']]} />
    {kind === 'final' ? <p className="note">{usd(left)} left to bill. Earlier invoices are subtracted for you.</p> : <><Field key={kind} name="amount" type="number" label="Amount" pre="$" defaultValue={kind === 'deposit' && deposit ? deposit.toFixed(2) : ''} hint={`${usd(left)} left to bill on this job`} /><Field name="description" label="Description" optional /></>}<Submit className="block">Draft invoice</Submit></Form>}</SheetButton>
}
