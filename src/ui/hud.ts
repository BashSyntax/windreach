import { pets } from '../pets.ts'
import { available, broth, elixir, lifeQuests } from '../lifeSkills.ts'
import { jobFor, jobName, levelQuests, trial, mentors, companion, ascension } from '../advancement.ts'
import { mentorPanel } from './advancement.ts'
import { showInstall } from '../pwa.ts'
import { displaySettings, fpsMeter } from './graphics.ts'
import { AudioEngine } from '../audio/audioEngine.ts'
import { lifeHUD } from './lifeSkills.ts'
import { crossing, levels } from '../world/gates.ts'
import './gates.css'
import { closeButton, closeIcon } from './close.ts'
import { cinema } from './cinema.ts'
import { questRewards } from './questRewards.ts'
import { tracker } from './questTracker.ts'
import { storyHunt, contractHunt, type Hunt } from '../questHunt.ts'
import { book, claimable } from './journal.ts'
import { stories, ready, tasks, recurringTarget, type Period } from '../journal.ts'
function width(el: HTMLElement, n: number) {
  const v = (100 * n).toFixed(2) + '%'
  if (parseFloat(el.style.width) !== parseFloat(v)) el.style.width = v
}
function label(el: Element, v: string) {
  if (el.textContent !== v) el.textContent = v
}
import { species } from '../world/frontier.ts'
import { chatPanel } from './chat.ts'
import { lesson } from '../mounts.ts'
import { accountSettings } from './account.ts'
import { expeditionUI } from './encounters.ts'
import { skillCooldown } from '../talents.ts'
import { progressionUI } from './progression.ts'
import { active, derived, fee, points, skillGate } from '../progression.ts'
import { stage } from './stage.ts'
import { petPanel } from './pets.ts'
import { ritual, collection } from './stables.ts'
import { mountSkills, signatures, roster as mounts, rideChoice, type StableAction } from '../mounts.ts'
import { FullscreenManager } from './fullscreen.ts'
import { QuestNavigator } from '../questNavigator.ts'
import { assistUI } from './assist.ts'
import { socialUI } from './social.ts'
import {
  patrolComplete,
  goalFor,
  comboTimes,
  crystalsAt,
  questFor,
  needed,
  kit,
  type Action,
} from '../game.ts'
import type { Link } from '../link.ts'
import { distance, meadow, zone, town } from '../world/land.ts'
import type { createView } from '../world/view.ts'
import { icon, portrait, roleIcon } from './icons.ts'
import { denied, stones, type Stone } from '../waystones.ts'
import { updateStone, atlasPanel, zoneDetails, cartography } from './map.ts'

const tabs = ['bag', 'book', 'map', 'settings'] as const
type Tab =
  | 'master'
  | 'caretaker'
  | 'pets'
  | 'summoning'
  | 'skills'
  | 'status'
  | 'forge'
  | 'stable'
  | (typeof tabs)[number]
const titles = {
  skills: 'Skill mastery',
  status: 'Hero status',
  forge: 'Blacksmith forge',
  stable: 'Mount collection',
  pets: 'PETS',
  master: mentors[1].name,
  caretaker: mentors[0].name,
  summoning: 'Mount Summon',
  bag: 'Inventory',
  book: 'Quest journal',
  map: 'World map',
  settings: 'Settings',
}
const menu = [
  ['status', 'Status / Equip', 'C', 'shield'],
  ['bag', 'Inventory', 'B', 'bag'],
  ['skills', 'Skills', 'K', 'stars'],
  ['stable', 'Mounts', 'V', 'horse'],
  ['pets', 'Pets', 'Y', 'paw'],
  ['book', 'Quests', 'J', 'book'],
  ['social', 'Social', 'O', 'party'],
  ['map', 'World Map', 'M', 'map'],
  ['full', 'Fullscreen', '', 'expand'],
  ['settings', 'Settings', 'Esc', 'settings'],
] as const
const drawer = menu
  .map(
    ([id, label, key, glyph]) =>
      `<button id="${id === 'social' ? 'people' : id === 'full' ? 'fullscreen' : id + 'Key'}" ${id === 'social' || id === 'full' ? '' : 'data-tab="' + id + '"'}><kbd>${key}</kbd>${icon(glyph)}<span>${label}</span><b id="${id}Count"></b></button>`,
  )
  .join('')
