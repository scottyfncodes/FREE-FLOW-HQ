import Link from 'next/link'
import { Brand } from '@/components/icon'
export default function NotFound() {
  return <main className="gate"><Brand /><div className="gate-card"><h1>That page isn’t here</h1><p>It may have been deleted, or the link is incomplete.</p><Link className="btn primary" href="/">Go to Today</Link></div></main>
}
