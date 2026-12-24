'use client'
import { useEffect } from 'react'
import { Icon } from '@/components/icon'
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error) }, [error])
  return <div className="panel"><div className="empty"><Icon name="warn" /><h1>This didn’t load</h1><p>Your records are safe. Check your signal and try again{error.digest ? ` (reference ${error.digest})` : ''}.</p><button className="btn primary" onClick={reset}>Try again</button></div></div>
}
