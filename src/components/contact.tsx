import { phone, tel } from '@/lib/format'
import { Icon } from './icon'
import { mapUrl } from '@/lib/format'
export function Contact({ c, address }: { c: { phone: string | null; email: string | null }; address?: string }) {
  return <>{c.phone && <a className="btn" href={`tel:${tel(c.phone)}`}><Icon name="phone" />Call<span className="sr"> {phone(c.phone)}</span></a>}{address && <a className="btn" href={mapUrl(address)} target="_blank" rel="noreferrer"><Icon name="pin" />Directions</a>}</>
}
