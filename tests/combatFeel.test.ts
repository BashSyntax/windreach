import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { Realm, starter } from '../src/game.ts'
import { nest } from '../src/world/land.ts'
import { hitsZone } from '../src/encounters.ts'
import { TelegraphManager } from '../src/world/telegraphs.ts'
import { Impact } from '../src/world/impact.ts'
import { AudioEngine, biome, preferences, defaults } from '../src/audio/audioEngine.ts'

for (const level of [6, 7, 16, 24, 30])
  for (const action of ['stay', 'step out', 'kill'] as const)
    test('Heavy attack ' + level + ' · ' + action, () => {
      const r = new Realm(),
        h = r.join('p', { ...starter(), level: 12, quest: 6 }),
        m = r.foes.find((f) => f.level === level)!
      r.foes = [m]
      Object.assign(h, m.boss ? nest : m.home, { z: m.z + 1, y: m.y, grace: 0 })
      m.ready = true
      r.step(0.025)
      const z = m.danger!
      assert.ok(z)
      assert.equal(z.kind, level === 24 ? 'Cleave Sweep' : level === 30 ? 'Piercing Beam' : 'Ground Slam')
      assert.ok(hitsZone(z, h))
      const scene = new Scene(),
        manager = new TelegraphManager(scene)
      const render = () => {
        if (m.hp && m.warning) manager.show(z, false)
        manager.end(0.025)
      }
      render()
      const mesh = [...manager.active.values()][0].mesh
      const fill = () => mesh.material.uniforms.progress.value
      assert.equal(fill(), 0)
      for (let i = 0; i < 25; i++) r.step(0.025)
      render()
      assert.ok(fill() > 0 && fill() < 1)
      const hp = h.hp
      if (action === 'kill') {
        m.hp = 1
        r.hit(h, m, 0)
        render()
        assert.equal(scene.children.length, 0)
      }
      if (action === 'step out') {
        h.x += 7
        assert.ok(!hitsZone(z, h))
      }
      for (let i = 0; i < 48; i++) r.step(0.025)
      if (action === 'stay') assert.ok(h.hp < hp)
      else {
        assert.ok(!r.events.some((e) => e.actor === m.id && e.target === h.id && e.amount))
        if (action === 'step out') assert.equal(h.hp, hp)
      }
      if (action !== 'kill') {
        const burst = r.events.find((e) => e.burst)?.burst
        assert.ok(burst)
        manager.show(burst, false, undefined, true)
        assert.equal([...manager.active.values()].at(-1)!.mesh.material.uniforms.progress.value, 1)
      }
      render()
      manager.end(0.25)
      assert.equal(scene.children.length, 0)
      assert.equal(manager.active.size, 0)
      manager.dispose()
    })
test('Light and heavy hit stops isolate actors and shake resets immediately', () => {
  for (const heavy of [true, false]) {
    const feel = new Impact()
    feel.hit({ actor: 'a', target: 'b', amount: 50, skill: heavy ? 3 : 0, crit: !heavy })
    const start = feel.amplitude
    assert.ok(start > 0)
    assert.equal(feel.delta('c', 0.1), 0.1)
    for (const id of ['a', 'b']) assert.equal(feel.delta(id, 0.1), 0.1 - (heavy ? 0.05 : 0.035))
    feel.tick(0.09)
    assert.ok(feel.amplitude < start && feel.amplitude > 0)
    feel.tick(0.16)
    assert.equal(feel.amplitude, 0)
    feel.trigger(heavy, 'a')
    feel.enabled = false
    feel.trigger(true, 'a')
    assert.equal(feel.amplitude, 0)
    assert.equal(feel.delta('a', 0.1), 0.1)
  }
})
test('Themes, clamped volumes and saved motion preference', () => {
  assert.deepEqual(
    ['Sanctuary Haven', 'Verdant Meadow', 'Frostveil Highlands', 'Embercrag Wastes', 'Dungeon'].map(biome),
    ['haven', 'meadow', 'frost', 'fire', 'fire'],
  )
  const read = (value: string) => preferences({ getItem: () => value } as unknown as Storage)
  assert.deepEqual(read('{'), defaults)
  assert.deepEqual(read('{"master":110,"sfx":-10,"music":22,"feel":false,"mute":true}'), {
    master: 100,
    sfx: 0,
    music: 22,
    feel: false,
    mute: true,
  })
})

