import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Free Flow HQ', short_name: 'Free Flow HQ', description: 'Less paperwork. More flow.', start_url: '/', display: 'standalone', background_color: '#12212c', theme_color: '#12212c', icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }
}
