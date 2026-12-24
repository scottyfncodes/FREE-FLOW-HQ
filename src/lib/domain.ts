import type { Basis } from './calc'

export const STAGES = [
  ['new', 'New lead'], ['contacted', 'Contacted'], ['estimate_sent', 'Estimate sent'], ['approved', 'Approved'],
  ['scheduled', 'Scheduled'], ['in_progress', 'In progress'], ['completed', 'Completed'], ['paid', 'Paid'],
] as const
export type Stage = (typeof STAGES)[number][0] | 'declined' | 'lost'
export const STAGE_LABEL: Record<string, string> = { ...Object.fromEntries(STAGES), declined: 'Declined', lost: 'Lost' }

/** Status → label and tone. Tone always travels with the word, never color alone. */
export type Tone = 'neutral' | 'info' | 'good' | 'warn' | 'bad'
export const STATUS: Record<string, [string, Tone]> = {
  draft: ['Draft', 'neutral'], sent: ['Sent', 'info'], viewed: ['Viewed', 'info'], approved: ['Approved', 'good'], declined: ['Declined', 'bad'], expired: ['Expired', 'warn'],
  scheduled: ['Scheduled', 'info'], in_progress: ['In progress', 'info'], completed: ['Completed', 'good'], cancelled: ['Cancelled', 'bad'],
  paid: ['Paid', 'good'], partial: ['Part paid', 'info'], overdue: ['Overdue', 'bad'], void: ['Void', 'neutral'],
  new: ['New lead', 'warn'], contacted: ['Contacted', 'info'], estimate_sent: ['Estimate sent', 'info'], lost: ['Lost', 'bad'],
}

export const CATEGORIES = [
  ['gutter', 'Gutters'], ['downspout', 'Downspouts'], ['elbow', 'Elbows'], ['inside_corner', 'Inside corners'], ['outside_corner', 'Outside corners'],
  ['end_cap', 'End caps'], ['outlet', 'Outlets'], ['hanger', 'Hangers'], ['guard', 'Gutter guards'], ['accessory', 'Accessories'], ['removal', 'Removal & disposal'],
] as const
export type Category = (typeof CATEGORIES)[number][0]
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES) as Record<Category, string>
export const DEFAULT_BASIS: Record<Category, Basis> = {
  gutter: 'gutter_ft', downspout: 'downspout_ft', elbow: 'elbows', inside_corner: 'inside_corners', outside_corner: 'outside_corners',
  end_cap: 'end_caps', outlet: 'outlets', hanger: 'gutter_ft', guard: 'guard_ft', accessory: 'manual', removal: 'removal_ft',
}

export const EXPENSE_CATEGORIES = [['equipment', 'Equipment'], ['disposal', 'Disposal'], ['subcontractor', 'Subcontractor'], ['permit', 'Permit'], ['travel', 'Fuel & travel'], ['other', 'Other']] as const
export const PAYMENT_METHODS = [['check', 'Check'], ['cash', 'Cash'], ['card', 'Card'], ['transfer', 'Bank transfer'], ['zelle', 'Zelle'], ['venmo', 'Venmo'], ['financing', 'Financing'], ['other', 'Other']] as const
export const APPROVAL_METHODS = [['in_person', 'In person'], ['phone', 'By phone'], ['text', 'By text'], ['email', 'By email']] as const
export const label = (list: readonly (readonly [string, string])[], v: string) => list.find(([k]) => k === v)?.[1] ?? v

// ── messages ──────────────────────────────────────────────────────────────
export type TemplateKind = 'lead_reply' | 'estimate_send' | 'estimate_followup' | 'appointment' | 'on_my_way' | 'invoice_send' | 'payment_reminder' | 'review_request' | 'general'
export const TEMPLATE_KINDS: [TemplateKind, string][] = [
  ['lead_reply', 'Reply to a new lead'], ['estimate_send', 'Send a proposal'], ['estimate_followup', 'Follow up on a proposal'], ['appointment', 'Confirm an installation'],
  ['on_my_way', 'On my way'], ['invoice_send', 'Send an invoice'], ['payment_reminder', 'Payment reminder'], ['review_request', 'Ask for a review'], ['general', 'General'],
]
export const MERGE_FIELDS = ['first_name', 'business_name', 'business_phone', 'address', 'proposal_link', 'proposal_total', 'valid_until', 'install_date', 'arrival_time', 'invoice_link', 'invoice_number', 'balance_due', 'due_date', 'review_link'] as const
export type MergeVars = Partial<Record<(typeof MERGE_FIELDS)[number], string | null>>
export const DEFAULT_TEMPLATES: { kind: TemplateKind; name: string; subject: string; body: string }[] = [
  { kind: 'lead_reply', name: 'Thanks for reaching out', subject: 'Your gutter project', body: 'Hi {first_name}, thanks for contacting {business_name} about your gutters. When is a good time for me to come by, take measurements and get you a price?' },
  { kind: 'estimate_send', name: 'Your proposal', subject: 'Your proposal from {business_name}', body: 'Hi {first_name}, your gutter proposal from {business_name} is ready. You can look it over and approve it here: {proposal_link}\n\nAny questions, just reply.' },
  { kind: 'estimate_followup', name: 'Checking in', subject: 'Your gutter proposal', body: 'Hi {first_name}, checking in on the gutter proposal I sent over. Happy to answer questions or change anything: {proposal_link}' },
  { kind: 'appointment', name: 'Installation confirmed', subject: 'Your installation date', body: 'Hi {first_name}, you are on the schedule for {install_date} at {address}. Please make sure we can get to the outside of the house. See you then! {business_name}' },
  { kind: 'on_my_way', name: 'On my way', subject: 'On my way', body: 'Hi {first_name}, it’s {business_name}. I’m on my way to {address}.' },
  { kind: 'invoice_send', name: 'Your invoice', subject: 'Invoice {invoice_number} from {business_name}', body: 'Hi {first_name}, thank you for choosing {business_name}. Here is invoice {invoice_number} for {balance_due}: {invoice_link}' },
  { kind: 'payment_reminder', name: 'Friendly reminder', subject: 'Invoice {invoice_number}', body: 'Hi {first_name}, a quick reminder that {balance_due} is open on invoice {invoice_number}, due {due_date}. Details are here: {invoice_link}\n\nThank you!' },
  { kind: 'review_request', name: 'Ask for a review', subject: 'How did we do?', body: 'Hi {first_name}, thank you for trusting {business_name} with your gutters. If you’re happy with the work, a short review helps us a lot: {review_link}' },
]
export function merge(s: string, vars: MergeVars): { text: string; missing: string[] } {
  const missing: string[] = []
  const text = s.replace(/\{(\w+)\}/g, (all, k: string) => {
    const v = vars[k as keyof MergeVars]
    if (v) return v
    if (!missing.includes(k)) missing.push(k)
    return all
  })
  return { text, missing }
}

