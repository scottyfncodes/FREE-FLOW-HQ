import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Free Flow HQ', short_name: 'Free Flow HQ', description: 'Less paperwork. More flow.', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#1b1d1f', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }
}
