import type { Link } from '../link.ts'
import { maxHP } from '../game.ts'
import type { Request, Kind } from '../community.ts'

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
export function rosterUI(
  link: Link,
  blocked: Set<string>,
  announce: (text: string) => void,
  talk: () => void,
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
    talk()
    ;(document.getElementById('entry') as HTMLInputElement).value = '/w ' + name + ' '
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
      { pending, friends, party: members, online } = link.roster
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
    const key = JSON.stringify([link.roster, tab, panel.hidden])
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
                '<progress value="' +
                p.hp +
                '" max="' +
                (p.maxHealth ?? maxHP(p.level)) +
                '"></progress></div>',
            )
            .join('')
        : ''
      if (!panel.hidden) {
        panel.querySelector('.switches')!.innerHTML = ['Party', 'Friends', 'Requests']
          .map((t) =>
            action('tab', t, t).replace('<button', '<button class="' + (tab === t ? 'chosen' : '') + '"'),
          )
          .join('')
        const leader = members[0]?.name === me
        const invites = pending.filter((r) => r.from === me && r.kind === 'party_invite')
        panel.querySelector('article')!.innerHTML =
          tab === 'Party'
            ? members
                .map(
                  (p) =>
                    '<div class="row">' +
                    esc(p.name) +
                    ' · Lv ' +
                    p.level +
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
                      (online.includes(n)
                        ? ' · Online<div>' + action('chat', 'Whisper', n) + action('invite', 'Invite', n)
                        : ' · Offline<div>') +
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
