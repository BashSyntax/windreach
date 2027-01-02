// Hand-drawn, local SVG art. All coordinates use the same 48-unit design grid.
const glyphs = {
  paw: 'M11 32Q24 11 37 32C44 45 32 43 24 39C16 43 4 45 11 32ZM5 22C1 13 10 10 13 20C16 27 8 30 5 22ZM15 12C14 2 23 2 23 12C24 20 16 21 15 12ZM26 12C27 2 36 2 34 12C33 21 25 20 26 12ZM35 20C38 10 47 13 43 22C40 30 32 27 35 20Z',
  cinema:
    'M5 17V8H16M32 8H43V17M43 31V40H32M16 40H5V31M9 24Q24 7 39 24Q24 41 9 24ZM29 24A5 5 0 1 0 19 24A5 5 0 1 0 29 24Z',
  eye: 'M3 24Q24 -4 45 24Q24 52 3 24ZM32 24A8 8 0 1 0 16 24A8 8 0 1 0 32 24Z',
  disconnect:
    'M4 17Q8 13 13 11M21 9Q34 8 44 17M11 25Q15 21 20 20M31 21Q35 22 37 25M18 32Q24 27 30 32M24 39V40M6 5L42 41',
  boost: 'M6 11L19 24L6 37M22 11L35 24L22 37M37 15L45 24L37 33',
  dismount: 'M22 39H7V9H22M17 24H43M32 13L43 24L32 35',
  swoop:
    'M27 4C30 18 9 19 13 32Q5 26 10 18C-1 38 21 47 29 42C15 37 33 30 28 22Q39 27 34 39Q48 28 37 15L36 22Q34 11 27 4Z',
  wing: 'M5 39Q10 10 42 7L36 17L24 20L33 21L27 29L17 30L22 33L16 39ZM6 42Q13 25 24 20',
  shield: 'M24 4L41 10V22Q39 35 24 44Q9 35 7 22V10ZM24 12V35M15 20H33',
  stars: 'M21 5L26 19L40 24L26 29L21 43L16 29L3 24L16 19ZM38 4V14M33 9H43',
  horse: 'M9 41H40M13 36Q14 29 24 22L14 25L7 21L19 8L18 3L26 8Q41 11 37 36ZM21 15H22',
  party: 'M24 5A8 8 0 1 0 24.1 5M10 42V38Q10 26 24 26T38 38V42ZM36 11Q46 16 37 23M12 11Q2 16 11 23',
  expand: 'M6 18V6H18M30 6H42V18M42 30V42H30M18 42H6V30',

  bag: 'M17 13V9Q17 5 24 5T31 9V13M11 24V18Q11 12 18 12H30Q37 12 37 18V24L41 26V40H7V26L11 24ZM12 20L22 26H26L36 20M11 24V39M37 24V39M21 23H27V30H21Z',
  book: 'M24 13Q17 7 5 9V37Q16 35 24 41Q32 35 43 37V9Q31 7 24 13V41M11 17L18 19M11 23L18 25M30 19L37 17M30 25L37 23',
  map: 'M5 12L18 6L30 12L43 6V36L30 42L18 36L5 42ZM18 6V36M30 12V42M10 25L14 20M10 20L14 25M34 25L39 20',
  settings:
    'M20 5H28L29 10L33 12L38 10L42 17L38 21V27L42 31L38 38L33 36L29 38L28 43H20L19 38L15 36L10 38L6 31L10 27V21L6 17L10 10L15 12L19 10ZM31 24A7 7 0 1 0 17 24A7 7 0 1 0 31 24Z',
  chat: 'M5 9H43V35H22L12 42V35H5ZM13 19H35M13 26H26',
  close: 'M11 11L37 37M37 11L11 37',
  sun: 'M33 24A9 9 0 1 0 15 24A9 9 0 1 0 33 24ZM24 3V9M24 39V45M3 24H9M39 24H45M9 9L14 14M34 34L39 39M9 39L14 34M34 14L39 9',
  quest: 'M24 3L43 24L24 45L5 24ZM24 14V26M24 32V33',
  up: 'M10 31L24 17L38 31M24 17V40',
  down: 'M10 17L24 31L38 17M24 31V8',
  sound: 'M6 18H15L26 8V40L15 30H6ZM32 17Q39 24 32 31M37 11Q49 24 37 37',
}
export function icon(key: keyof typeof glyphs) {
  return `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3" d="${glyphs[key]}"/></svg>`
}

