import { Head } from '@/components/bits'
import { LeadForm, type Person } from '@/components/lead-form'
import { load } from '@/lib/session'
export const metadata = { title: 'New lead' }
export default async function NewLead({ searchParams }: PageProps<'/leads/new'>) {
  const q = (await searchParams).customer
  const { sources, preset } = await load('office', async (tx) => {
    const [b] = await tx`select lead_sources from business_settings`
    const id = typeof q === 'string' && /^[0-9a-f-]{36}$/.test(q) ? q : null
    const [c] = id ? await tx`select id, name, phone from customers where id = ${id}` : []
    return { sources: b.lead_sources as string[], preset: c ? ({ ...c, properties: await tx`select id, street, city from properties where customer_id = ${id} and archived_at is null order by created_at` } as Person) : undefined }
  })
  return <div style={{ maxWidth: 640 }}><Head title="New lead" back={['/pipeline', 'Pipeline']} /><LeadForm sources={sources} preset={preset} /></div>
}
