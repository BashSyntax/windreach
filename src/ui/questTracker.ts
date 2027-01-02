import { levelQuests } from '../advancement.ts'
import { questFor, type Hero } from '../game.ts'
import { stories } from '../journal.ts'
import { campaignIds, claimed } from '../questState.ts'

type Choice = { key: string; name: string; id?: string }
const mainKeys = new Set(['campaign', 'story', 'bridle'])

// First Bridle can be started during Forge if the upcoming riding lesson still needs a mount.
const bridleAvailable = (h: Hero) =>
  h.quest === 2 &&
  !h.growth.legacy &&
  h.level >= 3 &&
  !h.mounts.length &&
  !h.boxes &&
  !claimed(h, 'bridle') &&
  !claimed(h, 'saddle-up')

export function objectives(h: Hero) {
  const choices: Choice[] = []
  if (campaignIds[h.quest]) choices.push({ key: 'campaign', name: questFor(h).name })
  else if (h.patrolActive) choices.push({ key: 'patrol', name: questFor(h).name })
  const j = h.journal
  const s = j && stories[j.stage]
  if (s && h.level >= s.level) choices.push({ key: 'story', name: s.name })
  if (bridleAvailable(h)) choices.push({ key: 'bridle', name: 'First Bridle' })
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
    focus(key: 'campaign' | 'story' | 'companion' | 'ascension') {
      selected = key
    },
    update(h: Hero, modal: boolean) {
      const j = h.journal
      const current = campaignIds[h.quest] ? questFor(h).name : ''
      const stage = j && h.level >= stories[j.stage]?.level ? stories[j.stage].name : ''
      const key = [
        current,
        stage,
        bridleAvailable(h),
        h.level >= 4,
        h.level >= 30,
        h.metCaretaker,
        h.trialKills,
        h.advancedJobId,
        h.claimedQuestIds?.length,
      ].join('|')
      if (key !== signature) {
        // Manual patrols remain playable in the journal, never as a fallback HUD pin.
        const available = objectives(h)
        for (const q of levelQuests(h)) available.push({ key: 'campaign', id: q.id, name: q.name })
        choices = available
          .filter((c) => mainKeys.has(c.key))
          .map((c) => ({ key: c.id ?? c.key, name: c.name }))
        if (signature && current && campaign !== current) selected = 'campaign'
        else if (signature && stage && chapter !== stage) selected = 'story'
        campaign = current
        chapter = stage
        signature = key
        select.replaceChildren(...choices.map((c) => new Option(c.name, c.key)))
        select.parentElement!.hidden = choices.length < 2
        frame.hidden = !choices.length
      }
      const choice = choices.find((c) => c.key === selected) ?? choices[0]
      selected = choice?.key ?? ''
      if (select.value !== selected) select.value = selected
      const name = choice?.name ?? ''
      if (shown !== name) {
        pulse = !!shown && !!name
        shown = name
      }
      if (pulse && !modal && !h.validatingQuest) {
        pulse = false
        highlight()
      }
      return choice
    },
  }
}
