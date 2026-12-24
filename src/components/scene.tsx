'use client'
import { useId, useRef, useState } from 'react'
import { Icon } from './icon'

export type Pt = [number, number]
export interface VLine { id: string; kind: 'gutter' | 'downspout'; points: Pt[]; w0: number; w1: number }
export interface Look { id: string; name: string; hex: string; profile: 'k' | 'round' | 'box'; guard: boolean }

/** Bands across the profile, from the top edge (-.5) to the bottom (.5): shade, strength. */
const BANDS: Record<string, [number, number, string, number][]> = {
  k: [[-0.5, -0.34, '#fff', 0.34], [-0.34, -0.26, '#000', 0.26], [-0.02, 0.1, '#000', 0.1], [0.1, 0.2, '#fff', 0.1], [0.34, 0.5, '#000', 0.24]],
  round: [[-0.5, -0.38, '#fff', 0.32], [-0.38, -0.3, '#000', 0.22], [-0.2, 0, '#fff', 0.14], [0.12, 0.3, '#000', 0.12], [0.3, 0.5, '#000', 0.28]],
  box: [[-0.5, -0.4, '#fff', 0.3], [-0.4, -0.34, '#000', 0.24], [0.42, 0.5, '#000', 0.3]],
  spout: [[-0.5, -0.36, '#fff', 0.24], [-0.14, -0.04, '#000', 0.16], [0.08, 0.16, '#fff', 0.14], [0.3, 0.5, '#000', 0.26]],
}
/** Points along the line at a given offset across its thickness, mitred at the corners. */
function edge(l: VLine, ratio: number, at: number): [number, number][] {
  const down = l.kind === 'downspout'
  const a = l.points[0], z = l.points[l.points.length - 1]
  const flip = down ? a[1] > z[1] : a[0] > z[0]
  const pts = (flip ? [...l.points].reverse() : l.points).map(([x, y]) => [x * 1000, y * 1000 * ratio] as [number, number])
  const [w0, w1] = flip ? [l.w1, l.w0] : [l.w0, l.w1]
  const n = (p: [number, number], q: [number, number]) => { const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy) || 1; return down ? [dy / d, -dx / d] : [-dy / d, dx / d] }
  return pts.map((p, i) => {
    const before = i > 0 ? n(pts[i - 1], p) : null, after = i < pts.length - 1 ? n(p, pts[i + 1]) : null
    const u = before && after ? [before[0] + after[0], before[1] + after[1]] : (before ?? after)!
    const len = Math.hypot(u[0], u[1]) || 1, k = before && after ? Math.min(2, 2 / len) : 1
    const w = (w0 + ((w1 - w0) * i) / (pts.length - 1)) * 1000 * at * k
    return [p[0] + (u[0] / len) * w, p[1] + (u[1] / len) * w]
  })
}
const poly = (l: VLine, r: number, a: number, b: number) => [...edge(l, r, a), ...edge(l, r, b).reverse()].map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')

export function Overlay({ lines, look, ratio, clip }: { lines: VLine[]; look: Look | null; ratio: number; clip?: string }) {
  if (!look) return null
  const draw = (l: VLine) => <g key={l.id}>
    <polygon points={poly(l, ratio, 0.5, l.kind === 'gutter' ? 0.95 : 0.8)} fill="#000" opacity={l.kind === 'gutter' ? 0.16 : 0.1} />
    <polygon points={poly(l, ratio, -0.5, 0.5)} fill={look.hex} stroke="#000" strokeOpacity={0.3} strokeWidth={0.8} />
    {(l.kind === 'downspout' ? BANDS.spout : BANDS[look.profile]).map(([a, b, c, o], i) => <polygon key={i} points={poly(l, ratio, a, b)} fill={c} opacity={o} />)}
    {look.guard && l.kind === 'gutter' && <polyline points={edge(l, ratio, -0.6).map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} fill="none" stroke="#2b3338" strokeWidth={(l.w0 + l.w1) * 90} strokeDasharray="3 1.5" />}
  </g>
  return <svg className="overlay" viewBox={`0 0 1000 ${1000 * ratio}`} preserveAspectRatio="none" aria-hidden="true" style={clip ? { clipPath: clip } : undefined}>{lines.filter((l) => l.kind === 'downspout').map(draw)}{lines.filter((l) => l.kind === 'gutter').map(draw)}</svg>
}

/** One photo, one look, with a handle that wipes back to the photo as taken or to a second look. */
export function Compare({ src, alt, lines, left, right }: { src: string; alt: string; lines: VLine[]; left: Look | null; right: Look | null }) {
  const [ratio, setRatio] = useState(0.75)
  const [x, setX] = useState(50)
  const box = useRef<HTMLDivElement>(null), id = useId()
  const move = (clientX: number) => { const r = box.current!.getBoundingClientRect(); setX(Math.max(2, Math.min(98, ((clientX - r.left) / r.width) * 100))) }
  return <div className="scene" ref={box}><img src={src} alt={alt} ref={(i) => { if (i?.complete && i.naturalWidth) { const k = i.naturalHeight / i.naturalWidth; if (Math.abs(k - ratio) > 0.0001) setRatio(k) } }} onLoad={(e) => setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)} />
    <Overlay lines={lines} look={left} ratio={ratio} clip={`inset(0 ${100 - x}% 0 0)`} /><Overlay lines={lines} look={right} ratio={ratio} clip={`inset(0 0 0 ${x}%)`} />
    <span className="cap" style={{ left: 8 }}>{left?.name ?? 'Today'}</span><span className="cap" style={{ right: 8 }}>{right?.name ?? 'Today'}</span>
    <button type="button" className="split" id={id} style={{ left: `${x}%` }} role="slider" aria-label="Compare" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(x)} aria-valuetext={`${Math.round(x)}% ${left?.name ?? 'photo as it is today'}, the rest ${right?.name ?? 'photo as it is today'}`}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e.clientX) }} onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX) }}
      onKeyDown={(e) => { const d = e.key === 'ArrowLeft' ? -5 : e.key === 'ArrowRight' ? 5 : 0; if (d) { e.preventDefault(); setX((v) => Math.max(2, Math.min(98, v + d))) } }}><i><Icon name="drag" /></i></button></div>
}

/** What the customer sees: switch looks, wipe against today. */
export function VisualViewer({ src, name, lines, looks }: { src: string; name: string; lines: VLine[]; looks: Look[] }) {
  const [at, set] = useState(looks[0]?.id)
  const [vs, setVs] = useState('')
  const right = looks.find((l) => l.id === at) ?? looks[0] ?? null
  if (!right) return null
  return <figure className="stack-s"><Compare src={src} alt={`Color preview of ${name}`} lines={lines} left={looks.find((l) => l.id === vs) ?? null} right={right} />
    <div className="looks noprint" role="group" aria-label="Colors">{looks.map((l) => <button key={l.id} type="button" className="chip" aria-pressed={l.id === right.id} onClick={() => { set(l.id); if (vs === l.id) setVs('') }}><span className="swatch" style={{ background: l.hex }} />{l.name}</button>)}</div>
    {looks.length > 1 && <div className="field noprint" style={{ maxWidth: 320 }}><label htmlFor={`vs-${name}`}>Compare with</label><select id={`vs-${name}`} className="input" value={vs} onChange={(e) => setVs(e.target.value)}><option value="">The house today</option>{looks.filter((l) => l.id !== right.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></div>}
    <figcaption className="small muted">Illustration only, to help you choose a color. Screens and light change how colors look, and sizes and placement here are approximate. Ask to see a sample before you decide.</figcaption></figure>
}
