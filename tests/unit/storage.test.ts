import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { withOrg, withoutOrg } from '@/lib/db'
import { deleteFiles, getFile, putFile } from '@/lib/storage'
import { createOrganization } from '@/server/org'

const dir = process.env.FILES_DIR
beforeAll(() => { delete process.env.FILES_DIR })
afterAll(() => { process.env.FILES_DIR = dir })

it('keeps files in the database, visible to their own company only', async () => {
  const [a, b] = await Promise.all(['A', 'B'].map(async (name) => {
    const [u] = await withoutOrg((tx) => tx<{ id: string }>`select auth_create_user(${`${randomUUID()}@example.com`}, 'Owner', 'x', null) as id`)
    return createOrganization({ name, tz: 'UTC', userId: u.id })
  }))
  const key = `${a}/${randomUUID()}.jpg`, body = Buffer.from([0, 255, 216, 39, 92, 0])
  await putFile(key, body, 'image/jpeg')
  expect(Buffer.from((await getFile(key)) as Uint8Array)).toEqual(body)
  expect(await withOrg(b, null, (tx) => tx`select 1 from file_contents`)).toEqual([])
  await expect(withOrg(b, null, (tx) => tx`insert into file_contents (storage_key, org_id, body) values (${`${a}/x`}, ${a}, ${body})`)).rejects.toThrow(/row-level security/)
  await deleteFiles([key])
  expect(await getFile(key)).toBeNull()
})
