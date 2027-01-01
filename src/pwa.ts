export { appMode, showInstall } from './pwa/installPrompt.ts'

// A dev server can inherit NODE_ENV=production from a build in the same process.
if (import.meta.env.PROD && !import.meta.hot && 'serviceWorker' in navigator) {
  const register = () =>
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // Installation can be disabled by the browser. The game still works online.
    })
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', register, { once: true })
}
