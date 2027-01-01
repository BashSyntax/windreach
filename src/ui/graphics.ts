import {
  presets,
  distances,
  caps,
  quality,
  presetOptions,
  type Preferences,
} from '../graphics/graphicsSettings.ts'
import { showInstall } from '../pwa.ts'
import type { createView } from '../world/view.ts'
import './graphics.css'

export function displaySettings(host: HTMLElement, view: ReturnType<typeof createView>) {
  const section = document.createElement('section')
  section.id = 'graphics'
  section.innerHTML = `<div class="graphicsTitle"><h3>Graphics &amp; Performance</h3><span id="custom" hidden>Custom</span></div>
    <div id="qualityControls"></div>
    <div id="displayApp"><h3>App &amp; Display</h3><div role="status" id="appInstall"></div></div>`
  host.prepend(section)
  const controls = section.querySelector('#qualityControls')!
  const refresh: (() => void)[] = []
  function field<K extends keyof Preferences>(key: K, label: string, values: readonly Preferences[K][]) {
    const group = document.createElement('div')
    group.setAttribute('role', 'group')
    group.setAttribute('aria-label', label)
    group.dataset.control = key
    group.innerHTML = '<span>' + label + '</span><div></div>'
    controls.append(group)
    for (const value of values) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.value = String(value)
      button.textContent =
        typeof value === 'number'
          ? value.toFixed(1) + '×'
          : typeof value === 'boolean'
            ? value
              ? 'ON'
              : 'OFF'
            : value
      group.lastElementChild!.append(button)
      button.onclick = () => {
        const p = view.graphics.current
        view.configure(
          key === 'preset'
            ? { ...presetOptions(value as Preferences['preset'], p.fps), weatherEnabled: p.weatherEnabled }
            : { ...p, [key]: value },
        )
        sync()
      }
      refresh.push(() => button.setAttribute('aria-pressed', String(view.graphics.current[key] === value)))
    }
  }
  function sync() {
    section.querySelector<HTMLElement>('#custom')!.hidden = !quality(view.graphics.current).custom
    for (const update of refresh) update()
  }
  field('preset', 'Quality preset', presets)
  field('shadows', 'Dynamic Shadows', [false, true])
  field('distance', 'Render Distance', distances)
  field('dpr', 'Resolution Cap (DPR)', caps)
  field('weatherEnabled', 'Dynamic Weather', [false, true])
  field('fps', 'Show FPS Counter', [false, true])
  sync()
  showInstall()
}

export function fpsMeter(pill: HTMLElement) {
  let frames = 0,
    start = 0
  return (enabled: boolean) => {
    if (!enabled) {
      if (!pill.hidden) pill.hidden = true
      start = frames = 0
      return
    }
    const now = performance.now()
    if (!start) {
      start = now
      pill.textContent = '– FPS'
      pill.hidden = false
      return
    }
    frames++
    if (now - start < 500) return
    pill.textContent = Math.round((frames * 1000) / (now - start)) + ' FPS'
    frames = 0
    start = now
  }
}
