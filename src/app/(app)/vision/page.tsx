import Link from 'next/link'
import { Empty, Head, Panel } from '@/components/bits'
import { NewVisual } from '@/components/new-visual'
import { date, dayOf } from '@/lib/format'
import { load } from '@/lib/session'
export const metadata = { title: 'GutterVision' }
export default async function Vision({ searchParams }: PageProps<'/vision'>) {
  const sp = await searchParams, est = typeof sp.estimate === 'string' && /^[0-9a-f-]{36}$/.test(sp.estimate) ? sp.estimate : null
  const { rows, e, ctx } = await load('office', async (tx) => ({ rows: await tx`select v.id, v.name, v.file_id, v.looks, v.updated_at, c.name as customer, e.number from visuals v left join customers c on c.id = v.customer_id left join estimates e on e.id = v.estimate_id order by v.updated_at desc limit 100`, e: est ? (await tx`select e.id, e.number, c.name from estimates e join customers c on c.id = e.customer_id where e.id = ${est}`)[0] : null }))
  return <><Head title="GutterVision" sub="Show homeowners the color on their own house."><NewVisual open={sp.new === '1'} estimate={e as any} /></Head>
    {rows.length ? <div className="vis-grid">{rows.map((v) => <Link key={v.id} className="panel vis-card" href={`/vision/${v.id}`}><img src={`/api/files/${v.file_id}`} alt="" loading="lazy" /><span className="panel-body stack-s"><b className="strong">{v.name}</b><small className="muted small">{[v.customer, v.number && `#${v.number}`, date(dayOf(v.updated_at, ctx.tz))].filter(Boolean).join(' · ')}</small><span className="inline">{(v.looks as { hex: string; name: string }[]).map((l, i) => <span key={i} className="swatch" title={l.name} style={{ background: l.hex }} />)}</span></span></Link>)}</div>
      : <Panel><Empty icon="eye" title="Take one photo of the house">Trace the gutters with your finger, then flip through your colors. Attach it to a proposal and the customer can flip through them too.</Empty></Panel>}</>
}
