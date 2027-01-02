import { lifeQuests } from '../lifeSkills.ts'
import { pets } from '../pets.ts'
import { levelQuests, ascension, companion } from '../advancement.ts'
import { town } from '../world/land.ts'
import type { QuestNavigator } from '../questNavigator.ts'
import { calendar, periods, ready, stories, tasks, payout, type Period, type Journal } from '../journal.ts'
import { quests, questFor, patrolComplete, type Hero } from '../game.ts'

import { milestones, claimed } from '../questState.ts'
const verbs = {
  fish: 'Fish caught',
  cook: 'Meals or potions made',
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
export function book(host: HTMLElement, nav: QuestNavigator) {
  const main = document.createElement('section')
  main.append(...host.childNodes)
  host.innerHTML =
    '<div role="group" aria-label="Quest periods" class="cycles">' +
    ['Main', ...periods].map((k) => '<button data-cycle="' + k + '">' + k + '</button>').join('') +
    '</div><section class="contracts"></section>'
  host.append(main)
  const history = document.createElement('section')
  history.className = 'history contracts'
  host.append(history)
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
      h.quest,
      h.progress,
      h.bridle,
      h.metCaretaker,
      h.trialKills,
      h.advancedJobId,
      h.claimedQuestIds,
      h.trail,
      h.straps,
      h.patrolActive,
      j.stage,
      j.accepted,
      j.count,
      tab === 'Main' ? '' : JSON.stringify(j[tab]),
    ].join()
    if (mark === key) return
    key = mark
    lastSecond = -1
    main.hidden = tab !== 'Main'
    history.hidden = tab !== 'Main'
    for (const b of host.querySelectorAll<HTMLButtonElement>('[data-cycle]'))
      b.setAttribute('aria-pressed', String(b.dataset.cycle === tab))
    if (tab === 'Main') {
      const s = stories[j.stage]
      const done = patrolComplete(h)
      const report = !!s && j.accepted && j.count >= s.total
      const q = questFor(h)
      const journey = done
        ? ''
        : `<article data-priority="1"><strong>${q.name}</strong>
 <p>${q.task} · ${h.progress}/${q.count}</p><progress value="${h.progress}" max="${q.count}"></progress>
 <small>+${q.xp} XP · ${q.reward}</small><button data-route="objective">Auto-Quest</button>
 ${h.quest === 5 ? '<button data-route="shop">Visit Quartermaster</button>' : ''}
 ${nav.report === h.quest ? '<button data-route="default">Return to ' + town[nav.reportNpc].name + '</button>' : ''}
 <button data-tab="map">View world map</button></article>`
      history.innerHTML = [
        ...Object.keys(quests)
          .map(Number)
          .filter((i) => i < h.quest + Number(done))
          .map((i) => questFor(h, i)),
        ...[...milestones, ...lifeQuests, companion, ascension].filter((m) => claimed(h, m.id)),
        ...stories.slice(0, j.stage),
      ]
        .map(
          (q) =>
            '<article data-priority="2">' +
            q.name +
            (q.name === 'Frontier Patrol' ? ' · Completed' : '') +
            ' · Claimed ✓</article>',
        )
        .join('')
      const dispatch = s
        ? `<h3>Eastern campaign · ${j.stage + 1}/12</h3><article data-priority="${report ? 0 : 1}"><strong>Lv ${s.level} · ${s.name}</strong><p>Elder Kael · ${s.region.name}</p><p>${s.dispatch}</p><p>${s.task} · ${j.count}/${s.total}</p><progress value="${j.count}" max="${s.total}"></progress><small>1 Orb · ${s.xp} XP · ${s.gold} Gold · ${s.stars} Starlight Crystals${j.stage % 4 === 3 ? ' · Weapon' : ''}</small>
 ${!report && h.level >= s.level ? '<button data-go="story">Auto-Quest</button>' : ''}
 <button data-claim="${j.accepted ? 'report' : 'accept'}:${j.stage}" ${h.level < s.level || (j.accepted && j.count < s.total) ? 'disabled' : ''}>${h.level < s.level ? 'Unlocks at level ' + s.level : j.accepted ? (s.target ? (report ? 'Claim reward' : 'Auto-completes on final kill') : 'Claim · Report to Elder Kael') : 'Accept dispatch'}</button></article>`
        : '<h3>Eastern campaign · Completed</h3>'
      const campaigns = levelQuests(h)
        .map(
          (q) =>
            `<article data-priority="1"><strong>${q.name}</strong><p>${q.task}</p><button data-go="${q.id}">${q.action}</button></article>`,
        )
        .join('')
      const side = lifeQuests.find((q) => !claimed(h, q.id))
      const life = side
        ? '<h3>Fishing & Cooking</h3><article data-priority="1"><strong>' +
          side.name +
          '</strong><p>' +
          side.task +
          '</p><small>Unlock ' +
          pets[side.pet].name +
          '</small><button data-go="' +
          side.id +
          '">' +
          (side.event === 'use' ? 'Inventory' : 'Auto-Quest') +
          '</button></article>'
        : ''
      cards.innerHTML = campaigns + life + (report || j.accepted ? dispatch + journey : journey + dispatch)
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
          .map(([name, event, n], i) => ({
            name,
            event,
            n,
            i,
            priority: c.claimed.includes(i) ? 2 : ready(c, k, i) ? 0 : 1,
          }))
          .sort((a, b) => a.priority - b.priority)
          .map(({ name, event, n, i, priority }) => {
            const count = Math.min(n, c.counts[event] ?? 0)
            return `<article data-priority="${priority}"><strong>${name}</strong><p>${verbs[event]} · ${count}/${n}${k === 'Monthly' && i === 3 ? ' · Starforged Archon ' + (c.counts.archon ? '1' : '0') + '/1' : ''}</p><progress value="${count}" max="${n}"></progress><small>${r.xp} XP · ${r.gold} Gold · ${periods.indexOf(k) + 1} Orb(s)</small>${priority === 2 ? '<b>Claimed ✓</b>' : priority === 1 ? `<button data-go="${k}:${i}">Auto-Quest</button>` : `<button data-claim="${k}:${c.key}:${i}">Claim</button>`}</article>`
          })
          .join('')
    }
  }
}
