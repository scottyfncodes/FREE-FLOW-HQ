import { notFound } from 'next/navigation'
import { Head } from '@/components/bits'
import { ProductForm } from '@/components/product-form'
import { isId } from '@/lib/ids'
import { load } from '@/lib/session'
export const metadata = { title: 'Price book item' }
export default async function Item({ params }: PageProps<'/pricebook/item/[id]'>) {
  const { id } = await params
  const { p } = await load('office', async (tx) => ({ p: id === 'new' ? undefined : (await tx`select * from products where id = ${isId(id)}`)[0] ?? notFound() }))
  return <div style={{ maxWidth: 680 }}><Head title={p ? p.name : 'New item'} back={['/pricebook', 'Price book']} /><ProductForm key={id} p={p} /></div>
}
