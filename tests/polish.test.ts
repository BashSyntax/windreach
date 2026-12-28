import { presenceView } from '../src/ui/roster.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, starter } from '../src/game.ts'
import { town } from '../src/world/land.ts'
import { type Gear, addGear, quote, saleOrder, junk, progress } from '../src/progression.ts'
import { tradeable } from '../src/trade.ts'
import { entry, itemSlot, itemTooltip } from '../src/ui/items.ts'
import { presence } from '../src/backend/protocol.ts'

const fixture = () => {
  const r = new Realm(),
    h = r.join('a', starter('Rider'))
  h.x = town[1].x
  h.z = town[1].z
  h.potions = 6
  const common: Gear = addGear(h, 2, 2, 0),
    rare = addGear(h, 1, 4, 3),
    locked: Gear = addGear(h, 3, 1, 0)
  rare.plus = 7
  locked.locked = true
  return { h, r, common, rare, locked }
}
test('seller checks distance, protected items, stack ownership and premium confirmation before crediting gold', () => {
  const { h, r, common, rare, locked } = fixture()
  const order = saleOrder(
    h,
    new Map([
      [common.id, 1],
      [rare.id, 1],
      [-1, 3],
    ]),
  )!
  assert.equal(order.total, 62)
  assert.equal(order.risk, true)
  assert.deepEqual(junk(h), [common])
  assert.equal(quote(h, 1), undefined)
  assert.equal(quote(h, locked.id), undefined)
  assert.equal(quote(h, -7), undefined)
  assert.equal(saleOrder(h, new Map([[-1, 7]])), undefined)
  const sell = (args: string) => r.act(h.id, 'sellBatch', args)
  sell('sell|' + order.order)
  h.x = 0
  sell('rare|' + order.order)
  h.x = town[1].x
  h.growth.stackLocks = [1]
  sell('rare|' + order.order)
  h.growth.stackLocks = []
  common.locked = true
  sell('rare|' + order.order)
  common.locked = false
  sell('rare|' + order.order + ',-1:3:1')
  assert.deepEqual([h.gold, h.potions, h.growth.gear.length], [0, 6, 4])
  sell('rare|' + order.order)
  sell('rare|' + order.order)
  assert.deepEqual([h.gold, h.potions, h.growth.gear.length], [62, 3, 2])
})
test('inventory and trade reuse tier slots and show detailed stats while protected gear stays unavailable', () => {
  const { h, rare, locked } = fixture()
  assert.ok(!tradeable(h, locked.id) && !tradeable(h, 1))
  assert.match(itemSlot(h, entry(h, locked), ''), /🔒/)
  const item = entry(h, rare)
  assert.match(itemSlot(h, item, ''), /<svg.*\+7/s)
  assert.match(itemTooltip(item), /Epic.*Armor.*DEF/s)
})
test('appearance snapshots track equipment and enhancement without sharing bag contents', () => {
  const { h, rare, locked } = fixture()
  const load = () => presence(h).visualLoadout.slots
  assert.equal(load().length, 1)
  progress(h, 'wear', String(rare.id))
  assert.deepEqual(load().at(-1), [1, rare.id, 3, 7])
  assert.ok(!load().some((s) => s[1] === locked.id))
  h.growth.gear[0].plus = 9
  assert.equal(load()[0][3], 9)
  progress(h, 'removeGear', '1')
  assert.deepEqual(load(), [[1, rare.id, 3, 7]])
})

test('friend ordering and party status follow the same live players across joins and leaves', () => {
  const { h, r } = fixture(),
    friend = r.join('b', starter('Zephyr'))
  const names = ['Alba', 'Zephyr']
  friend.room = 'vault1'
  friend.level = 8
  const { live, friends } = presenceView(h, [friend], names)
  assert.deepEqual(friends, ['Zephyr', 'Alba'])
  assert.equal(live.get(friends[0])?.room, 'vault1')
  assert.equal(live.get('Zephyr')?.level, 8)
  assert.equal(presenceView(h, [], names).live.has('Zephyr'), false)
})
