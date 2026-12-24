'use server'
import { z } from 'zod'
import { action } from '@/lib/action'
import { day, id, optId, optText, text } from '@/lib/fields'
import * as est from '@/server/estimates'

export const createEstimate = action('office', z.object({ leadId: optId, customerId: optId, propertyId: optId }), async (tx, v, c) => ({ redirect: `/estimates/${await est.createEstimate(tx, c, v)}` }))
export const saveEstimate = action('office', est.docSchema, async (tx, v, c) => ({ data: { version: await est.saveDoc(tx, c, v) } }), { quiet: true })
export const sendEstimate = action('office', z.object({ id }), async (tx, v, c) => { await est.sendEstimate(tx, c, v.id); return { message: 'Proposal is live' } })
export const reviseEstimate = action('office', z.object({ id }), async (tx, v, c) => { await est.reviseEstimate(tx, c, v.id); return { message: 'Back in draft. Send it again when you’re done.' } })
export const recordApproval = action('office', z.object({ id, optionId: id, name: text(120, 'Who approved'), method: z.enum(['in_person', 'phone', 'text', 'email']), note: optText(500) }), async (tx, v, c) => ({ message: 'Approved. The job is ready to schedule.', redirect: `/jobs/${await est.approveEstimate(tx, c, v.id, v)}` }))
export const undoApproval = action('office', z.object({ id }), async (tx, v, c) => { await est.undoApproval(tx, c, v.id); return { message: 'Approval undone', redirect: `/estimates/${v.id}` } })
export const declineEstimate = action('office', z.object({ id, reason: optText(500) }), async (tx, v, c) => { await est.declineEstimate(tx, c, v.id, v.reason, false); return { message: 'Marked declined' } })
export const extendEstimate = action('office', z.object({ id, until: day }), async (tx, v, c) => { await est.extendEstimate(tx, c, v.id, v.until); return { message: 'New date saved' } })
export const deleteDraft = action('office', z.object({ id }), async (tx, v) => { await est.deleteDraft(tx, v.id); return { message: 'Draft deleted', redirect: '/estimates' } })
