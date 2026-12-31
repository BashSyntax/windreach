import type { Hero } from '../game.ts'
import type { QuestReward } from '../questRewards.ts'
import { roster, tierOf } from '../mounts.ts'
import { entry, inventory, itemIcon, rarityInk } from './items.ts'
import { icon } from './icons.ts'
import './questRewards.css'

const crest = `<svg aria-hidden="true" viewBox="0 0 144 36" fill="none">
<g stroke="currentColor"><path d="M0 18H48M96 18H144M54 18L72 1L90 18L72 35Z"/>
<path d="M27 12L36 18L27 24M117 12L108 18L117 24M47 18L51 14L55 18L51 22ZM89 18L93 14L97 18L93 22Z"/>
<path fill="#70451c" d="M59 18L72 5L85 18L72 31Z"/><path stroke="#ffedb9" stroke-width="2.6" d="M66 18L71 22L79 13"/></g></svg>`
const xpIcon = `<svg aria-hidden="true" viewBox="0 0 48 48"><path fill="#cc8f40" stroke="#ffe3a0" d="M24 2L30 18L46 24L30 30L24 46L18 30L2 24L18 18Z"/><path fill="#fff4c4" d="M24 5V24L18 18ZM43 24H24L30 18ZM24 43V24L30 30ZM5 24H24L18 30Z"/><circle cx="24" cy="24" r="15" fill="none" stroke="#ffdd98"/></svg>`
const coin = `<svg aria-hidden="true" viewBox="0 0 48 48"><circle cx="24" cy="25" r="19" fill="#985518" stroke="#ffce62" stroke-width="2"/><circle cx="24" cy="22" r="18" fill="#e6a72d" stroke="#ffe7a1" stroke-width="3"/><circle cx="24" cy="22" r="13" stroke="#985518" stroke-width="2" fill="none"/><path fill="#fff2b3" d="M24 11L31 22L24 33L17 22Z"/><path fill="#aa6219" d="M24 11V33L31 22Z"/></svg>`

function rewards(h: Hero, reward: QuestReward) {
  const all = inventory(h, true)
  const tiles: string[] = []
  function add(art: string, name: string, tier: number, qty?: number) {
    tiles.push(
      `<li style="--tone:${rarityInk[tier]}"><span class="prize">${art}${qty ? '<b>×' + qty + '</b>' : ''}</span><span>${name}</span></li>`,
    )
  }
  if (reward.xp) add(xpIcon, '+' + reward.xp + ' XP', 4)
  if (reward.gold) add(coin, '+' + reward.gold + ' Gold', 4)
  for (const { id, qty } of reward.stacks) {
    const item = all.find((i) => i.id === id)!
    add(itemIcon(h, item), item.name, item.tier, qty)
  }
  for (const gear of reward.gear) {
    const item = entry(h, gear)
    add(itemIcon(h, item), item.name, item.tier, 1)
  }
  for (const i of reward.mounts) add(icon('horse'), roster[i].name, tierOf(i), 1)
  if (reward.unlock) add(icon('stars'), reward.unlock, 4)
  return tiles.join('')
}

export function questRewards(signal: AbortSignal, reduced: () => boolean) {
  const dialog = document.createElement('dialog')
  dialog.id = 'questReward'
  dialog.setAttribute('aria-labelledby', 'rewardTitle rewardQuest')
  dialog.innerHTML = `<div class="rewardHead">${crest}<h2 id="rewardTitle">QUEST COMPLETED</h2>
    <h3 id="rewardQuest"></h3><strong hidden>Level Up!</strong></div>
    <h4>Rewards Obtained</h4><ul></ul><button type="button" class="primary" autofocus>OK</button>`
  document.body.append(dialog)
  signal.addEventListener('abort', () => dialog.remove(), { once: true })
  const queue: { reward: QuestReward; tiles: string }[] = []
  const seen = new Set<string>()
  const ok = dialog.querySelector('button')!
  let closing = false
  function show() {
    const { reward, tiles } = queue[0]
    dialog.dataset.quest = reward.id
    dialog.querySelector('h3')!.textContent = reward.name
    dialog.querySelector('strong')!.hidden = !reward.levelUp
    dialog.querySelector('ul')!.innerHTML = tiles
    if (!dialog.open) dialog.showModal()
    ok.focus({ preventScroll: true })
    if (!reduced())
      dialog.animate(
        [
          { opacity: 0, transform: 'scale(.95)' },
          { opacity: 1, transform: 'scale(1)' },
        ],
        { duration: 180, easing: 'ease-out' },
      )
  }
  function dismiss() {
    if (closing || !dialog.open) return
    closing = true
    const next = () => {
      closing = false
      queue.shift()
      if (queue.length) show()
      else dialog.close()
    }
    if (reduced()) next()
    else
      dialog.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.98)' }], {
        duration: 100,
        easing: 'ease-in',
      }).onfinish = next
  }
  ok.onclick = dismiss
  dialog.oncancel = (e) => {
    e.preventDefault()
    dismiss()
  }
  dialog.onkeydown = (e) => {
    e.stopPropagation()
    if (['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(e.code)) {
      e.preventDefault()
      if (!e.repeat) dismiss()
    }
  }
  return {
    visible: () => dialog.open,
    resume() {
      if (queue.length && !dialog.open) show()
    },
    push(h: Hero, reward: QuestReward) {
      if (seen.has(reward.id)) return
      seen.add(reward.id)
      queue.push({ reward, tiles: rewards(h, reward) })
      if (queue.length === 1 && !document.body.classList.contains('movieMode')) show()
    },
  }
}
