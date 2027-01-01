import { closeButton } from '../ui/close.ts'
import './install.css'

type InstallPrompt = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
declare global {
  interface Window {
    __wrInstall: { pending: InstallPrompt | null; installed: boolean; toast: boolean }
  }
}

const state = window.__wrInstall
const standalone = matchMedia('(display-mode: standalone)')
const fullscreen = matchMedia('(display-mode: fullscreen)')
export function appMode() {
  return (
    state.installed ||
    standalone.matches ||
    fullscreen.matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

const phone = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
  <path d="M15 15v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v1M8 6h3M9 18h1M12 10.5h10M17 5.5v10"/></svg>`

function instructions() {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
    return [
      'iOS · Safari',
      "Tap the <strong>Share</strong> button (↑) in Safari's bottom bar.",
      'Scroll down and tap <strong>“Add to Home Screen”</strong>.',
      'Tap <strong>“Add”</strong> to launch Windreach fullscreen!',
    ]
  if (/Android|Mobile/i.test(ua) || matchMedia('(pointer: coarse)').matches)
    return [
      'Android · Mobile browser',
      'Tap the <strong>browser menu (⋮)</strong> in the top-right corner.',
      'Tap <strong>“Add to Home screen”</strong> or <strong>“Install app”</strong>.',
      'Tap <strong>“Install”</strong> to play fullscreen without the address bar!',
    ]
  return [
    'Desktop · Chrome / Edge',
    'Click the <strong>Install</strong> icon in the right side of the address bar.',
    'Click <strong>“Install”</strong>.',
    'Launch Windreach like a native desktop app!',
  ]
}

function guide() {
  if (document.getElementById('installGuide')) return
  const [platform, ...steps] = instructions()
  const dialog = document.createElement('dialog')
  dialog.id = 'installGuide'
  dialog.setAttribute('aria-labelledby', 'installTitle')
  dialog.innerHTML = `<header>${phone}<h2 id="installTitle">ADD TO HOME SCREEN</h2>${closeButton('Close install guide')}</header>
    <p>${platform}</p>
    <ol>${steps.map((step) => '<li>' + step + '</li>').join('')}</ol>
    <button type="button" autofocus class="primary">Got It</button>`
  dialog.onkeydown = (e) => e.stopPropagation()
  dialog.onclick = (e) => {
    if ((e.target as Element).closest('button')) dialog.close()
  }
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
}

let prompting = false
async function install(event: MouseEvent) {
  // Keep the menu behind the native prompt or guide, with focus on its trigger.
  event.stopPropagation()
  if (appMode() || prompting) return
  const prompt = state.pending
  if (!prompt) return guide()
  prompting = true
  state.pending = null
  try {
    await prompt.prompt()
    const choice = await prompt.userChoice
    if (choice.outcome === 'accepted') state.installed = true
  } catch {
    // Browsers can invalidate a deferred prompt. Offer the manual path immediately.
    if (!appMode()) guide()
  } finally {
    prompting = false
    showInstall()
  }
}

function update(button: HTMLButtonElement, text: string) {
  button.hidden = appMode()
  if (button.hidden) return
  if (button.textContent?.trim() !== text) button.innerHTML = phone + text
  button.onclick = install
}

export function showInstall() {
  const gate = document.querySelector<HTMLButtonElement>('#gateInstall')
  const menu = document.querySelector<HTMLButtonElement>('#menuInstall')
  const settings = document.getElementById('appInstall')
  if (gate) update(gate, 'Add to Home Screen')
  if (menu) update(menu, 'Install App')
  if (settings) {
    if (appMode()) settings.innerHTML = '<span class="installed">Installed App Mode ✓</span>'
    else {
      const button = settings.querySelector('button') ?? document.createElement('button')
      button.type = 'button'
      button.id = 'installApp'
      button.className = 'primary'
      update(button, state.pending ? 'Install Windreach App' : 'Add to Home Screen')
      if (!button.isConnected) settings.replaceChildren(button)
    }
  }
  if (appMode()) document.querySelector<HTMLDialogElement>('#installGuide[open]')?.close()
  if (state.toast && document.body) {
    state.toast = false
    const toast = document.createElement('div')
    toast.id = 'installToast'
    toast.setAttribute('role', 'status')
    toast.textContent = 'Windreach installed! Launch from your Home Screen for fullscreen.'
    document.body.append(toast)
    window.setTimeout(() => toast.remove(), 3600)
  }
}

window.addEventListener('wr-install-change', showInstall)
for (const mode of [standalone, fullscreen]) mode.addEventListener('change', showInstall)
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    window.removeEventListener('wr-install-change', showInstall)
    for (const mode of [standalone, fullscreen]) mode.removeEventListener('change', showInstall)
  })
