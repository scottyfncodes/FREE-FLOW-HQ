'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import type { Role } from '@/lib/session'
import { Brand, Icon, type IconName } from './icon'
import { Sheet } from './ui'

type Item = [string, string, IconName]
export const WORK: Item[] = [['/', 'Today', 'home'], ['/pipeline', 'Pipeline', 'pipeline'], ['/schedule', 'Schedule', 'calendar'], ['/customers', 'Customers', 'people'], ['/estimates', 'Estimates', 'doc'], ['/jobs', 'Jobs', 'job'], ['/invoices', 'Invoices', 'money']]
export const GROW: Item[] = [['/vision', 'GutterVision', 'eye'], ['/numbers', 'Numbers', 'chart'], ['/pricebook', 'Price book', 'book'], ['/settings', 'Settings', 'gear']]
const CREW: Item[] = [['/schedule', 'Schedule', 'calendar'], ['/jobs', 'Jobs', 'job'], ['/settings/account', 'Account', 'gear']]
const NEW: [string, string, string, IconName][] = [['/leads/new', 'New lead', 'Someone called about gutters', 'phone'], ['/estimates?new=1', 'New estimate', 'For a lead or an existing customer', 'doc'], ['/customers/new', 'New customer', 'Add someone without a lead', 'people'], ['/vision?new=1', 'New color preview', 'Take a photo of the house', 'camera']]

export function Nav({ role, org }: { role: Role; org: string }) {
  const path = usePathname()
  const [adding, setAdding] = useState(false)
  useEffect(() => setAdding(false), [path])
  const on = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)) || (href === '/pipeline' && path.startsWith('/leads'))
  const cur = (href: string) => (on(href) ? { 'aria-current': 'page' as const } : {})
  const crew = role === 'crew'
  const item = ([href, label, icon]: Item) => <Link key={href} className="item" href={href} {...cur(href)}><Icon name={icon} />{label}</Link>
  const tabs = crew ? CREW : [WORK[0], WORK[1]]
  const inMenu = !crew && !['/', '/pipeline', '/schedule'].some(on) && !path.startsWith('/leads')
  return <>
    <header className="topbar noprint"><Brand sub={org} href={crew ? '/schedule' : '/'} /><span className="grow" />{!crew && <Link className="icon-btn" href="/customers" aria-label="Search customers"><Icon name="search" /></Link>}</header>
    <aside className="rail noprint"><Brand sub={org} href={crew ? '/schedule' : '/'} />
      {crew ? <nav aria-label="Main">{CREW.map(item)}</nav> : <><button className="btn primary" onClick={() => setAdding(true)}><Icon name="plus" />New</button><nav aria-label="Main">{WORK.map(item)}</nav><nav aria-label="Business">{GROW.map(item)}</nav></>}
    </aside>
    <nav className="tabbar noprint" aria-label="Main" style={crew ? { gridTemplateColumns: 'repeat(3, 1fr)' } : undefined}>
      {tabs.map(([href, label, icon]) => <Link key={href} href={href} {...cur(href)}><Icon name={icon} />{label}</Link>)}
      {!crew && <><button className="new" onClick={() => setAdding(true)} aria-label="Add new"><span><Icon name="plus" /></span></button>
        <Link href="/schedule" {...cur('/schedule')}><Icon name="calendar" />Schedule</Link><Link href="/menu" {...(inMenu ? { 'aria-current': 'page' as const } : {})}><Icon name="menu" />More</Link></>}
    </nav>
    <Sheet open={adding} onClose={() => setAdding(false)} title="What’s new?"><div className="rows" style={{ margin: '-16px' }}>{NEW.map(([href, t, d, icon]) => <Link key={href} href={href} className="row" onClick={() => setAdding(false)}><Icon name={icon} /><span className="grow"><b>{t}</b><small>{d}</small></span><Icon name="go" className="go" /></Link>)}</div></Sheet>
  </>
}
