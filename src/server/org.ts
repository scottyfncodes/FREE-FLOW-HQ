import 'server-only'
import { randomUUID } from 'node:crypto'
import { withOrg, type Tx } from '@/lib/db'
import { DEFAULT_TEMPLATES } from '@/lib/domain'

/** Opens a company with neutral defaults. No price, rate, phone number or policy is made up. */
export async function createOrganization(o: { name: string; tz: string; userId: string; demo?: boolean }): Promise<string> {
  const orgId = randomUUID()
  await withOrg(orgId, o.userId, async (tx) => {
    await tx`insert into organizations (id, name, timezone, is_demo) values (${orgId}, ${o.name}, ${o.tz}, ${!!o.demo})`
    await tx`insert into memberships (org_id, user_id, role) values (${orgId}, ${o.userId}, 'owner')`
    await tx`insert into business_settings (org_id) values (${orgId})`
    await tx`insert into pricing_settings (org_id) values (${orgId})`
    await tx`insert into crews (org_id, name) values (${orgId}, 'Main crew')`
    for (const [i, t] of DEFAULT_TEMPLATES.entries())
      await tx`insert into message_templates (org_id, kind, name, subject, body, sort) values (${orgId}, ${t.kind}, ${t.name}, ${t.subject}, ${t.body}, ${i})`
  })
  return orgId
}

export async function nextNumber(tx: Tx, orgId: string, kind: 'estimate' | 'job' | 'invoice'): Promise<number> {
  const [r] = await tx<{ n: number }>`insert into counters (org_id, kind, next) values (${orgId}, ${kind}, 1002)
    on conflict (org_id, kind) do update set next = counters.next + 1 returning next - 1 as n`
  return r.n
}
export async function log(tx: Tx, c: { orgId: string; userId: string | null }, a: { customerId: string; leadId?: string | null; estimateId?: string | null; jobId?: string | null; invoiceId?: string | null; kind: string; body: string; at?: string }) {
  await tx`insert into activities (org_id, customer_id, lead_id, estimate_id, job_id, invoice_id, kind, body, user_id, occurred_at)
    values (${c.orgId}, ${a.customerId}, ${a.leadId ?? null}, ${a.estimateId ?? null}, ${a.jobId ?? null}, ${a.invoiceId ?? null}, ${a.kind}, ${a.body}, ${c.userId}, coalesce(${a.at ?? null}::timestamptz, now()))`
}
