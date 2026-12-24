import 'server-only'
import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

// numeric → number (all our values are far inside double precision), date and time → plain strings.
pg.types.setTypeParser(1700, (v) => Number(v))
pg.types.setTypeParser(20, (v) => Number(v))
pg.types.setTypeParser(1082, (v) => v)
pg.types.setTypeParser(1083, (v) => v.slice(0, 5))

const g = globalThis as unknown as { ffhqPool?: pg.Pool }
function pool() {
  if (!g.ffhqPool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set')
    g.ffhqPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10000 })
    g.ffhqPool.on('error', (e) => console.error('database pool', e.message))
    if (process.env.VERCEL) attachDatabasePool(g.ffhqPool)
  }
  return g.ffhqPool
}

type Row = Record<string, any>
export interface Tx {
  /** Tagged template; every interpolation is a bound parameter. */
  <T = Row>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]>
}

async function transaction<T>(orgId: string | null, userId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool().connect()
  let broken: Error | undefined
  try {
    await client.query('begin')
    await client.query(`select set_config('app.org_id', $1, true), set_config('app.user_id', $2, true)`, [orgId ?? '', userId ?? ''])
    const tx: Tx = async <R,>(strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.reduce((a, s, i) => a + (i ? `$${i}` : '') + s, '')
      return (await client.query(text, values)).rows as R[]
    }
    const out = await fn(tx)
    await client.query('commit')
    return out
  } catch (e) {
    await client.query('rollback').catch((r) => { broken = r })
    throw e
  } finally { client.release(broken) }
}

/** Everything inside sees only this company's rows; the database enforces it. */
export const withOrg = <T,>(orgId: string, userId: string | null, fn: (tx: Tx) => Promise<T>) => transaction(orgId, userId, fn)
/** No tenant: only the narrow auth_* / public_* database functions return anything here. */
export const withoutOrg = <T,>(fn: (tx: Tx) => Promise<T>) => transaction(null, null, fn)

export const json = (v: unknown) => JSON.stringify(v)
