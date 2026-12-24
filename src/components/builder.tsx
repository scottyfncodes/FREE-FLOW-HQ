'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { deleteDraft, saveEstimate, sendEstimate } from '@/actions/estimates'
import { BASIS_LABEL, ISSUE_TEXT, assemble, computeOption, lineFromProduct, measured, type Difficulty, type Line, type LineResult, type Measurements, type Pricing, type Product } from '@/lib/calc'
import { CATEGORIES, type Category } from '@/lib/domain'
import { num, pct, plural, usd } from '@/lib/format'
import type { EstimateDoc, OptionDoc } from '@/server/estimates'
import { useAutosave } from './autosave'
import { Icon } from './icon'
import { ConfirmButton, Sheet, SheetButton, toast, useAct } from './ui'

/** A number box that knows blank from zero. */
export function Num({ value, onChange, label, pre, post, hideLabel, hint, placeholder }: { value: number | null; onChange: (n: number | null) => void; label: string; pre?: string; post?: string; hideLabel?: boolean; hint?: ReactNode; placeholder?: string }) {
  const id = useId()
  const [text, setText] = useState(value === null ? '' : String(value))
  const seen = useRef(value)
  if (seen.current !== value) { seen.current = value; setText(value === null ? '' : String(value)) }
  const parse = (t: string) => { const c = t.replace(/[$,\s]/g, ''); return c === '' ? null : /^\d*\.?\d*$/.test(c) && c !== '.' ? Number(c) : undefined }
  const bad = parse(text) === undefined
  return <div className="field"><label htmlFor={id} className={hideLabel ? 'sr' : ''}>{label}</label><span className={`affix ${pre ? 'has-pre' : ''} ${post ? 'has-post' : ''}`}>{pre && <span className="pre-x">{pre}</span>}
    <input id={id} className="input n" inputMode="decimal" autoComplete="off" placeholder={placeholder} value={text} aria-invalid={bad} onFocus={(e) => e.target.select()} onChange={(e) => { setText(e.target.value); const v = parse(e.target.value); if (v !== undefined) { seen.current = v; onChange(v) } }} />{post && <span className="post-x">{post}</span>}</span>{hint && <div className="hint">{hint}</div>}</div>
}
function Count({ label, value, onChange, suggest }: { label: string; value: number | null; onChange: (n: number | null) => void; suggest?: { n: number; why: string } }) {
  return <div className="count-field"><Num label={label} value={value} onChange={onChange} placeholder="–" /><span className="steps"><button type="button" aria-label={`Fewer: ${label}`} onClick={() => onChange(Math.max(0, (value ?? 0) - 1))}>−</button><button type="button" aria-label={`More: ${label}`} onClick={() => onChange((value ?? 0) + 1)}>+</button></span>
    {suggest && value === null && suggest.n > 0 && <button type="button" className="link small" onClick={() => onChange(suggest.n)}>Use {num(suggest.n)}, {suggest.why}</button>}</div>
}

const uid = () => crypto.randomUUID()
const sel = (o: OptionDoc) => ({ gutterId: o.gutterId, downspoutId: o.downspoutId, guardId: o.guardId })
/** Applies only what a change adds or removes, so items edited or deleted by hand stay that way. */
function sync(o: OptionDoc, products: Product[], from: { sel: ReturnType<typeof sel>; m: Measurements }, to: { sel: ReturnType<typeof sel>; m: Measurements }): Line[] {
  const before = new Set(assemble(products, from.sel, from.m).parts.map((p) => p.id)), after = assemble(products, to.sel, to.m).parts
  const gone = new Set([...before].filter((id) => !after.some((p) => p.id === id)))
  const kept = o.lines.filter((l) => !l.productId || !gone.has(l.productId) || l.qtyOverride !== null)
  const fresh = after.filter((p) => !before.has(p.id) && !kept.some((l) => l.productId === p.id)).map((p) => lineFromProduct(p, uid()))
  const order = (l: Line) => { const i = CATEGORIES.findIndex(([c]) => c === l.category); return i < 0 ? 99 : i }
  return [...kept, ...fresh].sort((a, b) => order(a) - order(b))
}
const stale = (l: Line, p: Product) => l.unitCost !== p.unitCost || l.unitPrice !== p.unitPrice || l.priceMethod !== p.priceMethod || l.markupPct !== p.markupPct || l.laborMethod !== p.laborMethod || l.laborValue !== p.laborValue || l.wastePct !== p.wastePct || l.packSize !== p.packSize || l.calcEvery !== p.calcEvery || l.calcUnits !== p.calcUnits

type Tab = 'measure' | 'options' | 'proposal'
interface Props { doc: EstimateDoc; products: Product[]; colors: { name: string; hex: string }[]; difficulties: Difficulty[]; rates: Pricing; customer: { id: string; name: string; phone: string | null; email: string | null }; number: number; children?: ReactNode }

