// Applies db/migrations in order, each once, in a transaction.
// Uses the owner connection (DATABASE_URL_OWNER); the app itself never does.
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

if (process.argv.includes('--if-production') && process.env.VERCEL_ENV !== 'production') {
  console.log('migrate: not a production build, skipping')
  process.exit(0)
}
const url = process.env.DATABASE_URL_OWNER
if (!url) { console.error('migrate: DATABASE_URL_OWNER is not set'); process.exit(1) }

const dir = new URL('../db/migrations/', import.meta.url)
const db = new pg.Client({ connectionString: url })
await db.connect()
try {
  await db.query('select pg_advisory_lock(724001)')
  await db.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())')
  const done = new Set((await db.query('select name from schema_migrations')).rows.map((r) => r.name))
  for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue
    await db.query('begin')
    try {
      await db.query(await readFile(new URL(name, dir), 'utf8'))
      await db.query('insert into schema_migrations (name) values ($1)', [name])
      await db.query('commit')
      console.log('migrate: applied', name)
    } catch (e) { await db.query('rollback'); throw e }
  }
  // The runtime role's password comes from its own connection string, so the two can't drift.
  const app = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL)
  if (app && app.username === 'ffhq_app' && app.password) {
    await db.query(`alter role ffhq_app login password ${pg.escapeLiteral(decodeURIComponent(app.password))}`)
  }
  console.log('migrate: up to date')
} finally { await db.end() }
