import { calendar, periods, ready, stories, tasks, payout, type Period, type Journal } from '../journal.ts'
import type { Hero } from '../game.ts'

const verbs = {
  kills: 'Foes defeated',
  gold: 'Gold looted',
  pickup: 'Loot pickups',
  gather: 'Crystals gathered',
  daily: 'Daily claims',
  weekly: 'Weekly claims',
  elites: 'Elite victories',
  archon: 'Archon',
}
export function claimable(j: Journal) {
  return periods.reduce((n, k) => n + tasks(k, j[k].level).filter((_, i) => ready(j[k], k, i)).length, 0)
}
export function book(host: HTMLElement) {
  const main = document.createElement('section')
  main.append(...host.childNodes)
  host.innerHTML =
    '<div role="group" aria-label="Quest periods" class="cycles">' +
    ['Main', ...periods].map((k) => '<button data-cycle="' + k + '">' + k + '</button>').join('') +
    '</div><section class="contracts"></section>'
  host.append(main)
  const cards = host.querySelector<HTMLElement>('.contracts')!
  let lastSecond = -1
  let tab: Period | 'Main' = 'Main',
    key = ''
  for (const b of host.querySelectorAll<HTMLButtonElement>('[data-cycle]'))
    b.onclick = () => {
      tab = b.dataset.cycle as typeof tab
      key = ''
    }
  return (h: Hero) => {
    const j = h.journal
    if (!j) return
    const now = Date.now()
    const timer = cards.querySelector('time')
    if (timer && tab !== 'Main' && lastSecond !== Math.floor(now / 1000)) {
      lastSecond = Math.floor(now / 1000)
      const left = Math.max(0, Math.ceil((calendar(now)[tab].end - now) / 1000))
      const label =
        'UTC reset in ' +
        Math.floor(left / 86400) +
        'd ' +
        new Date(left * 1000).toISOString().slice(11, 19)
      if (timer.textContent !== label) timer.textContent = label
    }
    const mark = [
      tab,
      h.level,
      j.stage,
      j.accepted,
      j.count,
      tab === 'Main' ? '' : JSON.stringify(j[tab]),
    ].join()
    if (mark === key) return
    key = mark
    lastSecond = -1
    main.hidden = tab !== 'Main'
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-cycle]'))
      b.setAttribute('aria-pressed', String(b.dataset.cycle === tab))
    if (tab === 'Main') {
      const s = stories[j.stage]
      cards.innerHTML = s
        ? `<h3>Eastern campaign · ${j.stage + 1}/12</h3><article><strong>Lv ${s.level} · ${s.name}</strong><p>Elder Kael · ${s.region.name}</p><p>${s.dispatch}</p><p>${s.task} · ${j.count}/${s.total}</p><small>${s.xp} XP · ${s.gold} Gold · ${s.stars} Starlight Crystals${j.stage % 4 === 3 ? ' · Weapon' : ''}</small>
 <button data-claim="${j.accepted ? 'report' : 'accept'}:${j.stage}" ${h.level < s.level || (j.accepted && j.count < s.total) ? 'disabled' : ''}>${h.level < s.level ? 'Unlocks at level ' + s.level : j.accepted ? 'Report to Elder Kael' : 'Accept dispatch'}</button></article>`
        : '<h3>Eastern campaign · Completed</h3>'
    } else {
      const k = tab,
        c = j[k],
        r = payout(k, c.level)
      cards.innerHTML =
        '<h3>' +
        k +
        ' · ' +
        c.key +
        '</h3><time></time>' +
        tasks(k, c.level)
          .map(([name, event, n], i) => {
            const count = Math.min(n, c.counts[event] ?? 0)
            return `<article><strong>${name}</strong><p>${verbs[event]} · ${count}/${n}${k === 'Monthly' && i === 3 ? ' · Starforged Archon ' + (c.counts.archon ? '1' : '0') + '/1' : ''}</p><progress value="${count}" max="${n}"></progress><small>${r.xp} XP · ${r.gold} Gold</small><button data-claim="${k}:${c.key}:${i}" ${ready(c, k, i) ? '' : 'disabled'}>${c.claimed.includes(i) ? 'Claimed' : 'Claim'}</button></article>`
          })
          .join('')
    }
  }
}
