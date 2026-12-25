import type { NextConfig } from 'next'

const PULSE = 'https://haveanapp-pulse-collect.vercel.app'
const csp = [
  "default-src 'self'", "img-src 'self' blob: data:", "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline' ${PULSE}${process.env.NODE_ENV === 'development' ? " 'unsafe-eval'" : ''}`,
  "font-src 'self'", `connect-src 'self' ${PULSE}`, "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ')

const config: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ['pg'],
  outputFileTracingIncludes: { '/login': ['./db/demo/house.jpg', './db/brand/*.png'], '/join/[token]': ['./db/brand/*.png'] },
  experimental: { serverActions: { bodySizeLimit: '1mb' } },
  headers: async () => [{
    source: '/:path*',
    headers: [
      { key: 'Content-Security-Policy', value: csp },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'same-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
    ],
  }],
}
export default config
