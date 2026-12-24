import { notFound } from 'next/navigation'
import { Head } from '@/components/bits'
import { VisionEditor } from '@/components/vision-editor'
import { isId } from '@/lib/ids'
import { load } from '@/lib/session'
export const metadata = { title: 'Color preview' }
export default async function Visual({ params }: PageProps<'/vision/[id]'>) {
  const id = isId((await params).id)
  const { v, colors, estimates } = await load('office', async (tx) => {
    const [v] = await tx`select v.*, c.name as customer from visuals v left join customers c on c.id = v.customer_id where v.id = ${id}`
    if (!v) notFound()
    return { v, colors: await tx`select name, hex from colors where active order by sort, name`, estimates: await tx`select e.id, e.number, e.status, c.name from estimates e join customers c on c.id = e.customer_id where e.status in ('draft','sent','viewed') or e.id = ${v.estimate_id} order by (e.customer_id = ${v.customer_id}) desc nulls last, e.updated_at desc limit 100` }
  })
  return <><Head title={v.name} sub={v.customer} back={['/vision', 'GutterVision']} /><VisionEditor doc={{ id, name: v.name, customerId: v.customer_id, estimateId: v.estimate_id, lines: v.lines, looks: v.looks }} src={`/api/files/${v.file_id}`} colors={colors as any} estimates={estimates.map((e) => ({ id: e.id, label: `${e.name}, #${e.number}` }))} /></>
}
