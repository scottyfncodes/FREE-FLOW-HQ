'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Result } from '@/lib/problem'

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'
/** Saves the latest value shortly after it changes, one request at a time, and never drops an edit made mid-save. */
export function useAutosave<T>(value: T, save: (v: T) => Promise<Result<unknown>>) {
  const latest = useRef(value), saved = useRef(value), saver = useRef(save)
  const running = useRef<Promise<boolean> | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [state, setState] = useState<SaveState>('saved')
  const [error, setError] = useState('')
  saver.current = save
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current)
    if (running.current) { await running.current; if (latest.current === saved.current) return true }
    if (latest.current === saved.current) return true
    running.current = (async () => {
      const v = latest.current
      setState('saving')
      const r = await saver.current(v).catch((): Result<unknown> => ({ ok: false, error: 'No connection. Your changes are still here and will be saved when you retry.' }))
      if (r.ok) { saved.current = v; setError(''); setState(latest.current === v ? 'saved' : 'dirty') } else { setError(r.error); setState('error') }
      return r.ok
    })()
    const ok = await running.current
    running.current = null
    return ok && latest.current !== saved.current ? flush() : ok
  }, [])
  useEffect(() => {
    latest.current = value
    if (value === saved.current) return
    setState((s) => (s === 'saving' ? s : 'dirty'))
    timer.current = setTimeout(flush, 900)
    return () => clearTimeout(timer.current)
  }, [value, flush])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (latest.current !== saved.current) { flush(); e.preventDefault() } }
    const hide = () => { if (document.visibilityState === 'hidden') flush() }
    const online = () => flush()
    window.addEventListener('beforeunload', warn); document.addEventListener('visibilitychange', hide); window.addEventListener('online', online)
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('visibilitychange', hide); window.removeEventListener('online', online); flush() }
  }, [flush])
  /** Accept a newer copy from the server as already saved. */
  const adopt = useCallback((v: T) => { latest.current = v; saved.current = v }, [])
  return { state, error, flush, adopt }
}
