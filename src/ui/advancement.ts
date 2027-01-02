import { paths, jobFor, companion, ascension, trial } from '../advancement.ts'
import type { Role } from '../classes.ts'
import type { Hero } from '../game.ts'
import { emblem } from './talents.ts'
import './advancement.css'

export function branchPreview(role: Role) {
  return (
    '<strong>LV 30 EXPERT JOB ADVANCEMENTS</strong>' +
    paths[role]
      .map((path) => {
        const job = jobFor(role, path.id)!
        return `<div>${emblem(job.nodes[0][0])}<span><b>${job.name}</b>${job.style}</span></div>`
      })
      .join('')
  )
}

export function mentorPanel(h: Hero, caretaker: boolean) {
  const ready = h.trialKills === trial.total
  if (!caretaker && ready) {
    const cards = paths[h.role]
      .map((path) => {
        const job = jobFor(h.role, path.id)!
        const match = job.nodes.filter(([key]) => h.selectedTalents?.includes(key)).length
        return `<button data-job="${job.id}" aria-pressed="false">
        ${emblem(job.nodes[0][0])}<strong>${job.name}</strong><i>${job.lore}</i>
        <span>${job.style}</span><b>Expert Mastery Bonus</b>
        <em>+10% Attack · +5% ${job.stat}</em>
        <small>${match}/3 matching talents · +2% Attack each</small>
      </button>`
      })
      .join('')
    return `<div class="ceremony"><div class="oath">✦　Trial of Mastery · 5/5　✦</div>
      <section>${cards}</section><div>Choose carefully. Your advancement is permanent.</div>
      <button class="primary" id="confirmJob" disabled>Select an Expert Job</button></div>`
  }
  return caretaker
    ? `<div class="mentor">${emblem('tailwind')}<h3>${companion.name}</h3>
      <p>Take this Frostveil Owl under your wing. Summon a pet in Pets [Y] or press U in the world. With Auto-Loot on, your companion collects nearby drops while you fight.</p>
      <button class="primary" data-mentor="companion">Accept the owl & open Pets</button></div>`
    : `<div class="mentor">${emblem('aim')}<h3>${ascension.name}</h3>
      <p>Prove your mastery on Astral Spire Plateau. Defeat five Astral Sentinels, Voidscale Drakes or Starforged Archons. Then choose the path you will follow.</p>
      <button class="primary" data-mentor="ascension">Accept Trial of Mastery</button></div>`
}
