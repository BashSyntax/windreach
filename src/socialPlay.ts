import { visualStyle } from './cosmetics.ts'
import { kits, type Hero, type Effect } from './game.ts'
import { derived, itemName, value, rarity, type Gear } from './progression.ts'
import { distance, type Point } from './world/land.ts'

import { activeSet, gearSet, classRestriction } from './equipment.ts'
export function inspectCard(h: Hero) {
  const data = card(h)
  return {
    ...data,
    style: visualStyle(h),
    gear: data.gear.map((g) => ({
      ...g,
      name: itemName(g, h.role),
      rarity: rarity[g.tier],
      restriction: classRestriction(g, h.role) ?? 'All Classes',
      setId: gearSet(g, h.role)?.name ?? null,
      stats: value(g),
    })),
    activeSet: activeSet(h.role, data.gear) ?? null,
  }
}
export const emotes = ['Wave', 'Sit', 'Cheer', 'Dance'] as const
export type Emote = (typeof emotes)[number]
export type Pose = { name: Emote; start: number }
export function card(h: Hero) {
  const { atk, def, crit, evade, lifesteal, hp, mana, damage } = derived(h)
  return {
    characterName: h.name,
    className: h.role,
    level: h.level,
    gear: h.growth.gear
      .filter((g) => g.worn)
      .map(({ id, slot, level, tier, plus, job }) => ({ id, slot, level, tier, plus, job, worn: true })),
    stats: { atk, def, crit, evade, lifesteal, hp, mana, damage },
  }
}
export type Card = ReturnType<typeof card> & { style?: ReturnType<typeof visualStyle> }
export function validCard(c: Card, h: Hero) {
  const bounded = (x: number, max: number) => Number.isSafeInteger(x) && x >= 0 && x <= max
  return (
    c &&
    c.characterName === h.name &&
    c.className === h.role &&
    bounded(c.level, 100) &&
    c.level > 0 &&
    Array.isArray(c.gear) &&
    c.gear.length <= 6 &&
    c.gear.every(
      (g: Gear) =>
        g &&
        g.worn === true &&
        (!g.job || g.job === h.role) &&
        bounded(g.slot, 5) &&
        bounded(g.tier, 4) &&
        bounded(g.plus, 10) &&
        bounded(g.id, Number.MAX_SAFE_INTEGER) &&
        bounded(g.level, 100),
    ) &&
    c.stats &&
    ['atk', 'def', 'crit', 'evade', 'lifesteal', 'hp', 'mana', 'damage'].every((k) => {
      const v = c.stats[k as keyof Card['stats']]
      return Number.isFinite(v) && v >= 0 && v <= 1e6
    }) &&
    c.stats.hp > 1
  )
}
export function eligible(a: Hero, b: Hero) {
  return (
    a.id !== b.id &&
    [a, b].every(
      (h) => h.entityKind === 'player' && !h.id.startsWith('guide') && !h.room && !h.downed && h.hp > 0,
    ) &&
    distance(a, b) <= 28
  )
}
export function fighter(h: Hero) {
  const data = card(h)
  return {
    id: h.id,
    data,
    hp: Math.max(2, Math.ceil(h.hp)),
    mp: Math.floor(h.mp),
    ready: 0,
    cd: Array<number>(8).fill(0),
  }
}
export type Fighter = ReturnType<typeof fighter>
export function validFighter(f: Fighter, h: Hero) {
  return (
    f &&
    f.id === h.id &&
    Array.isArray(f.cd) &&
    f.cd.length === 8 &&
    f.cd.every(Number.isFinite) &&
    validCard(f.data, h) &&
    Number.isFinite(f.hp) &&
    f.hp >= 1 &&
    f.hp <= f.data.stats.hp + 1 &&
    Number.isFinite(f.mp) &&
    f.mp >= 0 &&
    f.mp <= f.data.stats.mana + 1
  )
}
export function duelHit(
  a: Fighter,
  b: Fighter,
  skill: number,
  gap: number,
  time: number,
  roll = Math.random,
) {
  const role = a.data.className,
    k = kits[role][skill]
  if (
    time < 0 ||
    time < a.ready ||
    ![0, 1, 2, 3, 4, 7].includes(skill) ||
    !k ||
    time < a.cd[skill] ||
    a.mp < k.cost
  )
    return
  const ranged = role === 'Mage' || role === 'Archer'
  if (gap > (ranged ? 21 : skill ? 7 : 4.5)) return
  a.ready = time + (role === 'Assassin' ? 460 : 650)
  a.cd[skill] = time + (skill ? k.cd * 1000 : 0)
  a.mp -= k.cost
  const s = a.data.stats,
    t = b.data.stats
  const miss = roll() * 100 < Math.min(60, t.evade),
    crit = !miss && roll() * 100 < s.crit
  const power = ((s.atk * 100) / (100 + t.def)) * (skill ? 1.35 : 1) * (crit ? s.damage / 100 : 1)
  const amount = miss
    ? 0
    : Math.min(
        b.hp - 1,
        Math.max(1, Math.round(Math.min(t.hp * 0.16, Math.max(t.hp * 0.032, power * 0.42)))),
      )
  b.hp -= amount
  const heal = Math.max(0, Math.min(s.hp - a.hp, Math.round((amount * s.lifesteal) / 100)))
  a.hp += heal
  const effects: Effect[] = [
    { actor: a.id, target: b.id, skill, stage: 1 },
    { actor: a.id, target: b.id, skill, amount, crit, miss, damageOnly: true },
  ]
  if (heal)
    effects.push({
      actor: a.id,
      target: a.id,
      skill: 5,
      heal: true,
      siphon: true,
      amount: heal,
      damageOnly: true,
    })
  return effects
}
export type Match = { key: string; center: Point; start: number; players: [Fighter, Fighter]; seq: number }
export type Packet =
  | { type: 'inspect_req'; to: string; key: string }
  | { type: 'inspect_res'; to: string; key: string; card: Card }
  | { type: 'emote_play'; name: Emote; start: number }
  | { type: 'emote_stop' }
  | { type: 'duel_request'; to: string; key: string; until: number }
  | { type: 'duel_decline' | 'duel_forfeit'; to: string; key: string }
  | { type: 'duel_accept'; to: string; key: string; player: Fighter }
  | { type: 'duel_attack'; to: string; key: string; skill: number }
  | { type: 'duel_state'; match: Match; effects?: Effect[]; winner?: string }
  | { type: 'boss_alert'; boss: Boss; live: boolean }
  | { type: 'boss_damage'; boss: Boss; total: number; round: string }
export type Boss = 'Titan' | 'Ignis'
export type Score = { id: string; name: string; role: Hero['role']; damage: number }
export function ranked(scores: Score[]) {
  const total = scores.reduce((n, s) => n + s.damage, 0)
  return scores
    .filter((s) => s.damage > 0)
    .sort((a, b) => b.damage - a.damage || a.id.localeCompare(b.id))
    .map((s) => ({ ...s, share: (100 * s.damage) / total }))
}
