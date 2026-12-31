import { icon } from './icons.ts'
import type { Link } from '../link.ts'
import type { createView } from '../world/view.ts'
import './cinema.css'

export function cinema(
  link: Link,
  view: ReturnType<typeof createView>,
  signal: AbortSignal,
  resumeRewards: () => void,
  blocked: () => boolean,
) {
  const restore = document.createElement('button')
  restore.id = 'restoreUI'
  restore.title = 'Restore UI (Alt + H or Esc)'
  restore.setAttribute('aria-label', 'Restore UI')
  restore.innerHTML = icon('eye')
  restore.hidden = true
  const dialog = document.createElement('dialog')
  dialog.id = 'connectionLost'
  dialog.setAttribute('role', 'alertdialog')
  dialog.setAttribute('aria-labelledby', 'lostTitle')
  dialog.setAttribute('aria-describedby', 'lostReason')
  dialog.innerHTML = `<div class="signalEmblem">${icon('disconnect')}</div>
    <h2 id="lostTitle">DISCONNECTED FROM SERVER</h2>
    <p id="lostReason">You were disconnected from the server after switching tabs or windows. Please reload the game to reconnect and continue playing.</p>
    <button type="button" class="primary" autofocus>Reload Game</button>`
  const reload = dialog.querySelector('button')!
  reload.onclick = () => window.location.reload()
  dialog.oncancel = (e) => e.preventDefault()
  dialog.onkeydown = (e) => {
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) reload.click()
    }
  }
  document.body.append(restore, dialog)
  function toggle() {
    const enter = !!restore.hidden
    if (link.needsReload || (enter && (blocked() || document.querySelector('dialog[open]')))) return
    restore.hidden = !enter
    document.body.classList.toggle('movieMode', enter)
    if (enter) {
      document.getElementById('notifications')?.replaceChildren()
      view.camera.layers.disable(1)
    } else {
      view.camera.layers.enable(1)
      resumeRewards()
    }
  }
  document.getElementById('movieMode')!.onclick = restore.onclick = toggle
  function check() {
    if (!link.needsReload || document.hidden || dialog.open) return
    document.body.classList.remove('movieMode')
    restore.hidden = true
    dialog.showModal()
    reload.focus({ preventScroll: true })
  }
  document.addEventListener('visibilitychange', check, { signal })
  window.addEventListener('focus', check, { signal })
  signal.addEventListener(
    'abort',
    () => {
      document.body.classList.remove('movieMode')
      dialog.remove()
      restore.remove()
    },
    { once: true },
  )
  return { toggle, check, active: () => !restore.hidden }
}
