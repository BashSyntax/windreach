import { jobName } from '../advancement.ts'
import { closeButton } from './close.ts'
import { roleIcon } from './icons.ts'
import { distance } from '../world/land.ts'
import type { Hero } from '../game.ts'
import type { Link } from '../link.ts'
import { maxHP } from '../game.ts'
import type { Request, Kind } from '../community.ts'

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
export function presenceView(self: Hero, riders: Hero[], names: string[]) {
  const live = new Map([self, ...riders].map((h) => [h.name, h]))
  const friends = [...names].sort((a, b) => Number(live.has(b)) - Number(live.has(a)) || a.localeCompare(b))
  return { live, friends }
}
export function rosterUI(
  link: Link,
  blocked: Set<string>,
  announce: (text: string) => void,
  talk: (name?: string) => void,
  signal: AbortSignal,
  context: (name: string, index: number) => void,
) {
  const app = document.getElementById('hud')!
  app.insertAdjacentHTML(
    'beforeend',
    `
 <section id="network" class="popup" hidden><header>Social ${closeButton('Close social', 'data-op="close"')}</header><div class="switches"></div><article></article></section><aside id="incoming"></aside>`,
  )
  const panel = document.getElementById('network')!,
    card = document.getElementById('incoming')!,
    button = document.getElementById('people')!,
    party = document.getElementById('party')!
  let tab = 'Party',
    last = ''
  const whisper = (name: string) => {
    panel.hidden = true
    talk(name)
  }
  const action = (op: string, title: string, name = '') =>
    '<button data-op="' + op + '" data-name="' + esc(name) + '">' + title + '</button>'
  function send(kind: Kind, to: string) {
    if (blocked.has(to)) return announce('Unblock this player first')
    link.social({ type: kind, to })
  }
  function respond(r: Request, reply: 'accept' | 'decline' | 'cancel') {
    link.social({
      type: r.kind === 'party_invite' ? 'party_invite_response' : 'friend_request_response',
      reply,
      id: r.id,
    })
  }
  function toggle() {
    panel.hidden = !panel.hidden
    last = ''
    update()
  }
  button.onclick = toggle
  const handler = (e: MouseEvent) => {
    const b = (e.target as Element).closest('button')
    if (!b) return
    const name = b.dataset.name!,
      op = b.dataset.op
    if (op === 'tab') {
      tab = name
      last = ''
      update()
    }
    if (op === 'close') toggle()
    if (op === 'friend') send('friend_request', name)
    if (op === 'trade') {
      panel.hidden = true
      link.transact({ type: 'trade', op: 'request', to: name })
    }
    if (op === 'info' || op === 'block') {
      panel.hidden = true
      context(name, op === 'info' ? 2 : 4)
    }
    if (op === 'chat') whisper(name)
    if (op === 'invite') send('party_invite', name)
    if (op === 'remove' || op === 'kick' || op === 'leave' || op === 'disband')
      link.social({ type: 'manage', op, to: name })
    const r = link.roster.pending.find((r) => r.id === name)
    if (r && (op === 'accept' || op === 'decline' || op === 'cancel')) respond(r, op)
  }
  card.onclick = panel.onclick = party.onclick = handler
  const key = 'windreach.partyHud'
  let x = 10,
    y = innerHeight < 500 ? 159 : 266,
    collapsed = false
  try {
    const pos = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (Number.isFinite(pos?.x) && Number.isFinite(pos?.y)) {
      x = pos.x
      y = pos.y
      collapsed = !!pos.collapsed
    }
  } catch {
    /* storage is optional */
  }
  party.innerHTML = '<header><span></span><button type="button"></button></header><section></section>'
  const handle = party.querySelector('header')!,
    toggleParty = handle.querySelector('button')!,
    rows = party.querySelector('section')!
  // A legal closest point is the requested coordinate or an obstacle edge on
  // each axis. Recompute only on drag, fold or a lane size change, never per tick.
  const obstacles = app.querySelectorAll<HTMLElement>(
    '#vitals,#questFrame,#guidance,#mapTools,#commands,#dock,#pad,#chat',
  )
  function place(save = false) {
    if (party.hidden || !party.offsetWidth) return
    const area = app.getBoundingClientRect()
    const { width, height } = party.getBoundingClientRect()
    const clampX = (v: number) => Math.max(area.left, Math.min(area.right - width, v))
    const clampY = (v: number) => Math.max(area.top, Math.min(area.bottom - height, v))
    const boxes = Array.from(obstacles, (el) => el.getBoundingClientRect()).filter(
      (b) => b.width && b.height,
    )
    const xs = [clampX(x)],
      ys = [clampY(y)]
    for (const b of boxes) {
      xs.push(clampX(b.left - width - 6), clampX(b.right + 6))
      ys.push(clampY(b.top - height - 6), clampY(b.bottom + 6))
    }
    let best = Infinity,
      left = xs[0],
      top = ys[0]
    for (const a of xs)
      for (const b of ys) {
        const d = (x - a) ** 2 + (y - b) ** 2
        if (
          d >= best ||
          boxes.some(
            (r) => a < r.right + 4 && a + width > r.left - 4 && b < r.bottom + 4 && b + height > r.top - 4,
          )
        )
          continue
        best = d
        left = a
        top = b
      }
    x = left
    y = top
    party.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'
    if (save)
      try {
        localStorage.setItem(key, JSON.stringify({ x, y, collapsed }))
      } catch {
        /* private browsing */
      }
  }
  function fold() {
    rows.hidden = collapsed
    party.classList.toggle('compact', collapsed)
    toggleParty.textContent = collapsed ? '▾' : '−'
    toggleParty.setAttribute('aria-label', collapsed ? 'Expand party' : 'Collapse party')
    toggleParty.setAttribute('aria-expanded', String(!collapsed))
  }
  fold()
  toggleParty.onclick = () => {
    collapsed = !collapsed
    fold()
    place(true)
  }
  let drag: { id: number; dx: number; dy: number } | undefined
  handle.onpointerdown = (e) => {
    if (e.button || drag || toggleParty.contains(e.target as Node)) return
    handle.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, dx: e.clientX - x, dy: e.clientY - y }
  }
  handle.onpointermove = (e) => {
    if (drag?.id !== e.pointerId) return
    x = e.clientX - drag.dx
    y = e.clientY - drag.dy
    place()
  }
  handle.onlostpointercapture = (e) => {
    if (drag?.id === e.pointerId) {
      drag = undefined
      place(true)
    }
  }
  const resize = new ResizeObserver(() => place())
  for (const el of [app, party, ...obstacles]) resize.observe(el)
  signal.addEventListener('abort', () => resize.disconnect(), { signal })
  function update() {
    const me = link.hero.name,
      { pending } = link.roster
    const riders = link.directory
    const { live, friends } = presenceView(link.hero, riders, link.roster.friends)
    const status = (name: string) => {
      const h = live.get(name)
      return h
        ? '<span class="liveDot">● Online</span> · Lv ' + h.level + ' · ' + esc(h.room || 'Windreach')
        : ' · Offline'
    }
    const members = link.roster.party.map((p) => {
      const h = live.get(p.name)
      return {
        ...p,
        expert: h?.advancedJobId ? jobName(h) : undefined,
        hp: h?.hp ?? 0,
        level: h?.level ?? p.level,
        maxHealth: h?.remoteMaxHP ?? p.maxHealth,
      }
    })
    for (const { request: r, reply } of link.notices.splice(0)) {
      const other = me === r.from ? r.to : r.from
      if (blocked.has(other) && !reply && me === r.to) {
        respond(r, 'decline')
        continue
      }
      const invite = r.kind === 'party_invite'
      if (!reply && r.to === me) document.getElementById('toast')!.hidden = true
      if (!reply && r.from === me)
        announce(
          invite
            ? 'Party invite sent to ' + other + '. Waiting for confirmation…'
            : 'Friend request sent to ' + other + '.',
        )
      if (reply)
        announce(
          reply === 'accept'
            ? (invite ? 'Party joined · ' : 'Friend added · ') + other
            : (invite ? 'Party invite ' : 'Friend request ') +
                { timeout: 'expired', cancel: 'cancelled', decline: 'declined' }[reply] +
                ' · ' +
                other,
        )
    }
    const incoming = pending.filter((r) => r.to === me && !blocked.has(r.from))

    const key = JSON.stringify([
      link.roster,
      members.map((m) => [m.name, m.expert, m.level, Math.ceil(m.hp), m.maxHealth]),
      tab,
      panel.hidden,
      riders.map((h) => [
        h.id,
        h.name,
        jobName(h),
        h.room,
        h.level,
        panel.hidden ? 0 : Math.round(distance(h, link.hero)),
        blocked.has(h.name),
      ]),
    ])
    if (key !== last) {
      last = key
      button.querySelector('b')!.textContent = incoming.length ? String(incoming.length) : ''
      const requestRow = (r: Request) =>
        '<div class="row"><strong>' +
        esc(r.from === me ? r.to : r.from) +
        '</strong><small>' +
        (r.kind === 'party_invite' ? 'Party invite' : 'Friend request') +
        (r.to === me ? ' · ' + r.role + ' Lv ' + r.level : ' · Sent') +
        '</small><div>' +
        (r.to === me
          ? action('accept', 'Accept', r.id) + action('decline', 'Decline', r.id)
          : action('cancel', 'Cancel', r.id)) +
        '</div><progress max="30000" data-exp="' +
        r.expires +
        '"></progress></div>'
      card.innerHTML = incoming.slice(0, 1).map(requestRow).join('')
      party.hidden = !members.length
      handle.querySelector('span')!.textContent = 'Party (' + members.length + ')'
      rows.innerHTML = members
        .map((p) => {
          const role = live.get(p.name)?.role ?? p.role
          const control =
            p.name === me
              ? action('leave', 'Leave')
              : members[0]?.name === me
                ? action('kick', 'Kick', p.name)
                : ''
          return (
            '<div>' +
            (role ? roleIcon(0, role) : '') +
            '<span>' +
            esc(p.name) +
            (p.expert ? '<small class="partyJob">' + p.expert + '</small>' : '') +
            (live.has(p.name) ? '' : ' · Offline') +
            '</span>' +
            control +
            '<progress value="' +
            p.hp +
            '" max="' +
            (p.maxHealth ?? maxHP(p.level)) +
            '"></progress></div>'
          )
        })
        .join('')
      if (!panel.hidden) {
        panel.querySelector('.switches')!.innerHTML = ['Party', 'Friends', 'Requests', 'Online']
          .map((t) =>
            action('tab', t, t).replace('<button', '<button class="' + (tab === t ? 'chosen' : '') + '"'),
          )
          .join('')
        const leader = members[0]?.name === me
        const invites = pending.filter((r) => r.from === me && r.kind === 'party_invite')
        panel.querySelector('article')!.innerHTML =
          tab === 'Online'
            ? riders
                .map(
                  (h) =>
                    '<div class="onlineRow"><strong>' +
                    esc(h.name) +
                    ' · ' +
                    jobName(h) +
                    '</strong><small>' +
                    status(h.name) +
                    ' · ' +
                    (h.room === link.hero.room
                      ? Math.round(distance(h, link.hero)) + ' m'
                      : 'Other instance') +
                    '</small><div>' +
                    (blocked.has(h.name)
                      ? ''
                      : (friends.includes(h.name) ? '' : action('friend', 'Add Friend', h.name)) +
                        action('invite', 'Invite', h.name) +
                        action('trade', 'Trade', h.name) +
                        action('chat', 'Whisper', h.name)) +
                    action('info', 'Info', h.name) +
                    action('block', blocked.has(h.name) ? 'Unblock' : 'Block', h.name) +
                    '</div></div>',
                )
                .join('') || '<p>No other riders connected.</p>'
            : tab === 'Party'
              ? members
                  .map(
                    (p) =>
                      '<div class="row">' +
                      esc(p.name) +
                      (p.expert ? ' · ' + p.expert : '') +
                      status(p.name) +
                      (leader && p.name !== me ? action('kick', 'Kick', p.name) : '') +
                      '<progress value="' +
                      p.hp +
                      '" max="' +
                      (p.maxHealth ?? maxHP(p.level)) +
                      '"></progress></div>',
                  )
                  .join('') +
                (members.length
                  ? action('leave', 'Leave party') + (leader ? action('disband', 'Disband') : '')
                  : '<p>Select a rider to invite them.</p>') +
                invites.map(requestRow).join('')
              : tab === 'Friends'
                ? friends
                    .map(
                      (n) =>
                        '<div class="row">' +
                        esc(n) +
                        status(n) +
                        (live.has(n)
                          ? '<div>' + action('chat', 'Whisper', n) + action('invite', 'Invite', n)
                          : '<div>') +
                        action('remove', 'Remove', n) +
                        '</div></div>',
                    )
                    .join('') || '<p>No confirmed friends yet.</p>'
                : pending.map(requestRow).join('') || '<p>No pending requests.</p>'
      }
    }
    for (const el of document.querySelectorAll<HTMLProgressElement>('[data-exp]'))
      el.value = Math.max(0, Number(el.dataset.exp) - Date.now())
  }
  return { toggle, update, send, respond, whisper, panel }
}
