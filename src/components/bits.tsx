import Link from 'next/link'
import type { ReactNode } from 'react'
import { STATUS } from '@/lib/domain'
import { Icon, type IconName } from './icon'

export function Tag({ s, text }: { s: string; text?: string }) { const [l, tone] = STATUS[s] ?? [s, 'neutral']; return <span className={`tag ${tone}`}>{text ?? l}</span> }
export function Head({ title, sub, back, children }: { title: ReactNode; sub?: ReactNode; back?: [string, string]; children?: ReactNode }) {
  return <header className="page-head">{back && <Link className="crumb" href={back[0]}><Icon name="back" />{back[1]}</Link>}<div className="stack-s"><h1>{title}</h1>{sub && <div className="sub">{sub}</div>}</div>{children && <div className="actions">{children}</div>}</header>
}
export function Panel({ title, sub, action, children, id, foot }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children: ReactNode; id?: string; foot?: ReactNode }) {
  return <section className="panel" id={id}>{title && <div className="panel-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{action}</div>}{children}{foot && <div className="panel-foot">{foot}</div>}</section>
}
export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="empty"><Icon name={icon} /><h3>{title}</h3>{children && <p>{children}</p>}{action}</div>
}
export const Swatch = ({ hex }: { hex: string | null }) => (hex ? <span className="swatch" style={{ background: hex }} aria-hidden="true" /> : null)
