type WebkitRoot = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
type WebkitDocument = Document & {
  webkitFullscreenElement?: Element
  webkitExitFullscreen?: () => Promise<void> | void
}

export class FullscreenManager {
  constructor(resize: () => void, signal: AbortSignal) {
    const doc = document as WebkitDocument
    const root = doc.documentElement as WebkitRoot
    const button = document.getElementById('fullscreen')!
    const intro = document.getElementById('enterFull')!
    const tip = document.getElementById('fullTip')!
    const active = () => !!(doc.fullscreenElement || doc.webkitFullscreenElement)
    const mobile = matchMedia('(pointer:coarse), (max-width:740px)')
    let timer = 0,
      raf = 0
    function refresh() {
      const on = active()
      button.querySelector('span')!.textContent = on ? 'Exit fullscreen' : 'Fullscreen'
      button.setAttribute('aria-label', on ? 'Exit fullscreen' : 'Enter fullscreen')
      button.setAttribute('aria-pressed', String(on))
      if (on) intro.hidden = true
      resize()
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(resize)
    }
    function dismiss() {
      intro.hidden = true
      localStorage.fullscreenSeen = '1'
    }
    async function toggle() {
      dismiss()
      try {
        if (active()) {
          await (doc.exitFullscreen ?? doc.webkitExitFullscreen)!.call(doc)
          return
        }
        const request = root.requestFullscreen ?? root.webkitRequestFullscreen
        if (!request) throw Error('Unavailable')
        await request.call(root)
        if (mobile.matches) {
          try {
            await (
              screen.orientation as ScreenOrientation & { lock: (value: string) => Promise<void> }
            ).lock('landscape')
          } catch {
            /* optional device feature */
          }
        }
      } catch {
        window.scrollTo(0, 1)
        tip.hidden = false
        clearTimeout(timer)
        timer = window.setTimeout(() => (tip.hidden = true), 5100)
      } finally {
        if (!signal.aborted) refresh()
      }
    }
    intro.hidden =
      !mobile.matches || !!localStorage.fullscreenSeen || matchMedia('(display-mode:standalone)').matches
    button.addEventListener('click', toggle, { signal })
    intro.querySelector('button')!.addEventListener('click', toggle, { signal })
    intro.lastElementChild!.addEventListener('click', dismiss, { signal })
    for (const type of ['fullscreenchange', 'webkitfullscreenchange'])
      doc.addEventListener(type, refresh, { signal })
    window.addEventListener('orientationchange', refresh, { signal })
    window.visualViewport?.addEventListener('resize', refresh, { signal })
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        cancelAnimationFrame(raf)
      },
      { once: true },
    )
  }
}