export const portrait = `<svg aria-hidden="true" viewBox="0 0 36 36" shape-rendering="crispEdges">
<path fill="#37576b" d="M0 0h36v36H0z"/>
<path fill="#6992a3" d="M2 20V10h4V5h9V3h12v5h5v6h4v18H24v-5H9v-6z"/>
<path fill="#162334" d="M0 36v-5h5v-3h4v-2h19v2h5v4h3v4z"/>
<path fill="#b92822" d="M7 28h4v-3h14v2h4v3h-3v3h-7v3h-4v-4h-5v-2H7z"/>
<path fill="#ff5833" d="M9 27h6v2h10v2h-9v-1h-5v-1H9z"/>
<path fill="#c47a4a" d="M10 10h18v15h-2v2H14v-2h-4v-2H7v-6h3z"/>
<path fill="#f7b974" d="M15 14h8v-3h4v2h2v10h-2v3H16v-2h-3v-7h2z"/>
<path fill="#ffdb95" d="M22 15h5v6h-5v2h-4v-6h4z"/>
<path fill="#312028" d="M4 8h4V5h4V3h13v2h4v3h3v5h-2v3h-3v-3h-4v2h-5v-2h-1v3h-4v6h-3v-4H7v-3H4z"/>
<path fill="#61311f" d="M5 7h4V5h4V3h7V1h3v3h4v2h2v2h2v4h-3v-2h-5v2h-3V9h-3v4h-4v2H9v2H7v-5H5z"/>
<path fill="#995022" d="M5 7h6V5h5V3h7v2h-4v2h-5v3h-3V9H5zm17-2h5v2h2v2h-4V7h-3z"/>
<path fill="#c47a32" d="M9 6h5V4h5v2h-4v1H9z"/>
<path fill="#fff5e2" d="M15 18h6v4h-6zm10 0h4v4h-4z"/>
<path fill="#21192a" d="M14 16h5v1h2v1h-7zm11 1h2v-1h3v2h-5zm-7 1h3v4h-3zm7 0h3v4h-3z"/>
<path fill="#36bded" d="M18 20h3v2h-3zm7 0h3v2h-3z"/>
<path fill="#9e5636" d="M21 24h4v1h-4z"/>
<path fill="#ffd26e" d="M8 21h2v3H8zm8 11h3v3h-3z"/>
<path fill="#66849e" d="M0 36v-6h8v1h3v2h2v3zm26 0v-5h3v-2h6v7z"/>
<path fill="#fff2c8" d="M2 32v-2h6v1h2v2H6v-1zm26-1h6v2h-6z"/>
</svg>`

