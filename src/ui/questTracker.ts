import { patrolComplete, questFor, type Hero } from '../game.ts'
import { periods, stories, tasks, type Period } from '../journal.ts'
import { lesson } from '../mounts.ts'
import { claimed } from '../questState.ts'

type Pin = { k: Period; i: number; name: string; event: ReturnType<typeof tasks>[number][1]; total: number }
type Choice = { key: string; name: string; pin?: Pin }
// The Stable Master also offers this at level 3 outside the guided riding lessons.
const bridleAvailable = (h: Hero) => h.level >= 3 && !claimed(h, 'bridle') && !lesson(h)
export function objectives(h: Hero) {
  const choices: Choice[] = []
  if (!patrolComplete(h)) choices.push({ key: 'campaign', name: questFor(h).name })
  const j = h.journal
  const s = j && stories[j.stage]
  if (s && h.level >= s.level) choices.push({ key: 'story', name: s.name })
  if (bridleAvailable(h)) choices.push({ key: 'bridle', name: 'First Bridle' })
  if (!j) return choices
  for (const k of periods) {
    const c = j[k]
    tasks(k, c.level).forEach(([name, event, total], i) => {
      if (!c.claimed.includes(i))
        choices.push({ key: k + ':' + i, name: k + ' · ' + name, pin: { k, i, name, event, total } })
    })
  }
  return choices
}

// Keep the existing single-row HUD footprint. Choosing a different objective
// changes the pin only. Travel still requires an explicit click on the row.
export function tracker(select: HTMLSelectElement, frame: HTMLElement, reduced: () => boolean) {
  let signature = '',
    selected = '',
    shown = '',
    campaign = '',
    chapter = '',
    pulse = false
  let choices: Choice[] = []
  const highlight = () => {
    if (!reduced())
      frame.animate(
        [
          { boxShadow: 'inset 0 0 0 1px #e6c273' },
          {
            boxShadow: 'inset 0 0 20px #f4b33655, 0 0 14px #f2b6468c',
            offset: 0.3,
          },
          { boxShadow: 'inset 0 0 0 1px #e6c27322' },
        ],
        { duration: 1200, easing: 'ease-out' },
      )
  }
  select.onchange = () => {
    selected = select.value
    select.blur()
  }
  select.onkeydown = (e) => e.stopPropagation()
  return {
    focus(key: string) {
      selected = key
    },
    update(h: Hero, modal: boolean) {
      const j = h.journal
      const current = patrolComplete(h) ? '' : questFor(h).name
      const stage = j && h.level >= stories[j.stage]?.level ? stories[j.stage].name : ''
      const bridle = bridleAvailable(h)
      const key = [current, stage, bridle, ...periods.map((k) => j && [j[k].key, ...j[k].claimed])].join(
        '|',
      )
      if (key !== signature) {
        const newBridle = bridle && !choices.some((c) => c.key === 'bridle')
        choices = objectives(h)
        if (signature && current && campaign !== current) selected = 'campaign'
        else if (signature && stage && chapter !== stage) selected = 'story'
        else if (signature && newBridle && !chapter) selected = 'bridle'
        campaign = current
        chapter = stage
        signature = key
        select.replaceChildren(...choices.map((c) => new Option(c.name, c.key)))
        select.parentElement!.hidden = choices.length < 2
      }
      const choice = choices.find((c) => c.key === selected) ?? choices[0]
      selected = choice?.key ?? ''
      if (select.value !== selected) select.value = selected
      if (shown !== choice?.name) {
        if (shown) pulse = true
        shown = choice?.name ?? ''
      }
      if (pulse && !modal && !h.validatingQuest) {
        pulse = false
        highlight()
      }
      return choice
    },
  }
}
