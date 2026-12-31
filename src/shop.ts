import type { Hero, Profile } from './game.ts'
import { addGear, type Gear } from './progression.ts'
import { distance, town } from './world/land.ts'

// Negative IDs match inventory stacks. Positive IDs identify shop templates,
// never an owned gear serial. Only the server allocates an actual serial.
export const stockLevels = [1, 4, 8, 17, 25]
export const products = [
  { id: -1, price: 5 },
  { id: -2, price: 12 },
  { id: -14, price: 500 },
  { id: 1, price: 25 },
  { id: 2, price: 40 },
  { id: -3, price: 5 },
  { id: -4, price: 18 },
  { id: -5, price: 125 },
  ...[1, 2, 3, 4].flatMap((tier) =>
    (tier === 1 ? [0, 1] : [0, 1, 2]).map((slot) => ({
      id: tier * 10 + slot,
      price: [0, 125, 650, 3600, 18000][tier] + (slot === 0 ? 50 : 0),
    })),
  ),
]
export const product = (id: number) => products.find((p) => p.id === id)
export const shopGear = (id: number, role: Profile['role']): Gear => ({
  id: 0,
  slot: id >= 10 ? id % 10 : id === 1 ? 1 : 0,
  level: id >= 10 ? stockLevels[Math.floor(id / 10)] : 2,
  tier: Math.floor(id / 10),
  plus: 0,
  worn: false,
  job: role,
})
export type Cart = Map<number, number>
export function cartSummary(p: Profile, cart: Cart) {
  let total = 0,
    slots = 0
  const lines: string[] = []
  for (const [id, n] of cart) {
    const item = product(id)
    if (!item || !Number.isSafeInteger(n) || n < 1) return { error: 'Invalid purchase' } as const
    if (id === -14 && p.level < 3) return { error: 'Requires Level 3' } as const
    if (id >= 10 && p.level < stockLevels[Math.floor(id / 10)])
      return { error: `Requires Level ${stockLevels[Math.floor(id / 10)]}` } as const
    total += item.price * n
    if (id > 0) slots += n
    lines.push([id, n, item.price].join(':'))
  }
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(p.gold) || total > p.gold)
    return { error: 'Insufficient Gold' } as const
  const free = p.bagCapacity - p.growth.gear.length
  if (slots > Math.max(0, free)) return { error: 'Bag Full' } as const
  return {
    total,
    slots,
    remaining: p.gold - total,
    free: Math.max(0, free - slots),
    order: lines.join(','),
  }
}
export function limitFor(p: Profile, cart: Cart, id: number) {
  const summary = cartSummary(p, cart)
  const item = product(id)
  if (!item || summary.error) return { max: 0, reason: summary.error ?? 'Invalid item' }
  const affordable = Math.floor(summary.remaining / item.price)
  if (id === -14 && p.level < 3) return { max: 0, reason: 'Requires Level 3' }
  if (id >= 10 && p.level < stockLevels[Math.floor(id / 10)])
    return { max: 0, reason: 'Requires Level ' + stockLevels[Math.floor(id / 10)] }
  if (!affordable) return { max: 0, reason: 'Insufficient Gold' }
  if (id > 0 && summary.free < affordable)
    return { max: summary.free, reason: summary.free ? 'Available bag slots: ' + summary.free : 'Bag Full' }
  return { max: affordable, reason: 'Max affordable with your remaining Gold: ' + affordable }
}
export const atMerchant = (p: Hero) => !p.downed && !p.room && !p.flying && distance(p, town[1]) <= 5.6

// Check every row and reproduce the exact quote before touching a single balance.
// This also rejects duplicate keys, stale prices, fractional counts and trailing data.
export function buyBatch(p: Hero, order: string) {
  if (!atMerchant(p)) return { error: 'Visit the Quartermaster' } as const
  if (!order || order.length > 512) return { error: 'Invalid purchase' } as const
  const cart: Cart = new Map()
  for (const line of order.split(',')) {
    const [id, n] = line.split(':').map(Number)
    cart.set(id, n)
  }
  const check = cartSummary(p, cart)
  if (check.error) return check
  if (check.order !== order) return { error: 'Review item prices' } as const
  const counts = [p.potions, p.greater, p.growth.stones, p.growth.iron, p.growth.stars]
  const next = counts.map((v, i) => v + (cart.get(-1 - i) ?? 0))
  const orbs = p.orbs + (cart.get(-14) ?? 0)
  if (
    ![...next, orbs, p.growth.serial + check.slots].every(Number.isSafeInteger) ||
    (check.slots && p.growth.serial + check.slots > 2147483647)
  )
    return { error: 'Inventory limit reached' } as const
  p.gold -= check.total
  ;[p.potions, p.greater, p.growth.stones, p.growth.iron, p.growth.stars] = next
  p.orbs = orbs
  for (const [id, n] of cart)
    if (id > 0) {
      const g = shopGear(id, p.role)
      for (let i = 0; i < n; i++) {
        const gear: Gear = addGear(p, g.slot, g.level, g.tier, id === 1)
        if (g.job) gear.job = g.job
        if (gear.worn) p.armor = true
      }
    }
  return { total: check.total, potions: cart.get(-1) ?? 0 }
}
