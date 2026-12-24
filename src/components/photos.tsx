'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { deleteFile } from '@/actions/files'
import { Icon } from './icon'
import { ConfirmButton, Sheet, toast } from './ui'

export interface FileRow { id: string; name: string; mime: string; kind: string; caption: string | null }
const KIND: Record<string, string> = { before: 'Before', during: 'During', after: 'After', site: 'Site', vision: 'Preview', document: 'Document', receipt: 'Receipt', logo: 'Logo' }

/** Shrinks a phone photo in the browser: quick on a weak signal, and it drops location data. */
async function shrink(file: File, max = 1600): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image(); img.src = url; await img.decode()
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.82))
    if (!out) throw new Error('encode')
    return out
  } finally { URL.revokeObjectURL(url) }
}
export async function uploadFile(file: File, fields: Record<string, string | null | undefined>): Promise<{ id: string }> {
  let body: Blob = file
  const logo = fields.kind === 'logo' && file.type === 'image/png'
  if (file.type.startsWith('image/') || /\.(heic|heif)$/i.test(file.name)) {
    try { if (!logo || file.size > 1_000_000) body = await shrink(file, fields.kind === 'logo' ? 800 : 1600) } catch { throw new Error(`${file.name} isn’t a photo this browser can read.`) }
  } else if (file.type !== 'application/pdf') throw new Error('Choose a photo or a PDF.')
  if (body.size > 4_000_000) throw new Error(`${file.name} is larger than 4 MB.`)
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) if (v) fd.set(k, v)
  fd.set('file', body, file.name)
  const r = await fetch('/api/files', { method: 'POST', body: fd }).catch(() => null)
  const j = await r?.json().catch(() => null)
  if (!r?.ok || !j?.id) throw new Error(j?.error ?? 'The upload didn’t go through. Try again when you have a better signal.')
  return j
}
export function UploadButton({ fields, children, multiple, accept = 'image/*', className = 'btn', icon = 'camera', onDone }: { fields: Record<string, string | null | undefined>; children: React.ReactNode; multiple?: boolean; accept?: string; className?: string; icon?: 'camera' | 'plus' | 'doc'; onDone?: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, set] = useState('')
  const router = useRouter()
  return <><input ref={input} type="file" accept={accept} multiple={multiple} className="sr" tabIndex={-1} aria-hidden="true" onChange={async (e) => {
    const files = [...(e.target.files ?? [])]; let ok = 0
    for (const [i, f] of files.entries()) { set(files.length > 1 ? `Uploading ${i + 1} of ${files.length}` : 'Uploading'); try { const r = await uploadFile(f, fields); ok++; onDone?.(r.id) } catch (err) { toast((err as Error).message, true) } }
    set(''); if (input.current) input.current.value = ''
    if (ok) { if (!onDone) toast(ok === 1 ? 'Uploaded' : `${ok} uploaded`); router.refresh() }
  }} /><button type="button" className={className} disabled={!!busy} onClick={() => input.current?.click()}>{busy ? <i className="spin" /> : <Icon name={icon} />}{busy || children}</button></>
}
export function Photos({ files, upload, kinds, canDelete }: { files: FileRow[]; upload?: Record<string, string>; kinds: [string, string][]; canDelete?: boolean }) {
  const [at, set] = useState<string | null>(null)
  const f = files.find((x) => x.id === at)
  return <div className="stack">
    {upload && <div className="actions">{kinds.map(([k, l]) => <UploadButton key={k} fields={{ ...upload, kind: k }} multiple className="btn slim" accept={k === 'document' ? 'image/*,application/pdf' : 'image/*'} icon={k === 'document' ? 'doc' : 'camera'}>{l}</UploadButton>)}</div>}
    {files.length ? <div className="photos">{files.map((x) => x.mime === 'application/pdf' ? <a key={x.id} className="doc" href={`/api/files/${x.id}`} target="_blank" rel="noreferrer"><span style={{ position: 'static', background: 'none', color: 'inherit' }}><Icon name="doc" /><br />{x.name}</span></a>
      : <button key={x.id} type="button" onClick={() => set(x.id)} aria-label={`Open ${KIND[x.kind]?.toLowerCase()} photo ${x.name}`}><img src={`/api/files/${x.id}`} alt={x.caption ?? ''} loading="lazy" /><span>{KIND[x.kind]}</span></button>)}</div> : <p className="muted">Nothing here yet.</p>}
    <Sheet open={!!f} onClose={() => set(null)} title={f ? KIND[f.kind] : ''} wide>{f && <div className="stack"><img src={`/api/files/${f.id}`} alt={f.caption ?? f.name} style={{ borderRadius: 6, maxHeight: '60dvh', margin: '0 auto' }} />{canDelete && <ConfirmButton act={deleteFile} input={{ id: f.id }} icon="trash" title="Delete this photo?" body="It’s removed for good." yes="Delete photo">Delete photo</ConfirmButton>}</div>}</Sheet></div>
}
