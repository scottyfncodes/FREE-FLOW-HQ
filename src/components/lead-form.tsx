'use client'
import { useRef, useState } from 'react'
import { createLead, findMatches, searchCustomers } from '@/actions/crm'
import { phone } from '@/lib/format'
import { Icon } from './icon'
import { Choices, Field, Form, Submit, useAct } from './ui'

export interface Person { id: string; name: string; phone: string | null; properties: { id: string; street: string; city: string | null }[] }
export function CustomerPicker({ onPick, label = 'Find a customer' }: { onPick: (p: Person) => void; label?: string }) {
  const [list, set] = useState<Person[] | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const { pending, run } = useAct()
  const search = (q: string) => { clearTimeout(timer.current); if (q.trim().length < 2) return set(null); timer.current = setTimeout(() => run(searchCustomers, { q: q.trim() }, (r) => r.ok && set(r.data)), 250) }
  return <div className="stack-s"><div className="field"><label htmlFor="cust-q">{label}</label><input id="cust-q" className="input" type="search" autoComplete="off" placeholder="Name, phone or street" onChange={(e) => search(e.target.value)} aria-busy={pending} /></div>
    {list && <div className="panel rows">{list.length ? list.map((p) => <button key={p.id} type="button" className="row" onClick={() => onPick(p)}><span className="grow"><b>{p.name}</b><small>{[phone(p.phone), p.properties[0]?.street].filter(Boolean).join(' · ')}</small></span><Icon name="go" className="go" /></button>) : <p className="row muted">No one by that name yet.</p>}</div>}</div>
}
export function LeadForm({ sources, preset }: { sources: string[]; preset?: Person }) {
  const [who, setWho] = useState<Person | undefined>(preset)
  const [dupes, setDupes] = useState<{ id: string; name: string; phone: string | null; street: string | null }[]>([])
  const [source, setSource] = useState('')
  const { run } = useAct()
  const check = (e: React.FocusEvent<HTMLInputElement>) => {
    const f = e.currentTarget.form!, get = (n: string) => (f.elements.namedItem(n) as HTMLInputElement)?.value || null
    const p = get('phone'), m = get('email')
    if ((p?.replace(/\D/g, '').length ?? 0) >= 7 || m?.includes('@')) run(findMatches, { phone: p, email: m }, (r) => r.ok && setDupes(r.data))
  }
  return <Form action={createLead} hidden={{ customerId: who?.id }} className="stack-l">
    <section className="panel"><div className="panel-head"><h2>Who called?</h2></div><div className="panel-body stack">
      {who ? <div className="note info between"><span><b>{who.name}</b><br />{phone(who.phone)}</span><button type="button" className="btn slim" onClick={() => setWho(undefined)}>Change</button></div> : <>
        <Field name="name" label="Name" autoComplete="off" autoCapitalize="words" /><div className="grid2"><Field name="phone" type="tel" label="Phone" autoComplete="off" onBlur={check} /><Field name="email" type="email" label="Email" optional autoComplete="off" onBlur={check} /></div>
        {dupes.map((d) => <div key={d.id} className="note warn between"><span>Already in your book: <b>{d.name}</b>{d.street ? `, ${d.street}` : ''}</span><button type="button" className="btn slim" onClick={() => { setWho({ id: d.id, name: d.name, phone: d.phone, properties: [] }); setDupes([]) }}>Use them</button></div>)}</>}
    </div></section>
    <section className="panel"><div className="panel-head"><h2>Where’s the house?</h2></div><div className="panel-body stack">
      {who && who.properties.length > 0 && <Field name="propertyId" label="Address on file" defaultValue={who.properties[0].id}><option value="">A new address</option>{who.properties.map((p) => <option key={p.id} value={p.id}>{p.street}{p.city ? `, ${p.city}` : ''}</option>)}</Field>}
      <Field name="street" label="Street address" optional autoComplete="off" autoCapitalize="words" /><div className="grid3"><Field name="city" label="City" autoComplete="off" autoCapitalize="words" /><Field name="state" label="State" autoComplete="off" autoCapitalize="characters" /><Field name="zip" label="ZIP" inputMode="numeric" autoComplete="off" /></div>
    </div></section>
    <section className="panel"><div className="panel-head"><h2>What do they need?</h2></div><div className="panel-body stack">
      <Field name="need" type="textarea" label="In their words" optional /><Choices name="source" label="How did they hear about you?" options={sources.map((s) => [s, s] as const)} onChange={setSource} />
      {source === 'Referral' && <Field name="referredBy" label="Who referred them?" optional autoCapitalize="words" />}<Field name="followUpOn" type="date" label="Follow up on" optional />
    </div></section>
    <Submit className="block" icon="check">Save lead</Submit></Form>
}