export function Builder({ doc: initial, products, colors, difficulties, rates, number, children }: Props) {
  const [doc, setDoc] = useState(initial)
  const [tab, setTab] = useState<Tab>('measure')
  const [at, setAt] = useState(0)
  const version = useRef(initial.version), synced = useRef(initial.measurements)
  const router = useRouter()
  const { run, pending } = useAct()
  const top = useRef<HTMLDivElement>(null)
  const save = useAutosave(doc, async (d) => { const r = await saveEstimate({ ...d, version: version.current }); if (r.ok) version.current = r.data!.version; return r })
  // The back button can bring back an older copy of this page. Ask for the current one and take it if nothing is unsaved.
  useEffect(() => { router.refresh() }, [router])
  useEffect(() => { if (initial.version > version.current && save.state === 'saved') { version.current = initial.version; synced.current = initial.measurements; save.adopt(initial); setDoc(initial) } }, [initial]) // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (p: Partial<EstimateDoc>) => setDoc((d) => ({ ...d, ...p }))
  const setM = (p: Partial<Measurements>, now = false) => setDoc((d) => { const m = { ...d.measurements, ...p }; return now ? settle({ ...d, measurements: m }) : { ...d, measurements: m } })
  const settle = (d: EstimateDoc): EstimateDoc => {
    const from = synced.current
    if (from === d.measurements) return d
    synced.current = d.measurements
    return { ...d, options: d.options.map((o) => ({ ...o, lines: sync(o, products, { sel: sel(o), m: from }, { sel: sel(o), m: d.measurements }) })) }
  }
  const setO = (i: number, f: (o: OptionDoc) => OptionDoc) => setDoc((d) => ({ ...d, options: d.options.map((o, k) => (k === i ? f(o) : o)) }))
  const results = useMemo(() => doc.options.map((o) => computeOption(o.lines, doc.measurements, doc.pricing, o.discount)), [doc])
  const i = Math.min(at, doc.options.length - 1), o = doc.options[i], r = results[i]
  const go = (t: Tab) => { setDoc(settle); setTab(t); top.current?.scrollIntoView({ block: 'start' }) }
  const ready = results.every((x) => x.priceComplete)
  const send = async () => {
    if (!(await save.flush())) return toast(save.error || 'Your last change isn’t saved yet. Try again.', true)
    run(sendEstimate, { id: doc.id }, (x) => { if (!x.ok) toast(x.error, true); else window.scrollTo(0, 0) })
  }
  const hasGutter = (measured(doc.measurements, 'gutter_ft') ?? 0) > 0

  return <div className="builder" ref={top}>
    <div className="between"><div className="seg grow" role="tablist" aria-label="Estimate steps">{([['measure', 'Measure'], ['options', 'Price'], ['proposal', 'Proposal']] as const).map(([k, l]) => <button key={k} role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls="step" onClick={() => go(k)}>{l}</button>)}</div></div>
    <div className={`savestate ${save.state === 'error' ? 'bad' : ''}`} role="status">{save.state === 'error' ? <><Icon name="warn" />{save.error} {/somewhere else|already sent/.test(save.error) ? <button className="link" onClick={() => window.location.reload()}>Reload</button> : <button className="link" onClick={save.flush}>Retry</button>}</> : save.state === 'saved' ? 'All changes saved' : 'Saving…'}</div>
    <div id="step" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === 'measure' && <Measure m={doc.measurements} set={setM} presets={difficulties} settle={() => setDoc(settle)} />}
      {tab === 'options' && <div className="stack">
        {!products.length && <div className="note warn"><b>Your price book is empty</b><span>Add the gutters and parts you install, and they’ll be ready to pick here. <Link href="/pricebook">Open price book</Link></span></div>}
        <div className="scroller" role="group" aria-label="Options">{doc.options.map((x, k) => <button key={x.id} className="chip" aria-pressed={k === i} onClick={() => setAt(k)}>{x.name || `Option ${k + 1}`}<span className="num">{results[k].priceComplete ? usd(results[k].total, false) : '—'}</span></button>)}
          {doc.options.length < 6 && <button className="chip" onClick={() => { setDoc((d) => ({ ...d, options: [...d.options, { ...o, id: uid(), name: `Option ${d.options.length + 1}`, recommended: false, lines: o.lines.map((l) => ({ ...l, id: uid() })) }] })); setAt(doc.options.length) }}><Icon name="plus" />Add option</button>}</div>
        <Option key={o.id} o={o} r={r} m={doc.measurements} p={doc.pricing} products={products} colors={colors} set={(f) => setO(i, f)} hasGutter={hasGutter}
          remove={doc.options.length > 1 ? () => { setDoc((d) => ({ ...d, options: d.options.filter((_, k) => k !== i) })); setAt(Math.max(0, i - 1)) } : undefined} />
        {doc.options.length > 1 && <Compare options={doc.options} results={results} />}
      </div>}
      {tab === 'proposal' && <Proposal doc={doc} patch={patch} setO={setO} products={products} rates={rates}>{children}
        <div className="actions"><Link className="btn" href={`/estimates/${doc.id}/preview`} onClick={() => save.flush()}><Icon name="eye" />Preview as customer</Link><ConfirmButton act={deleteDraft} input={{ id: doc.id }} className="btn quiet" icon="trash" title={`Delete estimate #${number}?`} body="The draft and its measurements are removed for good. The lead stays." yes="Delete draft">Delete draft</ConfirmButton></div></Proposal>}
    </div>
    <div className="dock"><div><b>{r.priceComplete ? usd(r.total) : r.subtotal > 0 ? `${usd(r.subtotal)} so far` : 'Not priced yet'}</b><small>{doc.options.length > 1 ? `${o.name} · ` : ''}{!r.priceComplete ? (o.lines.length ? 'Some items need numbers' : 'Pick a gutter to price it') : r.costComplete ? `${usd(r.grossProfit, false)} profit, ${pct(r.grossMarginPct)}` : 'Profit unknown, costs missing'}</small></div>
      {tab === 'measure' ? <button className="btn primary" onClick={() => go('options')}>Price it<Icon name="go" /></button> : tab === 'options' ? <button className="btn primary" onClick={() => go('proposal')}>Proposal<Icon name="go" /></button>
        : <button className="btn primary" disabled={pending || !ready} onClick={send}>{pending ? <i className="spin" /> : <Icon name="share" />}Finish & share</button>}</div>
    {tab === 'proposal' && !ready && <p className="small muted right">Every option needs a price before you can share. <button className="link" onClick={() => { setAt(results.findIndex((x) => !x.priceComplete)); go('options') }}>Fix it</button></p>}
  </div>
}

