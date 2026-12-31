export const defaults = { master: 75, music: 55, sfx: 80, mute: false, feel: true }
export function preferences(storage: Storage) {
  const p = { ...defaults }
  try {
    const data = JSON.parse(storage.getItem('windAudio') || 'null') ?? {
      mute: storage.getItem('quiet') === '1',
    }
    for (const k of ['master', 'music', 'sfx'] as const)
      if (Number.isFinite(data[k])) p[k] = Math.max(0, Math.min(100, data[k]))
    for (const k of ['mute', 'feel'] as const) if (typeof data[k] === 'boolean') p[k] = data[k]
  } catch {}
  return p
}
const themes = {
  haven: [147, 2, 2.5, 3, 4, 3, 2.5],
  meadow: [165, 2, 3, 3.375, 4, 2.25, 3],
  frost: [196, 4, 6, 4.5, 3, 4, 5.33],
  fire: [82, 2, 3, 2.38, 2, 1.5, 2.25],
}
export function biome(zone: string) {
  return /Ember|Astral|Titan|Dungeon|Raid/.test(zone)
    ? 'fire'
    : /Frost/.test(zone)
      ? 'frost'
      : /Sanctuary/.test(zone)
        ? 'haven'
        : 'meadow'
}
type Theme = keyof typeof themes
type Note = [hz: number, end: number, duration: number, gain: number, delay?: number, noise?: boolean]
const cues: Record<string, Note[]> = {
  click: [
    [430, 190, 0.065, 0.035],
    [850, 740, 0.07, 0.012],
  ],
  coin: [
    [970, 990, 0.18, 0.05],
    [1460, 1480, 0.23, 0.033, 0.065],
  ],
  forge: [
    [230, 75, 0.21, 0.14],
    [2100, 500, 0.16, 0.21, 0, true],
    [660, 660, 0.68, 0.06, 0.1],
    [990, 990, 0.72, 0.04, 0.19],
  ],
  fail: [
    [185, 71, 0.28, 0.12],
    [910, 160, 0.19, 0.16, 0, true],
  ],
  slash: [
    [1700, 300, 0.22, 0.25, 0, true],
    [510, 195, 0.19, 0.04],
  ],
  bow: [
    [240, 381, 0.16, 0.042],
    [770, 274, 0.23, 0.076, 0.14],
    [1600, 540, 0.12, 0.1, 0.14, true],
  ],
  magic: [
    [440, 660, 0.42, 0.05],
    [880, 1320, 0.36, 0.032, 0.06],
  ],
  blades: [
    [2900, 770, 0.14, 0.2, 0, true],
    [2600, 510, 0.16, 0.19, 0.09, true],
  ],
  steel: [
    [180, 58, 0.26, 0.14],
    [740, 512, 0.18, 0.036],
    [1700, 300, 0.13, 0.18, 0, true],
  ],
  arrow: [
    [290, 93, 0.115, 0.12],
    [1320, 280, 0.095, 0.22, 0, true],
  ],
  arcane: [
    [390, 131, 0.42, 0.08],
    [1700, 430, 0.39, 0.19, 0, true],
    [786, 784, 0.46, 0.03],
  ],
  crit: [
    [880, 880, 0.38, 0.055],
    [1320, 1320, 0.43, 0.036],
  ],
  heal: [
    [392, 784, 0.37, 0.04],
    [587, 1174, 0.41, 0.025, 0.065],
  ],
  miss: [[1900, 480, 0.18, 0.14, 0, true]],
  slam: [
    [128, 39, 0.54, 0.25],
    [2300, 87, 0.32, 0.34, 0, true],
    [83, 42, 0.45, 0.12, 0.045],
  ],
  wings: [[360, 68, 0.4, 0.28, 0, true]],
  quest: [294, 370, 440].map((f, i) => [f, f, 1, 0.075, i * 0.11]),
  level: [392, 494, 587, 784, 1175].map((f, i) => [f, f, 0.82, 0.06, i * 0.084]),
}
export class AudioEngine {
  prefs: typeof defaults
  context?: AudioContext
  master!: GainNode
  sfx!: GainNode
  music!: GainNode
  noise?: AudioBuffer
  private voices = 0
  private theme?: Theme
  private pad?: GainNode
  private next = 0
  private beat = 0
  constructor(signal: AbortSignal) {
    this.prefs = preferences(localStorage)
    for (const type of ['pointerdown', 'touchstart', 'keydown'])
      window.addEventListener(type, () => this.unlock(), { signal, capture: true, passive: true })
    document.addEventListener('visibilitychange', () => this.sync(), { signal })
    signal.addEventListener('abort', () => {
      void this.context?.close().catch(() => {})
    })
  }
  unlock() {
    if (document.visibilityState === 'hidden' || this.prefs.mute) return
    if (this.context) {
      if (this.context.state === 'suspended') this.sync()
      return
    }
    try {
      const c = new AudioContext()
      this.master = c.createGain()
      this.sfx = c.createGain()
      this.music = c.createGain()
      this.master.connect(c.createDynamicsCompressor()).connect(c.destination)
      this.sfx.connect(this.master)
      this.music.connect(this.master)
      const delay = c.createDelay(),
        wet = c.createGain()
      delay.delayTime.value = 0.165
      wet.gain.value = 0.115
      this.sfx.connect(delay).connect(wet).connect(this.master)
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      this.context = c
      this.sync()
    } catch {}
  }
  save() {
    try {
      localStorage.setItem('windAudio', JSON.stringify(this.prefs))
    } catch {}
    this.sync()
  }
  sync() {
    const c = this.context
    if (!c) return
    const p = this.prefs
    this.master.gain.value = p.mute ? 0 : p.master / 100
    this.music.gain.value = p.music / 100
    this.sfx.gain.value = p.sfx / 100
    try {
      void (document.visibilityState === 'hidden' || p.mute ? c.suspend() : c.resume()).catch(() => {})
    } catch {}
  }
  play(name: string) {
    for (const note of cues[name] ?? []) this.note(note)
  }
  hum(duration: number) {
    return this.note([62, 137, Math.max(0.05, duration), 0.078], true) ?? (() => {})
  }
  private note([hz, end, duration, volume, delay = 0, noise = false]: Note, rise = false, bus?: GainNode) {
    const c = this.context
    if (!c || c.state !== 'running' || this.prefs.mute || (!bus && (this.voices >= 16 || !this.prefs.sfx)))
      return
    const t = c.currentTime + delay,
      stop = t + duration,
      env = c.createGain(),
      pitch = bus ? 1 : 0.96 + 0.08 * Math.random()
    let src: AudioScheduledSourceNode
    if (noise) {
      const sound = c.createBufferSource(),
        filter = c.createBiquadFilter()
      sound.buffer = this.noise!
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(hz * pitch, t).exponentialRampToValueAtTime(end * pitch, stop)
      sound.connect(filter).connect(env)
      src = sound
    } else {
      const wave = c.createOscillator()
      wave.type = rise || bus ? 'triangle' : 'sine'
      wave.frequency.setValueAtTime(hz * pitch, t).exponentialRampToValueAtTime(end * pitch, stop)
      wave.connect(env)
      src = wave
    }
    if (bus && rise) {
      env.gain
        .setValueAtTime(0, t)
        .linearRampToValueAtTime(volume, t + duration * 0.24)
        .setValueAtTime(volume, t + duration * 0.6)
        .linearRampToValueAtTime(0, stop)
    } else
      env.gain
        .setValueAtTime(0.0001, t)
        .exponentialRampToValueAtTime(volume, t + (rise ? duration * 0.92 : 0.012))
        .exponentialRampToValueAtTime(0.0001, stop)
    env.connect(bus ?? this.sfx)
    if (!bus) {
      this.voices++
      src.onended = () => {
        this.voices--
      }
    }
    src.start(t)
    src.stop(stop)
    return () => {
      env.disconnect()
    }
  }
  update(zone: string) {
    const c = this.context
    if (!c || c.state !== 'running' || this.prefs.mute || !this.prefs.music) return
    const key = biome(zone),
      notes = themes[key],
      now = c.currentTime
    if (this.theme !== key) {
      if (this.pad) {
        const old = this.pad.gain
        if (old.cancelAndHoldAtTime) old.cancelAndHoldAtTime(now)
        else old.cancelScheduledValues(now).setValueAtTime(old.value, now)
        old.linearRampToValueAtTime(0, now + 1.5)
      }
      const bus = (this.pad = c.createGain())
      bus.gain.setValueAtTime(0, now).linearRampToValueAtTime(1, now + 1.5)
      bus.connect(this.music)
      this.theme = key
      this.beat = 0
      this.next = now
    }
    if (now < this.next) return
    const i = this.beat++,
      period = key === 'fire' ? 1.05 : 2.15
    if (i % 3 === 0)
      for (const ratio of [1, 1.5, 2.002])
        this.note([notes[0] * ratio, notes[0] * ratio, period * 5, 0.019], true, this.pad)
    const f = notes[1 + (i % 6)]
    this.note([notes[0] * f, notes[0] * f, 1.95, 0.035], false, this.pad)
    this.next = now + period
  }
}
