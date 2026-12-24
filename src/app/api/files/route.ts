import { randomUUID } from 'node:crypto'
import { withOrg } from '@/lib/db'
import { allowed, getCtx } from '@/lib/session'
import { deleteFiles, putFile, sniff } from '@/lib/storage'

const KINDS = ['before', 'during', 'after', 'site', 'vision', 'document', 'receipt', 'logo']
const UUID = /^[0-9a-f-]{36}$/i
const no = (error: string, status = 400) => Response.json({ error }, { status })

export async function POST(req: Request) {
  const origin = req.headers.get('origin'), host = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  if (!origin || new URL(origin).host !== host) return no('Not allowed.', 403)
  const ctx = await getCtx()
  if (!ctx) return no('You have been signed out. Sign in and try again.', 401)
  const fd = await req.formData().catch(() => null)
  const file = fd?.get('file'), kind = String(fd?.get('kind') ?? '')
  if (!(file instanceof File) || !KINDS.includes(kind)) return no('Choose a photo or a PDF.')
  if (file.size > 4_200_000) return no('That file is too large.')
  if (!allowed(ctx.role, kind === 'logo' ? 'owner' : ['before', 'during', 'after'].includes(kind) ? 'crew' : 'office')) return no('Your account can’t do that.', 403)
  const bytes = Buffer.from(await file.arrayBuffer()), mime = sniff(bytes)
  if (!mime || (mime === 'application/pdf' && !['document', 'receipt'].includes(kind))) return no('Choose a photo or a PDF.')
  const ref = (k: string) => { const v = fd!.get(k); return typeof v === 'string' && UUID.test(v) ? v : null }
  const [customerId, jobId, leadId] = ['customerId', 'jobId', 'leadId'].map(ref)
  const key = `${ctx.orgId}/${randomUUID()}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[mime]}`
  try { await putFile(key, bytes, mime) } catch (e) { console.error('file store', e); return no('The upload didn’t go through. Please try again.', 502) }
  try {
    // The composite foreign keys reject a customer or job from any other company.
    const [f] = await withOrg(ctx.orgId, ctx.userId, (tx) => tx<{ id: string }>`insert into files (org_id, storage_key, name, mime, size, kind, customer_id, job_id, lead_id, created_by)
      values (${ctx.orgId}, ${key}, ${file.name.slice(0, 200) || 'photo'}, ${mime}, ${bytes.length}, ${kind}, ${customerId}, ${jobId}, ${leadId}, ${ctx.userId}) returning id`)
    return Response.json({ id: f.id })
  } catch (e) { console.error('file record', e); await deleteFiles([key]).catch(() => {}); return no('That record no longer exists.') }
}