const art = [
  // Sunsteel
  `<path fill="#3f8bfa" d="M3 42 19 12 15 24 32 5 20 28 45 13 23 39 31 27Z"/>
   <path fill="#ffbd39" stroke="#3f2218" stroke-width="1.6" d="M3 40 15 28 9 22 9 17 29 37 24 37 18 32 7 45Z"/>
   <path fill="#f5ffff" stroke="#0c284d" stroke-width="1.1" d="M13 25 33 5 44 3 42 14 22 34Z"/>
   <path fill="#55c9ff" d="M17 30 43 4 41 14 22 33Z"/><path fill="#2178d7" d="M18 30 39 10 21 32Z"/>
   <path fill="#ffe281" d="M7 19 9 17 15 21 15 25 23 33 27 33 31 39 28 40Z"/>
   <path fill="#3eeaff" stroke="#bc6213" stroke-width="2.3" d="m12 29 6-2 3 6-6 2Z"/> `,
  `<path fill="#ffe292" d="M3 28Q8 3 42 10Q18 11 11 22L19 19L9 34ZM45 19Q43 44 5 37Q33 35 37 25L29 28L39 14Z"/><path fill="white" d="M26 5L30 28L24 33L19 28ZM15 30H34V34H15ZM22 35H27V44H22Z"/>`,
  `<path fill="#ffd37d" d="M17 12L31 6L44 12V24Q42 36 31 42Q19 35 17 25Z"/><path fill="#a32f20" d="M21 15L31 11L40 15V23L31 36L21 24Z"/><path fill="white" d="M2 15H16V18H6ZM3 22H32L28 16L39 24L28 32L32 26H7ZM6 30H18V33H11Z"/>`,
  `<path fill="#fff5d8" d="M21 3H27V12H34V16H28V29L24 35L20 29V16H14V12H21Z"/><path fill="#ffb42c" d="M2 20L19 34L4 31L22 38L14 46L24 41L35 46L29 38L46 29L30 34L46 17L33 25L36 16L24 36L11 19L14 27Z"/>`,
  `<path fill="#ffbb45" d="M8 15L3 7L16 10L24 4L32 10L45 7L39 16L43 29L24 45L5 29Z"/><path fill="#83231c" d="M10 14L24 20L38 14L34 25L28 24L33 34L24 40L15 34L20 24L14 25Z"/><path fill="#fff6bc" d="M10 16L21 21H14ZM38 16L27 21H34ZM19 29L24 26L29 29L27 36L24 31L21 36Z"/>`,
  // Potion
  `<path fill="#882b24" stroke="#f9bb6f" stroke-width="2" d="M17 6H31V12H17Z"/>
   <path fill="#5f153e" stroke="#ffeac7" stroke-width="2" d="M17 13H31V20Q43 28 36 38Q32 45 19 43Q8 41 9 31Q9 23 17 20Z"/>
   <path fill="#c50b32" d="M12 27Q17 23 24 27T35 26Q40 41 24 42Q10 42 12 27Z"/>
   <path fill="#ff3b55" d="M13 26Q19 22 25 26T35 26Q33 38 22 38T13 26Z"/>
   <path fill="#fffabb" d="M14 12H34V16H14Z"/><path fill="white" d="M18 25 14 29 14 34 17 34 20 27ZM22 28H25V31H22Z"/> `,
  // Dragon head
  `<path fill="#e19028" d="M6 40 11 27 6 30 14 20 3 16 14 14 7 4 24 12 33 6 32 16 42 22 45 30 40 34 27 30 20 36 32 43 15 40Z"/>
   <path fill="#fff3a4" d="M5 4 24 12 21 16 11 12ZM7 17 18 16 13 20ZM16 25 23 17 34 18 42 23 33 23 39 27 30 27 24 24 17 31 14 39 11 34Z"/>
   <path fill="#75361d" d="M25 19 34 21 30 24ZM22 29 18 34 20 29ZM37 25 41 25 40 27Z"/>
   <path fill="#fffcbd" d="m33 31 4 1-3 4Z"/> `,
]
art.push(
  `<path fill="#ffba32" d="M24 1L31 19L25 47L17 19Z"/><path fill="#fff8dc" d="M3 4L13 7L41 40L36 43L6 14ZM45 4L42 14L11 43L6 39L35 7Z"/><path stroke="#e45522" stroke-width="4" d="M4 28L19 43M29 43L44 28"/>`,
)
const palette = ['#2c71cd', '#356597', '#bc4219', '#c17a27', '#bc2010', '#9e2245', '#984b15', '#c2341b']
export function spell(i: number) {
  return `<svg aria-hidden="true" viewBox="0 0 48 48"><defs>
  <radialGradient id="spell${i}"><stop stop-color="${palette[i]}"/><stop offset="1" stop-color="#0c1421"/></radialGradient>
  </defs><rect width="48" height="48" fill="url(#spell${i})"/>
  <path fill="${palette[i]}" opacity=".51" d="M0 14 20 23 12 0 25 16 36 0 32 20 48 9 36 28 48 40 27 32 30 48 18 36 1 48 10 30Z"/>
  ${art[i]}<path fill="#fff3bc" d="m8 5 1 3 3 1-3 1-1 3-1-3-3-1 3-1zm31 31 1 2 3 1-3 1-1 3-1-3-2-1 2-1z"/></svg>`
}

const path = (d: string, fill = 'white') => `<path d="${d}" fill="${fill}"/>`
const stroke = (d: string, color = 'white', w = 1.5) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`
const group = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`
const repeat = (n: number, render: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => render(i)).join('')
const ring = (radius: number, c = 'white', y = 32, h = radius) =>
  `<ellipse cx="32" cy="${y}" rx="${radius}" ry="${h}" fill="none" stroke="${c}" stroke-width="1.5"/>`
