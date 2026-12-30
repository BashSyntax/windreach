import { merchant } from './merchant.ts'
import { portals } from '../encounters.ts'
import { abilityRank } from '../progression.ts'
import { roleIcon } from './icons.ts'
import { patrolComplete, kit } from '../game.ts'
import { Assist } from '../assist.ts'
import { town, distance } from '../world/land.ts'
import type { Link } from '../link.ts'
import type { createView } from '../world/view.ts'

export function assistUI(
  link: Link,
  view: ReturnType<typeof createView>,
  signal: AbortSignal,
  open: () => void,
) {
  const auto = new Assist()
  const storage =
    'assist:' + (link.cloud?.selected?.token || sessionStorage.rider || localStorage.rider || 'solo')
  if (link.cloud) {
    for (const key of ['move', 'basic', 'skills', 'potion', 'loot', 'threshold'] as const) {
      const v = link.cloud.auto[key]
      if (key === 'threshold') {
        if (typeof v === 'number') auto.settings.threshold = Math.min(100, Math.max(1, v))
      } else if (typeof v === 'boolean') auto.settings[key] = v
    }
  } else Object.assign(auto.settings, JSON.parse(localStorage[storage] || localStorage.assist || '{}'))
  const cfg = auto.settings
  cfg.allowed = [...link.hero.growth.allowed]
  let previous = ''
  const el = (id: string) => document.getElementById(id)!
  const options = {
    move: 'Auto-move to monsters',
    basic: 'Basic attack combo',
    skills: link.hero.role + ' skills',
    potion: 'Auto-potion',
    loot: 'Auto-loot',
  }
  el('controls').insertAdjacentHTML(
    'beforeend',
    `<div id="assist">
      <button id="auto" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="8" stroke="currentColor" fill="none"/>
        <path fill="currentColor" d="M12 0 15 9 24 12 15 15 12 24 9 15 0 12 9 9Z"/></svg>AUTO<kbd>Z</kbd></button>
      <button id="config" aria-label="Auto settings">⚙︎</button>
    </div>`,
  )
  el('routePill').insertAdjacentHTML(
    'afterend',
    '<button id="autoStatus" aria-label="Stop auto battle" hidden></button>',
  )
  el('prompts').insertAdjacentHTML(
    'afterbegin',
    `<button id="npc" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3H21V16H12L6 21V16H3Z" fill="currentColor"/><path d="M6 8H18M6 11H14" stroke="#452912" stroke-width="2"/></svg><span></span><kbd>E</kbd></button>
     <button id="take" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2 12 4 17 2 15 8Q28 22 12 22T9 8Z" fill="currentColor"/><path d="M7 8H17M12 11 15 15 12 19 9 15Z" stroke="#51270c" fill="#a56a23" stroke-width="1.5"/></svg>Collect Loot<kbd>L</kbd></button>`,
  )
  const npcName = el('npc').querySelector('span')!
  el('hud').insertAdjacentHTML(
    'beforeend',
    ` <section id="elder" class="popup" hidden><header>Elder Kael<button aria-label="Close dialogue">×</button></header><p></p><button data-route="objective">Navigate to next objective</button><button hidden id="repeatPatrol">Accept Repeatable Bounty</button></section>
 <section id="shop"  class="popup" hidden><header>Quartermaster<button aria-label="Close shop">×</button></header><p></p><button id="openMerchant">Sell items</button><button data-act="buy">Health potion　 ·　5 gold</button><button data-act="buyOrb">Astral Mount Orb · 500 gold</button><button data-act="gear">Leather armor　 ·　25 gold</button><button data-supply="0">Enhancement Stone · 5 gold</button><button data-supply="1">Refined Iron · 18 gold</button><button data-supply="2">Starlight Crystal · 125 gold</button></section>
 <section id="settingsAuto" class="popup" hidden><header>Auto-Assist<button aria-label="Close auto settings">×</button></header>${Object.entries(
   options,
 )
   .map(
     ([key, title]) =>
       '<label>' +
       title +
       '<input type="checkbox" data-option="' +
       key +
       '" ' +
       (cfg[key as keyof typeof options] ? 'checked' : '') +
       '></label>' +
       (key === 'skills'
         ? '<div id="chips">' +
           [1, 2, 3, 4, 7]
             .map((i) => kit(link.hero.role)[i].name.split(' ')[0])
             .map(
               (name, i) =>
                 '<button data-chip="' + (i === 4 ? 7 : i + 1) + '">' + (i + 1) + ' ' + name + '</button>',
             )
             .join('') +
           '</div><small id="lockedHint">🔒 Unlock in Skills [K]</small>'
         : key === 'potion'
           ? '<div id="threshold"><input aria-label="Potion threshold" type="range" min="25" max="80" value="' +
             cfg.threshold +
             '"><output></output></div>'
           : ''),
   )
   .join('')}</section>`,
  )
  const elder = el('elder')
  el('repeatPatrol').onclick = () => {
    link.act('acceptPatrol')
    elder.hidden = true
  }
  elder.querySelector('button')!.onclick = () => (elder.hidden = true)
  const panel = el('settingsAuto'),
    shop = el('shop')
  const render = () => {
    el('lockedHint').hidden = link.hero.growth.ranks.slice(0, 5).every(Boolean)
    panel.querySelector('output')!.textContent = cfg.threshold + '%'
    for (const b of panel.querySelectorAll<HTMLButtonElement>('[data-chip]')) {
      const k = Number(b.dataset.chip)
      b.disabled = !abilityRank(link.hero, k)
      b.setAttribute(
        'aria-label',
        kit(link.hero.role)[k].name + (b.disabled ? ' · Unlock in Skills [K]' : ''),
      )
      b.title = b.disabled ? 'Unlock in Skills [K]' : kit(link.hero.role)[k].name
      b.innerHTML =
        roleIcon(k, link.hero.role) + (b.disabled ? '🔒' : cfg.allowed.includes(k) ? 'ON' : 'OFF')
      b.setAttribute('aria-pressed', String(!b.disabled && cfg.allowed.includes(k)))
    }
    localStorage[storage] = JSON.stringify(cfg)
  }
  render()
  panel.oninput = (e) => {
    const input = e.target as HTMLInputElement
    if (input.type === 'range') cfg.threshold = +input.value
    else cfg[input.dataset.option as keyof typeof options] = input.checked
    render()
  }
  panel.onclick = (e) => {
    const chip = Number((e.target as Element).closest('button')?.dataset.chip)
    if (chip) {
      if (cfg.allowed.includes(chip)) cfg.allowed = cfg.allowed.filter((i) => i !== chip)
      else cfg.allowed.push(chip)
      link.act('autoSkill', chip + ',' + Number(cfg.allowed.includes(chip)))
      render()
    }
  }
  el('config').onclick = () => (panel.hidden = !panel.hidden)
  panel.querySelector<HTMLButtonElement>('header button')!.onclick = () => (panel.hidden = true)
  merchant(link, signal)
  shop.querySelector<HTMLButtonElement>('header button')!.onclick = () => (shop.hidden = true)
  window.addEventListener(
    'pointerdown',
    (e) => {
      const node = e.target as Element
      if (!node.closest('#settingsAuto,#config')) panel.hidden = true
      if (!node.closest('#elder,#npc')) elder.hidden = true
      if (!node.closest('#shop,#npc')) shop.hidden = true
    },
    { signal },
  )
  function toggle() {
    auto.toggle(link.hero)
    view.world.nav.cancel()
    if (!auto.enabled) {
      link.selected = ''
    }
  }
  el('auto').onclick = toggle
  function nearby() {
    const p = link.hero
    if (p.flying) return -1
    for (let i = 0; i < 2; i++) if (distance(p, portals[i]) < 4.5) return 4 + i
    if (distance(p, town[3]) <= 5.6) return 3
    if (!p.quest && !p.growth.legacy && distance(p, town[0]) <= 5.6) return 0
    if (!p.quest && distance(p, town[p.progress]) <= 5.6) return p.progress
    if (distance(p, town[2]) < 5.6) return 2
    return distance(p, town[1]) <= 5.6 ? 1 : distance(p, town[0]) <= 5.6 ? 0 : -1
  }
  function interact(i = nearby()) {
    if (i >= 4) return open()
    if (i === 3) {
      if (link.hero.flying || distance(link.hero, town[3]) > 5.6) return
      elder.hidden = shop.hidden = true
      link.act('smith', '')
      el('smithKey').click()
      return
    }
    if (i === 2) {
      elder.hidden = shop.hidden = true
      link.act('stable', '0')
      el('stableKey').click()
      return
    }
    if (i < 0) return
    elder.hidden = !!i || distance(link.hero, town[0]) > 5.6
    shop.hidden = true
    if (!elder.hidden)
      elder.querySelector('p')!.textContent = link.hero.quest
        ? 'Well fought, adventurer. Your rewards are secured. Follow the gold marker for your next task.'
        : 'Welcome to Haven, adventurer. Speak with the Quartermaster beside me to collect your starter pack.'
    if (!link.hero.growth.legacy && !link.hero.quest) {
      elder.querySelector('p')!.textContent =
        'Take 35 gold and 10 potions. Skills [K] → Active → Unlock Skill 1. Then Passive → Unlock the first talent.'
    }
    elder.querySelector('[data-route]')!.textContent =
      !link.hero.growth.legacy && !link.hero.quest ? 'Open Skills · K' : 'Navigate to next objective'
    const done = patrolComplete(link.hero)
    el('repeatPatrol').hidden = !done
    elder.querySelector<HTMLElement>('[data-route]')!.hidden = done
    if (done)
      elder.querySelector('p')!.textContent =
        'Frontier Patrol · Completed. Defeat six more foes for 170 XP and 15 gold?'
    link.act(i ? 'merchant' : 'elder')
    if (i && distance(link.hero, town[1]) <= 5.6) shop.hidden = false
  }
  el('npc').onclick = () => interact()
  el('take').onclick = () => link.act('collect')
  function key(k: string) {
    if (k === 'KeyL' && !el('take').hidden) {
      el('take').click()
      return true
    }
    if (k === 'KeyZ') {
      toggle()
      return true
    }
    if (k === 'Escape') {
      if (auto.enabled) {
        toggle()
        return true
      }
      if (!shop.hidden || !panel.hidden || !elder.hidden) {
        elder.hidden = true
        shop.hidden = panel.hidden = true
        return true
      }
    }
    return false
  }
  function update() {
    const p = link.hero,
      i = nearby()
    const sync = p.growth.allowed.join() + ':' + p.growth.ranks.join()
    if (sync !== previous) {
      previous = sync
      cfg.allowed = [...p.growth.allowed]
      render()
    }
    if (el('npc').hidden !== i < 0) el('npc').hidden = i < 0
    if (i >= 0) {
      const title = i >= 4 ? 'Enter ' + portals[i - 4].name : 'Talk to ' + town[i].name
      if (npcName.textContent !== title) npcName.textContent = title
    }
    if (!elder.hidden && (distance(p, town[0]) > 5.6 || p.flying)) elder.hidden = true
    if (!shop.hidden && (distance(p, town[1]) > 5.6 || p.flying)) shop.hidden = true
    if (!shop.hidden)
      shop.querySelector('p')!.textContent =
        p.gold + ' gold · ' + p.potions + ' potions · ' + p.greater + ' greater'
    const empty = !(p.lootGold || p.lootPotions || p.lootGear || p.growth.pending.length)
    if (el('take').hidden !== empty) el('take').hidden = empty
    el('assist').classList.toggle('running', auto.enabled)
    if (el('auto').getAttribute('aria-pressed') !== String(auto.enabled))
      el('auto').setAttribute('aria-pressed', String(auto.enabled))
    if (el('autoStatus').hidden === auto.enabled) el('autoStatus').hidden = !auto.enabled
    if (auto.enabled && el('autoStatus').textContent !== 'AUTO • ' + auto.status)
      el('autoStatus').textContent = 'AUTO • ' + auto.status
    if (p.collect !== cfg.loot) link.act(cfg.loot ? 'autoLoot' : 'manualLoot')
  }
  return { auto, key, interact, nearby, update }
}
