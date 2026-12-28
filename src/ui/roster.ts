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
  context: (name: string, index: number) => void,
) {
  const app = document.getElementById('hud')!
  app.insertAdjacentHTML(
    'beforeend',
    `
 <section id="network" class="popup" hidden><header>Social <button data-op="close">×</button></header><div class="switches"></div><article></article></section><aside id="incoming"></aside>`,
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
    if (op === 'remove' || op === 'kick' || op === 'leave' || op === 'disband' || op === 'simulate')
      link.social({ type: 'manage', op, to: name })
    const r = link.roster.pending.find((r) => r.id === name)
    if (r && (op === 'accept' || op === 'decline' || op === 'cancel')) respond(r, op)
  }
  card.onclick = panel.onclick = handler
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
      return { ...p, hp: h?.hp ?? 0, level: h?.level ?? p.level, maxHealth: h?.remoteMaxHP ?? p.maxHealth }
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
      members.map((m) => [m.name, m.level, Math.ceil(m.hp), m.maxHealth]),
      tab,
      panel.hidden,
      riders.map((h) => [
        h.id,
        h.name,
        h.role,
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
      party.innerHTML = members.length
        ? 'Party' +
          members
            .map(
              (p) =>
                '<div>' +
                esc(p.name) +
                (live.has(p.name) ? ' <span class="liveDot">●</span> Lv ' + p.level : ' · Offline') +
                '<progress value="' +
                p.hp +
                '" max="' +
                (p.maxHealth ?? maxHP(p.level)) +
                '"></progress></div>',
            )
            .join('')
        : ''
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
                    h.role +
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
                : (pending.map(requestRow).join('') || '<p>No pending requests.</p>') +
                  action('simulate', 'Simulate incoming request')
      }
    }
    for (const el of document.querySelectorAll<HTMLProgressElement>('[data-exp]'))
      el.value = Math.max(0, Number(el.dataset.exp) - Date.now())
  }
  return { toggle, update, send, respond, whisper, panel }
}
