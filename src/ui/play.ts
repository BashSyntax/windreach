import './play.css'
import { Duel } from '../duel.ts'
import { emotes, type Emote } from '../socialPlay.ts'
import type { Link } from '../link.ts'
import type { createView } from '../world/view.ts'
import type { Point } from '../world/land.ts'
import type { AudioEngine } from '../audio/audioEngine.ts'
import { peerInspect } from './peerInspect.ts'
import { worldBoss } from './worldBoss.ts'

export function socialPlay(
  link: Link,
  view: ReturnType<typeof createView>,
  signal: AbortSignal,
  notify: (m: string) => void,
  travel: (p: Point, name: string) => void,
  audio: AudioEngine,
  blocked: Set<string>,
) {
  const inspect = peerInspect(link, signal),
    duel = new Duel(link, notify),
    boss = worldBoss(link, travel, () => audio.play('quest'))
  const get = (id: string) => document.getElementById(id)!
  get('talk').insertAdjacentHTML(
    'beforebegin',
    `<div id="emotes"><button id="emoteKey" aria-label="Emotes" aria-expanded="false"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 4A10 10 0 1 0 24 14M10 12v1m7-1v1M9 17q5 6 10 0M22 2v8m-4-4h8"/></svg></button><section hidden>${emotes.map((e, i) => `<button data-emote="${e}"><span>${['☀', '◇', '✦', '♫'][i]}</span>${e}</button>`).join('')}</section></div>`,
  )
  const group = get('emotes'),
    picker = group.querySelector('section')!,
    key = get('emoteKey')
  get('guidance').insertAdjacentHTML('afterbegin', '<aside id="duelHud" hidden></aside>')
  const box = get('duelHud')
  get('target').after(box)
  const pick = (show = false) => {
    picker.hidden = !show
    key.setAttribute('aria-expanded', String(show))
  }
  key.onclick = () => pick(!!picker.hidden)
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!group.contains(e.target as Node)) pick()
    },
    { signal, capture: true },
  )
  function stop() {
    if (view.poses.delete(link.hero.id)) link.broadcast({ type: 'emote_stop' })
    delete group.dataset.playing
  }
  function pose(id: string, name: Emote, start: number) {
    view.poses.set(id, { name, start })
  }
  function emote(name: Emote) {
    pick()
    const h = link.hero
    if (h.flying || h.riding >= 0) return notify('Dismount to use emotes')
    if (duel.match || h.downed) return
    if (view.poses.get(h.id)?.name === name) return stop()
    const start = Date.now()
    pose(h.id, name, start)
    group.dataset.playing = name
    link.broadcast({ type: 'emote_play', name, start })
    if (name === 'Wave') notify('✧ ' + h.name + ' waves')
  }
  for (const b of picker.querySelectorAll('button')) b.onclick = () => emote(b.dataset.emote as Emote)
  const last = new Map<string, number>()
  link.onPlay = (h, p) => {
    if (blocked.has(h.name) || h.entityKind !== 'player' || h.id === link.hero.id) return
    if (p.type === 'emote_stop') view.poses.delete(h.id)
    else if (p.type === 'emote_play') {
      if (
        emotes.includes(p.name) &&
        Number.isFinite(p.start) &&
        h.riding < 0 &&
        !h.flying &&
        Math.abs(p.start - Date.now()) < 10000
      )
        pose(h.id, p.name, Math.min(p.start, Date.now()))
    } else if (p.type === 'inspect_req' || p.type === 'inspect_res') {
      if (p.type === 'inspect_req') {
        if (Date.now() - (last.get(h.id) ?? 0) < 500) return
        last.set(h.id, Date.now())
      }
      inspect.receive(h, p)
    } else if (p.type === 'boss_damage' || p.type === 'boss_alert') boss.receive(h, p)
    else duel.receive(h, p)
  }
  link.intercept = (action, lock) => {
    if (typeof action === 'number' || action === 'mountSkill') stop()
    if (!duel.match) return false
    if (action === 6 && lock === 'duel-dismount') return false
    if (typeof action === 'number') {
      duel.attack(action)
      return true
    }
    return action === 'mountSkill' || action === 'encounter'
  }
  const leave = () => {
    duel.forfeit()
    stop()
  }
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) leave()
    },
    { signal, capture: true },
  )
  window.addEventListener('pagehide', leave, { signal })
  signal.addEventListener('abort', () => {
    link.intercept = link.onPlay = undefined
    view.poses.clear()
  })
  box.onclick = (e) => {
    const op = (e.target as Element).closest('button')?.dataset.duel
    if (op === 'accept') duel.answer(true)
    if (op === 'decline') duel.answer(false)
    if (op === 'forfeit') duel.forfeit()
  }
  let current = '',
    count = ''
  const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const btn = (op: string, label: string) => `<button data-duel="${op}">${label}</button>`
  function update() {
    const me = link.hero,
      now = Date.now()
    if (link.needsReload) leave()
    for (const [id, pose] of view.poses) {
      const h = id === me.id ? me : link.state.heroes.find((v) => v.id === id)
      if (
        !h ||
        h.riding >= 0 ||
        h.flying ||
        (id === me.id && (link.motion.x || link.motion.z || link.motion.lift || Math.abs(h.vy) > 0.3)) ||
        (['Wave', 'Cheer'].includes(pose.name) && now - pose.start >= 2200)
      ) {
        if (id === me.id) stop()
        else view.poses.delete(id)
      }
    }
    duel.tick()
    const m = duel.match,
      p = duel.pending,
      r = duel.result
    view.ring.show(m?.center)
    let html = ''
    if (m) {
      if (view.poses.has(me.id)) stop()
      const t = m.start - now,
        clock = t > 0 ? String(Math.ceil(t / 1000)) : t > -1000 ? 'FIGHT!' : 'Friendly Duel'
      if (clock !== count) {
        count = clock
        audio.play(clock === 'FIGHT!' ? 'quest' : 'click')
      }
      html = `<strong>${duel.warning ? 'Return to Duel Arena: ' + duel.warning + 's' : clock}</strong><section>${m.players.map((f) => `<div style="--share:${Math.min(100, (f.hp * 100) / f.data.stats.hp)}%">${esc(f.data.characterName)} <b>${f.hp} HP</b></div>`).join('')}</section>${btn('forfeit', 'Forfeit')}`
    } else if (p) {
      html = `<strong>Duel Challenge · ${Math.ceil((p.until - now) / 1000)}s</strong><p>${p.incoming && !p.accepted ? esc(p.peer.name) + ' (Lv ' + p.peer.level + ' ' + p.peer.role + ') challenges you to a Friendly Duel!' : 'Waiting for ' + esc(p.peer.name) + '…'}</p>${p.incoming && !p.accepted ? btn('accept', 'Accept') : ''}${btn('decline', p.incoming ? 'Decline' : 'Cancel')}`
    } else if (r && now < r.until)
      html =
        '<strong>' +
        (me.name === r.winner ? 'DUEL VICTORY' : 'DUEL COMPLETE') +
        '</strong><p>' +
        esc(r.winner) +
        ' wins!</p>'
    if (current !== html && !box.querySelector(':active')) {
      current = html
      box.innerHTML = html
      box.hidden = !html
      if (html.includes('DUEL VICTORY')) audio.play('level')
    }
    boss.tick()
  }
  return {
    inspect,
    duel,
    boss,
    update,
    slash(text: string) {
      const name = emotes.find((e) => '/' + e.toLowerCase() === text.toLowerCase())
      if (name) emote(name)
      return !!name
    },
  }
}
