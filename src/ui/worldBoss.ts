import type { Link } from '../link.ts'
import type { Effect, Hero } from '../game.ts'
import { portals } from '../encounters.ts'
import { arenaRadius, distance, nest, type Point } from '../world/land.ts'
import { ranked, type Boss, type Packet, type Score } from '../socialPlay.ts'
import { closeButton } from './close.ts'

function rows(scores: Score[], id: string) {
  return ranked(scores)
    .map((s, i) => {
      if (i >= 5 && s.id !== id) return ''
      const name = s.name.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      return `<div class="${s.id === id ? 'mine' : ''}" style="--share:${s.share}%"><span>#${i + 1} ${{ Warrior: '⚔', Mage: '✦', Archer: '➶', Assassin: '⚡' }[s.role]} ${name}</span><b>${s.damage} · ${s.share.toFixed(1)}%</b></div>`
    })
    .join('')
}
export function worldBoss(link: Link, travel: (p: Point, label: string) => void, chime: () => void) {
  const get = (s: string) => document.getElementById(s)!
  const alert = get('realmCall')
  get('hud').insertAdjacentHTML(
    'beforeend',
    '<aside id="bossMeter" hidden><button></button><section></section></aside><aside hidden id="bossResult"></aside>',
  )
  const meter = get('bossMeter'),
    button = meter.querySelector('button')!,
    panel = meter.querySelector('section')!,
    result = get('bossResult')
  const narrow = matchMedia('(max-width:575px)')
  const dock = () => {
    if (narrow.matches) get('guidance').prepend(meter)
    else get('hud').append(meter)
  }
  dock()
  let folded = matchMedia('(max-width:950px),(max-height:540px)').matches
  button.onclick = () => {
    folded = !folded
  }
  const totals = new Map<string, Score>(),
    lastAlert = new Map<string, number>()
  let until = 0,
    hide = 0,
    live = false,
    soon = false,
    dead = false,
    next = 0,
    sent = 0,
    previous = 0,
    raid = '',
    won = false,
    lastHit = 0,
    lastRender = '',
    lastRefresh = 0
  function show(boss: Boss, spawn: boolean, local: boolean) {
    const now = Date.now(),
      key = boss + spawn
    if ((lastAlert.get(key) ?? 0) > now - 30000) return
    lastAlert.set(key, now)
    if (local) link.broadcast({ type: 'boss_alert', boss, live: spawn })
    if (link.hero.room) return
    until = now + 11000
    alert.innerHTML = `<strong>◆ WORLD BOSS ${spawn ? 'SPAWNED!' : 'AWAKENING'} · ${boss.toUpperCase()}${spawn ? '' : boss === 'Titan' ? ' · 0:55' : ' · 2:00'}</strong><div><button data-route-boss>Navigate</button>${spawn && boss === 'Ignis' ? '<button data-expedition="raid">Join raid</button>' : ''}${closeButton('Dismiss world boss alert')}</div>`
    alert.querySelector<HTMLButtonElement>('[data-route-boss]')!.onclick = () => {
      travel(boss === 'Titan' ? nest : portals[1], boss === 'Titan' ? 'Titan’s Sanctum' : 'Raid Herald')
      alert.replaceChildren()
    }
    alert.querySelector<HTMLButtonElement>('.wr-close-btn')!.onclick = () => alert.replaceChildren()
    chime()
  }
  function finish(scores: Score[]) {
    if (!scores.some((s) => s.damage)) return
    result.innerHTML =
      '<strong>WORLD BOSS DEFEATED — TOP CONTRIBUTORS</strong><section>' +
      rows(scores, link.hero.id) +
      '</section><button>OK</button>'
    result.hidden = false
    hide = Date.now() + 9000
    result.querySelector('button')!.onclick = () => (result.hidden = true)
  }
  return {
    receive(h: Hero, p: Packet) {
      if (
        p.type === 'boss_alert' &&
        (p.boss === 'Ignis' || p.boss === 'Titan') &&
        typeof p.live === 'boolean'
      )
        show(p.boss, p.live, false)
      if (
        p.type === 'boss_damage' &&
        p.boss === 'Titan' &&
        p.round === 'm40' &&
        !h.room &&
        distance(h, nest) < arenaRadius + 8 &&
        Number.isSafeInteger(p.total) &&
        p.total > 0 &&
        p.total <= 1000000
      ) {
        totals.set(h.id, { id: h.id, name: h.name, role: h.role, damage: p.total })
        lastHit = Date.now()
      }
    },
    event(e: Effect) {
      const h = link.hero
      if (e.actor !== h.id || !e.damageOnly || !e.amount || e.target !== 'm40' || h.room) return
      const damage = (totals.get(h.id)?.damage ?? 0) + Math.min(e.amount, previous || e.amount)
      previous = Math.max(0, previous - e.amount)
      totals.set(h.id, { id: h.id, name: h.name, role: h.role, damage })
      lastHit = Date.now()
    },
    tick() {
      if (narrow.matches !== (meter.parentElement === get('guidance'))) dock()
      const now = Date.now(),
        h = link.hero,
        s = link.state.encounters,
        r = s?.room
      if (now > until || r || s?.check) {
        if (alert.childElementCount) alert.replaceChildren()
      }
      if (now > hide && !result.hidden) result.hidden = true
      if (s) {
        if (s.live && !live) show('Ignis', true, true)
        const close = !s.live && s.next <= 120 && s.next > 0
        if (close && !soon) show('Ignis', false, true)
        live = s.live
        soon = close
      }
      if (r?.raid) {
        if (raid !== r.id) {
          raid = r.id
          won = false
        }
        if (r.won && !won) finish(r.scores)
        won = r.won
      }
      const titan = link.state.foes.find((f) => f.boss)
      if (!titan || r) {
        if (!meter.hidden) meter.hidden = true
        return
      }
      previous = titan.hp
      if (!titan.hp && !dead) {
        dead = true
        show('Titan', false, true)
        if (distance(h, nest) <= arenaRadius || totals.has(h.id)) finish([...totals.values()])
      }
      if (titan.hp && dead) {
        dead = false
        totals.clear()
        sent = 0
        show('Titan', true, true)
      }
      if (!dead && totals.size && titan.hp === titan.max && now - lastHit > 4000) {
        totals.clear()
        sent = 0
      }
      const mine = totals.get(h.id)?.damage
      if (mine && mine !== sent && now >= next) {
        link.broadcast({ type: 'boss_damage', boss: 'Titan', round: titan.id, total: mine })
        sent = mine
        next = now + 1000
      }
      const hidden = dead || (!mine && distance(h, nest) > arenaRadius)
      if (meter.hidden !== hidden) meter.hidden = hidden
      if (meter.hidden) return
      if (panel.hidden !== folded || !button.textContent) {
        button.textContent = 'Boss Contribution ' + (folded ? '+' : '−')
        panel.hidden = folded
      }
      if (now - lastRefresh < 100) return
      lastRefresh = now
      if (!folded) {
        const markup = rows([...totals.values()], h.id) || '<small>Waiting for the first hit</small>'
        if (lastRender !== markup) panel.innerHTML = lastRender = markup
      }
    },
  }
}
