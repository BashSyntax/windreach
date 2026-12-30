import { closeIcon } from './close.ts'
import type { Link } from '../link.ts'

export function chatPanel(link: Link, open: () => void, notify: (text: string) => void, chime: () => void) {
  const root = document.getElementById('chat')!,
    feed = document.getElementById('messages')!,
    input = document.getElementById('entry') as HTMLInputElement
  const tabs = document.createElement('nav'),
    target = document.createElement('button')
  tabs.innerHTML = ['All', 'Global', 'Party', 'Whisper']
    .map((c) => '<button data-lane="' + c + '">' + c + '</button>')
    .join('')
  root.prepend(tabs)
  target.id = 'recipient'
  target.type = 'button'
  target.hidden = true
  input.before(target)
  const badges = [document.getElementById('talk')!, tabs.lastElementChild!].map((el) =>
    el.appendChild(document.createElement('sup')),
  )
  const partyBadge = tabs.querySelector('[data-lane=Party]')!.appendChild(document.createElement('sup'))
  let partyUnread = 0
  let lane = 'All',
    peer = '',
    last = '',
    unread = 0
  function refresh() {
    for (const b of tabs.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.lane === lane))
    for (const [badge, count] of [
      [badges[0], unread + partyUnread],
      [badges[1], unread],
      [partyBadge, partyUnread],
    ] as const) {
      badge.hidden = !count
      badge.textContent = String(count)
    }
    for (const row of feed.querySelectorAll('p'))
      row.hidden = lane !== 'All' && row.dataset.channel !== lane
    target.hidden = lane !== 'Whisper' || !peer
    target.textContent = 'To: ' + peer
    target.setAttribute('aria-label', 'Clear recipient ' + peer)
    target.insertAdjacentHTML('beforeend', closeIcon)
    input.placeholder =
      lane === 'Whisper'
        ? peer
          ? 'Whisper…'
          : '/w Name message'
        : lane === 'Party'
          ? 'Message party…'
          : 'Message the realm…'
    feed.scrollTop = feed.scrollHeight
  }
  function select(channel: string, name = '') {
    lane = channel
    if (lane === 'Party') partyUnread = 0
    if (lane === 'Whisper') {
      peer = name || last || peer
      unread = 0
    }
    refresh()
  }
  tabs.onclick = (e) => {
    const c = (e.target as Element).closest('button')?.dataset.lane
    if (c) {
      select(c)
      open()
    }
  }
  target.onclick = () => {
    peer = ''
    select('All')
    open()
  }
  function whisper(name: string) {
    select('Whisper', name)
    open()
  }
  function receive(m: Link['chat'][number]) {
    const previous = m.key
      ? Array.from(feed.querySelectorAll('p')).find((p) => p.dataset.key === m.key)
      : undefined
    const row = previous ?? document.createElement('p'),
      channel = m.lane ?? 'Global',
      out = m.name === link.hero.name
    row.replaceChildren()
    if (m.key) row.dataset.key = m.key
    row.dataset.channel = channel
    const author = document.createElement('b')
    let text = m.text
    if (m.lane === 'Whisper' && m.peer) {
      const name = m.peer
      text = text.replace(/^\[Whisper\] /, '')
      author.textContent = m.delivery
        ? name + ' · ' + m.delivery
        : '[' + (out ? 'To ' : 'From ') + name + ']:'
      author.onclick = () => whisper(name)
      if (!out) {
        last = name
        chime()
        if (input.hidden || lane !== 'Whisper') {
          unread++
          notify('Whisper from ' + name + ' · ' + text.slice(0, 56))
        } else if (!peer) peer = name
      }
    } else {
      author.textContent =
        (channel === 'Party' ? '[Party] ' : '') + m.name + ':' + (m.delivery ? ' ' + m.delivery : '')
      if (channel === 'Party' && !out && !previous) {
        chime()
        if (input.hidden || lane !== 'Party') partyUnread++
      }
    }
    row.append(author, document.createTextNode(' ' + text))
    if (m.delivery && m.delivery !== 'Sending…') {
      const retry = document.createElement('button')
      retry.type = 'button'
      retry.textContent = 'Failed · Tap to retry'
      retry.onclick = () =>
        link.say(channel === 'Party' ? '/p ' + text : '/w ' + m.peer + ' ' + text, m.key)
      row.append(retry)
    }
    if (!previous) feed.append(row)
    if (feed.childElementCount > 80) feed.firstChild?.remove()
    refresh()
  }
  function send(text: string) {
    const reply = /^\/r\s+(.+)/i.exec(text)
    const direct = /^\/w\s+(\w+)\s+(.+)/i.exec(text)
    if (reply || direct) {
      const name = direct?.[1] ?? last
      if (!name) {
        notify('No recent whisper')
        return false
      }
      select('Whisper', name)
      link.say('/w ' + name + ' ' + (direct?.[2] ?? reply![1]))
    } else if (/^\/(w|r|p)\b/i.test(text) && !/^\/p .+/i.test(text)) {
      notify('Use /w Name message, /r message or /p message')
      return false
    } else if (/^\/p /i.test(text)) {
      select('Party')
      link.say(text)
    } else if (lane === 'Whisper' && !text.startsWith('/')) {
      if (!peer) {
        notify('Choose a rider or use /w Name message')
        return false
      }
      link.say('/w ' + peer + ' ' + text)
    } else link.say(lane === 'Party' && !text.startsWith('/') ? '/p ' + text : text)
    return true
  }
  refresh()
  return {
    send,
    receive,
    whisper,
    opened() {
      if (lane === 'Whisper') unread = 0
      if (lane === 'Party') partyUnread = 0
      refresh()
    },
  }
}
