import type { CSSProperties, ReactNode } from 'react'
import { address, date, num, phone, tel, usd } from '@/lib/format'
import { onColor } from '@/lib/theme'
import type { CustomerView } from '@/server/estimates'
import type { Look, VLine } from './scene'
import { VisualViewer } from './scene'
import { Swatch } from './bits'

export function Letterhead({ b, fileQuery, right }: { b: any; fileQuery: string; right?: ReactNode }) {
  return <header className={`letterhead ${b.logo_file_id ? 'logo' : ''}`}>{b.logo_file_id && <img src={`/api/files/${b.logo_file_id}${fileQuery}`} alt={b.name} />}<div style={{ flex: 1, minWidth: 0 }}>{!b.logo_file_id && <b>{b.name}</b>}{b.license_number && <small>License {b.license_number}</small>}</div>{right}</header>
}
export function PaperFoot({ b }: { b: any }) {
  return <footer><p className="strong">{b.name}</p><p className="inline">{b.phone && <a href={`tel:${tel(b.phone)}`}>{phone(b.phone)}</a>}{b.email && <a href={`mailto:${b.email}`}>{b.email}</a>}{b.website && <a href={b.website} rel="noreferrer">{String(b.website).replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>}</p>{b.address && <p>{b.address}</p>}</footer>
}
export const paperStyle = (hex: string) => ({ '--brand': hex, '--on-brand': onColor(hex) }) as CSSProperties

/** The proposal, identical on the customer’s phone, in the owner’s preview and on paper. */
export function ProposalPaper({ view, b, who, visuals, fileQuery, sentOn, pick, approvedId, note, children }: { view: CustomerView; b: any; who: any; visuals: any[]; fileQuery: string; sentOn: string; pick?: (id: string) => ReactNode; approvedId?: string | null; note?: ReactNode; children?: ReactNode }) {
  const many = view.options.length > 1
  const scenes = visuals.filter((v) => v.lines.length && v.looks.length)
  return <div className="paper" style={paperStyle(b.brand_color)}><div className="paper-inner"><Letterhead b={b} fileQuery={fileQuery} right={<div className="right nowrap"><small>Proposal</small><b className="num">#{view.number}{view.revision > 1 ? `, rev. ${view.revision}` : ''}</b></div>} />
    <section className="lead">{note}<h1>{view.title}</h1>{view.intro && <p className="pre" style={{ marginTop: 14, maxWidth: '62ch' }}>{view.intro}</p>}
      <dl className="facts"><div><dt>Prepared for</dt><dd>{who?.name}</dd></div>{address(who) && <div><dt>Property</dt><dd>{address(who)}</dd></div>}<div><dt>Date</dt><dd>{date(sentOn)}</dd></div>{view.validUntil && <div><dt>Good until</dt><dd>{date(view.validUntil)}</dd></div>}</dl></section>
    <section aria-labelledby="offers"><h2 id="offers">{many ? 'Your options' : 'What’s included'}</h2><div className="stack">{view.options.map((o) => {
      const other = Math.round((o.subtotal - o.lines.reduce((a, l) => a + (l.total ?? 0), 0)) * 100) / 100
      return <article key={o.id} className={`offer ${approvedId === o.id ? 'picked' : ''}`}><div className="offer-top">{approvedId === o.id ? <span className="rec">Approved</span> : o.recommended && many && <span className="rec">We recommend</span>}<div className="between" style={{ alignItems: 'baseline', flexWrap: 'wrap' }}><h3 style={{ fontSize: 20 }}>{many ? o.name : view.title}</h3><p className="price">{usd(o.total)}</p></div>{o.description && <p className="pre">{o.description}</p>}{o.colorName && <p className="inline"><Swatch hex={o.colorHex} />{o.colorName}</p>}</div>
        {(o.lines.length > 0 || b.show_line_prices) && <ul className="scope">{o.lines.map((l, i) => <li key={i}><span>{l.name}{l.description && <small className="pre">{l.description}</small>}</span><span className="num nowrap right">{num(l.qty)}{l.unit === 'each' ? '' : ` ${l.unit}`}{b.show_line_prices && <><br /><b>{usd(l.total)}</b></>}</span></li>)}
          {b.show_line_prices && other > 0 && <li><span>Other labor and materials</span><b className="num">{usd(other)}</b></li>}
          {(o.discount > 0 || o.tax > 0) && <><li><span>Subtotal</span><span className="num">{usd(o.subtotal)}</span></li>{o.discount > 0 && <li><span>Discount</span><span className="num">−{usd(o.discount)}</span></li>}{o.tax > 0 && <li><span>Tax{view.taxRatePct ? `, ${num(view.taxRatePct, 3)}%` : ''}</span><span className="num">{usd(o.tax)}</span></li>}<li><b>Total</b><b className="num">{usd(o.total)}</b></li></>}</ul>}
        {pick?.(o.id)}</article> })}</div></section>
    {scenes.length > 0 && <section aria-labelledby="colors"><h2 id="colors">See it on your house</h2><div className="scenes">{scenes.map((v) => <VisualViewer key={v.id} src={`/api/files/${v.file_id}${fileQuery}`} name={v.name} lines={v.lines as VLine[]} looks={v.looks as Look[]} />)}</div></section>}
    {view.warranty && <section><h2>Warranty</h2><p className="pre">{view.warranty}</p></section>}
    {(view.terms || view.depositPct) && <section><h2>Terms</h2>{view.depositPct ? <p className="strong" style={{ marginBottom: view.terms ? 12 : 0 }}>A {num(view.depositPct)}% deposit is due on approval.</p> : null}{view.terms && <p className="pre">{view.terms}</p>}</section>}
    {children}<PaperFoot b={b} /></div></div>
}
