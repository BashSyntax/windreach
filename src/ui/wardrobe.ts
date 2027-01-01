import type { Hero } from '../game.ts'
import type { Link } from '../link.ts'
import {
  refreshCosmetics,
  titleFor,
  titles,
  type Looks,
  type LookSlot,
  type TitleId,
} from '../cosmetics.ts'
import { itemName, rarity, worn } from '../progression.ts'
import { weaponIcon, armorIcon, rarityInk } from './items.ts'
import { icon } from './icons.ts'
import './wardrobe.css'

const lock =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 1 1 10 0v3M5 10h14v11H5zM12 14v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
const slots = ['weapon', 'armor'] as const

function rack(h: Hero, slot: LookSlot, preview: Looks) {
  const weapon = slot === 'weapon',
    label = weapon ? 'Weapon' : 'Armor'
  const gear = worn(h, weapon ? 0 : 1)
  const current = h.transmog?.[slot] ?? null,
    tier = preview[slot] ?? gear?.tier
  const selected = gear
    ? itemName({ ...gear, tier: tier! }, h.role)
    : 'Equip ' + (weapon ? 'a weapon' : 'armor') + ' to apply a look'
  const options = rarity
    .map((name, i) => {
      const owned = h.unlockedAppearances?.[slot].includes(i)
      return `<button data-look="${slot}:${i}" style="--rarity:${rarityInk[i]}" aria-pressed="${tier === i}" aria-label="${label} · ${name}${owned ? '' : ' · Locked'}" ${owned && gear ? '' : 'disabled'}>
      ${(weapon ? weaponIcon : armorIcon)(h.role, i)}<span>${name}</span>${owned ? '' : '<i>' + lock + '</i>'}
    </button>`
    })
    .join('')
  return `<section class="lookRack"><div class="lookLabel"><strong>${label}</strong><span style="color:${rarityInk[tier ?? 0]}">${selected}</span></div>
    <div class="swatches">${options}</div>
    <div class="lookActions" role="group" aria-label="${label} appearance"><button data-actual="${slot}" ${preview[slot] === null && current === null ? 'disabled' : ''}>Use Actual Gear</button>
    <button data-apply="${slot}" class="primary" ${gear && preview[slot] !== null && current !== preview[slot] ? '' : 'disabled'}>Apply Look</button></div></section>`
}

function honors(h: Hero, selected: TitleId | null) {
  return `<div class="honorList" data-scrollable="true">${titles
    .map((t) => {
      const earned = h.unlockedTitles?.includes(t.id)
      const status = h.activeTitleId === t.id ? 'Equipped' : earned ? 'Unlocked' : t.hint
      return `<button data-honor="${t.id}" aria-pressed="${selected === t.id}" ${earned ? '' : 'disabled'}>
      ${earned ? icon(t.id === h.activeTitleId ? 'shield' : 'stars') : lock}
      <span><strong>${t.name}</strong><small>${status}${!earned && t.goal > 1 ? ' · ' + t.progress(h) + '/' + t.goal : ''}</small></span>
    </button>`
    })
    .join('')}</div>
  <div class="lookActions"><button data-clear-title ${h.activeTitleId ? '' : 'disabled'}>Clear Title</button>
  <button data-equip-title class="primary" ${selected && selected !== h.activeTitleId ? '' : 'disabled'}>Equip Title</button></div>`
}

export function wardrobe(link: Link) {
  let page = 'status',
    chosen: TitleId | null = null
  const draft: Partial<Looks> = {}
  function open(next: string) {
    page = next
    if (next !== 'status') refreshCosmetics(link.hero)
    for (const slot of slots) delete draft[slot]
    chosen = link.hero.activeTitleId ?? null
  }
  function looks(): Looks {
    const saved = link.hero.transmog
    return { weapon: draft.weapon ?? saved?.weapon ?? null, armor: draft.armor ?? saved?.armor ?? null }
  }
  function render(h: Hero) {
    const dressing = page === 'wardrobe',
      preview = looks()
    const title = titleFor(dressing ? h.activeTitleId : chosen)
    const count = dressing
      ? slots.reduce((n, s) => n + (h.unlockedAppearances?.[s].length ?? 0), 0)
      : (h.unlockedTitles?.length ?? 0)
    return `<div class="wardrobe">
      <section class="mirror">
        <div class="inscription">${title ? '<b>&lt;' + title.name + '&gt;</b>' : ''}<strong>${h.name}</strong></div>
        <div id="paper"></div>
        <small>↔　Drag to rotate</small>
        ${dressing ? `<button data-helmet aria-pressed="${!!h.hideHelmet}"><i>${h.hideHelmet ? '✓' : ''}</i>Hide Helmet / Hat</button>` : ''}
      </section>
      <section class="collection">
        <div class="collectionHead"><h3>${dressing ? 'Wardrobe Collection' : 'Character Titles'}</h3><span>${count} / ${dressing ? 10 : titles.length} unlocked</span></div>
        ${
          dressing
            ? `<small>Collect gear to unlock looks. Changes are free and preserve all stats and set bonuses.</small>
        ${slots.map((s) => rack(h, s, preview)).join('')}`
            : honors(h, chosen)
        }
      </section></div>`
  }
  function click(d: DOMStringMap) {
    const h = link.hero
    if (d.character) open(d.character)
    else if (d.look) {
      const [slot, tier] = d.look.split(':')
      draft[slot as LookSlot] = +tier
    } else if (d.apply || d.actual) {
      const slot = (d.apply ?? d.actual) as LookSlot
      link.act('wardrobe', slot + ':' + (d.actual ? 'actual' : draft[slot]))
      delete draft[slot]
    } else if ('helmet' in d) link.act('wardrobe', h.hideHelmet ? 'helmet:show' : 'helmet:hide')
    else if (d.honor) chosen = titleFor(d.honor)?.id ?? null
    else if ('equipTitle' in d && chosen) link.act('wardrobe', 'title:' + chosen)
    else if ('clearTitle' in d) {
      chosen = null
      link.act('wardrobe', 'title:clear')
    } else return false
    return true
  }
  return {
    open,
    render,
    looks,
    click,
    get page() {
      return page
    },
  }
}