test('Web Audio unlock, crossfades, voice budget, visibility, mute and persistence', () => {
  const events = new EventTarget(),
    doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  const storage = new Map<string, string>()
  const ramps: number[][] = []
  let starts = 0,
    contexts = 0
  class Param {
    value = 0
    setValueAtTime() {
      return this
    }
    cancelAndHoldAtTime() {
      return this
    }
    linearRampToValueAtTime(v: number, t: number) {
      ramps.push([v, t])
      return this
    }
    exponentialRampToValueAtTime() {
      return this
    }
  }
  class Node {
    gain = new Param()
    frequency = new Param()
    delayTime = new Param()
    connect(n: Node) {
      return n
    }
    disconnect() {}
    start() {
      starts++
    }
    stop() {}
  }
  class Context {
    constructor() {
      contexts++
    }
    state = 'suspended'
    currentTime = 2
    sampleRate = 16
    destination = new Node()
    createGain() {
      return new Node()
    }
    createDynamicsCompressor() {
      return new Node()
    }
    createDelay() {
      return new Node()
    }
    createBuffer() {
      return { getChannelData: () => new Float32Array(16) }
    }
    createOscillator() {
      return new Node()
    }
    createBiquadFilter() {
      return new Node()
    }
    createBufferSource() {
      return new Node()
    }
    async suspend() {
      this.state = 'suspended'
    }
    async resume() {
      this.state = 'running'
    }
    async close() {
      this.state = 'closed'
    }
  }
  const globals = {
    window: events,
    document: doc,
    AudioContext: Context,
    localStorage: {
      getItem: (k: string) => storage.get(k),
      setItem: (k: string, v: string) => storage.set(k, v),
    },
  }
  const saved = Object.getOwnPropertyDescriptors(globalThis)
  const ctl = new AbortController()
  try {
    for (const [k, value] of Object.entries(globals))
      Object.defineProperty(globalThis, k, { configurable: true, value })
    const audio = new AudioEngine(ctl.signal)
    audio.update('Sanctuary Haven')
    audio.play('slash')
    assert.equal(contexts, 0)
    events.dispatchEvent(new Event('pointerdown'))
    events.dispatchEvent(new Event('keydown'))
    assert.equal(contexts, 1)
    const state = () => audio.context?.state
    assert.equal(state(), 'running')
    for (const zone of ['Sanctuary Haven', 'Verdant Meadow', 'Frostveil Highlands', 'Embercrag Wastes']) {
      ramps.length = 0
      audio.update(zone)
      assert.ok(ramps.some(([v, t]) => v === 1 && t === 3.5))
      if (zone !== 'Sanctuary Haven') assert.ok(ramps.some(([v, t]) => v === 0 && t === 3.5))
    }
    const before = starts
    for (let i = 0; i < 40; i++) audio.play('slam')
    assert.equal(starts - before, 16)
    Object.assign(audio.prefs, { master: 30, sfx: 42, music: 59, mute: true, feel: false })
    audio.save()
    assert.equal(state(), 'suspended')
    assert.equal(audio.master.gain.value, 0)
    assert.deepEqual(preferences(localStorage), audio.prefs)
    audio.prefs.mute = false
    audio.save()
    assert.deepEqual(
      [audio.master, audio.sfx, audio.music].map((n) => n.gain.value),
      [0.3, 0.42, 0.59],
    )
    for (const visibility of ['hidden', 'visible']) {
      doc.visibilityState = visibility
      doc.dispatchEvent(new Event('visibilitychange'))
      assert.equal(state(), visibility === 'hidden' ? 'suspended' : 'running')
    }
  } finally {
    ctl.abort()
    for (const k of Object.keys(globals))
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k])
      else Reflect.deleteProperty(globalThis, k)
  }
})

test('Third strike and boss slam hold both actors, missed hits do not', () => {
  const feel = new Impact(),
    hit = { actor: 'hero', target: 'titan', skill: 0, amount: 23 }
  feel.hit(hit)
  assert.equal(feel.amplitude, 0)
  feel.hit({ ...hit, stage: 3 })
  assert.equal(feel.delta('hero', 0.04), 0.04 - 0.035)
  feel.trigger(true, 'titan', 'hero')
  assert.equal(feel.delta('titan', 0.05), 0)
  feel.enabled = false
  feel.hit({ ...hit, stage: 3 })
  assert.equal(feel.amplitude, 0)
  feel.enabled = true
  feel.hit({ ...hit, crit: true, miss: true })
  assert.equal(feel.amplitude, 0)
})
test('Rotated charge rejects points beyond either end or either edge', () => {
  const z = {
    kind: 'Beam',
    x: 2,
    z: 4,
    yaw: Math.PI / 2,
    halfWidth: 1.8,
    r: 14,
    ring: false,
    angle: 0,
    left: 1,
    duration: 1,
  }
  for (const [x, y] of [
    [2, 4],
    [16, 4],
    [3, 2.21],
    [3, 5.79],
  ])
    assert.ok(hitsZone(z, { x, z: y }))
  for (const [x, y] of [
    [1.99, 4],
    [16.01, 4],
    [3, 2.19],
    [3, 5.81],
  ])
    assert.ok(!hitsZone(z, { x, z: y }))
})
