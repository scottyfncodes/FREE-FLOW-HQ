import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { Pulse } from '../../src/components/pulse'

afterEach(() => vi.unstubAllEnvs())

it('counts visits on the live product only', () => {
  vi.stubEnv('DEMO_MODE', ''); vi.stubEnv('VERCEL_ENV', 'preview'); expect(Pulse()).toBeNull()
  vi.stubEnv('VERCEL_ENV', 'production'); expect(Pulse()?.props['data-app']).toBe('free-flow-hq')
  vi.stubEnv('DEMO_MODE', '1'); expect(Pulse()).toBeNull()
})

it('hides every secret link, and stays off the pages customers open', () => {
  vi.stubEnv('DEMO_MODE', ''); vi.stubEnv('VERCEL_ENV', 'production')
  const app = 'src/app', masks = String(Pulse()?.props['data-mask']).split(',')
  const secret = readdirSync(app, { recursive: true }).map(String).filter((f) => f.includes('[token]') && f.endsWith('page.tsx'))
  expect(secret.length).toBeGreaterThan(2)
  for (const f of secret) { expect(masks).toContain(`/${f.split('/')[0]}/*`); expect(readFileSync(`${app}/${f}`, 'utf8')).not.toContain('<Pulse') }
  expect(readFileSync(`${app}/layout.tsx`, 'utf8')).not.toContain('<Pulse')
})
