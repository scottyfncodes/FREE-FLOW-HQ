import { withOrg } from '@/lib/db'
import { getCtx } from '@/lib/session'
import { getFile } from '@/lib/storage'
import { openInvoice, openProposal } from '@/server/public'

/** Signed-in members see their company’s files. A proposal or invoice link opens only the logo and previews it shows. */
export async function GET(req: Request, { params }: RouteContext<'/api/files/[id]'>) {
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response(null, { status: 404 })
  const q = new URL(req.url).searchParams
  let orgId: string | undefined, userId: string | null = null, crew = false
  if (q.has('p')) { const p = await openProposal(q.get('p')!); if (p && p.view && (p.business.logo_file_id === id || p.visuals.some((v) => v.file_id === id))) orgId = p.ctx.orgId }
  else if (q.has('i')) { const i = await openInvoice(q.get('i')!); if (i && i.business.logo_file_id === id) orgId = i.ctx.orgId }
  else { const c = await getCtx(); orgId = c?.orgId; userId = c?.userId ?? null; crew = c?.role === 'crew' }
  if (!orgId) return new Response(null, { status: 404 })
  const [f] = await withOrg(orgId, userId, (tx) => tx`select storage_key, mime, name, kind from files where id = ${id}`)
  if (!f || (crew && ['receipt', 'document'].includes(f.kind))) return new Response(null, { status: 404 })
  const body = await getFile(f.storage_key)
  if (!body) return new Response(null, { status: 404 })
  return new Response(body, { headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=86400, immutable', 'Content-Disposition': `inline; filename="${String(f.name).replace(/[^\w .-]/g, '_')}"`, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" } })
}
