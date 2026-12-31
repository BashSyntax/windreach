import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Realm, starter, profile } from '../src/game.ts'
import { periods, reconcileJournal, stories } from '../src/journal.ts'
import { objectives } from '../src/ui/questTracker.ts'

test('Loading a save and resetting every contract period preserves the same main objectives', () => {
  const h = new Realm().join('p', { ...starter(), level: 12, quest: 1 })
  const journal = reconcileJournal(h)
  const expected = [
    { key: 'campaign', name: 'Verdant Meadow Hunt' },
    { key: 'story', name: stories[0].name },
  ]
  assert.deepEqual(objectives(h), expected)
  for (const period of periods) {
    journal[period].counts.kills = 1
    journal[period].claimed = [1]
  }
  const loaded = new Realm().join('p', profile(h))
  assert.deepEqual(objectives(loaded), expected)
  const reset = reconcileJournal(loaded, Date.now() + 40 * 86400000)
  for (const period of periods) assert.deepEqual(reset[period].claimed, [])
  assert.deepEqual(objectives(loaded), expected)
})

test('The final Meadow kill selects Forge even when it unlocks and pays contract rewards', () => {
  const realm = new Realm()
  const h = realm.join('p', { ...starter(), level: 2, quest: 1, progress: 4, mounts: [0] })
  const j = reconcileJournal(h)
  j.Daily.counts.kills = 3
  j.Weekly.counts.kills = 39
  const foe = realm.foes.find((m) => m.level === 1)!
  Object.assign(h, foe.home)
  realm.hit(h, foe, 0, 0, 10000)
  assert.deepEqual(j.Daily.claimed, [0])
  assert.deepEqual(j.Weekly.claimed, [0])
  assert.deepEqual(objectives(h), [{ key: 'campaign', name: 'Art of the Forge' }])
})

test('An unfinished contract or a retired patrol cannot fill a level gap or a finished campaign', () => {
  const h = new Realm().join('p', { ...starter(), level: 9, quest: 7, patrols: 1 })
  const j = reconcileJournal(h)
  j.Daily.counts.gather = 1
  assert.deepEqual(objectives(h), [])
  h.level = 10
  assert.deepEqual(objectives(h), [{ key: 'story', name: stories[0].name }])
  j.stage = stories.length
  assert.deepEqual(objectives(h), [])
})
