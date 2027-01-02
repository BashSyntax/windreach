import type { Hero } from '../game.ts'
import { branches, choice, resetCost, tiers, type Talent } from '../talents.ts'
import { closeButton } from './close.ts'
import './talents.css'

// Engraved sigils share the same bezel and change metal with the node state.
const glyphs: Record<Talent, string> = {
  fortitude: 'M5 6L16 2L27 6L25 19L16 29L7 19ZM16 6V24L22 17L23 9Z',
  aegis:
    'M16 2L19 11L29 14L19 17L16 27L13 17L3 14L13 11ZM3 5L10 8L8 10ZM29 5L24 10L22 8ZM4 20L13 29L6 26ZM28 20L26 26L19 29Z',
  quake:
    'M16 2L21 12L16 21L11 12ZM3 8L12 17L4 14ZM29 8L28 14L20 17ZM1 21L11 19L6 23L16 26L26 23L21 19L31 21L28 26L16 30L4 26Z',
  bloodlust: 'M16 1Q12 10 7 15C-4 34 36 34 25 15ZM11 17Q8 23 16 26Q5 26 11 17Z',
  rend: 'M2 25L18 4L15 14ZM7 28L30 2L25 15ZM17 28L30 15L26 24Z',
  frenzy: 'M17 1Q21 8 17 14L25 7C37 28 14 35 7 26Q0 20 7 9L10 15ZM16 15L11 23Q15 32 21 23Z',
  aim: 'M4 13L13 4L10 10ZM28 13L19 4L22 10ZM4 19L10 22L13 28ZM28 19L22 22L19 28ZM16 2L19 13L30 16L19 19L16 30L13 19L2 16L13 13Z',
  opening: 'M3 29L8 18L10 19L20 9L15 7L30 2L25 17L23 12L13 22L14 24ZM3 10L12 8L9 12ZM24 20L22 29L19 23Z',
  deadeye: 'M1 9L13 15L10 9L16 2L22 9L19 15L31 9L26 19L18 21L16 30L14 21L6 19ZM16 7L14 10L16 13L18 10Z',
  stride: 'M30 3L22 13L14 15L23 15L18 21L11 22L16 24L7 29L2 24L10 9Z',
  split:
    'M15 30V14L10 15L16 2L22 15L17 14V30ZM12 27L6 18L3 21L1 10L12 15L8 16ZM20 27L24 16L20 15L31 10L29 21L26 18Z',
  tailwind:
    'M1 11H19C31 11 24 0 18 6C24 4 24 9 19 9ZM1 15H26Q35 14 28 8Q31 12 25 12ZM2 17H21C35 17 24 34 17 25C23 29 30 20 20 20ZM5 22L14 23L11 27Z',
  inferno: 'M3 19Q13 14 12 1Q21 7 20 16L26 10C38 33 2 37 3 19ZM16 13L10 24Q15 31 22 24Z',
  scorch: 'M2 17L28 2L18 12L31 7L22 22L12 29L5 26ZM7 20L10 25L17 22L19 16L13 15Z',
  blast:
    'M16 0L19 11L29 4L23 14L32 17L21 20L27 29L17 23L13 32L11 21L1 26L8 17L0 11L12 12ZM16 12L12 17L16 20L20 16Z',
  reservoir: 'M16 1L28 13L16 31L4 13ZM16 5L13 13L16 25L20 13ZM7 14L12 21L10 14ZM25 14L22 14L20 21Z',
  chill:
    'M15 1H17V7L22 4L17 11V14L26 8L25 13L31 14L21 16L31 20L25 21L26 26L17 18V22L22 28L17 26V31H15V26L10 28L15 22V18L6 26L7 21L1 20L11 16L1 14L7 13L6 8L15 14V11L10 4L15 7Z',
  flow: 'M16 2L19 12L29 15L19 18L16 29L13 18L3 15L13 12ZM3 18Q4 29 15 30L7 25ZM29 12Q27 2 17 2L25 6Z',
  precision: 'M3 3L13 8L25 25L21 27ZM29 3L19 8L7 25L11 27ZM3 18L14 29L6 25ZM29 18L18 29L26 25Z',
  ambush: 'M26 1Q9 17 27 27Q12 33 5 19Q0 5 26 1ZM23 9L25 14L31 16L25 18L23 24L21 18L16 16L21 14Z',
  echo: 'M2 17L9 6L16 17L9 28ZM12 9L17 3L25 16L17 29L12 24L18 17ZM23 5L32 16L23 27L27 16Z',
  siphon: 'M16 30L12 19L1 8L11 11L16 2L21 11L31 8L20 19ZM16 10L13 15L16 20L19 15Z',
  riposte: 'M1 16Q16 -3 31 16Q16 35 1 16ZM16 9Q5 12 16 23Q27 12 16 9ZM16 13L19 16L16 19L13 16Z',
  bleed: 'M14 2L24 6L13 22L7 27L6 20ZM17 23L23 13L28 23Q28 30 23 30Q17 30 17 23Z',
}