// ── measure ───────────────────────────────────────────────────────────────
function Measure({ m, set, presets, settle }: { m: Measurements; set: (p: Partial<Measurements>, now?: boolean) => void; presets: Difficulty[]; settle: () => void }) {
  const ft = measured(m, 'gutter_ft'), dft = measured(m, 'downspout_ft'), dn = measured(m, 'downspout_count')
  const focus = useRef('')
  useEffect(() => { if (focus.current) { document.getElementById(focus.current)?.querySelector<HTMLElement>('input')?.focus(); focus.current = '' } })
  const addRun = () => { const id = uid(); focus.current = `ft-${id}`; const n = ['Front', 'Back', 'Left side', 'Right side', 'Garage'].find((x) => !m.runs.some((r) => r.label === x)) ?? `Run ${m.runs.length + 1}`; set({ runs: [...m.runs, { id, label: n, feet: null }] }) }
  const addDrop = () => { const id = uid(); focus.current = `n-${id}`; set({ drops: [...m.drops, { id, label: ['One story', 'Two story'].find((x) => !m.drops.some((d) => d.label === x)) ?? `Group ${m.drops.length + 1}`, count: null, feet: null }] }) }
  const custom = m.difficulties.filter((d) => !presets.some((p) => p.name === d.name && p.pct === d.pct))
  return <div className="stack" onBlur={settle}>
    <section className="panel"><div className="panel-head"><h2>Gutter</h2><span className="num strong">{ft === null ? '' : `${num(ft)} ft`}</span></div><div className="panel-body stack-s">
      {m.runs.map((r, k) => <div className="meas" key={r.id}><div className="field"><label className="sr" htmlFor={`l-${r.id}`}>Name of run {k + 1}</label><input id={`l-${r.id}`} className="input" maxLength={60} value={r.label} onChange={(e) => set({ runs: m.runs.map((x) => (x.id === r.id ? { ...x, label: e.target.value } : x)) })} /></div>
        <div id={`ft-${r.id}`}><Num hideLabel label={`Feet of ${r.label || `run ${k + 1}`}`} post="ft" value={r.feet} onChange={(feet) => set({ runs: m.runs.map((x) => (x.id === r.id ? { ...x, feet } : x)) })} /></div><button type="button" className="icon-btn" aria-label={`Remove ${r.label}`} onClick={() => set({ runs: m.runs.filter((x) => x.id !== r.id) }, true)}><Icon name="x" /></button></div>)}
      <button type="button" className="btn block" onClick={addRun}><Icon name="plus" />Add a run</button></div></section>
    <section className="panel"><div className="panel-head"><h2>Downspouts</h2><span className="num strong">{dft === null ? '' : `${num(dn)} × ${num(dft)} ft total`}</span></div><div className="panel-body stack-s">
      {m.drops.length > 0 && <div className="meas drop small muted" aria-hidden="true"><span>Where</span><span>How many</span><span>Feet each</span><span /></div>}
      {m.drops.map((d, k) => { const up = (p: Partial<typeof d>) => set({ drops: m.drops.map((x) => (x.id === d.id ? { ...x, ...p } : x)) }); return <div className="meas drop" key={d.id}><div className="field"><label className="sr" htmlFor={`d-${d.id}`}>Name of downspout group {k + 1}</label><input id={`d-${d.id}`} className="input" maxLength={60} value={d.label} onChange={(e) => up({ label: e.target.value })} /></div>
        <div id={`n-${d.id}`}><Num hideLabel label={`How many, ${d.label}`} value={d.count} onChange={(count) => up({ count })} /></div><Num hideLabel label={`Feet each, ${d.label}`} post="ft" value={d.feet} onChange={(feet) => up({ feet })} /><button type="button" className="icon-btn" aria-label={`Remove ${d.label}`} onClick={() => set({ drops: m.drops.filter((x) => x.id !== d.id) }, true)}><Icon name="x" /></button></div> })}
      <button type="button" className="btn block" onClick={addDrop}><Icon name="plus" />Add downspouts</button></div></section>
    <section className="panel"><div className="panel-head"><div><h2>Parts to count</h2><p>Leave blank if it doesn’t apply.</p></div></div><div className="panel-body"><div className="counts">
      <Count label="Inside corners" value={m.insideCorners} onChange={(insideCorners) => set({ insideCorners }, true)} /><Count label="Outside corners" value={m.outsideCorners} onChange={(outsideCorners) => set({ outsideCorners }, true)} />
      <Count label="End caps" value={m.endCaps} onChange={(endCaps) => set({ endCaps }, true)} suggest={{ n: ft ? m.runs.length * 2 : 0, why: 'two per run' }} /><Count label="Outlets" value={m.outlets} onChange={(outlets) => set({ outlets }, true)} suggest={{ n: dn ?? 0, why: 'one per downspout' }} />
      <Count label="Elbows" value={m.elbows} onChange={(elbows) => set({ elbows }, true)} suggest={{ n: (dn ?? 0) * 3, why: 'three per downspout' }} /></div></div></section>
    <section className="panel"><div className="panel-head"><h2>Guards & old gutters</h2></div><div className="panel-body grid2">{([['guardFeet', 'Gutter guard'], ['removalFeet', 'Old gutter to remove']] as const).map(([k, l]) => <div key={k}><Num label={l} post="ft" value={m[k]} onChange={(v) => set({ [k]: v })} />{!!ft && m[k] === null && <button type="button" className="link small" onClick={() => set({ [k]: ft }, true)}>Same as gutter, {num(ft)} ft</button>}</div>)}</div></section>
    <section className="panel"><div className="panel-head"><div><h2>Anything that slows the job down?</h2><p>Adjusts labor only.</p></div></div><div className="panel-body stack-s">
      {presets.length + custom.length ? <div className="chips">{[...presets, ...custom].map((d) => { const on = m.difficulties.some((x) => x.name === d.name); return <button key={d.name} type="button" className="chip" aria-pressed={on} onClick={() => set({ difficulties: on ? m.difficulties.filter((x) => x.name !== d.name) : [...m.difficulties, d] })}>{d.name} <span className="num">{d.pct > 0 ? '+' : ''}{num(d.pct)}%</span></button> })}</div> : <p className="small muted">Set up adjustments like “Two story” or “Steep roof” under <Link href="/pricebook/rates">labor & rates</Link>.</p>}</div></section>
    <div className="field"><label htmlFor="site">Site notes <span className="opt">(for you and the crew)</span></label><textarea id="site" className="input" maxLength={4000} value={m.notes} placeholder="Rotten fascia by the garage, park on the street…" onChange={(e) => set({ notes: e.target.value })} /></div>
  </div>
}

