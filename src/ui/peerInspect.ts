import { jobName } from '../advancement.ts'
import { readStyle, titleFor } from '../cosmetics.ts'
import type { Hero } from '../game.ts'
import type { Link } from '../link.ts'
import { card, inspectCard, validCard, type Card, type Packet } from '../socialPlay.ts'
import { activeSet, bonusText } from '../equipment.ts'
import { slots, worn } from '../progression.ts'
import { entry, itemSlot, itemTooltip } from './items.ts'
import { closeButton } from './close.ts'
import { paperdoll } from './doll.ts'

export function peerInspect(link: Link, signal: AbortSignal) {
  const dialog = document.createElement('dialog')
  dialog.id = 'peerInspect'
  document.getElementById('hud')!.append(dialog)
  let key = '',
    who = '',
    preview: AbortController | undefined,
    timer = 0
  function clear() {
    clearTimeout(timer)
    preview?.abort()
    preview = undefined
    key = who = ''
    dialog.replaceChildren()
  }
  dialog.onclose = clear
  signal.addEventListener('abort', () => {
    clear()
    dialog.remove()
  })
  function render(peer: Hero, c: Card, cached = false) {
    const h = {
      ...peer,
      ...(c.style && readStyle(c.style)),
      level: c.level,
      growth: { ...peer.growth, gear: c.gear },
    }
    const title = titleFor(h.activeTitleId)
    const s = c.stats,
      set = activeSet(h.role, c.gear)
    dialog.innerHTML = `<header><section><small>INSPECT PLAYER</small><h2></h2>${title ? '<span class="peerTitle">&lt;' + title.name + '&gt;</span>' : ''}</section><b>Lv ${h.level} · ${jobName(h)}</b>${closeButton('Close player inspection')}</header>
 <article><div class="peerDoll"></div><section>
 <div class="peerGear">${slots
   .map((slot, i) => {
     const g = worn(h, i)
     return g
       ? itemSlot(h, entry(h, g), 'data-gear="' + i + '"', false, false)
       : '<span>' + slot + '</span>'
   })
   .join('')}</div>
 <div class="peerStats">${[
   ['ATK', s.atk],
   ['DEF', s.def],
   ['CRIT', s.crit + '%'],
   ['EVASION', s.evade.toFixed(1) + '%'],
   ['LIFESTEAL', s.lifesteal + '%'],
 ]
   .map(([k, v]) => `<div>${k}<b>${v}</b></div>`)
   .join('')}</div>
 <div class="peerSet"><strong>Active Set Bonuses</strong>${set ? `<p>${set.set.name} · ${set.count}/3</p>${bonusText(set.bonuses)}` : '<p>No active set</p>'}</div>
 ${cached ? '<small>Presence preview · approximate stats</small>' : ''}</section></article><aside hidden></aside>`
    dialog.querySelector('h2')!.textContent = h.name
    dialog.querySelector('button')!.onclick = () => dialog.close()
    const detail = dialog.querySelector('aside')!
    for (const b of dialog.querySelectorAll<HTMLButtonElement>('[data-gear]'))
      b.onclick = () => {
        detail.innerHTML =
          closeButton('Close item details') + itemTooltip(entry(h, worn(h, Number(b.dataset.gear))!), h)
        detail.hidden = false
        detail.querySelector('button')!.onclick = () => (detail.hidden = true)
      }
    preview?.abort()
    preview = new AbortController()
    paperdoll({ hero: h }, preview.signal)(dialog.querySelector('.peerDoll')!)
  }
  return {
    dialog,
    open(h: Hero) {
      clear()
      key = crypto.randomUUID()
      who = h.id
      dialog.textContent = 'Inspecting ' + h.name + '…'
      dialog.showModal()
      timer = window.setTimeout(() => render(h, card(h), true), link.cloud ? 1100 : 0)
      link.broadcast({ type: 'inspect_req', key, to: who })
    },
    receive(h: Hero, p: Packet) {
      if (p.type === 'inspect_req' && typeof p.key === 'string' && p.key.length <= 64)
        link.broadcast({ type: 'inspect_res', key: p.key, to: h.id, card: inspectCard(link.hero) })
      if (
        p.type === 'inspect_res' &&
        p.key === key &&
        who === h.id &&
        dialog.open &&
        validCard(p.card, h)
      ) {
        clearTimeout(timer)
        key = ''
        render(h, p.card)
      }
    },
  }
}
