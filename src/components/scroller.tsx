'use client'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
/** A row of filter chips that keeps the chosen one in view on a phone. */
export function Scroller(props: React.ComponentProps<'nav'>) {
  const ref = useRef<HTMLElement>(null), at = `${usePathname()}?${useSearchParams()}`
  useEffect(() => { const el = ref.current, on = el?.querySelector<HTMLElement>('[aria-current]'); if (el && on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2 }, [at])
  return <nav {...props} ref={ref} className="scroller" />
}
