import 'server-only'
import { revalidatePath } from 'next/cache'
import { unstable_rethrow } from 'next/navigation'
import { z } from 'zod'
import { withOrg, type Tx } from './db'
import { Problem, type Result } from './problem'
import { allowed, getCtx, type Ctx, type Role } from './session'

/** FormData → plain object. `name[]` collects into an array; File entries are ignored. */
export function fromForm(input: unknown): unknown {
  if (!(input instanceof FormData)) return input ?? {}
  const out: Record<string, unknown> = {}
  for (const [k, v] of input.entries()) {
    if (typeof v !== 'string' || k.startsWith('$')) continue
    if (k.endsWith('[]')) ((out[k.slice(0, -2)] ??= []) as string[]).push(v)
    else out[k] = v
  }
  return out
}

export function failure(e: unknown): Result<never> {
  unstable_rethrow(e)
  if (e instanceof Problem) return { ok: false, error: e.message, fields: e.fields }
  if (e instanceof z.ZodError) {
    const fields: Record<string, string> = {}
    for (const i of e.issues) fields[i.path.join('.')] ??= i.message
    return { ok: false, error: e.issues.length === 1 ? e.issues[0].message : 'Check the highlighted fields.', fields }
  }
  const code = (e as { code?: string }).code
  console.error('action failed', e)
  if (code === '23503' || code === '23514') return { ok: false, error: 'That change conflicts with other records, so nothing was saved.' }
  if (code === '23505') return { ok: false, error: 'That already exists.' }
  return { ok: false, error: 'Something went wrong and nothing was saved. Please try again.' }
}

/** Every mutation goes through here: sign-in, role, validation, one tenant-scoped transaction, plain-language errors. */
export function action<S extends z.ZodType, T>(
  level: 'crew' | 'office' | 'owner', schema: S,
  fn: (tx: Tx, input: z.output<S>, ctx: Ctx) => Promise<Omit<Extract<Result<T>, { ok: true }>, 'ok'> | void>,
  opts: { quiet?: boolean } = {},
) {
  return async (raw?: unknown): Promise<Result<T>> => {
    try {
      const ctx = await getCtx()
      if (!ctx) return { ok: false, error: 'You have been signed out. Sign in again to save this.' }
      if (!allowed(ctx.role as Role, level)) return { ok: false, error: 'Your account can’t do that. Ask the owner.' }
      const input = schema.parse(fromForm(raw))
      const out = await withOrg(ctx.orgId, ctx.userId, (tx) => fn(tx, input, ctx))
      if (!opts.quiet) revalidatePath('/', 'layout')
      return { ok: true, ...(out ?? {}) }
    } catch (e) { return failure(e) }
  }
}
