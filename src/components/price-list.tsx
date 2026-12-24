'use client'
import { useEffect, useState } from 'react'
import { adjustCosts, savePrices } from '@/actions/settings'
import { CATEGORIES } from '@/lib/domain'
import { amount, plural } from '@/lib/format'
import { Icon } from './icon'
import { Choices, Field, FormSheet, toast, useAct } from './ui'

export interface PriceRow { id: string; category: string; name: string; unit: string; method: string; labor: string; basis: string; unitCost: number | null; unitPrice: number | null; laborValue: number | null; calcEvery: number | null }
type Key = 'unitCost' | 'unitPrice' | 'laborValue' | 'calcEvery'
const str = (r: PriceRow) => ({ unitCost: amount(r.unitCost), unitPrice: amount(r.unitPrice), laborValue: r.labor === 'time' ? r.laborValue?.toString() ?? '' : amount(r.laborValue), calcEvery: r.calcEvery?.toString() ?? '' })
export function PriceList({ rows }: { rows: PriceRow[] }) {
  const [v, set] = useState<Record<string, Record<Key, string>>>(() => Object.fromEntries(rows.map((r) => [r.id, str(r)])))
  const { run, pending } = useAct()
  useEffect(() => set(Object.fromEntries(rows.map((r) => [r.id, str(r)]))), [rows])
  const changed = rows.filter((r) => JSON.stringify(str(r)) !== JSON.stringify(v[r.id] ?? str(r)))
  const bad = (s: string) => s.trim() !== '' && !/^\$?\d*\.?\d+$|^\$?\d+\.$/.test(s.replace(/,/g, '').trim())
  useEffect(() => { if (!changed.length) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', f); return () => window.removeEventListener('beforeunload', f) }, [changed.length])
  const save = () => { if (changed.some((r) => Object.values(v[r.id]).some(bad))) return toast('Fix the highlighted numbers first.', true); run(savePrices, { rows: changed.map((r) => ({ id: r.id, ...v[r.id] })) }, (x) => { if (!x.ok) toast(x.error, true) }) }
  const cell = (r: PriceRow, k: Key, label: string, pre?: string, post?: string) => <label><span>{label}</span><span className={`affix ${pre ? 'has-pre' : ''} ${post ? 'has-post' : ''}`}>{pre && <span className="pre-x">{pre}</span>}<input className="input n" inputMode="decimal" autoComplete="off" aria-label={`${label}, ${r.name}`} aria-invalid={bad(v[r.id]?.[k] ?? '')} value={v[r.id]?.[k] ?? ''} placeholder="Not set" onFocus={(e) => e.target.select()} onChange={(e) => set((s) => ({ ...s, [r.id]: { ...s[r.id], [k]: e.target.value } }))} />{post && <span className="post-x">{post}</span>}</span></label>
  const na = (t: string) => <span className="small muted">{t}</span>
  return <div className="stack">{CATEGORIES.map(([c, title]) => { const list = rows.filter((r) => r.category === c); return list.length > 0 && <section key={c} className="panel"><div className="panel-head"><h2>{title}</h2><FormSheet label="Change all by %" className="btn slim quiet" title={`Change all ${title.toLowerCase()}`} action={(fd: FormData) => adjustCosts({ ids: list.map((r) => r.id), pct: fd.get('pct'), field: fd.get('field') })} submit="Apply">{changed.length > 0 && <div className="note warn">Save your other changes first, or they’ll be replaced.</div>}<Choices name="field" label="What changed?" value="cost" options={[['cost', 'My costs'], ['price', 'My prices']]} /><Field name="pct" label="By how much?" post="%" hint="Use a minus sign to go down. Blank amounts stay blank." /></FormSheet></div>
    <div className="rows" style={{ borderTop: '1px solid var(--line)' }}><div className="pl-head"><span>Item</span><span>Your cost</span><span>You charge</span><span>Labor</span><span>Counting rule</span></div>
      {list.map((r) => { const per = r.unit === 'ft' ? 'per ft' : 'each'; return <div key={r.id} className="pl-row"><b className="strong">{r.name}</b><div className="cells">{cell(r, 'unitCost', `Cost ${per}`, '$')}{r.method === 'set' ? cell(r, 'unitPrice', `Charge ${per}`, '$') : na('Cost plus markup')}{r.labor === 'none' ? <span className="pl-na">{na('No labor')}</span> : cell(r, 'laborValue', r.labor === 'piece' ? `Labor ${per}` : `Minutes ${per}`, r.labor === 'piece' ? '$' : undefined)}{r.category === 'hanger' || r.calcEvery === null && r.basis !== 'manual' ? cell(r, 'calcEvery', 'One every', undefined, 'ft') : <span className="pl-na">{na(r.basis === 'manual' ? 'By hand' : 'As measured')}</span>}</div></div> })}</div></section> })}
    <div className="dock"><div><b style={{ fontSize: 18 }}>{changed.length ? plural(changed.length, 'item') + ' changed' : 'Nothing to save'}</b></div><button className="btn primary" disabled={!changed.length || pending} onClick={save}>{pending ? <i className="spin" /> : <Icon name="check" />}Save</button></div></div>
}
