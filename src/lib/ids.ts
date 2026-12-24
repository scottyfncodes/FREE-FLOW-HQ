import { notFound } from 'next/navigation'
/** A malformed id in the address bar is a missing page, not a database error. */
export const isId = (s: string) => (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : notFound())