const star = path('M0-6 1-1 5 0 1 1 0 6-1 1-5 0-1-1Z')
function illustration(role: string, i: number, c: string, metal: string) {
  const gold = '#ffcf55',
    ink = '#110d2c'
  const arrow = path('M-1 0-1-22-5-19 0-33 5-19 1-22 1 0Z', metal) + stroke('M0 0V-29')
  const dagger =
    path('M-2 6V-3L-8-7-3-6Q-6-18 2-34L5-8 9-10 2-3V6Z', metal) +
    path('M0-5 2-32 4-9Z', '#fff') +
    stroke('M-6-7 0-4 8-9', gold, 2)
  const twin =
    group('translate(18 46) rotate(44) scale(1.26)', dagger) +
    group('translate(46 46) rotate(-44) scale(1.26)', dagger)
  const wind =
    path('M7 41Q18 56 45 43Q18 50 7 41M10 48Q28 56 55 33Q43 61 10 48', c) + stroke('M12 50Q33 57 50 41')
  const wings = repeat(2, (j) =>
    group(
      j ? 'translate(64) scale(-1 1)' : 'translate(0)',
      path('M30 32 4 12 10 27 17 30 9 29 18 39 24 40 17 42 30 47Z', metal) +
        stroke('M6 16 26 35M12 32 25 38'),
    ),
  )
  const crest =
    ring(20, c) +
    ring(16, gold) +
    repeat(8, (j) => group('rotate(' + j * 45 + ' 32 32)', path('M30 12 32 5 34 12 32 15Z', gold)))
  const bow =
    path('M8 12Q20 7 24 18Q42 21 46 40Q58 46 52 56L48 46Q27 39 18 17Z', gold) +
    stroke('M12 12 14 50 52 53', c) +
    stroke('M20 17Q39 23 47 42', '#ffffbd', 3) +
    group('translate(11 53) rotate(45) scale(1.9)', arrow)
  if (role === 'Archer')
    switch (i) {
      case 0:
        return stroke('M6 45 22 29M22 56 37 41', c, 2) + bow
      case 1:
        return (
          ring(23, c, 47, 7) +
          ring(16, 'white', 47, 3) +
          repeat(6, (j) =>
            group(
              'translate(' + (21 + j * 7) + ' ' + (6 + (j % 3) * 4) + ') rotate(201) scale(.89 1.15)',
              arrow,
            ),
          )
        )
      case 2:
        return (
          wind +
          path('M13 37 23 25 29 10 46 16 34 33 41 40 25 41Z', metal) +
          stroke('M14 37 26 27 32 14') +
          group('translate(2 -2) scale(.68)', wings) +
          group('translate(32 28) rotate(54) scale(.88)', arrow)
        )
      case 3:
        return (
          group(
            'rotate(-44 32 32)',
            ring(22, c, 32, 9) + ring(15, 'white', 27, 7) + path('M3 29 60 29 5 37Z', c),
          ) +
          group(
            'rotate(45 32 32)',
            path('M32 3 49 39 34 32 32 61 29 32 15 39Z', metal) + path('M32 6 32 30 18 37Z'),
          )
        )
      case 4:
        return (
          crest +
          wings +
          path('M12 25Q32 33 52 19Q40 48 24 40Z', ink) +
          path('M20 29Q34 33 47 26Q33 45 20 29', gold) +
          path('M29 30 35 29 32 38Z', ink) +
          group('translate(37 30) scale(.55)', star)
        )
      default:
        return (
          wings +
          wind +
          bow +
          repeat(3, (j) => group('translate(19 44) rotate(' + (24 + 20 * j) + ') scale(1.17)', arrow))
        )
    }
  if (role === 'Mage')
    switch (i) {
      case 0:
        return (
          ring(19, c, 27) +
          stroke('M12 54 39 25', gold, 6) +
          path('M15 18 30 30 49 23 39 40 24 37Z', metal) +
          path('M24 16 42 5 48 22 31 33Z', c) +
          path('M42 5 35 19 24 16 36 24 48 22Z') +
          group('translate(17 16)', star) +
          group('translate(48 40)', star)
        )
      case 1:
        return (
          path('M8 43 21 13 23 25 53 5 48 21 60 15 42 49Z', c) +
          path('M13 42 44 14 37 32 51 26 34 51Z', gold) +
          path('M10 37 22 26 37 30 41 45 27 55 13 50Z', '#842025') +
          stroke('M12 35 24 39 30 28M24 39 29 44 27 55M29 44 40 42', '#fff589', 3)
        )
      case 2:
        return (
          ring(16, c) +
          repeat(6, (j) =>
            group(
              'rotate(' + 60 * j + ' 32 32)',
              path('M32 4 37 19 32 33 27 19Z', metal) +
                stroke('M22 14 32 24 42 14M32 6V30', '#eaffff', 2.5),
            ),
          ) +
          group('translate(32 32) scale(1.8)', star)
        )
      case 3:
        return (
          repeat(3, (j) =>
            group(
              ['translate(13 23)', 'translate(47 44)', 'translate(40 12)'][j],
              `<circle r="8" fill="${c}"/>` + star,
            ),
          ) +
          stroke('M13 23 24 30 32 27 36 38 47 44', c, 6) +
          stroke('M13 23 24 30 32 27 36 38 47 44') +
          path('M39 6 15 36 28 33 18 58 47 24 34 26Z')
        )
      case 4:
        return (
          crest +
          path('M32 9 52 20 48 42 32 55 16 42 12 20Z', metal) +
          path('M32 14 47 23 44 39 32 49 20 39 17 23Z', '#173581') +
          stroke('M17 23 32 32 47 23M32 32V49M25 22 32 18 39 22', c, 2) +
          group('translate(32 31) scale(1.6)', star)
        )
      default:
        return (
          crest +
          path('M56 4Q38 9 20 25L11 47 42 44Z', metal) +
          path('M53 8 23 28 40 38Z', gold) +
          `<circle cx="28" cy="36" r="12" fill="#fff5b0"/>` +
          group('rotate(-15 32 32)', ring(28, gold, 40, 8) + ring(24, 'white', 41, 5)) +
          group('translate(26 36)', star)
        )
    }
  if (role === 'Assassin')
    switch (i) {
      case 0:
        return twin + wind
      case 1:
        return (
          path('M51 9C-6 26 21 63 52 37C40 70-25 39 51 9', metal) +
          group('translate(44 17) rotate(220) scale(1.3)', dagger) +
          wind
        )
      case 2:
        return ring(23, c) + group('rotate(90 32 32)', wind) + twin + group('translate(32 32)', star)
      case 3:
        return repeat(5, (j) =>
          group('translate(32 47) rotate(' + (j - 2) * 26 + ') scale(.84 1.17)', dagger),
        )
      case 4:
        return (
          path('M5 51 17 17 32 6 47 15 59 50 35 58Z', metal) +
          path('M13 34 30 17 48 29 43 44 33 52 21 45Z', ink) +
          path('M16 29 30 34 27 37ZM46 28 34 34 37 37Z', '#ff668e') +
          stroke('M18 40 30 37 42 40', c) +
          wind
        )
      default:
        return (
          `<circle cx="32" cy="30" r="23" fill="#ff234e"/><circle cx="36" cy="26" r="20" fill="#180d29"/>` +
          ring(24, gold, 30) +
          twin +
          group('translate(32 31) scale(1.5)', star)
        )
    }
  return group('translate(6 6) scale(1.08)', art[i])
}
export function roleIcon(i: number, role: string) {
  if (i === 5 || i === 6) return spell(i)
  const id = role + i,
    frame = i === 7 ? '#ffb743' : i === 0 ? '#a1caff' : '#ead69c'
  const c =
    '#' +
    (role === 'Mage'
      ? ['965aff', 'ff4b0a', '37dafa', 'a537ff', '51efff', '', '', 'fe8231']
      : role === 'Archer'
        ? ['2cffab', '19ffa0', '50e5ff', '24ffc9', 'ffb731', '', '', 'ffac27']
        : role === 'Assassin'
          ? ['ad42ff', '8926ff', 'ff2458', 'ea287b', '9f4aff', '', '', 'ed103e']
          : ['409bff', '58b1ff', 'fe6922', 'ffae32', 'f04519', '', '', 'ff881c'])[i]
  const metal = 'url(#m' + id + ')'
  const body = illustration(role, i, c, metal)
  return `<svg aria-hidden="true" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg"><defs><radialGradient id="b${id}"><stop stop-color="${c}"/><stop offset=".62" stop-color="${c}" stop-opacity=".32"/><stop offset="1" stop-color="#090d1f"/></radialGradient><linearGradient id="m${id}" x2=".7" y2="1"><stop stop-color="white"/><stop offset=".48" stop-color="${c}"/><stop offset=".54" stop-color="#44205f"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
 <rect width="64" height="64" rx="6" fill="#080e20"/><rect width="64" height="64" rx="6" fill="url(#b${id})"/>
 <g stroke-linejoin="round" stroke-linecap="round">${body}</g>
 ${[
   [10, 17],
   [53, 13],
   [47, 49],
   [17, 53],
   [8, 31],
 ]
   .map(([x, y], j) => group('translate(' + x + ' ' + y + ') scale(' + (j % 2 ? 0.56 : 0.31) + ')', star))
   .join('')}
 <path d="M10 2H54L62 10V54L54 62H10L2 54V10Z" stroke="${frame}" stroke-width="${i === 7 ? 2.8 : 1.4}" fill="none"/>${path('M2 17V2H17L8 7ZM62 47V62H47L56 57Z', frame)}</svg>`
}
