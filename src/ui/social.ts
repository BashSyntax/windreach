import { jobName } from '../advancement.ts'
import { socialPlay } from './play.ts'
import type { AudioEngine } from '../audio/audioEngine.ts'
import type { Point } from '../world/land.ts'
import { closeButton } from './close.ts'
import { tradeUI } from './trade.ts'
import { rosterUI } from './roster.ts'
import type { Link } from '../link.ts'
import type { createView } from '../world/view.ts'
import { distance } from '../world/land.ts'
import { derived, itemName } from '../progression.ts'

import { icon } from './icons.ts'

export function socialUI(
  link: Link,
  view: ReturnType<typeof createView>,
  talk: (name?: string) => void,
  signal: AbortSignal,
  travel: (p: Point, name: string) => void,
  audio: AudioEngine,
) {
  const app = document.getElementById('hud')!
  app.insertAdjacentHTML(
    'beforeend',
    `<section id="social" hidden></section><button id="toast" hidden></button><aside id="party" hidden></aside>
 <dialog id="inspection">${closeButton('Close inspection')}<article></article></dialog>`,
  )
  const get = (id: string) => document.getElementById(id)!
  const menu = get('social'),
    toast = get('toast'),
    info = get('inspection') as HTMLDialogElement
  const frame = get('target')
  frame.innerHTML =
    '<header><b></b><strong></strong><small></small></header><div><i></i><i></i></div><footer></footer>'
  const blockKey = link.cloud ? 'blocked:' + link.cloud.selected!.token : 'blocked'
  const blocked = new Set<string>(JSON.parse(localStorage[blockKey] || '[]'))
  let timer = 0,
    last = ''
  function announce(text: string, undo?: () => void) {
    clearTimeout(timer)
    toast.hidden = false
    toast.textContent = text + (undo ? '　Undo' : '')
    toast.onclick = () => {
      undo?.()
      toast.hidden = true
    }
    timer = window.setTimeout(() => (toast.hidden = true), 3700)
  }
  const play = socialPlay(link, view, signal, announce, travel, audio, blocked)
  const trade = tradeUI(link, announce, signal)
  const network = rosterUI(link, blocked, announce, talk, signal, (name, index) => {
    const p = link.directory.find((h) => h.name === name)
    if (p) {
      open(0, 0, p)
      menu.querySelector<HTMLButtonElement>('[data-social="' + index + '"]')?.click()
      close()
    }
  })
  get('guidance').insertBefore(toast, get('notifications'))
  get('guidance').insertBefore(get('incoming'), toast)
  let refresh: (() => void) | undefined,
    lastRoster = ''
  function close() {
    refresh = undefined
    menu.hidden = true
    menu.onclick = null
  }
  function open(x: number, y: number, p = view.world.target()) {
    if (!p || !('name' in p) || p.entityKind !== 'player') return close()
    const name = p.name
    const real = !p.id.startsWith('guide') && link.directory.some((h) => h.id === p.id)
    const render = () => {
      const pending = link.roster.pending.filter((r) => r.to === name)
      const rows = [
        link.roster.friends.includes(name)
          ? 'Remove Friend'
          : pending.some((r) => r.kind === 'friend_request')
            ? 'Request Sent · Cancel'
            : 'Add Friend',
        link.roster.party.some((m) => m.name === name)
          ? 'In Party'
          : pending.some((r) => r.kind === 'party_invite')
            ? 'Invite Pending…'
            : 'Invite',
        'Info',
        'Whisper',
        blocked.has(name) ? 'Unblock' : 'Block',
        ...(!blocked.has(name) && !p.id.startsWith('guide') ? ['Trade'] : []),
        ...(real && !blocked.has(name) ? ['Inspect', 'Duel'] : []),
      ]
      menu.innerHTML =
        '<header><strong></strong><small></small></header>' +
        rows
          .map(
            (row, i) =>
              `<button data-social="${i}"${row === 'Duel' ? ' title="Challenge to Duel"' : ''}${row === 'Duel' && !play.duel.can(p) ? ' disabled aria-disabled="true"' : ''}>` +
              icon((['sun', 'up', 'book', 'chat', 'close', 'party', 'eye', 'shield'] as const)[i]) +
              row +
              '</button>',
          )
          .join('')
      menu.querySelector('strong')!.textContent = name
      menu.querySelector('small')!.textContent =
        jobName(p) + '  ·  Lv. ' + p.level + (blocked.has(name) ? '  ·  BLOCKED' : '')
      menu.hidden = false
      menu.style.left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 8, x + 10)) + 'px'
      menu.style.top = Math.max(6, Math.min(innerHeight - menu.offsetHeight - 8, y + 8)) + 'px'
    }
    refresh = render
    render()
    menu.onclick = (e) => {
      const action = (e.target as Element).closest('button')?.dataset.social
      if (action === '0' || action === '1') {
        const kind = action === '0' ? 'friend_request' : 'party_invite'
        const pending = link.roster.pending.find((r) => r.to === name && r.kind === kind)
        if (pending) {
          if (action === '0') network.respond(pending, 'cancel')
          return
        }
        if (action === '0' && link.roster.friends.includes(name))
          link.social({ type: 'manage', op: 'remove', to: name })
        else network.send(kind, name)
        return
      }
      if (action === '4') {
        const toggle = () => {
          if (blocked.has(name)) blocked.delete(name)
          else blocked.add(name)
          localStorage[blockKey] = JSON.stringify([...blocked])
          if (link.cloud)
            void link.cloud.block(name, blocked.has(name)).catch(() => announce('Block list not synced'))
          if (blocked.has(name))
            for (const row of get('messages').querySelectorAll('p'))
              if (row.querySelector('b')?.textContent === name) row.remove()
          refresh?.()
        }
        toggle()
        announce(name + (blocked.has(name) ? ' blocked' : ' unblocked'), toggle)
        return
      }
      close()
      if (action === '6' && real) play.inspect.open(p)
      if (action === '7' && real) play.duel.challenge(p)
      if (action === '5') link.transact({ type: 'trade', op: 'request', to: name })
      if (action === '2') {
        const article = info.querySelector('article')!
        article.innerHTML =
          '<h2></h2><p>' +
          jobName(p) +
          ' · Level ' +
          p.level +
          ' · Online</p><hr><p>' +
          (p.growth.gear
            .filter((i) => i.worn)
            .map((i) => itemName(i, p.role) + ' +' + i.plus)
            .join(' · ') || 'No equipment') +
          '</p><hr><p>Attack ' +
          derived(p).atk +
          '　 HP ' +
          Math.ceil(p.hp) +
          ' / ' +
          (p.remoteMaxHP ?? derived(p).hp) +
          '</p><p>Defense bonus ' +
          (p.roar ? 25 : 0) +
          '%</p>'
        article.querySelector('h2')!.textContent = name
        info.showModal()
      }
      if (action === '3') {
        talk(name)
      }
    }
  }
  info.querySelector('button')!.onclick = () => info.close()
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!menu.contains(e.target as Node)) close()
    },
    { signal },
  )
  function update() {
    trade()
    network.update()
    const key = JSON.stringify(link.roster)
    if (key !== lastRoster) {
      refresh?.()
      lastRoster = key
    }
    const p = view.world.target()
    frame.hidden = !p
    if (!p) {
      last = ''
      close()
      return
    }
    const signature = [
      p.id,
      p.level,
      p.hp,
      Math.round(distance(link.hero, p)),
      'name' in p ? [p.remoteMaxHP, p.advancedJobId] : [p.max, !!p.stun, !!p.warning, !!p.stagger],
    ].join()
    if (frame.dataset.target === signature && last === p.id) return
    frame.dataset.target = signature
    const friendly = 'name' in p
    frame.classList.toggle('friendly', friendly)
    frame.classList.toggle('boss', !friendly && !!p.boss)
    frame.classList.toggle('elite', !friendly && p.level === 6 && !p.boss)
    frame.querySelector('b')!.textContent = 'Lv ' + p.level
    frame.querySelector('strong')!.textContent = friendly ? p.name : p.kind
    frame.querySelector('small')!.textContent = friendly
      ? jobName(p)
      : p.boss
        ? 'World Boss'
        : p.level === 6
          ? 'Elite'
          : 'Normal'
    const max = friendly ? (p.remoteMaxHP ?? derived(p).hp) : p.max
    frame.querySelectorAll('i').forEach((el) => {
      el.style.transitionDuration = last === p.id ? '' : '0s'
      el.style.width = (100 * p.hp) / max + '%'
    })
    frame.querySelector('footer')!.textContent =
      Math.ceil(p.hp) +
      ' / ' +
      max +
      ' HP　' +
      Math.round(distance(link.hero, p)) +
      ' m' +
      (!friendly && p.stun
        ? '　✦ Stunned'
        : !friendly && p.warning
          ? '　⚠ Incoming'
          : !friendly && p.stagger
            ? '　◆ Staggered'
            : '')
    last = p.id
  }
  return {
    play,
    open,
    close,
    update,
    blocked,
    network,
    inspecting: () => play.inspect.dialog.open || info.open || !!document.querySelector('#trade[open]'),
    escape() {
      if (play.inspect.dialog.open) {
        play.inspect.dialog.close()
        return true
      }
      if (!network.panel.hidden) {
        network.toggle()
        return true
      }
      if (info.open) {
        info.close()
        return true
      }
      if (!menu.hidden || link.selected || view.world.nav.destination) {
        close()
        view.world.clear()
        view.world.nav.cancel()
        return true
      }
      return false
    },
  }
}
