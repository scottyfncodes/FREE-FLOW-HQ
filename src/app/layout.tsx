import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { PULSE_CAPTURE } from '@/components/pulse'
import { Toasts } from '@/components/ui'
import './globals.css'

const archivo = localFont({ src: './fonts/archivo-latin-wdth-normal.woff2', variable: '--font', weight: '100 900', declarations: [{ prop: 'font-stretch', value: '62% 125%' }], fallback: ['system-ui', 'sans-serif'] })

export const metadata: Metadata = {
  title: { default: 'Free Flow HQ', template: '%s · Free Flow HQ' }, description: 'Less paperwork. More flow. The business system for gutter contractors.',
  applicationName: 'Free Flow HQ', manifest: '/manifest.webmanifest', robots: { index: false, follow: false }, formatDetection: { telephone: false, address: false, email: false },
  appleWebApp: { capable: true, title: 'Free Flow HQ', statusBarStyle: 'black-translucent' },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/icon-192.png', sizes: '192x192' }], apple: '/apple-touch-icon.png' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#1b1d1f' }

export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={archivo.variable}><head><script dangerouslySetInnerHTML={{ __html: PULSE_CAPTURE }} /></head><body>{children}<Toasts /></body></html>
}
