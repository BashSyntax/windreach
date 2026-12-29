import type { Hero } from './game.ts'
import { type Gear, itemName } from './progression.ts'

export type TradeCommand = {
  type: 'trade'
  to: string
  op: 'request' | 'accept' | 'cancel' | 'edit' | 'unlock' | 'lock' | 'confirm'
  key?: string
  rev?: number
  gold?: number
  items?: number[]
}
export type Offer = {
  gold: number
  items: number[]
  labels: string[]
  gear?: Gear[]
  locked: boolean
  confirmed: boolean
}
export type Deal = {
  key: string
  rev: number
  expires: number
  accepted: boolean
  names: string[]
  ids: string[]
  offers: Offer[]
}
export type TradeNotice = { type: 'tradeState'; deal?: Deal; message?: string }
export const materials = ['stones', 'iron', 'stars'] as const
export const tradeable = (h: Hero, id: number) => {
  if (id < 0) {
    const k = materials[-id - 3]
    return k && h.growth[k] > 0 && !h.growth.stackLocks?.includes(-id)
      ? ['Enhancement Stone', 'Refined Iron', 'Starlight Crystal'][-id - 3]
      : ''
  }
  const g = h.growth.gear.find((g) => g.id === id)
  return g && !g.worn && !g.locked && !(h.quest === 2 && h.growth.smithGift === id)
    ? itemName(g, h.role) + ' · Lv ' + g.level + ' +' + g.plus
    : ''
}
const empty = (): Offer => ({ gold: 0, items: [], labels: [], locked: false, confirmed: false })
function valid(h: Hero, gold: number, items: number[]) {
  return (
    Number.isSafeInteger(gold) &&
    gold >= 0 &&
    gold <= h.gold &&
    Array.isArray(items) &&
    items.length <= 4 &&
    new Set(items).size === items.length &&
    items.every((i) => Number.isSafeInteger(i) && !!tradeable(h, i))
  )
}
export function negotiate(deals: Deal[], h: Hero, other: Hero | undefined, c: TradeCommand, now: number) {
  const result: { deal?: Deal; swap?: Deal; message?: string; both?: boolean } = {}
  const error = (message: string) => ({ ...result, message })
  for (let i = deals.length - 1; i >= 0; i--) if (deals[i].expires <= now) deals.splice(i, 1)
  const d = deals.find((t) => t.ids.includes(h.id))
  if (d) result.deal = d
  if (!other || other.id === h.id || other.room || h.room) return error('Trade unavailable')
  if (c.op === 'request') {
    if (d || deals.some((t) => t.ids.includes(other.id))) return error('Already trading')
    const deal = {
      key: crypto.randomUUID(),
      rev: 0,
      expires: now + 25000,
      accepted: false,
      names: [h.name, other.name],
      ids: [h.id, other.id],
      offers: [empty(), empty()],
    }
    deals.push(deal)
    return { ...result, deal, both: true }
  }
  if (!d || !d.ids.includes(other.id) || d.key !== c.key) return error('Trade expired')
  const close = (message: string) => {
    deals.splice(deals.indexOf(d), 1)
    return { ...result, deal: undefined, both: true, message }
  }
  if (c.op === 'cancel') return close('Trade cancelled')
  if (c.rev !== d.rev) return error('Review the latest offer')
  const i = d.ids.indexOf(h.id),
    o = d.offers[i]
  if (!d.accepted) {
    if (c.op !== 'accept' || i !== 1) return error('Waiting for partner')
    d.accepted = true
    d.expires = now + 180000
  } else if (c.op === 'unlock') {
    for (const offer of d.offers) offer.locked = offer.confirmed = false
    d.rev++
  } else if (c.op === 'edit') {
    if (!valid(h, c.gold!, c.items!)) return error('Check available gold and items')
    for (const offer of d.offers) offer.locked = offer.confirmed = false
    o.gold = c.gold!
    o.items = c.items!
    o.gear = h.growth.gear
      .filter((g) => o.items.includes(g.id))
      .map((g) => ({ ...g, job: g.job ?? h.role }))
    o.labels = o.items.map((id) => tradeable(h, id))
    d.rev++
  } else if (c.op === 'lock') o.locked = true
  else if (c.op === 'confirm' && d.offers.every((a) => a.locked)) {
    o.confirmed = true
    if (d.offers.every((a) => a.confirmed)) {
      const heroes = i ? [other, h] : [h, other]
      for (const [n, p] of heroes.entries()) {
        const offer = d.offers[n]
        if (
          !valid(p, offer.gold, offer.items) ||
          offer.items.some((id, k) => tradeable(p, id) !== offer.labels[k])
        )
          return close('Offer changed · Trade cancelled')
        if (
          p.growth.gear.length -
            offer.items.filter((id) => id > 0).length +
            d.offers[1 - n].items.filter((id) => id > 0).length >
          p.bagCapacity
        )
          return close('Bag full · Trade cancelled')
      }
      result.swap = d
      return close('Trade Complete!')
    }
  } else return error('Both players must lock first')
  return { ...result, both: true }
}
// Only called by the authoritative server after both confirmations.
export function exchange(people: Hero[], d: Deal) {
  const sent = people.map((p, i) => p.growth.gear.filter((g) => d.offers[i].items.includes(g.id)))
  for (const [i, p] of people.entries()) {
    const g = p.growth
    p.gold += d.offers[1 - i].gold - d.offers[i].gold
    g.gear = g.gear.filter((v) => !sent[i].includes(v))
    for (const v of sent[1 - i]) g.gear.push({ ...v, worn: false, id: ++g.serial })
    materials.forEach(
      (k, j) =>
        (g[k] +=
          Number(d.offers[1 - i].items.includes(-j - 3)) - Number(d.offers[i].items.includes(-j - 3))),
    )
  }
}
