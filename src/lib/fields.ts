import { z } from 'zod'

/** Shared field validators. Blank strings become null: "not set", never a guess. */
export const id = z.uuid('Pick one from the list')
export const optId = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.uuid().nullable())
export const text = (max: number, label = 'This') => z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `Keep this under ${max} characters`)
export const optText = (max: number) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v ?? null), z.string().trim().max(max, `Keep this under ${max} characters`).nullable())
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/[$,%\s]/g, '') : v)
export const num = (min: number, max: number, label = 'This') =>
  z.preprocess((v) => { const c = clean(v); return c === '' || c === null || c === undefined ? undefined : Number(c) },
    z.number({ error: (i) => (i.input === undefined ? `${label} is required` : 'Enter a number') }).min(min, `Must be ${min} or more`).max(max, `Must be ${max} or less`))
export const optNum = (min: number, max: number) =>
  z.preprocess((v) => { const c = clean(v); return c === '' || c === null || c === undefined ? null : Number(c) },
    z.number({ error: 'Enter a number' }).min(min, `Must be ${min} or more`).max(max, `Must be ${max} or less`).nullable())
export const day = z.string({ error: 'Pick a date' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date').refine((s) => !Number.isNaN(Date.parse(s)), 'Pick a date')
export const optDay = z.preprocess((v) => (v === '' || v === undefined ? null : v), day.nullable())
export const optTime = z.preprocess((v) => (v === '' || v === undefined ? null : v), z.string().regex(/^\d{2}:\d{2}$/, 'Pick a time').nullable())
export const bool = z.preprocess((v) => v === true || v === 'on' || v === 'true' || v === '1', z.boolean())
export const email = z.string({ error: 'Email is required' }).trim().toLowerCase().max(200).pipe(z.email('Enter a valid email'))
export const optEmail = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v ?? null), z.string().trim().max(200).pipe(z.email('Enter a valid email')).nullable())
export const optPhone = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v ?? null),
  z.string().trim().max(40).refine((s) => s.replace(/\D/g, '').length >= 7, 'Enter a full phone number').nullable())
export const optUrl = z.preprocess((v) => {
  if (typeof v !== 'string' || v.trim() === '') return null
  return /^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`
}, z.url({ protocol: /^https?$/, error: 'Enter a web address' }).max(500).nullable())
export const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Pick a color')
