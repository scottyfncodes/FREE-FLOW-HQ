'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createVisual } from '@/actions/files'
import { Icon } from './icon'
import { UploadButton } from './photos'
import { Sheet, toast, useAct } from './ui'
export function NewVisual({ open: initial, estimate }: { open: boolean; estimate: { id: string; number: number; name: string } | null }) {
  const [open, set] = useState(initial)
  const [name, setName] = useState('Front of the house')
  const { run, pending } = useAct()
  const router = useRouter(), path = usePathname()
  useEffect(() => { if (initial) set(true) }, [initial])
  return <><button className="btn primary" onClick={() => set(true)}><Icon name="camera" />New preview</button><Sheet open={open} onClose={() => { set(false); if (initial) router.replace(path) }} title="New color preview"><div className="stack">
    {estimate && <div className="note info">For {estimate.name}, proposal #{estimate.number}</div>}<div className="field"><label htmlFor="nv">What’s in the photo?</label><input id="nv" className="input" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></div>
    <p className="small muted">Stand back so the whole roofline is in frame. Straight on works best.</p>
    {pending ? <div className="empty"><i className="spin" /></div> : <UploadButton fields={{ kind: 'vision' }} className="btn primary block" onDone={(fileId) => run(createVisual, { fileId, name: name.trim() || 'House', estimateId: estimate?.id }, (r) => { if (!r.ok) toast(r.error, true) })}>Take or choose a photo</UploadButton>}</div></Sheet></>
}
