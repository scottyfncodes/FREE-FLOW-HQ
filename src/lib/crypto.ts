import 'server-only'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const derive = (secret: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(secret.normalize('NFKC'), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? no(e) : ok(k))))

export async function hashSecret(secret: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('base64')}$${(await derive(secret, salt)).toString('base64')}`
}
export async function checkSecret(secret: string, stored: string | null | undefined) {
  // Always do the work, so a missing account takes as long as a wrong password.
  const [, salt, key] = (stored ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=').split('$')
  const want = Buffer.from(key, 'base64')
  const got = await derive(secret, Buffer.from(salt, 'base64'))
  return timingSafeEqual(want, got) && !!stored
}
export const newToken = () => randomBytes(24).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')
/** Readable recovery code, without look-alike characters. */
export function recoveryCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const chars = Array.from({ length: 20 }, () => { let b: number; do { b = randomBytes(1)[0] } while (b >= 248); return abc[b % 31] })
  return [0, 5, 10, 15].map((i) => chars.slice(i, i + 5).join('')).join('-')
}
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '')
