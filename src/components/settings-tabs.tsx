import Link from 'next/link'
import { Scroller } from './scroller'
import type { Role } from '@/lib/session'
import { Head } from './bits'
const TABS: [string, string, string, Role[]][] = [['business', '/settings', 'Business', ['owner']], ['proposals', '/settings/proposals', 'Proposals & invoices', ['owner']], ['messages', '/settings/messages', 'Messages', ['owner', 'office']], ['team', '/settings/team', 'Team & crews', ['owner', 'office']], ['account', '/settings/account', 'Your account', ['owner', 'office', 'crew']]]
export function SettingsHead({ at, role }: { at: string; role: Role }) {
  return <><Head title="Settings" /><Scroller aria-label="Settings" style={{ marginBottom: 24 }}>{TABS.filter((t) => t[3].includes(role)).map(([k, href, l]) => <Link key={k} href={href} className="chip" aria-current={k === at ? 'page' : undefined}>{l}</Link>)}</Scroller></>
}
