// Prints a one-time link that opens a new company account:  npm run invite -- "Company name" [https://site]
import { createHash, randomBytes } from 'node:crypto'
import pg from 'pg'
const [name, base = 'http://localhost:3000'] = process.argv.slice(2)
if (!name) { console.error('usage: npm run invite -- "Company name" [base url]'); process.exit(1) }
const token = randomBytes(24).toString('base64url')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL_OWNER })
await db.connect()
await db.query(`insert into invites (token_hash, kind, org_name, role, expires_at) values ($1,'org',$2,'owner', now() + interval '30 days')`,
  [createHash('sha256').update(token).digest('hex'), name])
await db.end()
console.log(`${base}/join/${token}`)
