import { towerEntry, towerGate, towerHud } from './spire.ts'
import { towerBlocked } from '../spire.ts'
import { closeButton } from './close.ts'
import type { Link } from '../link.ts'
import { stages } from '../encounters.ts'
import { rarity } from '../progression.ts'

const clock = (n: number) => Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
const button = (id: string, title: string) => `<button data-expedition="${id}">${title}</button>`
const escape = (name: string) =>
  name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export function expeditionUI(link: Link, signal: AbortSignal, dueling: () => boolean) {
  const hud = document.getElementById('hud')!
  hud.insertAdjacentHTML(
    'beforeend',
    `<div id="expeditions"><div id="finder" hidden></div><div id="spireResult"></div><aside id="realmCall"></aside><section id="encounterBar"></section><section id="scores"></section><section id="prize"></section><section id="prompt"></section></div>`,
  )
  const el = (id: string) => document.getElementById(id)!
  const finder = el('finder')
  el('guidance').append(el('realmCall'))
  el('north').insertAdjacentHTML(
    'afterend',
    '<div id="spirePill" hidden><span id="spireStats"></span><button data-expedition="leave">Exit</button></div>',
  )
  const prev = new Map<string, string>()
  function write(id: string, value: string) {
    // Keep controls mounted between pointerdown and click while scores and timers tick.
    if ((id === 'scores' || id === 'prize' || id === 'prompt') && el(id).querySelector('button:active'))
      return
    if (prev.get(id) !== value) {
      el(id).innerHTML = value
      prev.set(id, value)
    }
  }
  let folded = false,
    live = false,
    last = '',
    fill = true,
    tier = 1,
    delay = 0
  function open() {
    if (link.hero.room) return
    finder.hidden = false
    const party = link.roster.party.length
      ? link.roster.party.filter((h) => h.name !== 'Mira' && h.name !== 'Bram')
      : [link.hero]
    finder.innerHTML = `<article><header><nav aria-label="Expeditions"><button data-expedition="routes" aria-pressed="true">Expeditions</button><button data-expedition="spire" aria-pressed="false">Sky Spire Tower</button></nav> ${closeButton('Close expeditions', 'data-expedition="close"')}</header>
    <div class="routes"><div><small>PARTY DUNGEON · 1–4</small>
    <h2>Dragonspire Vault</h2>
    <select id="tier"><option value="1">I　Dragonspire Vault · Lv 5+</option><option value="2">II　Obsidian Sanctum · Heroic Lv 8+</option></select>
    <p>Rare / Epic / Legendary gear, Enhancement Stones, Starlight Crystals and Dragon Shards</p>
    <strong>${party.map((p) => escape(p.name) + ' · Lv ' + p.level).join('　')}</strong>
    <label><input type="checkbox" id="fill" ${fill ? 'checked' : ''}> Fill empty slots with Realm Companions</label>
    ${button('party', 'Enter with party')} ${button('solo', 'Solo')}</div>
    <div><small>WORLD BOSS　·　CALDERA RIFT</small><h2>Ignis Dreadwyrm</h2>
    <b id="raidTime"></b><p>Break the runestones. Dodge the fire. Earn a trophy chest, gold, crystals, shards and a chance at an Ancient Dragon Core.</p>
    ${button('raid', 'Join raid')} ${button('summon', 'Summon now')}</div></div>${towerEntry(link.hero)}</article>`
    ;(el('tier') as HTMLSelectElement).value = String(tier)
    prev.delete('raidTime')
    ;(el('spireStart') as HTMLSelectElement).selectedIndex =
      (el('spireStart') as HTMLSelectElement).options.length - 1
    if (link.cloud) {
      const hall = document.createElement('details')
      hall.innerHTML = '<summary>Hall of Heroes · Raid DPS</summary><p>Loading…</p>'
      finder.querySelector('article')!.append(hall)
      hall.ontoggle = async () => {
        if (!hall.open) return
        const { data, error } = await link
          .cloud!.sdk.from('raid_records')
          .select('character_id,scores,damage,duration_ms')
          .order('dps', { ascending: false })
          .limit(5)
        hall.querySelector('p')!.textContent = error
          ? 'Rankings unavailable'
          : data
              .map((row, i) => {
                const actor = row.scores.find((a: { id: string }) => a.id === row.character_id)
                return (
                  i +
                  1 +
                  '. ' +
                  (actor?.name ?? 'Rider') +
                  ' · ' +
                  Math.round((row.damage * 1000) / row.duration_ms) +
                  ' DPS'
                )
              })
              .join('　') || 'No raid clears yet.'
      }
    }
  }
  function close() {
    finder.hidden = true
  }
  hud.addEventListener(
    'click',
    (e) => {
      const node = e.target as HTMLElement
      if (node === finder) return close()
      let id = node.closest<HTMLElement>('[data-expedition]')?.dataset.expedition
      if (!id) return
      if (id === 'finder') return open()
      if (id === 'close') return close()
      if (id === 'routes' || id === 'spire') {
        const tower = id === 'spire'
        finder.querySelector<HTMLElement>('.routes')!.hidden = tower
        const hall = finder.querySelector('details')
        if (hall) hall.hidden = tower
        el('spireEntry').hidden = !tower
        for (const tab of finder.querySelectorAll<HTMLButtonElement>('nav button'))
          tab.setAttribute('aria-pressed', String(tab.dataset.expedition === id))
        if (tower) towerGate(link.hero, dueling())
        return
      }
      if (id === 'spire-enter') {
        if (towerBlocked(link.hero, dueling())) return
        id = 'spire:' + (el('spireStart') as HTMLSelectElement).value
      }
      if (id === 'fold') {
        folded = !folded
        delay = 0
        return
      }
      if (id === 'solo' || id === 'party') {
        tier = Number((el('tier') as HTMLSelectElement).value)
        fill = (el('fill') as HTMLInputElement).checked
        id += ',' + tier + ',' + Number(fill)
      }
      close()
      link.act('encounter', id)
    },
    { signal },
  )
  function update(dt: number) {
    const s = link.state.encounters,
      h = link.hero
    if (!s) return
    if ((delay -= dt) > 0 && last === h.room) return
    delay = 0.12
    if (h.room && last !== h.room)
      el('notifications')
        .querySelectorAll('.lootResult')
        .forEach((node) => node.remove())
    last = h.room
    const r = s.room,
      c = s.check
    hud.classList.toggle('inBattle', !!r)
    if (r || c) close()

    live = s.live
    const time = live ? 'LIVE' : clock(s.next)
    const pill = el('expeditionKey')
    if (pill) write('expeditionKey', 'Dungeons · Raid ' + time)
    if (!finder.hidden) {
      towerGate(h, dueling())
      write(
        'raidTime',
        live ? 'Awake now' : s.cooldown ? 'Summon in ' + clock(s.cooldown) : 'Next awakening ' + time,
      )
    }
    towerHud(hud, link.state, write)
    write(
      'prompt',
      c
        ? `<h2>Ready check · ${Math.ceil(c.time)}s</h2>${c.names.map((n, i) => (c.yes.includes(c.ids[i]) ? '✓ ' : '○ ') + escape(n)).join('　')}<p>${c.yes.includes(h.id) ? 'Waiting for party' : button('accept', 'Accept')} ${button('decline', 'Decline')}</p>`
        : h.downed && !r?.won && !r?.spire
          ? `<h2>Fallen in battle</h2>${h.revive ? 'Revive in ' + Math.ceil(h.revive) + 's' : button('revive', r?.raid ? 'Revive at raid staging' : 'Revive at checkpoint')} ${button('leave', 'Return')}`
          : '',
    )
    if (!r || r.spire) {
      for (const id of ['scores', 'prize', 'encounterBar']) write(id, '')
      return
    }
    const boss = link.state.foes[0]
    if (!boss) return
    const hp =
      r.stage === 1 && !r.raid
        ? link.state.foes.reduce((v, m) => v + m.hp, 0) / link.state.foes.reduce((v, m) => v + m.max, 0)
        : boss.hp / boss.max
    const stones = link.state.foes.filter((m) => m.special === 'stone' && m.hp).length
    const warning = r.hazards[0]
    write(
      'encounterBar',
      `<small>${r.raid ? 'CALDERA RIFT　·　PHASE ' + r.phase + ' / 3' : (r.stage === 3 ? 'FINAL BOSS' : 'STAGE ' + r.stage + ' / 3') + '　·　' + (r.tier === 2 ? 'HEROIC' : 'DRAGONSPIRE')}</small>
   <strong>${r.raid ? 'Ignis Dreadwyrm　×5' : stages[r.stage - 1]}　${Math.ceil(hp * 100)}%</strong>
   <div class="life"><i style="width:${hp * 100}%"></i></div>
   ${r.raid ? `<div class="break"><i style="width:${r.breakTime > 0 ? (100 * r.breakTime) / 7 : stones * 50}%"></i></div>` : ''}
   <b>${r.won ? 'Victory' : stones ? 'Destroy runestones ×' + stones : r.breakTime > 0 ? 'BREAK　+50% damage' : warning ? warning.kind + ' · ' + warning.left.toFixed(1) + 's' : r.phase === 3 ? 'Cataclysm Fury' : ' '}</b>`,
    )
    const list = [...r.scores].sort((a, b) => b.damage - a.damage)
    const total = list.reduce((v, s) => v + s.damage, 0) || 1
    const leaders = list
      .slice(0, 3)
      .map((a, i) => i + 1 + '. ' + escape(a.name) + ' · ' + a.damage)
      .join('　')
    write(
      'scores',
      button('leave', 'Exit') +
        (r.raid
          ? button('fold', folded ? 'Boss Contribution +' : 'Boss Contribution −') +
            (!folded
              ? list
                  .map((a, i) => {
                    if (i >= 5 && a.id !== h.id) return ''
                    const pct = (100 * a.damage) / total
                    return `<div class="${a.id === h.id ? 'mine' : ''}" style="--share:${pct}%">#${i + 1} ${{ Warrior: '⚔', Mage: '✦', Archer: '➶', Assassin: '⚡' }[a.role]} ${escape(a.name)} <b>${a.damage} · ${pct.toFixed(1)}%</b></div>`
                  })
                  .join('') +
                `<small>Damage　·　${clock(r.time)}　·　${Math.round(total / Math.max(1, r.time))} DPS</small>`
              : '')
          : ''),
    )
    write(
      'prize',
      !r.won
        ? ''
        : `<h2>${r.raid ? '✦ Raid Victory　' + clock(r.time) : '✦ Vault Cleared'}</h2>
   ${r.raid ? 'MVP　' + leaders : rarity[r.item] + ' class gear + 2 Dragon Shards'}
   <p>${r.reward ?? ''}</p>
   ${r.rolls.map((a) => escape(a.name) + ' ' + a.choice + ' ' + (a.dice || '')).join('　')}
   <div>${r.lootTime ? Math.ceil(r.lootTime) + 's　' + (r.rolls.some((a) => a.name === h.name) ? 'Rolling…' : ['Need', 'Greed', 'Pass'].map((k) => button(k, k)).join(' ')) : (r.winner || '') + ' ' + button('leave', 'Return to Sanctuary Haven')}</div>`,
    )
  }
  return { open, close, update, visible: () => !finder.hidden || !!el('spireResult').firstChild }
}
