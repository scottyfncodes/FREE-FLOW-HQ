'use client'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { deleteVisual, saveVisual } from '@/actions/files'
import { useAutosave } from './autosave'
import { Icon } from './icon'
import { Compare, Overlay, type Look, type Pt, type VLine } from './scene'
import { ConfirmButton, Sheet } from './ui'

interface Doc { id: string; name: string; customerId: string | null; estimateId: string | null; lines: VLine[]; looks: Look[] }
const uid = () => crypto.randomUUID()
const NEUTRAL: Look = { id: 'n', name: '', hex: '#F4F4F0', profile: 'k', guard: false }
const PROFILES = [['k', 'K-style'], ['round', 'Half-round'], ['box', 'Box']] as const

export function VisionEditor({ doc: initial, src, colors, estimates }: { doc: Doc; src: string; colors: { name: string; hex: string }[]; estimates: { id: string; label: string }[] }) {
  const [doc, setDoc] = useState(initial)
  const [mode, setMode] = useState<'trace' | 'looks'>(initial.lines.length ? 'looks' : 'trace')
  const [kind, setKind] = useState<'gutter' | 'downspout'>('gutter')
  const [picked, setPicked] = useState<string | null>(null)
  const [draft, setDraft] = useState<[Pt, Pt] | null>(null)
  const [loupe, setLoupe] = useState<Pt | null>(null)
  const [ratio, setRatio] = useState(0.75)
  const [at, setAt] = useState(initial.looks[0]?.id ?? '')
  const [vs, setVs] = useState('')
  const [adding, setAdding] = useState(false)
  const [undo, setUndo] = useState<VLine[][]>([])
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ line: string; i: number } | null>(null)
  const save = useAutosave(doc, (d) => saveVisual(d))
  const look = doc.looks.find((l) => l.id === at) ?? doc.looks[0] ?? null
  const line = doc.lines.find((l) => l.id === picked)
  const setLines = (f: (l: VLine[]) => VLine[], keep = true) => setDoc((d) => { if (keep) setUndo((u) => [...u.slice(-19), d.lines]); return { ...d, lines: f(d.lines) } })
  const setLine = (id: string, p: Partial<VLine>, keep = false) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...p } : l)), keep)
  const pos = (e: React.PointerEvent): Pt => { const r = box.current!.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))] }
  const thickness = () => doc.lines.filter((l) => l.kind === kind).at(-1)?.w1 ?? (kind === 'gutter' ? 0.016 : 0.012)

  const down = (e: React.PointerEvent) => {
    if (mode !== 'trace' || !e.isPrimary) return
    box.current!.setPointerCapture(e.pointerId)
    const p = pos(e), aspect = ratio
    let near: { line: string; i: number; d: number } | null = null
    for (const l of doc.lines) l.points.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], (q[1] - p[1]) * aspect) * box.current!.clientWidth; if (d < 26 && (!near || d < near.d)) near = { line: l.id, i, d } })
    if (near) { const n = near as { line: string; i: number }; setUndo((u) => [...u.slice(-19), doc.lines]); drag.current = n; setPicked(n.line) } else setDraft([p, p])
    setLoupe(p)
  }
  const move = (e: React.PointerEvent) => {
    if (!loupe) return
    const p = pos(e); setLoupe(p)
    if (drag.current) { const { line: id, i } = drag.current; setLines((ls) => ls.map((l) => (l.id === id ? { ...l, points: l.points.map((q, k) => (k === i ? p : q)) } : l)), false) } else if (draft) setDraft([draft[0], p])
  }
  const up = (e: React.PointerEvent) => {
    const p = pos(e)
    if (draft) {
      const px = Math.hypot(p[0] - draft[0][0], (p[1] - draft[0][1]) * ratio) * box.current!.clientWidth
      if (px > 24) { const w = thickness(), l: VLine = { id: uid(), kind, points: [draft[0], p], w0: w, w1: w }; setLines((ls) => [...ls, l]); setPicked(l.id) }
      else { const hit = doc.lines.find((l) => { const [a, b] = [l.points[0], l.points.at(-1)!]; const dx = b[0] - a[0], dy = (b[1] - a[1]) * ratio, L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * ratio * dy) / L)); return Math.hypot(p[0] - a[0] - t * dx, (p[1] - a[1]) * ratio - t * dy) * box.current!.clientWidth < 18 }); setPicked(hit?.id ?? null) }
    }
    drag.current = null; setDraft(null); setLoupe(null)
  }
  const cancel = () => { drag.current = null; setDraft(null); setLoupe(null) }
  const nudge = (l: VLine, i: number, e: React.KeyboardEvent) => { const s = e.shiftKey ? 0.02 : 0.004, d = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (d) { e.preventDefault(); setLine(l.id, { points: l.points.map((p, k) => (k === i ? [p[0] + d[0], p[1] + d[1]] : p)) as Pt[] }, true) } }
  const addByHand = () => { const w = thickness(), l: VLine = { id: uid(), kind, points: kind === 'gutter' ? [[0.25, 0.4], [0.75, 0.4]] : [[0.25, 0.4], [0.25, 0.75]], w0: w, w1: w }; setLines((ls) => [...ls, l]); setPicked(l.id) }
  const addLook = (c: { name: string; hex: string }) => { const l: Look = { id: uid(), name: c.name, hex: c.hex, profile: look?.profile ?? 'k', guard: look?.guard ?? false }; setDoc((d) => ({ ...d, looks: [...d.looks, l] })); setAt(l.id); setAdding(false) }
  const setLook = (p: Partial<Look>) => look && setDoc((d) => ({ ...d, looks: d.looks.map((l) => (l.id === look.id ? { ...l, ...p } : l)) }))
  const shown = draft ? [...doc.lines, { id: 'draft', kind, points: draft, w0: thickness(), w1: thickness() }] : doc.lines

  return <div className="cols side"><div className="stack">
    <div className="seg" role="tablist" aria-label="Preview steps">{([['trace', 'Trace the gutters'], ['looks', 'Try colors']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setPicked(null) }}>{l}</button>)}</div>
    {mode === 'trace' ? <>
      <div className="scene edit" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}><img src={src} alt="The house, ready for tracing" draggable={false} ref={(i) => { if (i?.complete && i.naturalWidth) { const k = i.naturalHeight / i.naturalWidth; if (Math.abs(k - ratio) > 0.0001) setRatio(k) } }} onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} />
        <Overlay lines={shown} look={look ?? NEUTRAL} ratio={ratio} />
        {doc.lines.map((l) => l.points.map((p, i) => <button key={`${l.id}${i}`} type="button" className={`handle ${l.id === picked ? 'on' : ''}`} style={{ left: `${p[0] * 100}%`, top: `${p[1] * 100}%` }} aria-label={`${l.kind === 'gutter' ? 'Gutter' : 'Downspout'} ${i ? 'end' : 'start'}. Arrow keys move it.`} onFocus={() => setPicked(l.id)} onKeyDown={(e) => nudge(l, i, e)} />))}
        {loupe && box.current && <div className="loupe" aria-hidden="true" style={{ [loupe[0] < 0.5 ? 'right' : 'left']: 8, backgroundImage: `url(${src})`, backgroundSize: `${box.current.clientWidth * 3}px ${box.current.clientHeight * 3}px`, backgroundPosition: `${-(loupe[0] * box.current.clientWidth * 3 - 55)}px ${-(loupe[1] * box.current.clientHeight * 3 - 55)}px` }} />}</div>
      <div className="between"><div className="chips" role="group" aria-label="What you’re tracing"><button type="button" className="chip" aria-pressed={kind === 'gutter'} onClick={() => setKind('gutter')}>Gutter</button><button type="button" className="chip" aria-pressed={kind === 'downspout'} onClick={() => setKind('downspout')}>Downspout</button></div><button type="button" className="btn slim quiet" disabled={!undo.length} onClick={() => { setDoc((d) => ({ ...d, lines: undo.at(-1)! })); setUndo((u) => u.slice(0, -1)); setPicked(null) }}><Icon name="undo" />Undo</button></div>
      <p className="muted small">Drag along each {kind} from one end to the other. Drag a dot to fix it. <button type="button" className="link small" onClick={addByHand}>Or place one to adjust</button></p>
      {line && <section className="panel"><div className="panel-head"><h2>{line.kind === 'gutter' ? 'Gutter' : 'Downspout'} size in the photo</h2><button type="button" className="btn slim danger" onClick={() => { setLines((ls) => ls.filter((l) => l.id !== line.id)); setPicked(null) }}><Icon name="trash" />Remove</button></div><div className="panel-body stack-s">
        {(['w0', 'w1'] as const).map((k, i) => <label key={k} className="stack-s"><span className="small strong">{i ? 'Thickness at the other end' : 'Thickness at the start'}</span><input type="range" min={0.003} max={0.07} step={0.0005} value={line[k]} onChange={(e) => setLine(line.id, i ? { w1: Number(e.target.value) } : line.w0 === line.w1 ? { w0: Number(e.target.value), w1: Number(e.target.value) } : { w0: Number(e.target.value) })} /></label>)}<p className="small muted">Make the far end thinner when the wall runs away from you.</p></div></section>}
      {doc.lines.length > 0 && <button type="button" className="btn primary" onClick={() => { setMode('looks'); setPicked(null); if (!doc.looks.length) setAdding(true) }}>Try colors<Icon name="go" /></button>}</>
      : <>{look ? <Compare src={src} alt={`${doc.name} with ${look.name}`} lines={doc.lines} left={doc.looks.find((l) => l.id === vs) ?? null} right={look} /> : <img src={src} alt={doc.name} style={{ borderRadius: 6 }} />}
        {!doc.lines.length && <div className="note warn">Trace at least one gutter first, so there’s something to color.</div>}
        <div className="looks" role="group" aria-label="Looks">{doc.looks.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.id === look?.id} onClick={() => { setAt(l.id); if (vs === l.id) setVs('') }}><span className="swatch" style={{ background: l.hex }} />{l.name}</button>)}{doc.looks.length < 8 && <button type="button" className="chip" onClick={() => setAdding(true)}><Icon name="plus" />Add color</button>}</div>
        {look && <section className="panel"><div className="panel-body stack"><div className="grid2"><div className="field"><label htmlFor="v-p">Style</label><select id="v-p" className="input" value={look.profile} onChange={(e) => setLook({ profile: e.target.value as 'k' })}>{PROFILES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div className="field"><label htmlFor="v-vs">Compare with</label><select id="v-vs" className="input" value={vs} onChange={(e) => setVs(e.target.value)}><option value="">The house today</option>{doc.looks.filter((l) => l.id !== look.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div></div>
          <div className="between"><label className="check"><input type="checkbox" checked={look.guard} onChange={(e) => setLook({ guard: e.target.checked })} />Show gutter guard</label><button type="button" className="btn slim quiet" onClick={() => { setDoc((d) => ({ ...d, looks: d.looks.filter((l) => l.id !== look.id) })); setVs('') }}>Remove {look.name}</button></div></div></section>}</>}
    <p className="small muted">Previews are illustrations for choosing a color. They aren’t measurements, and nothing here changes an estimate.</p></div>
    <div className="stack"><section className="panel"><div className="panel-head"><h2>Where it goes</h2></div><div className="panel-body stack">
      <div className="field"><label htmlFor="v-name">Name</label><input id="v-name" className="input" maxLength={120} value={doc.name} onChange={(e) => setDoc((d) => ({ ...d, name: e.target.value }))} /></div>
      <div className="field"><label htmlFor="v-est">Show on proposal</label><select id="v-est" className="input" value={doc.estimateId ?? ''} onChange={(e) => setDoc((d) => ({ ...d, estimateId: e.target.value || null }))}><option value="">Not on a proposal</option>{estimates.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}</select></div>
      {doc.estimateId && <div className="note info">{doc.lines.length && doc.looks.length ? 'Your customer sees this on their proposal and can switch between the colors.' : 'It shows on the proposal once it has a traced gutter and a color.'}<Link href={`/estimates/${doc.estimateId}`}>Open the estimate</Link></div>}
      <div className={`savestate ${save.state === 'error' ? 'bad' : ''}`} role="status">{save.state === 'error' ? <>{save.error} <button className="link" onClick={save.flush}>Retry</button></> : save.state === 'saved' ? 'All changes saved' : 'Saving…'}</div></div></section>
      <ConfirmButton act={deleteVisual} input={{ id: doc.id }} className="btn quiet" icon="trash" title="Delete this preview?" body="The preview and its photo are removed, including from any proposal showing it." yes="Delete preview">Delete preview</ConfirmButton></div>
    <Sheet open={adding} onClose={() => setAdding(false)} title="Add a color"><div className="stack">{colors.length ? <div className="chips">{colors.map((c) => <button key={c.name} type="button" className="chip" onClick={() => addLook(c)}><span className="swatch" style={{ background: c.hex }} />{c.name}</button>)}</div> : <p>Your color list is empty. Add the colors you install in your <Link href="/pricebook#colors">price book</Link>, or pick any color below.</p>}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); addLook({ name: String(f.get('name')).trim() || 'Custom color', hex: String(f.get('hex')) }) }}><div className="grid2"><div className="field"><label htmlFor="c-n">Another color</label><input id="c-n" name="name" className="input" maxLength={60} placeholder="Name" /></div><div className="field"><label htmlFor="c-h">Shade</label><input id="c-h" name="hex" type="color" className="input" defaultValue="#7a5c43" /></div></div><button className="btn">Use this color</button></form></div></Sheet></div>
}
