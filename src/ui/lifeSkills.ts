import type { AudioEngine } from '../audio/audioEngine.ts'
import type { Link } from '../link.ts'
import { firstStack, marker, mineTime, nearbySite, recipes, veinName } from '../lifeSkills.ts'
import { closeButton } from './close.ts'
import { bowl, fish, glyph, lifeArt, pick } from './lifeArt.ts'
import './lifeSkills.css'

const clock = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
export function lifeHUD(link: Link, audio: AudioEngine, stopTravel: () => void) {
  const prompt = document.createElement('button')
  prompt.hidden = true
  prompt.id = 'lifePrompt'
  document.getElementById('prompts')!.append(prompt)

  const buff = document.createElement('button')
  buff.id = 'mealBuff'
  buff.hidden = true
  buff.innerHTML = glyph(bowl)
  const tooltip = document.createElement('div')
  tooltip.id = 'mealTip'
  tooltip.setAttribute('role', 'tooltip')
  buff.setAttribute('aria-describedby', tooltip.id)
  const vitals = document.getElementById('vitals')!
  vitals.append(buff)
  vitals.after(tooltip)

  const bar = document.createElement('section')
  bar.id = 'lifeBar'
  bar.hidden = true
  document.getElementById('north')!.after(bar)
  bar.innerHTML = `<div><header><strong></strong><small></small></header>
    <div class="lifeTrack"><i></i><b></b></div></div>
    <button class="primary">Reel In <kbd>Space</kbd></button>`
  const reel = bar.querySelector('button')!,
    title = bar.querySelector('strong')!,
    level = bar.querySelector('small')!,
    fill = bar.querySelector('i')!,
    needle = bar.querySelector('b')!

  const kitchen = document.createElement('dialog')
  kitchen.id = 'hearth'
  kitchen.setAttribute('aria-labelledby', 'hearthName')
  kitchen.innerHTML = `<header>${glyph(bowl)}<div><small>Cooking</small><h2 id="hearthName">Sanctuary Hearth</h2></div>${closeButton('Close cooking')}</header>
    <section>${recipes
      .map(
        ({ fish, meal, effect }, i) => `<article>
      <div class="dish">${lifeArt(10, i)}</div><div><strong>${meal}</strong><p>${effect} for 10m</p></div>
      <span>${lifeArt(9, i)}<span>${fish}<small></small></span></span>
      <button data-cook="${i}" aria-label="Cook ${meal}">Cook</button></article>`,
      )
      .join('')}</section>
    <footer>Use meals from Inventory [B]. Only one meal can be active at a time.</footer>`
  document.getElementById('hud')!.append(kitchen)
  const buttons = [...kitchen.querySelectorAll<HTMLButtonElement>('[data-cook]')]
  kitchen.querySelector<HTMLButtonElement>('header button')!.onclick = () => kitchen.close()
  kitchen.onkeydown = (e) => e.stopPropagation()
  buttons.forEach((button, i) => (button.onclick = () => link.act('gather', 'life:cook:' + i)))
  let counts = ''
  function updateKitchen() {
    const h = link.hero
    if (nearbySite(h)?.kind !== 'cook') return kitchen.close()
    const key = h.life?.stacks.join() + '/' + h.growth.stackLocks?.join()
    if (counts === key) return
    counts = key
    buttons.forEach((button, i) => {
      const count = h.life?.stacks[i] ?? 0
      const locked = h.growth.stackLocks?.includes(firstStack + i)
      button.disabled = !count || !!locked
      button.classList.toggle('primary', !button.disabled)
      button.previousElementSibling!.querySelector('small')!.textContent = locked
        ? 'Locked'
        : count + ' / 1'
    })
  }
  function start() {
    const site = nearbySite(link.hero)
    if (!site || link.hero.activity) return false
    stopTravel()
    if (site.kind === 'cook') {
      updateKitchen()
      kitchen.showModal()
    } else link.act('gather', 'life:' + site.kind)
    return true
  }
  prompt.onclick = start
  reel.onclick = () => link.act('gather', 'life:reel')
  let phase = '',
    lastPrompt = '',
    lastBuff = '',
    clink = 0
  function key(code: string) {
    if (link.hero.activity) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) link.act('gather', 'life:cancel')
      if (code === 'Escape') {
        link.act('gather', 'life:cancel')
        return true
      }
      if (code === 'KeyE' || code === 'Space') {
        if (link.hero.activity.kind === 'fish') reel.click()
        return true
      }
    }
    return code === 'KeyE' && start()
  }
  function update(blocked: boolean) {
    const h = link.hero,
      a = h.activity,
      meal = h.meal
    if (kitchen.open) updateKitchen()
    const status = meal ? meal.index + '/' + Math.ceil(meal.remaining) : ''
    if (status !== lastBuff) {
      lastBuff = status
      buff.hidden = !meal
      if (meal) {
        const r = recipes[meal.index]
        tooltip.textContent = r.meal + ' · ' + clock(Math.ceil(meal.remaining)) + ' remaining\n' + r.effect
        buff.setAttribute('aria-label', r.meal)
      }
    }
    const site = blocked || a ? undefined : nearbySite(h)
    const label = site?.kind ?? ''
    if (lastPrompt !== label) {
      lastPrompt = label
      prompt.hidden = !site
      if (site)
        prompt.innerHTML =
          (label === 'fish'
            ? glyph(fish) + 'Cast Line'
            : label === 'mine'
              ? glyph(pick) + 'Mine Ore'
              : glyph(bowl) + 'Cook') + '<kbd>E</kbd>'
    }
    if (!a || blocked) {
      if (phase) {
        bar.hidden = true
        phase = ''
        clink = 0
      }
      return
    }
    const bite = a.kind === 'fish' && a.time >= a.wait
    const next = bite ? 'bite' : a.kind
    if (next !== phase) {
      phase = next
      bar.hidden = false
      bar.dataset.phase = phase
      title.textContent = a.kind === 'mine' ? veinName(a.index) : bite ? 'BITE!' : 'Waiting for a bite…'
      level.textContent =
        a.kind === 'mine' ? 'Mining Lv ' + (h.life?.mining ?? 1) : 'Fishing Lv ' + (h.life?.fishing ?? 1)
      reel.hidden = !bite
      needle.hidden = !bite
      if (a.kind === 'fish' && bite) {
        audio.play('coin')
        fill.style.left = 100 * (a.center - a.width / 2) + '%'
        fill.style.width = 100 * a.width + '%'
      } else fill.style.left = '0'
    }
    if (a.kind === 'mine') {
      fill.style.width = (100 * a.time) / mineTime + '%'
      const hit = Math.floor((a.time + 0.16) / 0.6)
      if (hit > clink) audio.play('steel')
      clink = hit
    } else if (bite) needle.style.left = 100 * marker(a) + '%'
    else fill.style.width = (100 * a.time) / a.wait + '%'
  }
  return { key, update, kitchen }
}
