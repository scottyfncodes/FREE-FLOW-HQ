'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createEstimate } from '@/actions/estimates'
import { Icon } from './icon'
import { CustomerPicker, type Person } from './lead-form'
import { Sheet, toast, useAct } from './ui'

export function StartEstimate({ leads, open: initial }: { leads: { id: string; name: string; need: string | null; street: string | null }[]; open: boolean }) {
  const [open, set] = useState(initial)
  const [who, setWho] = useState<Person | null>(null)
  const { run, pending } = useAct()
  const router = useRouter(), path = usePathname()
  useEffect(() => { if (initial) set(true) }, [initial])
  const start = (v: object) => run(createEstimate, v, (r) => { if (!r.ok) toast(r.error, true) })
  return <><button className="btn primary" onClick={() => set(true)}><Icon name="plus" />New estimate</button>
    <Sheet open={open} onClose={() => { set(false); setWho(null); if (initial) router.replace(path) }} title="Who is it for?"><div className="stack" aria-busy={pending}>
      {who ? <><p>Which address for <b>{who.name}</b>?</p><div className="panel rows">{who.properties.map((p) => <button key={p.id} className="row" disabled={pending} onClick={() => start({ customerId: who.id, propertyId: p.id })}><span className="grow"><b>{p.street}</b><small>{p.city}</small></span><Icon name="go" className="go" /></button>)}<button className="row" disabled={pending} onClick={() => start({ customerId: who.id })}><span className="grow"><b>Decide later</b></span><Icon name="go" className="go" /></button></div><button className="btn quiet" onClick={() => setWho(null)}>Pick someone else</button></>
        : <>{leads.length > 0 && <div className="stack-s"><h3>Open leads</h3><div className="panel rows">{leads.map((l) => <button key={l.id} className="row" disabled={pending} onClick={() => start({ leadId: l.id })}><span className="grow"><b>{l.name}</b><small>{l.need ?? l.street ?? 'No details yet'}</small></span><Icon name="go" className="go" /></button>)}</div></div>}
          <CustomerPicker label={leads.length ? 'Or an existing customer' : 'Find a customer'} onPick={(p) => (p.properties.length > 1 ? setWho(p) : start({ customerId: p.id, propertyId: p.properties[0]?.id }))} /><Link className="btn" href="/leads/new"><Icon name="plus" />Someone new</Link></>}
      {pending && <div className="empty"><i className="spin" /></div>}</div></Sheet></>
}
