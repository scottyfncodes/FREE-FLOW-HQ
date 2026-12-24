import 'server-only'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { del, get, put } from '@vercel/blob'
import { withOrg } from './db'

// Files are private. The only way to read one is through a route that has checked who is asking.
// New files go to the Blob store when one is connected, otherwise into the database (file_contents).
// Reads look in both, so connecting a store later never strands an older photo.
const local = () => (process.env.FILES_DIR && !process.env.VERCEL ? path.resolve(process.env.FILES_DIR) : null)
const blob = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)
/** Every key starts with its company's id. */
const owner = (key: string) => key.split('/')[0]

export async function putFile(key: string, body: Buffer, mime: string) {
  const dir = local()
  if (dir) { const f = path.join(dir, key); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, body); return }
  if (blob()) { await put(key, body, { access: 'private', contentType: mime, addRandomSuffix: false }); return }
  await withOrg(owner(key), null, (tx) => tx`insert into file_contents (storage_key, org_id, body) values (${key}, ${owner(key)}, ${body})`)
}
export async function getFile(key: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null> {
  const dir = local()
  if (dir) return readFile(path.join(dir, key)).then((b) => new Uint8Array(b)).catch(() => null)
  const [f] = await withOrg(owner(key), null, (tx) => tx<{ body: Buffer }>`select body from file_contents where storage_key = ${key}`)
  if (f) return new Uint8Array(f.body)
  if (!blob()) return null
  const r = await get(key, { access: 'private' })
  return r && r.statusCode === 200 ? r.stream : null
}
export async function deleteFiles(keys: string[]) {
  if (!keys.length) return
  const dir = local()
  if (dir) { await Promise.all(keys.map((k) => rm(path.join(dir, k), { force: true }))); return }
  for (const org of new Set(keys.map(owner))) await withOrg(org, null, (tx) => tx`delete from file_contents where storage_key = any(${keys.filter((k) => owner(k) === org)})`)
  if (blob()) await del(keys)
}

/** Trust the bytes, not the label the browser sent. */
export function sniff(b: Buffer): string | null {
  if (b.length < 12) return null
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp'
  if (b.toString('latin1', 0, 5) === '%PDF-') return 'application/pdf'
  return null
}
