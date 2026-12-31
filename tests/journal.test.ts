import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Realm, profile, starter } from '../src/game.ts'
import { calendar, claim, record, reconcileJournal, stories } from '../src/journal.ts'
import { adventurers } from '../src/interaction.ts'
import { playerTarget, presentPlayers } from '../src/entities.ts'
import { town } from '../src/world/land.ts'
import { alice, bob } from './postgres.ts'

test('UTC reset keys span ISO week years and roll independently', () => {
  const t = Date.parse('2024-12-31T23:59:59Z'),
    p = starter()
  const j = reconcileJournal(p, t)
  assert.equal(j.Weekly.key, '2025-W01')
  assert.equal(calendar(Date.parse('2021-01-01')).Weekly.key, '2020-W53')
  record(p, 'kills', 25, t)
  reconcileJournal(p, t + 1000)
  assert.equal(j.Monthly.key, '2025-01')
  assert.equal(j.Daily.counts.kills, undefined)
  assert.equal(j.Weekly.counts.kills, 25)
  reconcileJournal(p, Date.parse('2025-01-06'))
  assert.equal(j.Weekly.counts.kills, undefined)
})
test('day claims drive weekly milestones exactly once, weekly awards drive both monthly goals', () => {
  const p = starter(),
    start = Date.parse('2026-06-01')
  const j = reconcileJournal(p, start)
  for (let week = 0; week < 2; week++) {
    for (let day = 0; day < 3; day++) {
      const t = start + (7 * week + day) * 86400000
      for (const key of ['kills', 'pickup', 'gold', 'gather', 'elites'] as const) record(p, key, 500, t)
      for (let i = 0; i < 4; i++) {
        const id = 'Daily:' + j.Daily.key + ':' + i
        assert.ok(claim(p, id, t))
        assert.equal(claim(p, id, t), undefined)
        assert.equal(claim(p, 'Daily:2025-01-01:1', t), undefined)
      }
    }
    const t = start + (7 * week + 2) * 86400000
    assert.equal(j.Weekly.counts.daily, 12)
    for (let i = 0; i < 5; i++) assert.ok(claim(p, 'Weekly:' + j.Weekly.key + ':' + i, t))
    assert.equal(j.Monthly.counts.weekly, 5 * (week + 1))
    if (!week) assert.ok(claim(p, 'Monthly:2026-06:2', t))
    assert.equal(claim(p, 'Monthly:2026-06:3', t), undefined)
  }
  record(p, 'archon', 1, start + 9 * 86400000)
  assert.ok(claim(p, 'Monthly:2026-06:3', start + 9 * 86400000))
})
test('Kael dispatches gate, scout and kill all three field elites with exactly one reward per turn-in', () => {
  const r = new Realm(),
    h = r.join('p', { ...starter(), level: 9 })
  r.act(h.id, 'journal', 'accept:0')
  assert.equal(h.journal?.accepted, false)
  h.level = 10
  for (const [i, s] of stories.entries()) {
    r.act(h.id, 'journal', 'accept:' + i)
    assert.ok(h.journal?.accepted)
    r.act(h.id, 'journal', 'report:' + i)
    assert.equal(h.journal.stage, i)
    h.x = s.region.x
    h.z = s.region.z
    if (!s.target) r.step(0.025)
    else {
      const m = r.foes.find((m) => m.level === s.target)!
      for (let n = 0; n < s.total; n++) {
        Object.assign(h, m.home)
        m.wait = 0
        m.hp = m.max
        r.hit(h, m, 0, 0, 100000)
      }
    }
    assert.equal(h.journal.count, s.target ? 0 : s.total, s.name)
    assert.equal(h.journal.stage, i + Number(!!s.target))
    const gold = h.gold
    r.act(h.id, 'journal', 'report:' + i)
    r.act(h.id, 'journal', 'report:' + i)
    assert.equal(h.gold, gold + (s.target ? 0 : s.gold))
    const payouts = r.events.filter((e) => e.questReward?.id === 'zone:' + i)
    assert.equal(payouts.length, 1)
    assert.equal(payouts[0].questReward?.gold, s.gold)
    assert.equal(h.journal.stage, i + 1)
  }
  assert.equal(r.join('new', structuredClone(profile(h))).journal?.stage, 12)
  assert.ok(h.level >= 30)
})
test('NPCs and monsters are never social targets or active player sessions', () => {
  const r = new Realm(),
    a = r.join(alice, starter())
  assert.ok(playerTarget(a))
  for (const h of [...adventurers, ...town, ...r.foes]) assert.equal(playerTarget(h), false)
  const meta = { charId: alice, entityKind: 'player' as const }
  const state = {
    a: [meta, meta],
    b: [{ ...meta, charId: bob }],
    npc: [{ ...meta, charId: crypto.randomUUID(), isNpc: true }],
  }
  assert.equal(presentPlayers(state).size, 2)
  state.b.length = 0
  assert.equal(presentPlayers(state).size, 1)
})
