import 'server-only'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { del, get, put } from '@vercel/blob'

// Files are private. The only way to read one is through a route that has checked who is asking.
const local = () => (process.env.FILES_DIR && !process.env.VERCEL ? path.resolve(process.env.FILES_DIR) : null)

export async function putFile(key: string, body: Buffer, mime: string) {
  const dir = local()
  if (dir) { const f = path.join(dir, key); await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, body); return }
  await put(key, body, { access: 'private', contentType: mime, addRandomSuffix: false })
}
export async function getFile(key: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null> {
  const dir = local()
  if (dir) return readFile(path.join(dir, key)).then((b) => new Uint8Array(b)).catch(() => null)
  const r = await get(key, { access: 'private' })
  return r && r.statusCode === 200 ? r.stream : null
}
export async function deleteFiles(keys: string[]) {
  if (!keys.length) return
  const dir = local()
  if (dir) { await Promise.all(keys.map((k) => rm(path.join(dir, k), { force: true }))); return }
  await del(keys)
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
