const P = {
  home: 'M3 11 12 4l9 7M5.5 9.5V20h13V9.5M10 20v-6h4v6',
  pipeline: 'M3 6h18v3.5c0 2.5-2 4-4.5 4H15V20h-4v-6.500H7.500C5 13.500 3 12 3 9.500z',
  plus: 'M12 5v14M5 12h14', calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', menu: 'M4 7h16M4 12h16M4 17h16',
  people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.4-3.600 2.900-5.500 6.500-5.500s6.100 1.900 6.500 5.500M16 4.500a3.500 3.500 0 0 1 0 6.200M18 14.900c2 .8 3.200 2.500 3.500 5.100',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', job: 'M14.500 6.500a4 4 0 0 0-5.300 4.900L3.500 17a2.100 2.100 0 1 0 3 3l5.700-5.700a4 4 0 0 0 4.900-5.300l-2.600 2.600-2.600-.6-.6-2.600z',
  money: 'M3 6.500h18v11H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 9.500v5M18 9.500v5', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600z',
  chart: 'M4 20V4M4 20h16M8 16v-4M12.500 16V8M17 16v-6', book: 'M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12M9 8h6',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM9 19.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400z',
  phone: 'M6.500 3.500h3l1.500 4.500-2 1.500c1 2.300 2.700 4 5 5l1.500-2 4.500 1.500v3c0 1.400-1 2.500-2.500 2.500C10.500 19.500 4 13 4 6c0-1.500 1.100-2.500 2.500-2.500z',
  text: 'M4 5h16v11H10l-4.500 4v-4H4zM8 9h8M8 12h5', mail: 'M3 5.500h18v13H3zM3 7l9 6.500L21 7', pin: 'M12 21s7-6.200 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  star: 'm12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z', check: 'm5 12.500 4.500 4.500L19 7.500', x: 'M6 6l12 12M18 6 6 18', go: 'm9 5 7 7-7 7', back: 'm15 5-7 7 7 7',
  camera: 'M4 7.500h3.500L9 5h6l1.500 2.500H20V19H4zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z', trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5', edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.500V12l3 2', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', share: 'M12 15V4M8 7.500 12 4l4 3.500M5 12v8h14v-8', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z',
  warn: 'M12 4 2.500 20h19zM12 10v4.500M12 17.300v.2', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l4.500 4.500', undo: 'M8 5 4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3', drag: 'm8 8-4 4 4 4M16 8l4 4-4 4', out: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
} as const
export type IconName = keyof typeof P
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d={P[name]} /></svg>
}
/** The mark: a K-style gutter seen end-on, holding water. */
export function Mark() {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <path d="M11 26h40c-1 9-6.500 9-7.500 16-.6 4-4 7-8 7H17c-3.500 0-6-2.500-6-6z" fill="#1c86d8" />
      <path d="M11 26q6.600-4 13.300 0t13.300 0 13 0l-.6 4H11z" fill="#7db7e0" />
      <path d="M8 10v33c0 5 4 9 9 9h18c5.500 0 9-4 10-9 1.200-7 8-7.500 8-17v-7h-7" fill="none" stroke="#fff" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
export function Brand({ sub, href = '/' }: { sub?: string; href?: string }) {
  return <a className="brand" href={href}><Mark /><div style={{ minWidth: 0 }}><b>FREE FLOW HQ</b>{sub && <span>{sub}</span>}</div></a>
}
