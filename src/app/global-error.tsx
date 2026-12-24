'use client'
export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="en"><body style={{ font: '16px/1.5 system-ui', padding: 32 }}><h1>Free Flow HQ couldn’t load</h1><p>Your data is safe. Check your connection and try again.</p><button onClick={reset} style={{ font: 'inherit', padding: '12px 20px' }}>Try again</button></body></html>
}
