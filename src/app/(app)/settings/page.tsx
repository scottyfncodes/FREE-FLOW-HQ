import { redirect } from 'next/navigation'
import { saveBusiness } from '@/actions/settings'
import { Panel } from '@/components/bits'
import { LogoField } from '@/components/logo-field'
import { SettingsHead } from '@/components/settings-tabs'
import { Field, Form, Submit } from '@/components/ui'
import { load, requireCtx } from '@/lib/session'
export const metadata = { title: 'Settings' }
const ZONES = [['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii']] as const
export default async function Settings() {
  if ((await requireCtx('office')).role !== 'owner') redirect('/settings/account')
  const { b, ctx } = await load('owner', async (tx) => ({ b: (await tx`select * from business_settings`)[0] }))
  const v = (k: string) => b[k] ?? '', zones = ZONES.some(([z]) => z === ctx.tz) ? ZONES : [...ZONES, [ctx.tz, ctx.tz] as const]
  return <><SettingsHead at="business" role={ctx.role} /><div style={{ maxWidth: 680 }}><Panel title="Your business" sub="Shown on proposals and invoices. Leave out anything you’d rather not show."><div className="panel-body stack"><LogoField id={b.logo_file_id} /><Form action={saveBusiness}>
    <Field name="name" label="Business name" defaultValue={ctx.orgName} /><div className="grid2"><Field name="phone" type="tel" label="Phone" optional defaultValue={v('phone')} /><Field name="email" type="email" label="Email" optional defaultValue={v('email')} /></div><Field name="website" label="Website" optional inputMode="url" autoCapitalize="none" defaultValue={v('website')} /><Field name="address" type="textarea" label="Mailing address" optional defaultValue={v('address')} />
    <div className="grid2"><Field name="licenseNumber" label="License number" optional defaultValue={v('license_number')} /><Field name="brandColor" type="color" label="Brand color" defaultValue={b.brand_color} /></div><Field name="serviceArea" type="textarea" label="Service area" hint="For your own reference" optional defaultValue={v('service_area')} /><Field name="reviewUrl" label="Review link" optional inputMode="url" autoCapitalize="none" hint="Your Google or Facebook review page. Used when you ask for a review." defaultValue={v('review_url')} /><Field name="timezone" label="Time zone" defaultValue={ctx.tz} options={zones} /><Submit icon="check">Save</Submit></Form></div></Panel></div></>
}
