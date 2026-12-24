'use client'
import { setLogo } from '@/actions/settings'
import { UploadButton } from './photos'
import { ActButton, toast, useAct } from './ui'
export function LogoField({ id }: { id: string | null }) {
  const { run } = useAct()
  return <div className="stack-s"><span className="label strong">Logo</span>{id && <img src={`/api/files/${id}`} alt="Your logo" style={{ maxHeight: 90, maxWidth: 260, objectFit: 'contain', justifySelf: 'start' }} />}<div className="actions"><UploadButton fields={{ kind: 'logo' }} icon="plus" className="btn slim" onDone={(fileId) => run(setLogo, { fileId }, (r) => { if (!r.ok) toast(r.error, true) })}>{id ? 'Replace logo' : 'Add logo'}</UploadButton>{id && <ActButton act={setLogo} input={{ fileId: null }} className="btn slim quiet">Remove</ActButton>}</div></div>
}
