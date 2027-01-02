import { forgePreview } from './forgePreview.ts'
import { talentTree } from './talents.ts'
import { unspent, skillCooldown, skillDamage, frenzied, has, radiusFactor } from '../talents.ts'
import { closeButton } from './close.ts'
import * as R from '../progression.ts'
import { kits, type Hero } from '../game.ts'
import type { Link } from '../link.ts'
import { roleIcon } from './icons.ts'
import { bag, filters, sheet, itemIcon, entry, gearDetails, rarityInk } from './items.ts'
import { wardrobe } from './wardrobe.ts'
import { paperdoll } from './doll.ts'

const num = (n: number) => Math.round(n * 100) / 100
const delta = (d: number) =>
  d ? `<span class="${d > 0 ? 'gain' : 'loss'}">${d > 0 ? '▲ +' : '▼ '}${num(d)}</span>` : ''
const nav = (labels: string[], current: number, field: string) =>
  `<div class="choices">${labels.map((v, i) => `<button data-${field}="${i}" aria-pressed="${i === current}">${v}</button>`).join('')}</div>`
function sigil(h: Hero, i: number) {
  const color = { Warrior: '#ff856a', Mage: '#ba91ff', Archer: '#52f3b4', Assassin: '#e66bff' }[h.role]
  const mastery = {
    Warrior: 'M22 47L45 17L48 14L47 23L26 49M16 35L33 49M14 53L24 42',
    Archer: 'M13 14Q55 7 50 50L13 14M13 51L47 17M36 17H47V28',
    Mage: 'M15 51L34 32L27 20L42 10L53 22L43 36L36 34Z',
    Assassin: 'M17 46L44 13L47 22L23 49ZM48 46L20 13L17 22L41 49Z',
  }[h.role]
  const d = [
    mastery,
    'M32 11L51 19L46 40L32 53L18 40L13 19ZM32 15V48L42 37L45 23Z',
    'M7 32Q32 3 57 32Q32 61 7 32ZM32 18L39 32L32 46L25 32Z',
    'M32 53L25 37L8 33L17 28L6 14L26 22L32 9L38 22L58 14L47 28L56 33L39 37Z',
    'M13 21L23 12L32 20L41 12L51 21L46 43L37 45V35L27 35V45L18 43Z',
    'M26 12H38L50 51L32 44L14 51Z',
    'M32 8L48 29L32 55L16 29ZM32 16V46L41 29Z',
  ][i]
  return `<svg viewBox="0 0 64 64" fill="none"><rect x="2" y="2" width="60" height="60" rx="11" fill="var(--coal)" stroke="${color}"/><circle cx="32" cy="32" r="24" stroke="${color}" stroke-dasharray="3 4"/><path fill="${color}" stroke="#ffefbd" stroke-width="2.5" stroke-linejoin="round" fill-rule="evenodd" d="${d}"/><path fill="white" d="M48 6l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/></svg>`
}
function equipment(h: Hero, items: R.Gear[], selected = 0) {
  return items
    .map(
      (i) =>
        `<button class="piece" data-piece="${i.id}" style="--tier:${rarityInk[i.tier]}" aria-pressed="${i.id === selected}">${itemIcon(h, entry(h, i))}<span>${R.slots[i.slot]} <b>+${i.plus}</b><small>Lv. ${i.level} · ${R.rarity[i.tier]}</small></span></button>`,
    )
    .join('')
}
function status(h: Hero, draft: number[]) {
  const stats = h.growth.stats.map((v, i) => v + draft[i]),
    left = R.points(h) - draft.reduce((a, b) => a + b),
    now = R.derived(h),
    next = R.derived(h, stats),
    plain = { ...h, selectedTalents: [], talentRun: undefined },
    base = R.derived(plain, stats, false, false),
    gear = R.derived(plain, stats, true, false),
    trained = R.derived(plain, stats)
  const modifiers = [
    has(h, 'inferno') &&
      'Skill damage +' +
        num(100 * (skillDamage(h) - 1)) +
        '% · Area radius +' +
        num(100 * (radiusFactor(h) - 1)) +
        '%',
    has(h, 'reservoir') && 'Skill cooldowns −' + num(100 * (1 - skillCooldown(h, 1, 1))) + '%',
    has(h, 'rend') && 'Offensive skill crit +20%',
  ]
    .filter(Boolean)
    .join(' · ')
  const labels = {
    atk: 'Attack',
    def: 'Defense',
    hp: 'Max HP',
    mana: 'Max mana',
    crit: 'Crit %',
    damage: 'Crit dmg %',
    speed: 'Attack speed %',
    move: 'Move m/s',
    evade: 'Evasion (Miss %)',
    lifesteal: 'Lifesteal %',
  }
  return `<section>${modifiers ? '<small class="gain">Talents · ' + modifiers + '</small>' : ''}<h3>Attributes　<span class="gain">${left} points left</span></h3>
 ${R.attributes.map((a, i) => `<div class="attr"><div><strong>${a}　${stats[i]}</strong> ${{ Warrior: [0, 3], Mage: [2], Archer: [1, 0], Assassin: [1, 0] }[h.role].includes(i) ? '<em>Recommended for ' + h.role + '</em>' : ''}<small>${['Physical attack · Crit damage', 'Speed · Crit · Evasion · Bow and dagger power', 'Magic · Mana · Spell power', 'HP · Defense · Regeneration'][i]}</small></div>${[1, 5].map((n) => `<button data-add="${i},${n}" ${left < n ? 'disabled' : ''}>+${n}</button>`).join('')}</div>`).join('')}
 <div class="choices"><button class="primary" data-commit ${left === R.points(h) ? 'disabled' : ''}>Confirm Allocation</button><button data-reset>Reset Preview</button><button data-refund ${h.gold < 25 || !h.growth.stats.some(Boolean) ? 'disabled' : ''}>Refund · 25 gold</button></div>
 <div class="metrics">${(Object.keys(labels) as (keyof typeof labels)[]).map((k) => `<details><summary>${labels[k]} <strong>${num(now[k])}</strong>${now[k] !== next[k] ? ' → ' + num(next[k]) + ' ' + delta(next[k] - now[k]) : ''}</summary><small>Base ${num(base[k])} · Gear +${num(gear[k] - base[k])} · Passive +${num(trained[k] - gear[k])}${next[k] !== trained[k] ? ' · Talents +' + num(next[k] - trained[k]) : ''}</small></details>`).join('')}</div></section></div>`
}
function skills(h: Hero, tab: number) {
  const badge = unspent(h) ? '<span class="talentDot" aria-label="Unspent talent"></span>' : ''
  const tabs = nav(['Active Skills', 'Passive Skills', 'Talents' + badge], tab, 'tree')
  if (tab === 2) return tabs + talentTree(h)
  return (
    tabs +
    (!h.quest && !h.growth.legacy
      ? `<div class="lesson ${!h.progress ? '' : h.growth.ranks.slice(0, 5).some(Boolean) ? 'stepTwo' : 'stepOne'}">${!h.progress ? 'Talk to Elder Kael for starter gold.' : !h.growth.ranks.slice(0, 5).some(Boolean) ? 'Tutorial 1/2 · Active Skills → Unlock Skill 1 below.' : 'Tutorial 2/2 · Great! Tap Passive Skills → Unlock ' + R.passives[h.role][0] + '.'}</div>`
      : '') +
    h.growth.ranks
      .map((_, i) => {
        if (i >= 5 !== !!tab) return ''
        const { current: c, level, gold, reason } = R.skillGate(h, i),
          skill = kits[h.role][R.active[i]]
        const effect = (r: number) =>
          !r
            ? 'Inactive'
            : skill
              ? (i === 3
                  ? 'Duration ' + (h.role === 'Mage' ? 8 : 8 + 0.5 * (r - 1)) + 's'
                  : 'Power ' + Math.round(100 * R.skillMultiplier(r) * skillDamage(h)) + '%') +
                ' · ' +
                num(skillCooldown(h, skill.cd, r)) +
                's CD'
              : [
                  '+' + num(2.5 * r) + '% ATK',
                  '+' + num(2.5 * r) + '% HP · +' + 4 * r + '% DEF',
                  '+' + num(1.2 * r) + '% crit · +' + 3 * r + '% crit damage',
                  {
                    Warrior: r + '% lifesteal',
                    Mage: '−' + num(r * 2.5) + '% mana · +' + r * 2 + '% power',
                    Archer: '+' + r * 0.5 + 'm range · +' + 2 * r + '% speed',
                    Assassin: '+' + r * 1.5 + '% evade · +' + 2 * r + '% execute crit',
                  }[h.role],
                ][i - 5]
        return `<article class="talent">${skill ? roleIcon(R.active[i], h.role) : sigil(h, i - 5)}<div><strong>${skill ? i + 1 + ' · ' + skill.name : R.passives[h.role][i - 5]}</strong> <em>${c ? 'Lv. ' + c + ' / 10' : 'LOCKED'}</em><small>${skill?.text ?? ''}</small>${effect(c)} ${c < 10 ? '<span class="gain"> → ' + effect(c + 1) + '</span>' : ''}</div><div>${c < 10 ? `<small><span class="${level <= h.level ? 'gain' : 'loss'}">Req. Lv ${level}</span>　◉ ${gold}</small>` : ''}<button data-train="${i}" class="primary" ${reason ? 'disabled' : ''}>${reason || (c ? 'Upgrade' : 'Unlock')}</button></div></article>`
      })
      .join('')
  )
}
const comparison = (a: R.Gear, b?: R.Gear) => {
  const v = R.value(a),
    old = b ? R.value(b) : { atk: 0, def: 0, hp: 0, mp: 0, crit: 0, spd: 0 }
  return R.statKeys
    .map((k) =>
      v[k] || old[k]
        ? `${k.toUpperCase()} ${b ? old[k] + ' → ' : ''}${v[k]}${R.statUnit(k)} ${b ? delta(v[k] - old[k]) : ''}`
        : '',
    )
    .filter(Boolean)
    .join('　')
}
function banner(h: Hero, i: R.Gear) {
  return `<strong style="color:${rarityInk[i.tier]}">${R.rarity[i.tier]} · ${R.itemName(i, h.role)} +${i.plus}</strong><small>Item Lv. ${i.level} · ${i.worn ? 'Equipped' : 'In bag'}</small>`
}
function forge(h: Hero, item?: R.Gear, confirm = false) {
  if (!item) return 'No equipment. Hunt beasts for new gear.'
  const r = R.recipe(h, item),
    next = { ...item, plus: r.n },
    lesson = !h.growth.legacy && h.quest === 2
  return `<div class="columns"><section class="forgeList">${equipment(h, h.growth.gear, item.id)}</section><section class="risk${r.tier}">
 ${lesson ? `<div class="lesson">${h.progress ? 'Select +0 equipment and forge to +1. Your first step is guaranteed.' : 'Visit the Blacksmith for your starter materials.'}</div>` : ''}
 ${banner(h, item)}<p>${R.breakdown(item)}</p>
 ${
   item.plus === 10
     ? 'Maximum enhancement'
     : `<h3>+${item.plus} → +${r.n}　${comparison(next, item)}</h3><small>Next · ${R.breakdown(next)}</small>
 <div class="costs">${r.costs.map(([label, a, b]) => `<div class="${a >= b ? 'gain' : 'loss'}">${label}　${a} / ${b}</div>`).join('')}</div>
 <small>Meadow · Stones　 Ironwood · Iron　 Titan · Starlight　 All materials at Quartermaster</small>
 <div class="odds"><b>${r.chance}% success</b><progress value="${r.chance}" max="100"></progress></div>
 <div class="risk">${r.risk}</div><small>Every attempt spends the listed gold and materials.</small>
 <button class="primary" data-forge="${item.id},${r.n}" ${r.ok && !(r.tier === 3 && item.locked) ? '' : 'disabled'}>${r.tier === 3 && item.locked ? 'Unlock item first' : r.ok ? 'Upgrade / Forge +' + r.n : 'Missing materials or gold'}</button>
 ${confirm ? `<div class="decision" role="alertdialog" aria-modal="true"><section>${closeButton('Cancel enhancement', 'data-cancel')}<h3>Attempt +${r.n} Upgrade (${r.chance}% Success)?</h3>If it fails, ${R.itemName(item, h.role)} +${item.plus} will be PERMANENTLY DESTROYED.<div class="choices"><button data-cancel>Cancel</button><button class="danger" data-risk="${item.id},${r.n}" ${r.ok && !(r.tier === 3 && item.locked) ? '' : 'disabled'}>Risk & Forge</button></div></section></div>` : ''}`
 }
 ${gearDetails(h, item)}
 </section>${item.slot === 0 ? '<div id="forgeWeapon"></div>' : ''}</div>`
}

