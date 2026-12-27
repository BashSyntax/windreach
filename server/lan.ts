import { networkInterfaces } from 'node:os'
import { isIPv4 } from 'node:net'
import type { Server } from 'node:http'

export const lanOrigin =
  /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]|(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2})(?::\d{1,5})?$/
export const lanOptions = { host: '0.0.0.0', cors: { origin: lanOrigin } }
export function banner(server: Server) {
  server.once('listening', () => {
    const bound = server.address()
    if (!bound || typeof bound === 'string' || bound.address !== '0.0.0.0') return
    for (const adapter of Object.values(networkInterfaces()).flat()) {
      if (!adapter || adapter.internal || !isIPv4(adapter.address)) continue
      const url = 'http://' + adapter.address + ':' + bound.port
      if (lanOrigin.test(url)) console.log('Phone / LAN URL: ' + url + '/')
    }
  })
}
