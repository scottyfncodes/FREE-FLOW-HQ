import { createCustomer } from '@/actions/crm'
import { Head, Panel } from '@/components/bits'
import { Field, Form, Submit } from '@/components/ui'
import { requireCtx } from '@/lib/session'
export const metadata = { title: 'New customer' }
export default async function NewCustomer() {
  await requireCtx()
  return <div style={{ maxWidth: 640 }}><Head title="New customer" back={['/customers', 'Customers']} /><Panel><div className="panel-body"><Form action={createCustomer}>
    <Field name="name" label="Name" autoCapitalize="words" autoComplete="off" /><Field name="company" label="Company" optional autoComplete="off" /><div className="grid2"><Field name="phone" type="tel" label="Phone" optional autoComplete="off" /><Field name="email" type="email" label="Email" optional autoComplete="off" /></div>
    <Field name="street" label="Street address" optional autoComplete="off" /><div className="grid3"><Field name="city" label="City" autoComplete="off" /><Field name="state" label="State" autoComplete="off" /><Field name="zip" label="ZIP" inputMode="numeric" autoComplete="off" /></div><Field name="notes" type="textarea" label="Notes" optional /><Submit className="block">Save customer</Submit></Form></div></Panel></div>
}
