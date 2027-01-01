import type * as T from 'three'

export const presets = ['Low', 'Medium', 'High'] as const
export const distances = ['Short', 'Normal', 'Far'] as const
export const caps = [1, 1.5, 2] as const
type Preset = (typeof presets)[number]
export type Preferences = {
  preset: Preset
  shadows: boolean
  distance: (typeof distances)[number]
  dpr: (typeof caps)[number]
  fps: boolean
  weatherEnabled: boolean
}
export const storageKey = 'windreach.graphics.v1'

export function defaultPreset(mobile: boolean, cores?: number, memory?: number): Preset {
  if (!mobile) return 'High'
  return (cores && cores <= 4) || (memory && memory <= 4) ? 'Low' : 'Medium'
}

export function presetOptions(preset: Preset, fps = false): Preferences {
  const i = presets.indexOf(preset)
  return { preset, fps, weatherEnabled: true, distance: distances[i], dpr: caps[i], shadows: i > 0 }
}

export function restore(raw: string | null, fallback: Preset): Preferences {
  try {
    const p = JSON.parse(raw || 'null')
    if (
      p &&
      presets.includes(p.preset) &&
      caps.includes(p.dpr) &&
      distances.includes(p.distance) &&
      typeof p.fps === 'boolean' &&
      typeof p.shadows === 'boolean'
    )
      return { ...p, weatherEnabled: p.weatherEnabled !== false }
  } catch {
    /* Corrupt settings should never block the loading screen. */
  }
  return presetOptions(fallback)
}

export function quality(p: Preferences) {
  const range = [0.625, 0.82, 1][distances.indexOf(p.distance)]
  const base = presetOptions(p.preset)
  return {
    custom: p.shadows !== base.shadows || p.dpr !== base.dpr || p.distance !== base.distance,
    weather: p.weatherEnabled ? [0.2, 0.6, 1][presets.indexOf(p.preset)] : 0,
    particles: [0.35, 0.7, 1][presets.indexOf(p.preset)],
    range,
    far: 620 * range,
    density: 0.0057 / range,
    shadowSize: !p.shadows ? 0 : p.preset === 'High' ? 2048 : 1024,
    shadowRadius: p.preset === 'High' ? 28 : 18,
  }
}

export function applyGraphics(
  p: Preferences,
  renderer: Pick<T.WebGLRenderer, 'getPixelRatio' | 'setPixelRatio'> & { shadowMap: { enabled: boolean } },
  camera: T.PerspectiveCamera,
  scene: T.Scene,
  sun: T.DirectionalLight,
  pixelRatio: number,
) {
  const q = quality(p)
  camera.far = q.far
  camera.updateProjectionMatrix()
  if (scene.fog && 'density' in scene.fog) scene.fog.density = q.density
  const shadow = sun.shadow
  if (shadow.map && (!p.shadows || shadow.map.width !== q.shadowSize)) {
    shadow.dispose()
    shadow.map = null
    shadow.mapPass = null
  }
  const changed = renderer.shadowMap.enabled !== p.shadows || sun.castShadow !== p.shadows
  renderer.shadowMap.enabled = sun.castShadow = p.shadows
  if (p.shadows) {
    const r = q.shadowRadius
    shadow.mapSize.set(q.shadowSize, q.shadowSize)
    Object.assign(shadow.camera, { left: -r, right: r, top: r, bottom: -r })
    shadow.camera.updateProjectionMatrix()
  }
  if (changed) {
    // Only a shadow permutation change needs shader invalidation. Meshes share materials.
    const materials = new Set<T.Material>()
    scene.traverse((obj) => {
      if ('material' in obj) {
        const material = (obj as T.Mesh).material
        if (Array.isArray(material)) material.forEach((m) => materials.add(m))
        else if (material) materials.add(material)
      }
    })
    for (const m of materials) m.needsUpdate = true
  }
  const ratio = Math.min(pixelRatio || 1, p.dpr)
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
  return q
}

export class GraphicsSettings {
  current: Preferences
  constructor() {
    let raw = null
    try {
      raw = localStorage.getItem(storageKey)
    } catch {
      /* Private storage. */
    }
    const device = navigator as Navigator & { deviceMemory?: number }
    this.current = restore(
      raw,
      defaultPreset(
        matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|Mobile/i.test(device.userAgent),
        device.hardwareConcurrency,
        device.deviceMemory,
      ),
    )
  }
  save(p: Preferences) {
    this.current = p
    try {
      localStorage.setItem(storageKey, JSON.stringify(p))
    } catch {
      /* Keep the live preference. */
    }
  }
}