const dial = Array.from({ length: 17 }, (_, i) => `<i style="transform:rotate(${i * 20}deg)"></i>`).join('')
const compass = Array.from(
  { length: 33 },
  (_, i) => `<span class="tick ${i % 4 === 0 ? 'major' : ''}"></span>`,
).join('')
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
function hide(id: string, value: boolean) {
  const el = $(id)
  if (el.hidden !== value) el.hidden = value
}
function set(id: string, value: string) {
  const el = $(id)
  if (el.textContent !== value) el.textContent = value
}
export function hud(link: Link, view: ReturnType<typeof createView>, signal: AbortSignal) {
  const skills = kit(link.hero.role)
  const quick = [0, 1, 2, 3, 4, 7, 5, 6]
    .map((i) => {
      const s = skills[i]
      return `<button class="ability plate a${i}" data-skill="${i}" aria-label="${s.name}">${roleIcon(i, link.hero.role)}<i></i><b></b>${i === 5 ? '<em id="quantity"></em>' : ''}<kbd>${s.key}</kbd><span class="tip"><strong>${s.name}</strong>${s.text}<small>${s.cost ? s.cost + ' stamina · ' : ''}${s.cd}s cooldown</small></span>${i === 0 ? '<em id="pips"><u>I</u> • <u>II</u> • <u>III</u></em>' : ''}</button>`
    })
    .join('')
  const app = $('hud')
  const syncMotion = () => document.body.classList.toggle('calm', view.options.reduced)
  syncMotion()
  app.innerHTML = `
  <div id="shade"></div>
  <div id="hudTop">
   <div id="mission">
   <div id="vitals">
    <button id="avatar" aria-label="Character inventory" data-tab="bag">${portrait}<span id="level">1</span></button>
    <div id="stats">
      <div id="name"></div>
      <div class="meter"><span id="hp"></span><b id="health"></b><svg viewBox="0 0 24 22"><path stroke="#55122d" stroke-width="2" fill="#ff6670" d="M12 20 2 10V5L5 2H9L12 5 15 2H19L22 5V10Z"/></svg></div>
      <div class="meter mana"><span id="mp"></span><b id="mana"></b><svg viewBox="0 0 24 22"><path stroke="#172d68" stroke-width="2" fill="#50d9ff" d="M12 1 21 11 12 21 3 11Z"/></svg></div>
    </div>
  </div>

    <div id="questFrame" hidden><div id="questTools"><button id="questLog" aria-label="Quest journal" title="Quests ▸">${icon('quest')}</button><label title="Switch tracked quest">⌄<select id="trackedQuest" aria-label="Switch tracked quest"></select></label></div>
    <button id="quest" title="Click to Auto-Navigate"><div><h2 id="qname"></h2>
    <small id="checks"></small><p id="task"></p><small id="goal"></small><small id="routeStatus"></small></div><b id="stopRoute" title="Stop route" hidden>${closeIcon}</b></button>
      <button id="foldQuest" aria-label="Collapse quest" aria-expanded="true">⌃</button>
    </div>
   </div>
   <div id="guidance">
     <div id="north"><div id="compass">${compass}<em></em><b id="heading"></b></div>
    <h1 id="zone">Windreach Vale</h1>
  </div>
     <div id="gateRibbon" role="status" hidden></div>
     <div id="target" hidden></div>
     <button id="routePill" aria-label="Cancel navigation" hidden></button>
     <aside id="arrival" role="status" hidden></aside>
     <span id="grit"></span>
     <aside id="enterFull" hidden><button>⛶　Enter Fullscreen</button>${closeButton('Dismiss fullscreen suggestion')}</aside>
  <aside id="fullTip" role="status" hidden>Tip: Share → Add to Home Screen for full edge-to-edge fullscreen on iOS</aside>
     <div id="notifications" aria-live="polite"></div>
   </div>
   <div id="mapTools">
     <div><button id="movieMode" aria-label="Movie Mode" aria-keyshortcuts="Alt+H" title="Movie Mode · Alt + H">${icon('cinema')}</button><button id="menuKey" aria-label="Menu" aria-controls="drawer" aria-expanded="false">☰<span>Menu</span></button>
       <small id="online" title="Online players"></small><small id="fpsCounter" hidden></small>
       </div>
     <button id="mini" aria-label="Open world map" data-tab="map"><canvas id="radar" width="342" height="342"></canvas>${dial}<strong>N</strong><span id="clock">${icon('sun')}<b></b></span></button>
   </div>
  </div>
  <div id="hudBase">
    <div id="pad"><div id="stick"><i></i></div></div>
    <div id="commands">
     <div id="mountDock">
       <div id="prompts"><button id="interact" hidden data-act="gather">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14 9 5 17 1 21 10 14 21 7 23Z" fill="currentColor"/><path d="M17 1 15 10 7 23 10 11 9 5ZM4 14 15 10 21 10" fill="#bdffda" stroke="#205d40"/></svg>
        Gather Crystal<kbd>G</kbd></button></div>
     </div>
     <div id="controls"><button id="talk">${icon('chat')} <kbd>Enter</kbd> Chat</button></div>
    </div>
    <div id="dock">
      <div id="quick">${quick}</div>
      <button id="petQuick" hidden aria-keyshortcuts="U" aria-pressed="false">Pet [U]</button>
      <div id="mountBar"></div>
      <div id="touch">
        <button id="boost" class="plate" aria-label="Boost" title="Boost · Shift">${icon('boost')}<kbd>Shift</kbd></button>
        <button id="jump" aria-label="Jump" class="plate">${icon('up')}<kbd>Space</kbd></button>
        <button id="lower" aria-label="Descend" title="Descend · C" class="plate">${icon('down')}<kbd>C</kbd></button>
      </div>
      <button id="ride" hidden data-skill="6" aria-label="Dismount" title="Dismount · F">${icon('dismount')}<kbd>F</kbd></button>
      <div id="xp"><i></i><b></b></div>
    </div>
  </div>
  <div id="chat"><div id="messages"></div>
    <form id="chatForm" hidden action="javascript:void(0)" autocomplete="off"><input hidden id="entry" enterkeyhint="send" autocorrect="off" maxlength="160" placeholder="Message the realm…" aria-label="Realm chat"><button type="submit" id="chatSend">Send</button>${closeButton('Close chat', 'id="chatClose"')}</form>
  </div>
  <div id="veil" hidden><section id="drawer" role="dialog" aria-label="Quick Menu"><header>✦　Quick Menu　✦${closeButton('Close menu', 'id="closeMenu"')}</header><div>${drawer}</div><footer><button id="summoningKey" data-tab="summoning">Summon <b id="summoningCount"></b></button><button id="expeditionKey" data-expedition="finder">Dungeons · Raid</button><button type="button" id="menuInstall" hidden></button></footer></section></div>
  <button hidden id="smithKey" data-tab="forge"></button><aside hidden id="reveal"></aside>
    <div id="overlay" hidden><section id="panel" role="dialog" aria-modal="true" aria-labelledby="title"><header><h2 id="title"></h2>${closeButton('Close', 'id="close"')}</header><article id="content"></article></section></div>`
  showInstall()
  new FullscreenManager(view.resize, signal)
  const payouts = questRewards(signal, () => view.options.reduced)
  const movie = cinema(link, view, signal, payouts.resume, () => modal())
  const tracked = tracker($<HTMLSelectElement>('trackedQuest'), $('questFrame'), () => view.options.reduced)
  $('foldQuest').onclick = () => {
    const folded = app.classList.toggle('folded')
    $('foldQuest').textContent = folded ? '⌄' : '⌃'
    $('foldQuest').setAttribute('aria-expanded', String(!folded))
    $('foldQuest').setAttribute('aria-label', folded ? 'Expand quest' : 'Collapse quest')
  }
  const expeditions = expeditionUI(link, signal, () => !!social.play.duel.match)
  const assist = assistUI(link, view, signal, expeditions.open, speak)
  let banner = 0
  let returnToHub = false
  const navigator = new QuestNavigator(assist.auto, {
    mount: () => link.act(6),
    select: (id) => (link.selected = id),
    interact: (i) => {
      if (i === 2 && returnToHub) {
        returnToHub = false
        link.act('stable', '0')
        toggle('summoning')
      } else assist.interact(i)
    },
    announce: (message) => {
      set('arrival', message)
      $('arrival').hidden = false
      banner = 5
    },
  })
  $('auto').addEventListener(
    'click',
    (e) => {
      if (!navigator.active) return
      const hunting = assist.auto.enabled
      navigator.cancel(link.hero)
      if (hunting) e.stopImmediatePropagation()
    },
    { capture: true, signal },
  )
  const draw = cartography()
  const ribbon = $('gateRibbon')
  let previous: { x: number; z: number; resetSeq: number } | undefined
  let fade: Animation | undefined
  const input = $<HTMLInputElement>('entry')
  const actionButtons = Array.from(document.querySelectorAll<HTMLElement>('.ability'))
  const ticks = Array.from(document.querySelectorAll<HTMLElement>('.tick'))
  const compassNames = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  let tab: Tab | undefined,
    last = '',
    elapsed = 1,
    prevName = '',
    previousStatus = ''
  const audio = new AudioEngine(signal),
    prefs = audio.prefs
  const life = lifeHUD(link, audio, () => {
    if (navigator.active) navigator.cancel(link.hero)
    if (assist.auto.enabled) assist.key('KeyZ')
    view.world.nav.cancel()
    view.world.clear()
  })
  view.options.impact.enabled = prefs.feel
  view.options.hum = (duration) => audio.hum(duration)
  document.addEventListener(
    'click',
    (e) => {
      if (e.target instanceof Element && e.target.closest('button')) audio.play('click')
    },
    { capture: true, signal },
  )
  let water: GainNode | undefined,
    rain: GainNode | undefined,
    lastRain = 0
  function stream() {
    const { context } = audio
    if (!context || context.state !== 'running') return
    if (!water) {
      const ctx = context,
        buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate),
        data = buffer.getChannelData(0)
      for (let i = 0; i < data.length; i++)
        data[i] =
          (Math.random() * 2 - 1) *
          (0.78 + 0.16 * Math.sin((38 * i) / data.length) + 0.06 * Math.sin((163 * i) / data.length))
      const source = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter()
      source.buffer = buffer
      source.loop = true
      filter.type = 'bandpass'
      filter.frequency.value = 1700
      filter.Q.value = 0.56
      water = ctx.createGain()
      water.gain.value = 0
      source.connect(filter).connect(water).connect(audio.sfx)
      source.start()
    }
    if (!rain && !prefs.mute && view.ambience.rain > 0 && audio.noise) {
      const source = context.createBufferSource(),
        filter = context.createBiquadFilter()
      source.buffer = audio.noise
      source.loop = true
      filter.type = 'bandpass'
      filter.frequency.value = 3700
      filter.Q.value = 0.45
      rain = context.createGain()
      rain.gain.value = 0
      source.connect(filter).connect(rain).connect(audio.sfx)
      source.start()
    }
    const rainLevel = prefs.mute ? 0 : view.ambience.rain
    if (rain && lastRain !== rainLevel) {
      lastRain = rainLevel
      rain.gain.setTargetAtTime(lastRain * 0.046, context.currentTime, 0.19)
    }
    water.gain.setTargetAtTime(prefs.mute ? 0 : view.ambience.water * 0.062, context.currentTime, 0.22)
  }

  view.options.sound = sound
  let air: GainNode | undefined,
    lastAir = 0
  view.options.wind = (gain) => {
    const { context, noise } = audio
    if (!context || !noise || context.state !== 'running') return
    if (!air && gain > 0.05 && !prefs.mute) {
      const source = context.createBufferSource(),
        filter = context.createBiquadFilter()
      source.buffer = noise
      source.loop = true
      filter.type = 'lowpass'
      filter.frequency.value = 840
      air = context.createGain()
      air.gain.value = 0
      source.connect(filter).connect(air).connect(audio.sfx)
      source.start()
    }
    const level = prefs.mute || gain < 0.01 ? 0 : gain * 0.28
    if (air && level !== lastAir) {
      lastAir = level
      air.gain.setTargetAtTime(level, context.currentTime, 0.08)
    }
  }
  function sound(skill: number) {
    audio.play(
      skill === 30
        ? 'slam'
        : skill === 9
          ? 'wings'
          : skill === 21
            ? 'miss'
            : skill === 5
              ? 'heal'
              : skill === 13 || skill === 14
                ? 'fail'
                : 'steel',
    )
  }
  const chat = chatPanel(link, talk, notify, () => sound(5))
  function message(name: string, text: string) {
    chat.receive({ name, text })
  }
  function notify(text: string) {
    if (movie.active()) return
    const item = document.createElement('div')
    item.textContent = text
    $('notifications').append(item)
    if (text.includes('+5 stat points')) item.dataset.level = '1'
    if ($('notifications').childElementCount > 3)
      $('notifications').querySelector(':scope > div:not([data-level])')?.remove()
    item.addEventListener('animationend', () => item.remove(), { once: true })
  }
  let lastPet = link.hero.activePetId
  const petUI = petPanel($('content'), signal, (command) => link.act('pet', command))
  let preferredPet = link.hero.activePetId ?? 'ember'
  function togglePet() {
    const h = link.hero
    if (tab === 'pets') return petUI.summon(h)
    if (modal() || !h.ownedPets?.length) return
    link.act(
      'pet',
      h.activePetId ? 'dismiss' : h.ownedPets.includes(preferredPet) ? preferredPet : h.ownedPets[0],
    )
  }
  let afterReward = ''
  $('questReward').addEventListener(
    'close',
    () => {
      if (afterReward === companion.id) {
        notify('Auto-Loot · Your pet gathers nearby drops. Toggle in Pets [Y].')
        $('notifications').lastElementChild?.classList.add('petReward')
      }
      if (afterReward === ascension.id) {
        view.ascend()
        audio.play('level')
      }
      afterReward = ''
    },
    { signal },
  )
  function speak(index: number): void {
    const h = link.hero
    const id = index === 0 ? companion.id : ascension.id
    const q = levelQuests(h).find((row) => row.id === id)
    if (!q)
      return notify(
        h.level < (index ? 30 : 4) ? 'Return at Level ' + (index ? 30 : 4) : 'Your training is complete.',
      )
    tracked.focus(id)
    if (h.flying || distance(h, mentors[index]) > 5.6 || !q.goal || q.goal === trial.goal) return guide(id)
    navigator.cancel(h)
    toggle(index === 0 ? 'caretaker' : 'master')
  }
  let showcase: ReturnType<typeof stage> | undefined
  let inspected = 8,
    confirmMount = 0
  let filter = 'All',
    stableKey = ''
  function refresh(h: Link['hero']) {
    const el = document.getElementById('collection')
    if (!el) return
    const key = [
      tab,
      h.orbs,
      h.epicPity,
      h.legendPity,
      filter,
      inspected,
      confirmMount,
      h.cores,
      h.growth.stars,
      h.growth.iron,
      h.level,
      h.quest,
      h.gold,
      h.bridle,
      h.trail,
      h.straps,
      h.boxes,
      ...h.seals,
      h.shards,
      h.dragonShards,
      h.equipped,
      h.riding,
      distance(h, town[2]) < 5.6,
      ...h.mounts,
    ].join(',')
    if (key !== stableKey && !el.querySelector('dialog[open]')) {
      stableKey = key
      const listY = el.querySelector('.roost>section')?.scrollTop ?? 0
      const y = el.querySelector('.exhibit')?.scrollTop ?? 0
      el.innerHTML = collection(h, filter, tab === 'stable', inspected, confirmMount, tab === 'summoning')
      if (tab === 'stable') {
        showcase ??= stage(signal)
        showcase.mount($('mountStage'), inspected)
        for (const key of ['flight', 'run'] as const)
          el.querySelector('[data-demo="' + key + '"]')?.setAttribute(
            'aria-pressed',
            String(showcase.state[key]),
          )
        el.querySelector('.exhibit')!.scrollTop = y
        el.querySelector('.roost>section')!.scrollTop = listY
      }
    }
  }
  const panels = progressionUI(link, $('content'), toggle, sound, signal)
  const veil = $('veil'),
    trigger = $('menuKey')
  function showMenu(open: boolean) {
    veil.hidden = !open
    trigger.setAttribute('aria-expanded', String(open))
    if (open) {
      if (!social.network.panel.hidden) social.network.toggle()
      finishChat(false)
      $('statusKey').focus({ preventScroll: true })
    } else trigger.focus({ preventScroll: true })
  }
  function travel(goal: { x: number; z: number }, name: string, zone = false, radius = 2.6) {
    if (link.hero.room) return notify('Return to the overworld first')
    if (tab) toggle()
    $('elder').hidden = true
    view.world.nav.cancel()
    navigator.travel(link.hero, goal, name, zone, radius)
  }
  function hunt(target: Hunt) {
    if (link.hero.room) return notify('Return to the overworld first')
    if (tab) toggle()
    $('elder').hidden = true
    view.world.nav.cancel()
    navigator.startHunt(link.hero, target)
  }
  // Contract navigation belongs to the route pill, never to the pinned quest.
  let contractRoute = false
  function guide(id: string) {
    const task = lifeQuests.find((q) => q.id === id)
    if (task) {
      if (!('site' in task)) return toggle('bag')
      contractRoute = true
      return travel(task.site, task.event === 'fish' ? 'Haven Lily Pool' : 'Sanctuary Hearth', false, 1.05)
    }
    if (id === companion.id || id === ascension.id) {
      const h = link.hero
      const q = levelQuests(h).find((row) => row.id === id)
      if (!q || h.room) return notify('Return to the overworld first')
      if (tab) toggle()
      if (
        navigator.active &&
        ((navigator.isHunting(trial) && id === ascension.id) ||
          (navigator.onArrival && navigator.destination === q.goal))
      )
        return navigator.cancel(h)
      contractRoute = false
      tracked.focus(id)
      if (!q.goal) {
        navigator.cancel(h)
        return toggle(id === companion.id ? 'pets' : 'master')
      }
      if (q.goal === trial.goal) return hunt(trial)
      const index = id === companion.id ? 0 : 1
      if (!h.flying && distance(h, q.goal) <= 5.6) return speak(index)
      travel(q.goal, mentors[index].name)
      navigator.onArrival = () => speak(index)
      return
    }
    contractRoute = id !== 'story' && id !== 'bridle'
    if (id === 'bridle') {
      if (link.hero.room) return notify('Return to the overworld first')
      if (navigator.active) return navigator.cancel(link.hero)
      view.world.nav.cancel()
      return navigator.start(link.hero, link.hero.bridle === 1 ? 'bridle' : 'stable')
    }
    const j = link.hero.journal
    if (!j) return
    if (id === 'story') {
      tracked.focus('story')
      const s = stories[j.stage]
      if (!s) return
      if ((j.accepted || s.target) && j.count >= s.total) {
        view.world.nav.cancel()
        navigator.cancel(link.hero)
        return link.act('journal', 'report:' + j.stage)
      }
      if (!j.accepted) link.act('journal', 'accept:' + j.stage)
      const objective = storyHunt(j.stage)
      if (objective) return hunt(objective)
      return travel(s.objectiveTarget, species[s.target]?.name ?? s.region.name)
    }
    const [period, n] = id.split(':'),
      k = period as Period,
      i = Number(n),
      c = j[k]
    if (ready(c, k, i)) {
      view.world.nav.cancel()
      navigator.cancel(link.hero)
      return link.act('journal', k + ':' + c.key + ':' + i)
    }
    const [name, event] = tasks(k, c.level)[i]
    const objective = contractHunt(link.hero, k, i)
    if (objective) return hunt(objective)
    const target = recurringTarget(j, k, i)
    if (event === 'fish' || event === 'cook') return travel(target, target.zoneId, false, 1.05)
    if (target.targetType === 'gather') {
      const node = link.state.nodes
        .filter((v) => !v.wait)
        .sort((a, b) => distance(a, link.hero) - distance(b, link.hero))[0]
      if (node) return travel(node, 'Crystal survey')
    }
    if (target.targetType === 'npc') {
      const sub = event === 'daily' ? 'Daily' : 'Weekly'
      const cycle = j[sub],
        claim = tasks(sub, cycle.level).findIndex((_, i) => ready(cycle, sub, i))
      if (claim >= 0) link.act('journal', sub + ':' + cycle.key + ':' + claim)
      else notify('Next ' + sub + ' contracts unlock at reset')
    }
    travel(target, species[target.speciesId ?? 0]?.name ?? name)
  }
  let refreshBook: ReturnType<typeof book> | undefined
  function toggle(next?: Tab, stone?: Stone) {
    if (!veil.hidden) showMenu(false)
    confirmMount = 0
    const overlay = $('overlay')
    if (overlay.hidden) $('content').replaceChildren()
    tab = tab === next ? undefined : next
    overlay.inert = overlay.hidden = !tab
    finishChat(false)
    if (!tab) {
      panels.open('')
      // Keep the outgoing contents only while the display transition is visible.
      // A rapid reopen owns its new content immediately.
      const clear = () => {
        if (overlay.hidden) {
          $('content').replaceChildren()
          document.getElementById('petTab')?.remove()
        }
      }
      const fade = overlay
        .getAnimations()
        .find((a) => a instanceof CSSTransition && a.transitionProperty === 'opacity')
      if (fade) fade.finished.then(clear, clear)
      else clear()
      return
    }
    document.getElementById('petTab')?.remove()
    const h = link.hero
    set('title', titles[tab])
    const content = $('content')
    content.className = tab
    if (tab === 'map') atlasPanel(content, h, stone)
    panels.open(tab)
    if (tab === 'master' || tab === 'caretaker') {
      if (tab === 'master' && h.trialKills === trial.total) set('title', 'EXPERT JOB ADVANCEMENT')
      content.innerHTML = mentorPanel(h, tab === 'caretaker')
    }
    if (tab === 'stable' || tab === 'pets') {
      const mounts = tab === 'stable'
      $('title').insertAdjacentHTML(
        'afterend',
        `<button id="petTab" data-tab="${mounts ? 'pets' : 'stable'}">${mounts ? 'Pets' : 'Mounts'}</button>`,
      )
      if (!mounts) petUI.open(h)
    }
    if (tab === 'book')
      content.innerHTML = '<button data-expedition="finder">⚔ Party Dungeons & World Boss Raid</button>'
    if (tab === 'summoning' && inspected > 9) inspected = 8
    if (tab === 'stable' || tab === 'summoning') content.innerHTML = ''
    if (tab === 'stable' || tab === 'summoning' || tab === 'book') {
      content.insertAdjacentHTML(
        tab === 'book' ? 'afterbegin' : 'beforeend',
        '<section id="collection"></section>',
      )
      stableKey = ''
      filter = 'All'
      refresh(h)
    }
    refreshBook = tab === 'book' ? book(content, navigator) : undefined
    refreshBook?.(h)
    $('panel').scrollTop = 0
    if (tab === 'settings')
      content.innerHTML = `<section id="mix">
 <h3>Audio</h3>
 <label>Mute All<input id="mute" type="checkbox"></label>
 ${['Master Volume', 'Music (BGM)', 'Sound Effects (SFX)'].map((name, i) => `<label>${name}<input id="${['master', 'music', 'sfx'][i]}" type="range" min="0" max="100"><output></output></label>`).join('')}
 <h3>Combat Feel</h3>
 <label>Camera Shake &amp; Hit-Stop<input id="feel" type="checkbox"></label>
 </section><section id="connection">
      <header><h3>Connection Diagnostics</h3><button id="reconnectRealm">Reconnect Realtime</button></header>
      <dl><dt>Backend</dt><dd id="backendName"></dd><dt>Channel</dt><dd id="channelName"></dd>
      <dt>Realtime State</dt><dd id="connectionState"></dd><dt>Self Tracked</dt><dd id="selfTracked"></dd>
      <dt>Online Count</dt><dd id="onlineCount"></dd></dl>
      <div id="connectionError"></div><strong>Visible Remote Peers</strong><div id="visiblePeers" data-scrollable="true"></div>
      </section><div id="networkPill"></div><h3>Controls</h3>
      <div class="controls"><b>Status / Skills</b><span>C / K</span><b>Move / sprint</b><span>WASD / Shift</span><b>Auto / Social</b><span>Z / O</span><b>Town interaction</b><span>Tap E</span><b>Turn / look</b><span>Q / E or right / middle drag</span><b>Zoom</b><span>Scroll</span>
      <b>Pets / summon or dismiss</b><span>Y / U</span><b>Movie Mode / restore UI</b><span>Alt + H / Esc</span><b>Movie touch</b><span>Drag lower left to move, hold right edge to climb or descend</span><b>Jump / ascend</b><span>Space</span><b>Descend</b><span>C</span><b>Mount / dismount</b><span>F</span><b>Attack / skills</b><span>R / 1–5</span><b>Mount skills</b><span>G / T</span><b>Collect loot</b><span>L</span><b>Gather / potion</b><span>G or Shift + G / H</span><b>Walk / select</b><span>Click</span><b>Cycle / clear</b><span>Tab / Esc</span><b>Bag / journal / map / stables</b><span>B or I / J / M / V</span></div>
      <h3>Preferences</h3>
      <button id="calm">Reduced motion and flashes · ${view.options.reduced ? 'On' : 'Off'}</button><button id="characters">Create New Character / Switch</button><button data-act="unstuck">Unstuck</button><button data-act="return">Return to Windreach</button>`
    if (tab === 'settings') {
      displaySettings(content, view)
      for (const k of ['mute', 'feel'] as const) {
        const input = $<HTMLInputElement>(k)
        input.checked = prefs[k]
        input.onchange = () => {
          prefs[k] = input.checked
          view.options.impact.enabled = prefs.feel
          audio.save()
          if (!prefs.mute) audio.unlock()
        }
      }
      for (const k of ['master', 'sfx', 'music'] as const) {
        const input = $<HTMLInputElement>(k)
        input.value = String(prefs[k])
        const display = () => (input.nextElementSibling!.textContent = input.value + '%')
        display()
        input.oninput = () => {
          prefs[k] = input.valueAsNumber
          display()
          audio.save()
        }
      }
      updateNetwork()
      $('reconnectRealm').onclick = () => link.reconnectRealtime()
      if (link.cloud) accountSettings(content, link.cloud)
    }
    elapsed = 1
  }
  function updateNetwork() {
    const connection = link.diagnostics,
      count = String(link.online)
    const host = link.cloud
      ? new URL(link.cloud.url).hostname.replace(/^(.{7}).{5,}(\.supabase\.co)$/, '$1…$2')
      : ''
    set('networkPill', link.telemetry)
    set('backendName', link.cloud ? 'Supabase Online · ' + host : 'Local LAN')
    set('channelName', connection.topic)
    set('connectionState', connection.state)
    set('connectionError', connection.error ? 'Last error · ' + connection.error : '')
    set('selfTracked', connection.tracked ? 'Yes' : 'No')
    set('onlineCount', count)
    const peers = link.state.heroes.filter((p) => p.id !== link.hero.id && view.remoteVisible(p.id))
    set(
      'visiblePeers',
      peers
        .map(
          (p) =>
            p.name +
            ' · ' +
            (p.room || 'overworld') +
            ' · (' +
            p.x.toFixed(1) +
            ', ' +
            p.z.toFixed(1) +
            ') · ' +
            Math.hypot(p.x - link.hero.x, p.z - link.hero.z).toFixed(1) +
            ' m',
        )
        .join('\n') || 'None nearby',
    )
    $('connection').classList.toggle('waiting', !connection.tracked)
  }
  const viewport = window.visualViewport
  function fitChat() {
    if (input.hidden) return
    const style = $('chat').style
    style.setProperty('--visible-height', (viewport?.height ?? innerHeight) + 'px')
    style.setProperty('--visible-width', (viewport?.width ?? innerWidth) + 'px')
    style.setProperty('--visible-left', (viewport?.offsetLeft ?? 0) + 'px')
    style.setProperty(
      '--keyboard',
      Math.max(0, innerHeight - (viewport?.height ?? innerHeight) - (viewport?.offsetTop ?? 0)) + 'px',
    )
    $('messages').scrollTop = $('messages').scrollHeight
  }
  for (const event of ['resize', 'scroll']) viewport?.addEventListener(event, fitChat, { signal })
  window.addEventListener('resize', fitChat, { signal })
  $('chatClose').onclick = () => finishChat(false)
  function talk() {
    if (tab) return
    $('chatForm').hidden = false
    input.hidden = false
    $('talk').hidden = true
    chat.opened()
    fitChat()
    if (!window.navigator.maxTouchPoints && !matchMedia('(pointer:coarse)').matches)
      input.focus({ preventScroll: true })
  }
  function unstuck() {
    navigator.cancel(link.hero)
    if (assist.auto.enabled) assist.auto.toggle(link.hero)
    view.world.nav.cancel()
    link.act('unstuck')
  }
  function finishChat(submit: boolean) {
    if (submit && social.play.slash(input.value.trim())) submit = false
    if (submit && input.value.trim().toLowerCase() === '/unstuck') {
      unstuck()
      submit = false
    }
    if (submit && input.value.trim() && !chat.send(input.value.trim())) return
    composing = pendingSubmit = false
    input.value = ''
    $('chatForm').hidden = true
    input.hidden = true
    $('talk').hidden = false
    input.blur()
  }
  let composing = false,
    pendingSubmit = false
  const sendChat = () => {
    if (composing) {
      pendingSubmit = true
      return
    }
    if (!input.hidden && input.value.trim()) finishChat(true)
  }
  $('chatForm').addEventListener(
    'submit',
    (e) => {
      e.preventDefault()
      sendChat()
    },
    { signal },
  )
  $('chatSend').addEventListener('pointerdown', (e) => e.preventDefault(), { signal })
  input.addEventListener('compositionstart', () => (composing = true), { signal })
  input.addEventListener(
    'compositionend',
    () => {
      composing = false
      if (pendingSubmit) {
        pendingSubmit = false
        queueMicrotask(sendChat)
      }
    },
    { signal },
  )
  input.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.code === 'Enter' || e.keyCode === 13) {
        e.stopPropagation()
        if (!e.isComposing && !composing) {
          e.preventDefault()
          sendChat()
        }
      }
    },
    { signal },
  )
  input.addEventListener(
    'beforeinput',
    (e) => {
      if (!e.isComposing && ['insertLineBreak', 'insertParagraph'].includes(e.inputType)) {
        e.preventDefault()
        sendChat()
      }
    },
    { signal },
  )
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!input.hidden && !$('chat').contains(e.target as Node)) finishChat(false)
    },
    { signal },
  )
  app.addEventListener(
    'click',
    (e) => {
      const node = e.target as Element
      const b = node.closest('button')
      if (b === trigger) return showMenu(!!veil.hidden)
      if (node === veil) return showMenu(false)
      if (b && veil.contains(b)) showMenu(false)
      if (node.id === 'overlay' || b?.id === 'close') return toggle()
      if (!b) return
      if (b.dataset.mentor) {
        link.act('mentor', b.dataset.mentor)
        if (b.dataset.mentor === 'ascension') toggle()
        return
      }
      if (b.dataset.job) {
        const job = jobFor(link.hero.role, b.dataset.job)
        if (!job) return
        for (const card of app.querySelectorAll('[data-job]'))
          card.setAttribute('aria-pressed', String(card === b))
        const confirm = $<HTMLButtonElement>('confirmJob')
        confirm.textContent = 'Advance to ' + job.name
        confirm.dataset.advance = job.id
        confirm.disabled = false
        return
      }
      if (b.dataset.advance) {
        link.act('advanceJob', b.dataset.advance)
        toggle()
        return
      }
      if (b.dataset.claim) {
        if (b.dataset.claim.startsWith('accept:')) tracked.focus('story')
        return link.act('journal', b.dataset.claim)
      }
      if (b.dataset.cycle) return
      if (node.closest('#questLog')) return toggle('book')
      if (b.id === 'autoStatus') return $('auto').click()
      if (b.id === 'routePill' || node.id === 'stopRoute') return navigator.cancel(link.hero)
      if (b.dataset.waystone) {
        const s = stones.find((v) => v.id === b.dataset.waystone)
        if (!s || denied(link.hero, s, !!social.play.duel.match)) return
        navigator.cancel(link.hero)
        contractRoute = false
        if (assist.auto.enabled) assist.auto.toggle(link.hero)
        view.world.nav.cancel()
        toggle()
        link.act('waystone', s.id)
        return
      }
      if (b.dataset.travel) {
        contractRoute = false
        const z = zoneDetails(+b.dataset.travel)
        return travel(z.goal, z.name, true)
      }
      if (b.dataset.go) return guide(b.dataset.go)
      if (b.dataset.route === 'objective') tracked.focus('campaign')
      if (b.id === 'quest') {
        const key = $<HTMLSelectElement>('trackedQuest').value
        if (key && key !== 'campaign') return guide(key)
      }
      if (b.dataset.recipe) {
        inspected = +b.dataset.recipe
        confirmMount = 0
        refresh(link.hero)
        return
      }
      if (b.id === 'rates') {
        const info = $<HTMLDialogElement>('rateInfo')
        info.onkeydown = (e) => e.stopPropagation()
        return info.showModal()
      }
      if (b.id === 'closeRates') return $<HTMLDialogElement>('rateInfo').close()
      if (b.id === 'unride') {
        link.act(6)
        return toggle()
      }
      if (tab === 'pets' && petUI.click(b, link.hero)) return
      if (panels.click(b)) return
      if (b.dataset.demo) {
        const state = showcase!.play(b.dataset.demo)
        for (const key of ['flight', 'run'] as const)
          document
            .querySelector('[data-demo="' + key + '"]')
            ?.setAttribute('aria-pressed', String(state[key]))
        return
      }
      if ('abort' in b.dataset || 'attempt' in b.dataset) {
        if ('abort' in b.dataset) confirmMount = 0
        else if (++confirmMount >= (inspected >= 8 ? 3 : 2)) {
          link.act('craftMount', String(inspected) + (inspected >= 8 ? ',confirm' : ''))
          confirmMount = 0
        }
        refresh(link.hero)
        return
      }
      if (b.dataset.mount) {
        inspected = +b.dataset.mount
        confirmMount = 0
        refresh(link.hero)
        $('mountStage').parentElement!.scrollTop = 0
        return
      }
      if (b.dataset.filter) {
        confirmMount = 0
        if (b.dataset.filter !== 'All') inspected = mounts.findIndex((m) => m.rank === b.dataset.filter)
        filter = b.dataset.filter
        refresh(link.hero)
        return
      }
      if (b.dataset.stable || b.dataset.ride) {
        const action = (b.dataset.stable ?? b.dataset.ride) as StableAction
        if (tab === 'summoning' && ['seal', 'orb', 'openBox'].includes(action)) {
          b.disabled = true
          window.setTimeout(() => {
            if (b.isConnected) b.disabled = false
          }, 1500)
        }
        if (action === 'summon') {
          navigator.cancel(link.hero)
          view.world.nav.cancel()
          if (assist.auto.enabled) assist.key('KeyZ')
          toggle()
        }
        link.act(action, b.dataset.index)
        return
      }
      if (b.id === 'quest' || b.dataset.route) {
        returnToHub = tab === 'summoning' && b.dataset.route === 'stable'
        if (link.hero.room) return
        const p = link.hero
        if (lesson(p) === 'box') {
          toggle('bag')
          return
        }
        if (
          !p.growth.legacy &&
          (!p.quest || p.quest === 2) &&
          (p.progress || (!p.quest && !$('elder').hidden)) &&
          (!b.dataset.route || b.dataset.route === 'objective')
        ) {
          $('elder').hidden = true
          navigator.cancel(p)
          toggle(p.quest ? 'forge' : 'skills')
          return
        }
        if (tab) toggle()
        $('elder').hidden = true
        view.world.nav.cancel()
        contractRoute = false
        if (b.id === 'quest' && navigator.active && navigator.mode !== 'travel') navigator.cancel(link.hero)
        else
          navigator.start(
            link.hero,
            b.dataset.route === 'bridle'
              ? 'bridle'
              : b.dataset.route === 'stable'
                ? 'stable'
                : b.dataset.route === 'shop'
                  ? 'shop'
                  : p.quest === 6 &&
                      !lesson(p) &&
                      (b.dataset.route === 'objective' || navigator.report !== 6)
                    ? 'slay'
                    : b.dataset.route === 'objective'
                      ? 'objective'
                      : 'default',
          )
        return
      }
      if (b.id === 'npc' || b.dataset.act === 'return') navigator.cancel(link.hero)
      if (b.dataset.expedition && tab) toggle()
      if (b.dataset.tab) toggle(b.dataset.tab as Tab)
      if (b.dataset.act === 'unstuck') {
        unstuck()
        toggle()
        return
      }
      if (b.dataset.act) {
        link.act(b.dataset.act === '5' ? 5 : (b.dataset.act as Action))
        if (b.dataset.act === 'return') toggle()
      }
      if (b.id === 'characters') {
        location.hash = 'characters'
        location.reload()
        return
      }
      if (b.id === 'talk') talk()
      if (b.id === 'calm') {
        view.options.reduced = !view.options.reduced
        syncMotion()
        localStorage.calm = view.options.reduced ? '1' : '0'
        b.textContent = 'Reduced motion and flashes · ' + (view.options.reduced ? 'On' : 'Off')
      }
    },
    { signal },
  )
  const social = socialUI(link, view, (name) => (name ? chat.whisper(name) : talk()), signal, travel, audio)
  // Browsing blocks manual world input, not simulation or automated movement.
  const blocksAutomation = () =>
    link.needsReload ||
    link.hero.downed ||
    !!link.hero.activity ||
    life.kitchen.open ||
    payouts.visible() ||
    expeditions.visible() ||
    !!social.play.duel.match ||
    !!document.querySelector('#merchant[open]')
  const modal = () =>
    link.needsReload ||
    life.kitchen.open ||
    payouts.visible() ||
    expeditions.visible() ||
    link.hero.downed ||
    !veil.hidden ||
    !!tab ||
    !input.hidden ||
    social.inspecting() ||
    !!document.querySelector('#merchant[open]')
  function key(code: string) {
    if (link.needsReload) return true
    if (movie.active())
      return (
        ['Enter', 'KeyB', 'KeyI', 'KeyJ', 'KeyM', 'KeyV', 'KeyY', 'KeyU', 'KeyO', 'KeyP', 'KeyK'].includes(
          code,
        ) ||
        (code === 'KeyC' && !link.hero.flying)
      )
    if (expeditions.visible()) {
      if (code === 'Escape') expeditions.close()
      return true
    }
    if (!veil.hidden) {
      if (
        ![
          'Escape',
          'KeyC',
          'KeyB',
          'KeyI',
          'KeyK',
          'KeyV',
          'KeyY',
          'KeyU',
          'KeyJ',
          'KeyO',
          'KeyM',
        ].includes(code)
      )
        return true
      showMenu(false)
      if (code === 'Escape') return true
    }
    if (!input.hidden) {
      if (code === 'Enter' || code === 'Escape') finishChat(code === 'Enter')
      return true
    }
    if (!tab && !social.inspecting()) {
      if (!modal() && !social.play.duel.match && life.key(code)) return true
      if (assist.key(code)) return true
      if (code === 'KeyO' || code === 'KeyP') {
        social.network.toggle()
        return true
      }
    }
    if (!tab && code === 'Escape' && social.escape()) return true
    if (social.inspecting()) return true
    if (code === 'Enter' && !tab) {
      talk()
      return true
    }
    if (
      code === 'Escape' &&
      (tab === 'forge' || tab === 'bag') &&
      document.querySelector('[data-cancel]')
    ) {
      document.querySelector<HTMLButtonElement>('[data-cancel]')!.click()
      return true
    }
    if (code === 'Escape') {
      toggle(tab ? undefined : 'settings')
      return true
    }
    if (code === 'KeyI') {
      toggle('bag')
      return true
    }
    if (
      code === 'KeyK' ||
      (code === 'KeyC' && (!link.hero.flying || tab || navigator.active || assist.auto.enabled))
    ) {
      toggle(code === 'KeyK' ? 'skills' : 'status')
      return true
    }
    if (code === 'KeyY' || code === 'KeyU') {
      if (code === 'KeyY') toggle('pets')
      else togglePet()
      return true
    }
    if (code === 'KeyV') {
      toggle('stable')
      return true
    }
    const index = ['KeyB', 'KeyJ', 'KeyM'].indexOf(code)
    if (index >= 0) {
      toggle(tabs[index])
      return true
    }
    return !!tab
  }
  let lastMinute = -1,
    lastCheck = -1,
    badges = 0
  const countFrames = fpsMeter($('fpsCounter'))
  function update(dt: number) {
    countFrames(view.graphics.current.fps)
    expeditions.update(dt)
    for (const e of link.events) social.play.boss.event(e)
    social.play.update()
    if (view.ambience.flutter) audio.play('wings')
    if (banner > 0 && (banner -= dt) <= 0) $('arrival').hidden = true
    const h = link.hero

    movie.check()
    if (link.needsReload) return
    life.update(movie.active() || !!social.play.duel.match || modal())
    const yaw = view.input.yaw
    if (tab === 'caretaker' && h.metCaretaker) toggle('pets')
    if (h.activePetId) preferredPet = h.activePetId
    if (lastPet !== h.activePetId) {
      lastPet = h.activePetId
      if (lastPet) audio.play('coin')
    }
    hide('petQuick', !h.ownedPets?.length)
    const petButton = $('petQuick')
    if (petButton.getAttribute('aria-pressed') !== String(!!h.activePetId) || !petButton.title) {
      petButton.setAttribute('aria-pressed', String(!!h.activePetId))
      petButton.title = (h.activePetId ? 'Dismiss' : 'Summon') + ' Pet [U]'
      petButton.setAttribute('aria-label', petButton.title)
    }
    const mounted = h.riding >= 0
    if (app.classList.contains('mounted') !== mounted || app.classList.contains('airborne') !== h.flying) {
      app.classList.toggle('mounted', mounted)
      app.classList.toggle('airborne', h.flying)
      hide('ride', !mounted)
      const lift = h.flying ? 'Ascend' : 'Jump'
      $('jump').setAttribute('aria-label', lift)
      $('jump').title = lift + ' · Space'
      elapsed = 1
    }
    for (const e of link.events) {
      if (e.questReward) {
        if (e.actor === h.id) {
          const side = lifeQuests.find((q) => q.id === e.questReward?.id)
          if (side) {
            audio.play('quest')
            notify(side.name + ' · Unlocked ' + pets[side.pet].name)
            continue
          }
          $('notifications').replaceChildren()
          if (e.questReward.id === companion.id) {
            if (tab === 'pets') toggle()
            afterReward = companion.id
          }
          if (e.questReward.id === ascension.id) afterReward = ascension.id
          else audio.play('quest')
          payouts.push(h, e.questReward)
          elapsed = 1
        }
        continue
      }
      if (e.petPickup) {
        if (e.actor === h.id) audio.play('coin')
        continue
      }
      view.fx(e)
      if (e.actor === h.id || e.target === h.id) {
        if (
          e.reveal !== undefined &&
          e.pull &&
          e.actor === h.id &&
          tab === 'summoning' &&
          !document.getElementById('ritual')
        ) {
          const id = e.reveal,
            pull = e.pull
          audio.play('magic')
          ritual(
            id,
            e.message ?? '',
            (el) => {
              showcase ??= stage(signal)
              showcase.mount(el, id)
            },
            () => link.act(pull.action, pull.lock),
            () => link.act('equip', String(id)),
            view.options.reduced,
          )
          continue
        }
        if (e.reveal !== undefined) {
          const m = mounts[e.reveal],
            card = $('reveal')
          card.dataset.tier = m.rank
          card.textContent = m.rank + '　✦　' + m.name
          card.hidden = false
          card.getAnimations().forEach((a) => a.cancel())
          const flash = card.animate(
            [
              { opacity: 0, transform: 'scale(.55)' },
              { offset: 0.18, opacity: 1, transform: 'scale(1.05)' },
              { offset: 0.78, opacity: 1, transform: 'scale(1)' },
              { opacity: 0 },
            ],
            1200,
          )
          flash.onfinish = () => (card.hidden = true)
        }
        if (e.message) {
          if (e.message.includes('+5 stat points')) {
            audio.play('level')
            if (!view.options.reduced) view.options.impact.trigger(true)
          }
          if (e.message.startsWith('Arrived at ')) {
            view.waystones.arrive()
            audio.play('magic')
          }
          if (e.message.startsWith('Waystone Attuned:')) {
            audio.play('magic')
            const toast = document.createElement('div')
            toast.className = 'attunement'
            toast.textContent = e.message
            $('guidance').append(toast)
            window.setTimeout(() => toast.remove(), 2200)
            continue
          }
          if (/^(Sold |Purchased |Material purchased)/.test(e.message)) audio.play('coin')
          if (/^(Weapon upgraded|ENHANCEMENT|CRAFT )/.test(e.message)) audio.play('forge')
          if (/^FAILED/.test(e.message)) audio.play('fail')
          if (e.purchase && assist.shop.receipt(e.purchase, e.message)) continue
          if (e.message.includes(' won ') || e.message === 'All passed') {
            message('Realm', e.message)
            notify(e.message)
            $('notifications').lastElementChild?.classList.add('lootResult')
          } else if (e.message.startsWith('CRAFT ')) {
            const card = $('reveal')
            card.hidden = false
            card.textContent = e.message
            card.dataset.tier = 'S'
            card.animate(
              [
                { transform: 'scale(.35)', opacity: 0 },
                { offset: 0.4, transform: 'scale(1.12)', opacity: 1 },
                { offset: 0.85, transform: 'scale(1)', opacity: 1 },
                { opacity: 0 },
              ],
              2400,
            ).onfinish = () => (card.hidden = true)
          } else if (e.message.startsWith('Skill learned') && !h.quest && !h.growth.legacy) sound(5)
          else if (!panels.feedback(e.message)) notify(e.message)
        } else if (e.miss) audio.play('miss')
        else if (e.siphon || e.heal) audio.play('heal')
        else if (e.actor === h.id && !e.chain && !e.landing) {
          const pair = {
            Warrior: ['slash', 'steel'],
            Mage: ['magic', 'arcane'],
            Archer: ['bow', 'arrow'],
            Assassin: ['blades', 'steel'],
          }[h.role]
          audio.play(pair[Number(!!e.damageOnly)])
          if (e.crit) audio.play('crit')
        } else if (e.amount && e.target === h.id) audio.play('steel')
      }
    }
    link.events.length = 0
    for (const m of link.chat.splice(0)) if (!social.blocked.has(m.name)) chat.receive(m)
    if (previousStatus !== link.status && link.status !== 'Connecting') {
      if (!previousStatus) message('Realm', 'Welcome to Windreach Vale!')
      if (link.status !== 'Online' || previousStatus) message('Realm', link.status)
      previousStatus = link.status
    }
    elapsed += dt
    if (elapsed < 0.08) return
    elapsed = 0
    const bearing = (yaw / Math.PI) * 180
    const base = Math.round(bearing / 11.25)
    ticks.forEach((el, i) => {
      const k = base + i - 16
      const d = (k * 11.25 - bearing) * 2.09
      const name = k % 4 === 0 ? compassNames[(((k / 4) % 8) + 8) % 8] : ''
      if (el.textContent !== name) el.textContent = name
      const transform = 'translateX(' + d.toFixed(1) + 'px)'
      if (el.dataset.offset !== transform) {
        el.dataset.offset = transform
        el.style.transform = transform
      }
      el.classList.toggle('major', !!name)
    })

    if (tab === 'settings') updateNetwork()
    stream()
    const q = questFor(h)
    const objective = tracked.update(h, payouts.visible())
    const routing = !!objective && navigator.active && !contractRoute
    const campaign =
      objective?.key === companion.id || objective?.key === ascension.id
        ? levelQuests(h).find((row) => row.id === objective.key)
        : undefined
    $('quest').classList.toggle('levelCampaign', !!campaign)
    const bridle = objective?.key === 'bridle'
    const story = objective?.key === 'story' && h.journal ? stories[h.journal.stage] : undefined
    const dest =
      navigator.destination ??
      (campaign
        ? campaign.goal
        : story
          ? !story.target && h.journal!.count >= story.total
            ? town[0]
            : story.objectiveTarget
          : bridle
            ? h.bridle === 1
              ? meadow
              : town[2]
            : goalFor(h))
    const route = navigator.destination ? [...navigator.nodes, navigator.destination] : undefined
    const at = zone(h.x, h.z)
    view.ambience.zone = at
    audio.update(h.room ? 'Dungeon' : at)
    if (previous && previous.resetSeq === h.resetSeq && distance(previous, h) < 12) {
      const entry = crossing(previous, h)
      if (entry) {
        fade?.cancel()
        ribbon.textContent = entry.name + ' · Lv ' + levels[entry.name]
        ribbon.hidden = false
        fade = ribbon.animate(
          [{ opacity: 0 }, { offset: 0.1, opacity: 1 }, { offset: 0.81, opacity: 1 }, { opacity: 0 }],
          2200,
        )
        fade.onfinish = () => {
          ribbon.hidden = true
        }
      }
    } else if (!ribbon.hidden) {
      fade?.cancel()
      ribbon.hidden = true
    }
    previous = { x: h.x, z: h.z, resetSeq: h.resetSeq }
    if (last !== at) {
      last = at
      set('zone', at)
    }
    const identity = h.name + ' · ' + jobName(h)
    if (prevName !== identity) {
      prevName = identity
      set('name', identity)
      $('name').classList.toggle('expert', !!h.advancedJobId)
    }
    const count = String(link.online)
    set('online', count)
    $('online').classList.toggle('waiting', count === '…')
    set('level', String(h.level))
    const stats = derived(h)
    const remaining = points(h),
      train = h.growth.ranks.some((_, i) => !skillGate(h, i).reason)
    if (tab === 'book') refreshBook?.(h)
    const second = Math.floor(Date.now() / 1000)
    if (second !== lastCheck) {
      lastCheck = second
      badges = h.journal ? claimable(h.journal) : 0
    }
    if ($('quest').dataset.story !== String(!!story)) $('quest').dataset.story = String(!!story)
    hide('routePill', !navigator.active)
    if (navigator.active)
      set(
        'routePill',
        navigator.phase
          ? 'Auto-Quest: ' + navigator.status(h)
          : (navigator.travelingZone ? 'Auto-Travel · ' : 'Auto-Questing · ') + navigator.label,
      )
    trigger.classList.toggle('notice', !!badges || !!remaining || train || !!$('socialCount').textContent)
    if (!veil.hidden) {
      set('statusCount', remaining ? '+' + remaining + ' Pts' : '')
      set('bagCount', h.growth.gear.length + '/' + h.bagCapacity)
      set('skillsCount', train ? '!' : '')
      const stock = h.boxes + h.orbs + h.seals.reduce((a, b) => a + b, 0)
      set('summoningCount', stock ? String(stock) : '')
      set('stableCount', String(h.mounts.length))
      set('petsCount', String(h.ownedPets.length))
      set(
        'bookCount',
        badges ? badges + ' ready' : String(Number(!patrolComplete(h)) + Number(h.bridle === 1)),
      )
    }
    const vitals = social.play.duel.self ?? h
    set('health', Math.ceil(vitals.hp) + ' / ' + stats.hp)
    set('mana', 'MP　' + Math.floor(vitals.mp) + ' / ' + stats.mana)
    width($('hp'), vitals.hp / stats.hp)
    width($('mp'), vitals.mp / stats.mana)
    width($('xp').querySelector('i')!, h.xp / needed(h.level))
    label($('xp').querySelector('b')!, h.xp + ' / ' + needed(h.level) + ' XP')
    const actions = h.mounts.includes(h.riding) ? (mountSkills[h.riding] ?? []) : []

    const bar = $('mountBar')
    const mark = actions.length + ':' + h.riding + ':' + h.mountCD.map(Math.ceil).join()
    if (bar.dataset.mark !== mark) {
      $('interact').querySelector('kbd')!.textContent = actions.length ? 'Shift + G' : 'G'
      bar.dataset.mark = mark
      bar.innerHTML = actions
        .map(
          (id, j) =>
            `<button data-cast="${j}" aria-label="${signatures[id].name}" title="${signatures[id].name} · ${j ? 'T' : 'G'}" ${h.mountCD[j] ? 'disabled' : ''}>
              <i>${icon(id === 13 || id === 5 ? 'swoop' : j ? 'stars' : 'wing')}${h.mountCD[j] ? '<b>' + Math.ceil(h.mountCD[j]) + '</b>' : ''}</i>
              <span>${signatures[id].name}</span><kbd>${j ? 'T' : 'G'}</kbd></button>`,
        )
        .join('')
    }
    if (tab === 'pets') petUI.update(h)
    else if (tab) refresh(h)
    social.update()
    $('boost').setAttribute('aria-pressed', String(!!h.boosting))
    $('boost').style.setProperty(
      '--thrust',
      (h.boosting ? (h.flying ? Math.min(1, h.energy / 0.8) : 1) : 0) * 100 + '%',
    )
    set(
      'grit',
      h.radiance
        ? (signatures[mountSkills[h.riding]?.[h.riding === 9 ? 1 : 0]]?.name ?? 'Boost') +
            ' · ' +
            Math.ceil(h.radiance) +
            's'
        : h.roar
          ? skills[4].name + ' · ' + Math.ceil(h.roar) + 's'
          : '',
    )
    $('pips').style.setProperty('--drain', h.window / 0.85 + '')
    $('pips')
      .querySelectorAll('u')
      .forEach((el, i) => el.classList.toggle('lit', h.combo > i))
    hide(
      'interact',
      !link.state.nodes.some((n) => !n.wait && distance(n, h) < 4 && Math.abs(h.y - crystalsAt(n)) < 5),
    )
    trigger.classList.toggle('guiding', !h.quest && !!h.progress && !h.growth.legacy)
    set('qname', objective?.name ?? '')
    const training = lesson(h)
    const steps =
      !h.growth.legacy &&
      (!h.quest
        ? [
            h.progress ? 'Kael' : '',
            h.growth.ranks.slice(0, 5).some(Boolean) ? 'Active' : '',
            h.growth.ranks.slice(5).some(Boolean) ? 'Passive' : '',
          ]
        : h.quest === 2 && h.progress
          ? ['Smith']
          : training === 'ride'
            ? ['Mount']
            : training === 'straps'
              ? ['Stable']
              : [])
    const checks = steps
      ? steps
          .filter(Boolean)
          .map((s) => '✓ ' + s)
          .join(' ')
      : ''
    set('checks', !objective || campaign || story || bridle ? '' : checks)
    set(
      'task',
      !objective
        ? ''
        : campaign
          ? campaign.task
          : bridle
            ? h.bridle === 1
              ? 'Defeat a meadow beast'
              : 'Talk to the Stable Master'
            : story
              ? story.task + ' · ' + h.journal!.count + '/' + story.total
              : !h.quest && h.growth.legacy
                ? 'Speak with ' + (h.progress ? 'the Quartermaster' : 'Elder Kael')
                : q.task +
                  (q.count > 1 || (h.quest === 6 && !lesson(h)) ? '　' + h.progress + '/' + q.count : ''),
    )
    assist.update()
    const soup = available(h, broth),
      astral = available(h, elixir)
    set('quantity', String(h.potions + h.greater + soup + astral))
    label(
      document.querySelector('.a5 .tip small')!,
      h.potions +
        ' regular · ' +
        h.greater +
        ' greater · ' +
        soup +
        ' broth · ' +
        astral +
        ' astral · ' +
        (h.potions + h.greater + soup + astral < 4 ? 'Buy in Haven · 5 gold' : '4s cooldown'),
    )
    hide('quest', !objective)
    hide('foldQuest', !objective)
    hide('heading', !dest)
    $('quest').classList.toggle('routing', routing)
    hide('stopRoute', !routing)
    const title = story
      ? story.name + ' · ' + story.task + ' · Auto-Quest'
      : routing
        ? 'Cancel navigation'
        : 'Click to Auto-Navigate'
    if ($('quest').title !== title) $('quest').title = title
    const meters = dest ? Math.round(distance(h, dest)) + ' m' : ''
    set('goal', !objective || story || navigator.active ? '' : meters)
    set(
      'routeStatus',
      !objective
        ? ''
        : campaign
          ? campaign.action
          : story
            ? h.journal!.count >= story.total
              ? story.target
                ? 'Completing…'
                : '✓ Tap to claim'
              : story.region.name + ' · J'
            : routing
              ? navigator.mode === 'hunt'
                ? 'Auto-Hunting ' +
                  navigator.label +
                  ' (' +
                  (training === 'straps'
                    ? (h.straps ?? 0) + '/3'
                    : training === 'titanLevel'
                      ? h.level + '/7'
                      : h.progress + '/' + q.count) +
                  ')'
                : 'Navigating → ' + navigator.label + ' · ' + meters
              : '➤ Auto-Navigate',
    )
    if (dest) {
      const dir = Math.atan2(dest.x - h.x, h.z - dest.z) - yaw
      const dx = Math.atan2(Math.sin(dir), Math.cos(dir)) * 120
      $('heading').style.left = 'calc(50% + ' + clampDistance(dx) + 'px)'
    }
    actionButtons.forEach((b) => {
      const i = Number(b.dataset.skill)
      if (active.includes(i)) {
        const gate = skillGate(h, active.indexOf(i))
        b.classList.toggle('sealed', !gate.current)
        if (b.dataset.hint !== 'Lv ' + gate.level) b.dataset.hint = 'Lv ' + gate.level
        label(
          b.querySelector('small')!,
          gate.current
            ? fee(h, i, skills[i].cost) +
                ' MP · ' +
                skillCooldown(h, skills[i].cd, gate.current).toFixed(1) +
                's'
            : 'Unlock in Skills [K] · Lv ' + gate.level,
        )
      }
      const duel = social.play.duel
      const remaining =
        duel.match && duel.self
          ? Math.max(0, (duel.self.cd[i] + duel.match.start - Date.now()) / 1000)
          : h.cds[i]
      const cooldown =
        'conic-gradient(#0b0907c9 ' +
        Math.min(
          100,
          (100 * remaining) / (i === 0 && h.combo ? comboTimes(h.role)[h.combo - 1] : skills[i].cd),
        ) +
        '%,transparent 0)'
      if (b.dataset.cooldown !== cooldown) {
        b.dataset.cooldown = cooldown
        b.querySelector('i')!.style.background = cooldown
      }
      label(b.querySelector('b')!, i && remaining > 0 ? Math.ceil(remaining).toString() : '')
      b.classList.toggle(
        'dim',
        vitals.mp < fee(h, i, skills[i].cost) || (h.flying && i !== 0 && i !== 6 && i !== 5),
      )
      if (i === 0)
        label(
          b.querySelector('.tip strong')!,
          h.flying ? (h.riding < 8 || h.riding === 10 ? 'Aerial strike' : 'Dragon breath') : skills[0].name,
        )
      if (i === 6) {
        const id = rideChoice(h),
          locked = id < 0
        b.classList.toggle('active', h.riding >= 0)
        b.classList.toggle('locked', locked)
        const title = locked
          ? h.level < 3
            ? 'Unlock your first mount at Level 3 (Quest: First Bridle)'
            : 'Equip a mount in Stables · V'
          : h.riding >= 0
            ? 'Dismount'
            : mounts[id].name
        if (b.title !== title) {
          b.title = title
          b.setAttribute('aria-label', title)
          b.querySelector('.tip')!.innerHTML = '<strong>' + title + '</strong>'
        }
      }
    })
    draw($<HTMLCanvasElement>('radar'), h, link.state, h.yaw, false, route)
    if (tab === 'map') updateStone($('content'), h, !!social.play.duel.match)
    if (tab === 'map') draw($<HTMLCanvasElement>('atlas'), h, link.state, h.yaw, true, route)
    if (tab) panels.refresh()
    const minute = Math.floor(Date.now() / 60000)
    if (minute !== lastMinute) {
      lastMinute = minute
      label($('clock').querySelector('b')!, new Date().toTimeString().slice(0, 5))
    }
  }
  function clampDistance(x: number) {
    return Math.max(-158, Math.min(158, x))
  }
  return {
    openStone: (s: Stone) => toggle('map', s),
    movie,
    key,
    social,
    assist,
    navigator,
    modal,
    blocksAutomation,
    togglePet,
    update,
    dispose: () => {},
  }
}