export function emblem(id: Talent) {
  return `<svg class="talentSeal" aria-hidden="true" viewBox="0 0 64 64">
    <path fill="none" stroke="currentColor" d="M32 1L63 32L32 63L1 32Z"/>
    <circle cx="32" cy="32" r="25" fill="#100d0a" stroke="currentColor"/>
    <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" stroke-dasharray="8 3" opacity=".6"/>
    <path transform="translate(16 16)" fill="currentColor" fill-rule="evenodd" d="${glyphs[id]}"/>
  </svg>`
}

const locked =
  '<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="7" width="10" height="8" rx="1"/><path fill="none" stroke="currentColor" stroke-width="2" d="M5 8V5a3 3 0 0 1 6 0v3"/></svg>'
export function talentTree(h: Hero) {
  const paths = branches[h.role]
  const heading = paths.map(
    (branch, i) => `<div class="pathName">
    <span>Branch ${i ? 'B' : 'A'} · ${branch.style}</span>
    <strong>${branch.name}</strong></div>`,
  )
  const rows = tiers.map((level, i) => {
    const pick = choice(h, i)
    const cards = paths.map((branch) => {
      const [id, title, description] = branch.nodes[i]
      const active = pick === branch
      const state = active ? 'Active' : pick ? 'Unchosen' : h.level < level ? 'Locked' : 'Available'
      return `<button data-talent="${id}" data-state="${state}" aria-pressed="${active}" aria-describedby="tier${i}" ${state === 'Available' ? '' : 'disabled'}>
        ${emblem(id)}
        <span class="nodeText">
          <span class="nodeTitle"><strong>${title}</strong><span>${active ? '✦ ' : state === 'Locked' ? locked : ''}${state}</span></span>
          <span class="nodeEffect">${description}</span>
        </span>
      </button>`
    })
    return `${cards[0]}<span class="tierLevel" id="tier${i}"><b>Lv ${level}</b></span>${cards[1]}`
  })
  const spent = h.selectedTalents?.length ?? 0
  return `<div class="talentTree">
    <div class="talentInfo"><strong>${h.role} · Lv ${h.level}</strong><span>Choose one talent per tier</span><b aria-live="polite">${spent} / 3 active</b></div>
    <div class="talentPaths">${heading[0]}<span class="pathStar" aria-hidden="true">✦</span>${heading[1]}${rows.join('')}</div>
    <div class="talentFoot"><b>◉ ${h.gold} Gold</b><button data-reset-talents ${!spent || h.gold < resetCost ? 'disabled' : ''}>Reset Talents (${resetCost} Gold)</button></div>
    <dialog class="talentReset" aria-labelledby="talentQuestion">
      ${closeButton('Cancel reset', 'data-keep-talents')}
      <h3 id="talentQuestion">Reset all talents?</h3>
      <p>Spend ${resetCost} Gold to clear your choices and reopen every unlocked tier. Skill ranks stay the same.</p>
      <div class="choices"><button data-keep-talents autofocus>Cancel</button><button data-confirm-talents class="primary">Reset for ${resetCost} Gold</button></div>
    </dialog>
  </div>`
}
