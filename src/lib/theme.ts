/** Text that stays readable on a company's chosen brand color. */
export function onColor(hex: string): '#FFFFFF' | '#1B1D1F' {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (L + 0.05) >= 4.5 ? '#FFFFFF' : '#1B1D1F'
}