// ── one option ────────────────────────────────────────────────────────────
function Option({ o, r, m, p, products, colors, set, remove, hasGutter }: { o: OptionDoc; r: ReturnType<typeof computeOption>; m: Measurements; p: Pricing; products: Product[]; colors: Props['colors']; set: (f: (o: OptionDoc) => OptionDoc) => void; remove?: () => void; hasGutter: boolean }) {
  const [edit, setEdit] = useState<string | null>(null)
  const by = (c: Category) => products.filter((x) => x.category === c)
  const choose = (k: 'gutterId' | 'downspoutId' | 'guardId', v: string) => set((x) => { const to = { ...sel(x), [k]: v || null }, named = k === 'gutterId' && /^Option \d+$/.test(x.name) && products.find((p) => p.id === v)?.name; return { ...x, ...to, name: named || x.name, lines: sync(x, products, { sel: sel(x), m }, { sel: to, m }) } })
  const auto = assemble(products, sel(o), m)
  const absent = o.gutterId || o.downspoutId || o.guardId ? auto.parts.filter((x) => !o.lines.some((l) => l.productId === x.id)) : []
  const line = o.lines.find((l) => l.id === edit)
  const setLine = (id: string, v: Partial<Line>) => set((x) => ({ ...x, lines: x.lines.map((l) => (l.id === id ? { ...l, ...v } : l)) }))
  const add = (l: Line) => { set((x) => ({ ...x, lines: [...x.lines, l] })); return l.id }
  const pick = (label: string, k: 'gutterId' | 'downspoutId' | 'guardId', c: Category) => <div className="field"><label htmlFor={`${o.id}-${k}`}>{label}</label><select id={`${o.id}-${k}`} className="input" value={o[k] ?? ''} onChange={(e) => choose(k, e.target.value)}><option value="">{by(c).length ? 'None' : 'None in your price book'}</option>{by(c).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
  const need = p.targetMarginPct !== null && r.costComplete && r.directCost > 0 ? r.directCost / (1 - p.targetMarginPct / 100) : null
  return <div className="cols side"><div className="stack">
    <section className="panel"><div className="panel-body stack">
      <div className="grid2 picks"><div className="field"><label htmlFor={`${o.id}-n`}>Option name</label><input id={`${o.id}-n`} className="input" maxLength={80} value={o.name} onChange={(e) => set((x) => ({ ...x, name: e.target.value }))} /></div>{pick('Gutter', 'gutterId', 'gutter')}{pick('Downspout', 'downspoutId', 'downspout')}{pick('Gutter guard', 'guardId', 'guard')}</div>
      {colors.length > 0 ? <div className="stack-s"><span className="label strong" id={`${o.id}-c`}>Color{o.colorName ? `: ${o.colorName}` : ''}</span><div className="scroller" role="group" aria-labelledby={`${o.id}-c`}>{colors.map((c) => <button key={c.name} type="button" className="chip" aria-pressed={o.colorName === c.name} onClick={() => set((x) => (x.colorName === c.name ? { ...x, colorName: null, colorHex: null } : { ...x, colorName: c.name, colorHex: c.hex }))}><span className="swatch" style={{ background: c.hex }} />{c.name}</button>)}</div></div> : <p className="small muted">Add the colors you offer in your <Link href="/pricebook#colors">price book</Link>.</p>}
    </div></section>
    {!hasGutter && <div className="note info">No gutter footage yet. Add runs on the Measure tab and quantities fill in here.</div>}
    {auto.missing.length > 0 && (o.gutterId || o.downspoutId) && <div className="note warn"><b>Measured, but not priced</b><span>This option has no {auto.missing.join(', ').replace(/\ba /g, '')}. Choose one above, or add an item for it below.</span></div>}
    <section className="panel"><div className="panel-head"><h2>Items</h2><AddItem products={products} p={p} add={(l, open) => { const id = add(l); if (open) setEdit(id) }} /></div>
      {o.lines.length ? <div className="rows">{o.lines.map((l) => { const x = r.lines[l.id]; return <button key={l.id} type="button" className="line" onClick={() => setEdit(l.id)}><b>{l.name || 'Untitled item'}</b><span className="num strong right">{x.total === null ? '—' : usd(x.total)}</span>
        <small>{x.qty === null ? 'No quantity' : `${num(x.qty)}${l.unit === 'each' ? '' : ` ${l.unit}`}`}{x.unitPrice !== null && ` × ${usd(x.unitPrice)}`}{!l.visible && ' · hidden from customer'}{x.issues.length > 0 && <> · <span className={x.total === null ? 'bad' : 'warnt'}>{x.issues.map((k) => ISSUE_TEXT[k]).join(', ')}</span></>}</small></button> })}</div> : <p className="panel-body muted">Choose a gutter above, and the parts it needs are added for you.</p>}
      {absent.length > 0 && <div className="panel-foot stack-s"><span className="small muted">Left out of this option:</span><div className="chips">{absent.map((x) => <button key={x.id} type="button" className="chip" onClick={() => add(lineFromProduct(x, uid()))}><Icon name="plus" />{x.name}</button>)}</div></div>}
    </section></div>
    <div className="stack sticky"><section className="panel"><div className="panel-head"><h2>Price & profit</h2></div><div className="panel-body stack">
      <dl className="kv"><div><dt>Subtotal</dt><dd className="num">{usd(r.subtotal)}</dd></div>{r.discount > 0 && <div><dt>Discount</dt><dd className="num">−{usd(r.discount)}</dd></div>}{r.tax > 0 && <div><dt>Tax, {num(p.taxRatePct, 3)}%</dt><dd className="num">{usd(r.tax)}</dd></div>}<div className="total"><dt>Customer pays</dt><dd className="num">{usd(r.total)}</dd></div></dl>
      <div className="grid2"><div className="field"><label htmlFor={`${o.id}-d`}>Discount</label><select id={`${o.id}-d`} className="input" value={o.discount.type} onChange={(e) => set((x) => ({ ...x, discount: { type: e.target.value as 'none', value: e.target.value === 'none' ? 0 : x.discount.value } }))}><option value="none">None</option><option value="pct">Percent</option><option value="amount">Dollars</option></select></div>
        {o.discount.type !== 'none' && <Num label="How much" pre={o.discount.type === 'amount' ? '$' : undefined} post={o.discount.type === 'pct' ? '%' : undefined} value={o.discount.value} onChange={(v) => set((x) => ({ ...x, discount: { ...x.discount, value: v ?? 0 } }))} />}</div>
      <details open><summary className="strong" style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>What it costs you</summary><dl className="kv"><div><dt>Materials</dt><dd className="num">{usd(r.materialCost)}</dd></div><div><dt>Labor{r.laborHours > 0 ? `, ${num(r.laborHours, 1)} hr` : ''}</dt><dd className="num">{usd(r.laborCost)}</dd></div>{r.otherCost > 0 && <div><dt>Other</dt><dd className="num">{usd(r.otherCost)}</dd></div>}
        <div className="total"><dt>Gross profit</dt><dd className="num">{r.priceComplete && r.costComplete ? usd(r.grossProfit) : '—'}</dd></div>{r.priceComplete && r.costComplete && <><div><dt>Margin</dt><dd className="num">{pct(r.grossMarginPct)}</dd></div>{r.overheadCost > 0 && <div><dt>After {num(p.overheadPct)}% overhead</dt><dd className="num">{usd(r.netProfit)}</dd></div>}</>}</dl></details>
      {!r.costComplete && o.lines.length > 0 && <div className="note warn"><b>Profit can’t be trusted yet</b><span>{Object.values(r.lines).some((x) => x.issues.some((k) => ['cost', 'labor', 'rate', 'waste'].includes(k))) ? 'Some items are missing a cost, a labor amount, your labor rate or a waste allowance.' : 'No labor cost is included, so profit would look higher than it is.'}</span></div>}
      {r.warnings.filter((w) => !w.startsWith('No labor')).map((w) => <div key={w} className="note warn">{w}{w.startsWith('Margin') && need && <span>Charging {usd(need)} before tax would reach it.</span>}</div>)}
      {remove && <ConfirmLocal title={`Remove ${o.name}?`} body="Its items and prices go with it. Your measurements stay." yes="Remove option" onYes={remove}>Remove this option</ConfirmLocal>}
    </div></section></div>
    <Sheet open={!!line} onClose={() => setEdit(null)} title={line?.name || 'Item'}>{line && <LineEditor l={line} x={r.lines[line.id]} p={p} set={(v) => setLine(line.id, v)} close={() => setEdit(null)} remove={() => { setEdit(null); set((x) => ({ ...x, lines: x.lines.filter((l) => l.id !== line.id) })) }} />}</Sheet>
  </div>
}
function ConfirmLocal({ title, body, yes, onYes, children }: { title: string; body: string; yes: string; onYes: () => void; children: ReactNode }) {
  return <SheetButton label={children} title={title} className="btn quiet">{(close) => <div className="stack"><p>{body}</p><div className="grid2"><button className="btn" onClick={close}>Go back</button><button className="btn danger solid" onClick={() => { close(); onYes() }}>{yes}</button></div></div>}</SheetButton>
}
function AddItem({ products, p, add }: { products: Product[]; p: Pricing; add: (l: Line, open: boolean) => void }) {
  const blank = (v: Partial<Line>): Line => ({ id: uid(), kind: 'custom', productId: null, category: null, name: '', description: '', unit: 'each', basis: 'manual', calcUnits: 1, calcEvery: 1, qtyOverride: 1, unitCost: null, wastePct: 0, packSize: null, laborMethod: 'none', laborValue: null, priceMethod: 'set', unitPrice: null, markupPct: null, taxable: true, visible: true, ...v })
  return <SheetButton label="Add item" icon="plus" className="btn slim" title="Add an item">{(close) => { const put = (l: Line, open = true) => { close(); add(l, open) }; return <div className="stack-l">
    <div className="stack-s"><h3>Something else</h3><div className="grid3"><button className="btn" onClick={() => put(blank({ kind: 'labor', name: 'Labor', unit: 'hr', qtyOverride: null, priceMethod: p.laborMarkupPct !== null ? 'markup' : 'set' }))}>Labor</button><button className="btn" onClick={() => put(blank({ kind: 'expense', name: 'Equipment', visible: false }))}>Expense</button><button className="btn" onClick={() => put(blank({ name: '' }))}>Custom</button></div></div>
    {CATEGORIES.map(([c, l]) => { const list = products.filter((x) => x.category === c); return list.length > 0 && <div key={c} className="stack-s"><h3>{l}</h3><div className="panel rows">{list.map((x) => <button key={x.id} className="row" onClick={() => put({ ...lineFromProduct(x, uid()) }, x.basis === 'manual')}><span className="grow"><b>{x.name}</b></span><span className="num muted">{x.priceMethod === 'markup' ? 'Cost plus' : usd(x.unitPrice)}{x.unit === 'ft' ? '/ft' : ''}</span></button>)}</div></div> })}</div> }}</SheetButton>
}
function LineEditor({ l, x, p, set, close, remove }: { l: Line; x: LineResult; p: Pricing; set: (v: Partial<Line>) => void; close: () => void; remove: () => void }) {
  const per = l.unit === 'each' ? 'each' : `/${l.unit}`, id = useId()
  const calculated = l.basis !== 'manual'
  return <div className="stack">
    <div className="field"><label htmlFor={`${id}n`}>Name</label><input id={`${id}n`} className="input" maxLength={160} value={l.name} onChange={(e) => set({ name: e.target.value })} /></div>
    <Num label="Quantity" post={l.unit === 'each' ? '' : l.unit} value={l.qtyOverride ?? x.qty} onChange={(v) => set({ qtyOverride: v })} hint={calculated ? l.qtyOverride !== null ? <button type="button" className="link small" onClick={() => set({ qtyOverride: null })}>Go back to the measured quantity</button> : l.calcEvery === null ? 'No spacing rule set for this item. Type a quantity, or set the rule in your price book.' : `Worked out from ${BASIS_LABEL[l.basis]}` : undefined} />
    <div className="stack-s"><span className="label strong">Price to the customer</span><div className="chips"><button type="button" className="chip" aria-pressed={l.priceMethod === 'set'} onClick={() => set({ priceMethod: 'set' })}>Set price</button><button type="button" className="chip" aria-pressed={l.priceMethod === 'markup'} onClick={() => set({ priceMethod: 'markup' })}>Cost plus markup</button></div>
      {l.priceMethod === 'set' ? <Num hideLabel label="Price" pre="$" post={per} value={l.unitPrice} onChange={(unitPrice) => set({ unitPrice })} hint={l.kind === 'expense' || l.kind === 'labor' ? 'Enter 0 if it’s already covered by your other prices.' : undefined} />
        : <Num hideLabel label="Markup" post="%" value={l.markupPct} onChange={(markupPct) => set({ markupPct })} hint={l.markupPct === null ? `Blank uses this estimate’s markup (materials ${pct(p.materialMarkupPct)}, labor ${pct(p.laborMarkupPct)})` : undefined} />}</div>
    <div className="grid2"><Num label={l.kind === 'labor' ? 'Labor rate' : 'Your cost'} pre="$" post={per} value={l.unitCost} onChange={(unitCost) => set({ unitCost })} hint={l.kind === 'labor' && l.unitCost === null ? (p.laborRate === null ? 'No default labor rate set' : `Blank uses ${usd(p.laborRate)}`) : undefined} />
      {l.kind === 'product' && l.category !== 'removal' && <Num label="Waste" post="%" value={l.wastePct} onChange={(wastePct) => set({ wastePct })} hint={l.wastePct === null ? (l.unit === 'ft' ? (p.wastePct === null ? 'No default set' : `Blank uses ${num(p.wastePct)}%`) : 'Blank means none') : undefined} />}</div>
    {l.kind !== 'labor' && <div className="grid2"><div className="field"><label htmlFor={`${id}l`}>Labor to install</label><select id={`${id}l`} className="input" value={l.laborMethod} onChange={(e) => set({ laborMethod: e.target.value as 'none' })}><option value="none">Not counted here</option><option value="piece">Dollars {per}</option><option value="time">Minutes {per}</option></select></div>{l.laborMethod !== 'none' && <Num label={l.laborMethod === 'piece' ? 'Labor cost' : 'Minutes'} pre={l.laborMethod === 'piece' ? '$' : undefined} value={l.laborValue} onChange={(laborValue) => set({ laborValue })} />}</div>}
    <div className="explain" aria-live="polite">{x.explain.map((e) => <span key={e}>{e}</span>)}{x.issues.map((k) => <b key={k} style={{ color: 'var(--bad)' }}>{ISSUE_TEXT[k]}</b>)}</div>
    <div className="field"><label htmlFor={`${id}d`}>Description <span className="opt">(optional)</span></label><textarea id={`${id}d`} className="input" maxLength={1000} value={l.description} onChange={(e) => set({ description: e.target.value })} /></div>
    <div><label className="check"><input type="checkbox" checked={l.visible} onChange={(e) => set({ visible: e.target.checked })} />Show this item on the proposal</label><label className="check"><input type="checkbox" checked={l.taxable} onChange={(e) => set({ taxable: e.target.checked })} />Taxable</label></div>
    <div className="grid2"><button type="button" className="btn danger" onClick={remove}><Icon name="trash" />Remove</button><button type="button" className="btn primary" onClick={close}>Done</button></div></div>
}
function Compare({ options, results }: { options: OptionDoc[]; results: ReturnType<typeof computeOption>[] }) {
  const row = (label: string, f: (r: (typeof results)[number]) => string, sum = false) => <tr className={sum ? 'sum' : ''}><td>{label}</td>{results.map((r, k) => <td key={k} className="r">{f(r)}</td>)}</tr>
  return <section className="panel"><div className="panel-head"><h2>Side by side</h2></div><div className="table-wrap"><table className="compare"><thead><tr><th><span className="sr">Figure</span></th>{options.map((o) => <th key={o.id} className="r">{o.name}</th>)}</tr></thead><tbody>
    {row('Customer pays', (r) => (r.priceComplete ? usd(r.total) : '—'), true)}{row('Your cost', (r) => (r.costComplete ? usd(r.directCost) : '—'))}{row('Gross profit', (r) => (r.priceComplete && r.costComplete ? usd(r.grossProfit) : '—'))}{row('Margin', (r) => (r.priceComplete && r.costComplete ? pct(r.grossMarginPct) : '—'))}{row('Labor hours', (r) => (r.laborHours ? num(r.laborHours, 1) : '—'))}</tbody></table></div></section>
}

// ── proposal ──────────────────────────────────────────────────────────────
const RATES: [keyof Pricing, string, string][] = [['laborRate', 'Labor rate', '$'], ['wastePct', 'Waste', '%'], ['materialMarkupPct', 'Material markup', '%'], ['laborMarkupPct', 'Labor markup', '%'], ['overheadPct', 'Overhead', '%'], ['targetMarginPct', 'Target margin', '%'], ['taxRatePct', 'Sales tax', '%'], ['minJobPrice', 'Minimum job', '$']]
function Proposal({ doc, patch, setO, products, rates, children }: { doc: EstimateDoc; patch: (p: Partial<EstimateDoc>) => void; setO: (i: number, f: (o: OptionDoc) => OptionDoc) => void; products: Product[]; rates: Pricing; children: ReactNode }) {
  const area = (k: 'intro' | 'terms' | 'warranty' | 'internalNotes', label: string, hint?: string, max = 4000) => <div className="field"><label htmlFor={`p-${k}`}>{label}</label><textarea id={`p-${k}`} className="input" maxLength={max} value={doc[k]} placeholder={hint} onChange={(e) => patch({ [k]: e.target.value })} /></div>
  const old = doc.options.flatMap((o) => o.lines).filter((l) => { const p = products.find((x) => x.id === l.productId); return p && stale(l, p) }).length
  const ratesDiffer = RATES.some(([k]) => doc.pricing[k] !== rates[k])
  const refresh = () => { patch({ pricing: rates, options: doc.options.map((o) => ({ ...o, lines: o.lines.map((l) => { const p = products.find((x) => x.id === l.productId); if (!p) return l; const f = lineFromProduct(p, l.id); return { ...f, name: l.name, description: l.description, qtyOverride: l.qtyOverride, visible: l.visible } }) })) }); toast('Updated to your current price book and rates') }
  return <div className="cols side"><div className="stack">
    <section className="panel"><div className="panel-body stack"><div className="field"><label htmlFor="p-title">Project title</label><input id="p-title" className="input" maxLength={120} value={doc.title} onChange={(e) => patch({ title: e.target.value })} /></div>
      <div className="grid2"><div className="field"><label htmlFor="p-valid">Good until</label><input id="p-valid" type="date" className="input" value={doc.validUntil ?? ''} onChange={(e) => patch({ validUntil: e.target.value || null })} /></div><Num label="Deposit asked" post="%" value={doc.depositPct} onChange={(v) => patch({ depositPct: v })} /></div>
      {doc.options.length > 1 && <fieldset className="field"><legend className="label" style={{ marginBottom: 6 }}>Which do you recommend?</legend><div className="chips">{doc.options.map((o, i) => <button type="button" key={o.id} className="chip" aria-pressed={o.recommended} onClick={() => patch({ options: doc.options.map((x, k) => ({ ...x, recommended: k === i && !x.recommended })) })}>{o.name}</button>)}</div></fieldset>}</div></section>
    <section className="panel"><div className="panel-head"><h2>What the customer reads</h2></div><div className="panel-body stack">{area('intro', 'Opening note', 'Thanks for having us out…')}{doc.options.map((o, i) => <div className="field" key={o.id}><label htmlFor={`od-${o.id}`}>{doc.options.length > 1 ? `About ${o.name}` : 'About this work'}</label><textarea id={`od-${o.id}`} className="input" maxLength={1000} value={o.description} onChange={(e) => setO(i, (x) => ({ ...x, description: e.target.value }))} /></div>)}{area('terms', 'Terms', 'What’s included, when payment is due…', 12000)}{!doc.terms && <div className="note warn">No terms yet. Write them once in <Link href="/settings/proposals">proposal settings</Link> and new estimates start with them.</div>}{area('warranty', 'Warranty')}</div></section></div>
    <div className="stack">{children}<section className="panel"><div className="panel-head"><h2>For you only</h2></div><div className="panel-body stack">{area('internalNotes', 'Private notes')}
      <details><summary className="strong" style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>Rates used on this estimate</summary><div className="grid2">{RATES.map(([k, l, u]) => <Num key={k} label={l} pre={u === '$' ? '$' : undefined} post={u === '%' ? '%' : undefined} value={doc.pricing[k]} onChange={(v) => patch({ pricing: { ...doc.pricing, [k]: v } })} />)}</div></details>
      {(old > 0 || ratesDiffer) && <div className="note"><b>Your price book has changed</b><span>{[old > 0 && plural(old, 'item differs', 'items differ'), ratesDiffer && 'rates differ'].filter(Boolean).join(' and ')} from this estimate. It keeps its own numbers unless you update it.</span><button type="button" className="btn slim" onClick={refresh}>Use current prices</button></div>}</div></section></div></div>
}
