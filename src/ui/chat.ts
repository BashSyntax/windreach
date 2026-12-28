import type { Link } from '../link.ts'

export function chatPanel(link: Link, open: () => void, notify: (text: string) => void) {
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
  let lane = 'All',
    peer = '',
    last = '',
    unread = 0
  function refresh() {
    for (const b of tabs.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.lane === lane))
    for (const badge of badges) {
      badge.hidden = !unread
      badge.textContent = String(unread)
    }
    for (const row of feed.querySelectorAll('p'))
      row.hidden = lane !== 'All' && row.dataset.channel !== lane
    target.hidden = lane !== 'Whisper' || !peer
    target.textContent = 'To: ' + peer + ' ×'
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
    input.focus()
  }
  function whisper(name: string) {
    select('Whisper', name)
    open()
  }
  function receive(m: Link['chat'][number]) {
    const row = document.createElement('p'),
      channel = m.lane ?? 'Global',
      out = m.name === link.hero.name
    row.dataset.channel = channel
    const author = document.createElement('b')
    let text = m.text
    if (m.lane === 'Whisper' && m.peer) {
      const name = m.peer
      text = text.replace(/^\[Whisper\] /, '')
      author.textContent = '[' + (out ? 'To ' : 'From ') + name + ']:'
      author.onclick = () => whisper(name)
      if (!out) {
        last = name
        if (input.hidden || lane !== 'Whisper') {
          unread++
          notify('Whisper from ' + name)
        } else if (!peer) peer = name
      }
    } else author.textContent = (channel === 'Party' ? '[Party] ' : '') + m.name + ':'
    row.append(author, document.createTextNode(' ' + text))
    feed.append(row)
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
      refresh()
    },
  }
}
