import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)), 'server-only': fileURLToPath(new URL('./tests/empty.ts', import.meta.url)) } },
  test: {
    include: ['tests/unit/**/*.test.ts'], testTimeout: 20000,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://ffhq_app:ffhq_app@localhost:5432/ffhq_test', FILES_DIR: '.data/test-files' },
  },
})
