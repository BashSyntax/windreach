type InstallPrompt = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let pending: InstallPrompt | undefined
let installed = false
const standalone = matchMedia('(display-mode: standalone)')
const fullscreen = matchMedia('(display-mode: fullscreen)')
export function appMode() {
  return (
    installed ||
    standalone.matches ||
    !!(navigator as Navigator & { standalone?: boolean }).standalone ||
    (fullscreen.matches &&
      !document.fullscreenElement &&
      !(document as Document & { webkitFullscreenElement?: Element }).webkitFullscreenElement)
  )
}

export function showInstall() {
  const host = document.getElementById('appInstall')
  if (!host) return
  if (appMode()) {
    host.innerHTML = '<span class="installed">Installed App Mode ✓</span>'
  } else if (pending) {
    host.innerHTML = '<button type="button" class="primary" id="installApp">Install Windreach App</button>'
    host.querySelector('button')!.onclick = async () => {
      const prompt = pending
      if (!prompt) return
      pending = undefined
      try {
        await prompt.prompt()
        installed ||= (await prompt.userChoice).outcome === 'accepted'
      } catch {
        /* A prompt can expire before the player opens Settings. */
      }
      showInstall()
    }
  } else {
    const ios =
      /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    host.textContent = ios
      ? 'Play Fullscreen on iOS: Tap Share → Add to Home Screen'
      : 'Open your browser menu and choose Install app or Add to Home Screen if available.'
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  pending = e as InstallPrompt
  showInstall()
})
window.addEventListener('appinstalled', () => {
  installed = true
  pending = undefined
  showInstall()
})
for (const mode of [standalone, fullscreen]) mode.addEventListener('change', showInstall)
// A dev server can inherit NODE_ENV=production from a build in the same process.
if (import.meta.env.PROD && !import.meta.hot && 'serviceWorker' in navigator) {
  const register = () =>
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // Installation can be disabled by the browser. The game still works online.
    })
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', register, { once: true })
}
