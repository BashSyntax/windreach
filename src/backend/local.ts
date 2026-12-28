import { spawn, starter, type Hero } from '../game.ts'
import { realmURL } from '../endpoint.ts'
import type { RealtimeTransport } from './protocol.ts'
import type { Command, ServerMessage } from '../game.ts'

export class LocalWebSocketTransport implements RealtimeTransport {
  private ws?: WebSocket
  readonly directory = new Map<string, Hero>()
  start(receive: (msg: ServerMessage) => void, disconnect: (code: number) => void) {
    const ws = (this.ws = new WebSocket(realmURL(location)))
    const timeout = window.setTimeout(() => ws.close(), 3500)
    ws.onopen = () => this.send({ type: 'join', token: sessionStorage.rider || localStorage.rider || '' })
    ws.onmessage = (e) => {
      const msg: ServerMessage = JSON.parse(e.data)
      if (msg.type === 'hello') clearTimeout(timeout)
      if (msg.type === 'roster' && msg.data.peers) {
        const live = new Set(msg.data.peers.map((p) => p.id))
        for (const id of this.directory.keys()) if (!live.has(id)) this.directory.delete(id)
        for (const peer of msg.data.peers)
          this.directory.set(
            peer.id,
            Object.assign(this.directory.get(peer.id) ?? spawn(peer.id, starter(peer.name)), peer),
          )
      }
      if (msg.type === 'state')
        for (const h of msg.data.heroes) if (this.directory.has(h.id)) this.directory.set(h.id, h)
      receive(msg)
    }
    ws.onclose = (e) => {
      clearTimeout(timeout)
      disconnect(e.code)
    }
  }
  send(msg: Command) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg))
  }
  close() {
    this.ws?.close()
  }
}
