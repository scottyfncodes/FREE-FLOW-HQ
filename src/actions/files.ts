'use server'
import { z } from 'zod'
import { action } from '@/lib/action'
import { json } from '@/lib/db'
import { hex, id, optId, optText, text } from '@/lib/fields'
import { Problem } from '@/lib/problem'
import { deleteFiles } from '@/lib/storage'

export const deleteFile = action('office', z.object({ id }), async (tx, v) => {
  const [used] = await tx`select 1 from visuals where file_id = ${v.id}`
  if (used) throw new Problem('A GutterVision preview uses this photo. Delete the preview first.')
  const [f] = await tx`delete from files where id = ${v.id} returning storage_key`
  if (f) await deleteFiles([f.storage_key]).catch((e) => console.error('file cleanup', e))
  return { message: 'Deleted' }
})
export const saveCaption = action('office', z.object({ id, caption: optText(200) }), async (tx, v) => { await tx`update files set caption = ${v.caption} where id = ${v.id}` })

const pt = z.number().min(-0.2).max(1.2)
export const createVisual = action('office', z.object({ fileId: id, customerId: optId, estimateId: optId, name: text(120, 'Name') }), async (tx, v, c) => {
  let customerId = v.customerId
  if (v.estimateId) { const [e] = await tx`select customer_id from estimates where id = ${v.estimateId}`; customerId = e?.customer_id ?? customerId }
  const [r] = await tx<{ id: string }>`insert into visuals (org_id, customer_id, estimate_id, file_id, name) values (${c.orgId}, ${customerId}, ${v.estimateId}, ${v.fileId}, ${v.name}) returning id`
  if (customerId) await tx`update files set customer_id = ${customerId} where id = ${v.fileId}`
  return { redirect: `/vision/${r.id}` }
})
export const saveVisual = action('office', z.object({
  id, name: text(120, 'Name'), customerId: optId, estimateId: optId,
  lines: z.array(z.object({ id: z.string().max(60), kind: z.enum(['gutter', 'downspout']), points: z.array(z.tuple([pt, pt])).min(2).max(24), w0: z.number().min(0.002).max(0.2), w1: z.number().min(0.002).max(0.2) })).max(40),
  looks: z.array(z.object({ id: z.string().max(60), name: z.string().trim().min(1).max(60), hex, profile: z.enum(['k', 'round', 'box']), guard: z.boolean() })).max(8),
}), async (tx, v) => {
  let customerId = v.customerId
  if (v.estimateId) {
    const [e] = await tx`select customer_id from estimates where id = ${v.estimateId}`
    if (!e) throw new Problem('That estimate no longer exists.')
    customerId = e.customer_id
  }
  await tx`update visuals set name = ${v.name}, customer_id = ${customerId}, estimate_id = ${v.estimateId}, lines = ${json(v.lines)}, looks = ${json(v.looks)}, updated_at = now() where id = ${v.id}`
  return { message: 'Preview saved' }
}, { quiet: true })
export const deleteVisual = action('office', z.object({ id }), async (tx, v) => {
  const [x] = await tx`delete from visuals where id = ${v.id} returning file_id`
  if (x) {
    const [f] = await tx`delete from files where id = ${x.file_id} and kind = 'vision' and not exists (select 1 from visuals where file_id = ${x.file_id}) returning storage_key`
    if (f) await deleteFiles([f.storage_key]).catch((e) => console.error('file cleanup', e))
  }
  return { message: 'Preview deleted', redirect: '/vision' }
})
