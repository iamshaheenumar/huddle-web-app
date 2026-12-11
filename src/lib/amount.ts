// Typed money amounts: what an amount field keeps, and how it shows it.

// What was typed, as a plain number string: digits, one point, two decimals at most.
export function cleanAmount(input: string) {
  const [whole, ...rest] = input.replace(/[^0-9.]/g, '').split('.')
  const int = whole.replace(/^0+(?=\d)/, '') || (rest.length ? '0' : '')
  return rest.length ? `${int}.${rest.join('').slice(0, 2)}` : int
}

// "1250.5" → "1,250.5", keeping a trailing "." while it's being typed.
export function groupAmount(raw: string) {
  if (!raw) return ''
  const [int, dec] = raw.split('.')
  const grouped = Number(int || '0').toLocaleString('en-US')
  return dec === undefined ? grouped : `${grouped}.${dec}`
}