export function progressionUI(
  link: Link,
  content: HTMLElement,
  toggle: (tab: 'bag' | 'forge') => void,
  sound: (n: number) => void,
  signal: AbortSignal,
) {
  let draft = [0, 0, 0, 0],
    f = filters(),
    expanding = false,
    slot = -1,
    clear = '',
    tree = 0,
    selected = 0,
    decision = '',
    key = '',
    busy = false,
    started = 0,
    screen = ''
  const closet = wardrobe(link)
  let showWeapon: ReturnType<typeof forgePreview> | undefined
  let preview: ReturnType<typeof paperdoll> | undefined
  content.addEventListener(
    'change',
    (event) => {
      const select = event.target as HTMLSelectElement
      const field = select.dataset.choice as 'type' | 'rarity' | 'job' | 'sort'
      if (!field) return
      f[field] = +select.value
      selected = 0
      key = ''
      refresh()
    },
    { signal },
  )
  const flash = document.createElement('aside')
  flash.id = 'forgeFlash'
  flash.hidden = true
  document.getElementById('hud')!.append(flash)
  function show(text: string, ms: number) {
    flash.hidden = false
    flash.textContent = text
    flash.getAnimations().forEach((a) => a.cancel())
    const broken = text.includes('DESTROYED')
    flash.className = broken ? 'shatter' : text.startsWith('FAILED') ? 'loss' : ''
    flash.animate(
      [
        { opacity: 0, transform: 'scale(.8)' },
        { offset: 0.18, opacity: 1, transform: 'scale(1.05)' },
        { offset: 0.8, opacity: 1, transform: 'scale(1)' },
        { opacity: 0, transform: broken ? 'scale(1.4)' : 'scale(1)' },
      ],
      ms,
    ).onfinish = () => (flash.hidden = true)
  }
  const activation = document.createElement('aside')
  activation.className = 'setToast'
  activation.setAttribute('role', 'status')
  function feedback(text: string) {
    if (text.startsWith('Set Bonus Activated:') && (screen === 'status' || screen === 'bag')) {
      sound(5)
      activation.textContent = '✦ ' + text
      refresh()
      const viewer = content.querySelector('.viewer')
      if (!viewer) return false
      viewer.prepend(activation)
      viewer.scrollTop = 0
      activation.getAnimations().forEach((a) => a.cancel())
      activation.animate(
        [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }],
        2200,
      ).onfinish = () => activation.remove()
      return true
    }
    if (text.startsWith('Skill learned')) {
      sound(5)
      show(text, 950)
      return true
    }
    if (text.startsWith('Bag expanded')) sound(13)
    if (!/^(ENHANCEMENT|FAILED)/.test(text)) return false
    setTimeout(
      () => {
        busy = false
        sound(text.includes('DESTROYED') ? 13 : text.startsWith('FAILED') ? 14 : 7)
        show(text, 1900)
      },
      Math.max(0, 650 - performance.now() + started),
    )
    return true
  }
  function open(tab: string) {
    closet.open('status')
    expanding = false
    screen = ['status', 'skills', 'bag', 'forge'].includes(tab) ? tab : ''
    decision = ''
    draft.fill(0)
    tree =
      !link.hero.quest && link.hero.progress && link.hero.growth.ranks.slice(0, 5).some(Boolean) ? 1 : 0
    slot = -1
    f = filters()
    clear = ''
    if (screen !== 'forge' || !content.querySelector('.inspect')) selected = 0
    key = ''
    refresh()
    content.parentElement!.scrollTop = 0
  }
  function refresh() {
    if (!screen) return
    const h = link.hero,
      g = h.growth
    const check = JSON.stringify([
      h.selectedTalents,
      h.advancedJobId,
      screen === 'status' && [
        h.transmog,
        h.hideHelmet,
        h.activeTitleId,
        h.unlockedAppearances,
        h.unlockedTitles,
        h.monsterKills,
        h.highestTowerFloor,
        h.life?.fishing,
        h.life?.mining,
        !!h.talentRun?.evasion,
        !!h.talentRun?.counter,
        has(h, 'frenzy') && frenzied(h, R.derived(h).hp),
      ],
      h.life?.stacks,
      h.meal?.index,
      h.activePetId,
      h.bagCapacity,
      h.cores,
      h.shards,
      h.dragonShards,
      h.name,
      h.level,
      h.xp,
      h.gold,
      h.quest,
      h.progress,
      h.potions,
      h.greater,
      h.crystals,
      h.blade,
      h.boxes,
      h.seals,
      h.orbs,
      h.bridle,
      g,
    ])
    if (screen === 'bag') {
      const hp = document.getElementById('bagHP'),
        mp = document.getElementById('bagMP')
      if (hp) hp.textContent = String(Math.ceil(h.hp))
      if (mp) mp.textContent = String(Math.floor(h.mp))
      if (
        clear !==
        R.junk(h)
          .map((i) => i.id)
          .join()
      )
        clear = ''
    }
    if (check === key || content.querySelector('.talentReset[open]')) return
    key = check
    if (screen === 'forge' && h.quest === 2 && h.progress && !g.legacy && !selected) selected = g.smithGift
    const item = g.gear.find((v) => v.id === selected) ?? g.gear[0]
    if (decision !== item?.id + ',' + ((item?.plus ?? 0) + 1)) decision = ''
    const scroll = content.querySelector('.forgeList')?.scrollTop ?? 0
    const gridScroll = content.querySelector('.gridBag')?.scrollTop ?? 0
    const viewerScroll = content.querySelector('.viewer')?.scrollTop ?? 0
    const custom = screen === 'status' && closet.page !== 'status'
    const honorScroll = content.querySelector('.honorList')?.scrollTop ?? 0
    const navBar = `<div class="menuTabs">${[
      ['status', 'Character & Equip', 'C'],
      ...(screen === 'status'
        ? [
            ['wardrobe', 'Wardrobe', ''],
            ['titles', 'Titles', ''],
          ]
        : []),
      ['bag', 'Inventory', 'B / I'],
      ['skills', 'Skills', 'K'],
    ]
      .map(
        ([id, label, hot]) =>
          `<button ${screen === 'status' && !['bag', 'skills'].includes(id) ? 'data-character' : 'data-tab'}="${id}" aria-pressed="${(screen === 'status' ? closet.page : screen) === id}">${label}${hot ? ' <small>' + hot + '</small>' : ''}</button>`,
      )
      .join('')}</div>`
    content.innerHTML =
      (screen === 'forge' ? '' : navBar) +
      (custom
        ? closet.render(h)
        : `<div class="purse"><b>◉ ${h.gold} Gold</b><span>◆ ${g.stones} Stones</span><span>✧ ${h.crystals} Arcane Crystals</span><span>▣ ${g.gear.length}/${h.bagCapacity} ${g.pending.length ? ' · ' + g.pending.length + ' pending' : ''}</span></div>` +
          (screen === 'skills'
            ? skills(h, tree)
            : screen === 'status'
              ? sheet(h, slot, status(h, draft))
              : screen === 'bag'
                ? bag(h, f, selected, clear, expanding)
                : forge(h, item, !!decision)))
    if (screen === 'status') {
      preview ??= paperdoll(link, signal)
      preview(content.querySelector('#paper')!, custom ? closet.looks() : undefined)
      const honors = content.querySelector('.honorList')
      if (honors) honors.scrollTop = honorScroll
    }
    const weaponHost = content.querySelector('#forgeWeapon')
    if (weaponHost && item) {
      showWeapon ??= forgePreview(signal)
      showWeapon(weaponHost, item.job ?? h.role, item.tier, item.plus)
    }
    const grid = content.querySelector('.gridBag'),
      viewer = content.querySelector('.viewer')
    if (grid) grid.scrollTop = gridScroll
    if (viewer && activation.getAnimations().length) viewer.prepend(activation)
    if (viewer) viewer.scrollTop = viewerScroll
    const list = content.querySelector('.forgeList')
    if (list) list.scrollTop = scroll
    if (decision) content.querySelector<HTMLButtonElement>('[data-cancel]')?.focus({ preventScroll: true })
  }
  function click(b: HTMLButtonElement) {
    const d = b.dataset,
      h = link.hero
    if ((decision || clear) && !d.clear && content.contains(b) && !('cancel' in d) && !d.risk) return true
    if ('resetTalents' in d) {
      const dialog = content.querySelector<HTMLDialogElement>('.talentReset')!
      dialog.dataset.selection = h.selectedTalents?.join() ?? ''
      dialog.onkeydown = (event) => event.stopPropagation()
      dialog.showModal()
      return true
    }
    if ('confirmTalents' in d || 'keepTalents' in d) {
      const dialog = b.closest('dialog')
      if (!dialog?.open) return true
      dialog.close()
      if ('confirmTalents' in d) link.act('resetTalents', dialog.dataset.selection ?? '')
      return true
    }
    if (d.talent) {
      link.act('selectTalent', d.talent)
      return true
    }
    if (screen === 'status' && closet.click(d)) {
      key = ''
      refresh()
      return true
    }
    if ('expand' in d) expanding = true
    else if (d.purchase && expanding) {
      expanding = false
      link.act('expandBag', d.purchase)
    } else if (d.add) {
      const [i, v] = d.add.split(',').map(Number)
      draft[i] += v
    } else if ('reset' in d) draft.fill(0)
    else if ('commit' in d) {
      link.act('allocate', draft.join())
      draft.fill(0)
    } else if ('refund' in d) {
      link.act('respec', '')
      draft.fill(0)
    } else if (d.train) link.act('train', d.train + ',' + h.growth.ranks[+d.train])
    else if (d.tree) {
      tree = +d.tree
      content.scrollTop = 0
    } else if (d.category) {
      f.category = +d.category
      f.type = 0
      selected = 0
    } else if ('locked' in d) {
      f.locked = !f.locked
      selected = 0
    } else if (d.slot) {
      slot = +d.slot === slot ? -1 : +d.slot
    } else if ('attributes' in d) slot = -1
    else if ('best' in d) link.act('autoEquip', '0')
    else if ('strip' in d) link.act('strip', '0')
    else if ('junk' in d)
      clear = R.junk(h)
        .map((i) => i.id)
        .join()
    else if (d.clear) {
      link.act('junk', d.clear)
      clear = ''
      selected = 0
    } else if (d.lock) {
      const id = +d.lock,
        locked =
          id > 0 ? h.growth.gear.find((i) => i.id === id)?.locked : h.growth.stackLocks?.includes(-id)
      link.act(id > 0 ? 'lockGear' : 'lockStack', Math.abs(id) + ',' + Number(!locked))
    } else if (d.drink) link.act(5, 'potion' + d.drink)
    else if (d.lifeUse) link.act('gather', 'life:use:' + d.lifeUse)
    else if (d.remove) link.act('removeGear', d.remove)
    else if (d.piece || d.stack) selected = Number(d.piece || d.stack)
    else if (d.wear) link.act('wear', d.wear)
    else if (d.sell) {
      link.act('sell', d.sell)
      selected = 0
    } else if (d.enhance) {
      selected = +d.enhance
      toggle('forge')
    } else if ('cancel' in d) {
      expanding = false
      decision = ''
      clear = ''
    } else if (d.forge || d.risk) {
      const args = (d.forge || d.risk)!
      if (busy || (d.risk && decision !== args)) return true
      if (!d.risk && Number(args.split(',')[1]) >= 7) decision = args
      else {
        decision = ''
        started = performance.now()
        busy = true
        sound(13)
        show('✦　Forging…　✦', 650)
        link.act('enhance', args + ',' + Number(!!d.risk))
        setTimeout(() => {
          if (performance.now() - started >= 3000) busy = false
        }, 3100)
      }
    } else return false
    key = ''
    refresh()
    if (d.slot || d.piece || d.stack || 'attributes' in d) content.querySelector('.viewer')?.scrollTo(0, 0)
    if (d.category) content.querySelector('.gridBag')?.scrollTo(0, 0)
    return true
  }
  return { open, refresh, click, feedback }
}
