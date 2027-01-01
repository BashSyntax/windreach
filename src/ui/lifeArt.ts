const fishInk = ['#b4d7df', '#ffaf4c', '#70caff', '#dd9aff']
const plate = ['#d87949', '#d79037', '#fa9391', '#bd78df']
export const bowl =
  '<path d="M3 11h18q-1 8-9 8t-9-8Zm4 10h10M8 8c-4-3 2-3 0-6m5 6c-4-3 2-3 0-6m5 6c-4-3 2-3 0-6"/>'
export const fish = '<path d="M6 12Q13 1 22 12Q13 23 6 12L1 16V8ZM16 7q-4 5 0 10M18 11v1"/>'
export const pick = '<path d="M3 19 16 6l2 2L5 21H3ZM6 3Q21 3 21 18L17 10 14 7Z"/>'
export const glyph = (path: string) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`

export function lifeArt(type: number, tier: number) {
  let shape = ''
  if (type === 9)
    shape = `<g transform="rotate(-22 32 32)">
    <path fill="${fishInk[tier]}" d="M17 32 4 21 7 33 4 44 17 36Q39 58 60 31Q55 20 39 20L29 13 24 15 27 23Z"/>
    <path fill="#fff4cc" d="M19 35Q43 55 58 32Q40 41 19 35Z"/>
    <path fill="none" d="M45 22Q36 32 46 42M33 32 24 37 25 30"/>
    <circle cx="50" cy="29" r="3" fill="#241927"/></g>`
  if (type === 10)
    shape = `<path d="M8 30Q32 41 56 30Q51 52 40 52V56H24V52Q13 49 8 30Z" fill="#8f492c"/>
    <path d="M10 36Q32 47 54 36L51 41Q32 50 13 41Z" fill="#f3c259"/>
    <ellipse cx="32" cy="30" rx="24" ry="7" fill="#321f21"/>
    <path d="M12 31 24 21 39 20 52 31Q33 38 12 31Z" fill="${plate[tier]}"/>
    <path d="M19 31 28 23M30 32 38 23M25 15C17 9 28 9 23 4M36 15C29 9 41 9 35 4" fill="none" stroke-width="3"/>
    <path fill="#72d786" d="M39 25Q40 13 53 17L46 26Z"/>`
  if (type === 11)
    shape =
      '<path d="M18 8 45 7 40 21Q70 55 38 57H24Q-3 51 24 21Z" fill="#995735"/><path fill="#ffc851" d="M19 17H45V23H19Z"/><circle cx="32" cy="40" r="11" fill="#f3ad32"/><path d="M32 33 36 40 32 47 28 40Z" fill="#b86923"/>'
  if (type === 12)
    shape =
      '<path fill="#57404d" d="M5 39 21 16 39 11 58 29 49 51 24 55Z"/><path fill="#ffd24a" d="M7 39 18 23 32 31 51 19 53 29 33 41 21 34 12 46ZM32 50 48 40 44 50Z"/>'
  return `<svg viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="#ffeabb" stroke-width="1.6" stroke-linejoin="round">${shape}</svg>`
}