// ── starter price book: names and rules only. It never contains a cost or a price. ──
export const STARTER_GUTTERS = [['K-style', '5"'], ['K-style', '6"'], ['Half-round', '5"'], ['Half-round', '6"'], ['Box', '6"']] as const
export const STARTER_DOWNSPOUTS = [['Rectangular', '2×3"'], ['Rectangular', '3×4"'], ['Round', '3"'], ['Round', '4"']] as const
export const STARTER_MATERIALS = ['Aluminum', 'Copper', 'Galvanized steel'] as const
export const STARTER_COLORS = [
  ['White', '#F4F4F0'], ['Almond', '#E3D9C3'], ['Clay', '#B8A88F'], ['Wicker', '#9D8E75'], ['Gray', '#8C9193'], ['Charcoal', '#4A4E51'],
  ['Musket Brown', '#4A3B32'], ['Bronze', '#3C332B'], ['Black', '#1E1F20'], ['Copper', '#A9673D'], ['Dark Green', '#2F4538'], ['Barn Red', '#6E2B26'],
] as const
export const isStarterOption = (list: readonly (readonly [string, string])[], v: string) => list.some(([a, b]) => `${a}|${b}` === v)

export interface StarterProduct { category: Category; name: string; profile: string | null; material: string | null; size: string | null; unit: 'ft' | 'each'; basis: Basis; every: number | null }
export function starterProducts(c: { material: string; gutters: string[]; downspouts: string[]; guard: boolean; removal: boolean }): StarterProduct[] {
  const out: StarterProduct[] = []
  for (const g of c.gutters) {
    const [profile, size] = g.split('|')
    const of = { profile, size, material: c.material }
    out.push({ category: 'gutter', name: `${size} ${profile} ${c.material.toLowerCase()} gutter`, ...of, unit: 'ft', basis: 'gutter_ft', every: 1 })
    out.push({ category: 'inside_corner', name: `${size} ${profile} inside corner`, ...of, unit: 'each', basis: 'inside_corners', every: 1 })
    out.push({ category: 'outside_corner', name: `${size} ${profile} outside corner`, ...of, unit: 'each', basis: 'outside_corners', every: 1 })
    out.push({ category: 'end_cap', name: `${size} ${profile} end cap`, ...of, unit: 'each', basis: 'end_caps', every: 1 })
    // Hanger spacing is a business decision, so the rule ships blank.
    out.push({ category: 'hanger', name: `${size} ${profile} hidden hanger`, ...of, unit: 'each', basis: 'gutter_ft', every: null })
    if (c.guard) out.push({ category: 'guard', name: `${size} gutter guard`, profile: null, material: null, size, unit: 'ft', basis: 'guard_ft', every: 1 })
  }
  for (const d of c.downspouts) {
    const [profile, size] = d.split('|')
    out.push({ category: 'downspout', name: `${size} ${profile.toLowerCase()} downspout`, profile, size, material: c.material, unit: 'ft', basis: 'downspout_ft', every: 1 })
    out.push({ category: 'elbow', name: `${size} ${profile.toLowerCase()} elbow`, profile, size, material: c.material, unit: 'each', basis: 'elbows', every: 1 })
  }
  if (c.gutters.length) out.push({ category: 'outlet', name: 'Downspout outlet', profile: null, material: null, size: null, unit: 'each', basis: 'outlets', every: 1 })
  if (c.removal) out.push({ category: 'removal', name: 'Remove & haul away old gutters', profile: null, material: null, size: null, unit: 'ft', basis: 'removal_ft', every: 1 })
  // The same guard fits several profiles of one size.
  return out.filter((p, i) => out.findIndex((q) => q.name === p.name && q.material === p.material) === i)
}
