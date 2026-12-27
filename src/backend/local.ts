import { realmURL } from '../endpoint.ts'
import type { RealtimeTransport } from './protocol.ts'
import type { Command, ServerMessage } from '../game.ts'

export class LocalWebSocketTransport implements RealtimeTransport {
  private ws?: WebSocket
  start(receive: (msg: ServerMessage) => void, disconnect: (code: number) => void) {
    const ws = (this.ws = new WebSocket(realmURL(location)))
    const timeout = window.setTimeout(() => ws.close(), 3500)
    ws.onopen = () => this.send({ type: 'join', token: sessionStorage.rider || localStorage.rider || '' })
    ws.onmessage = (e) => {
      const msg: ServerMessage = JSON.parse(e.data)
      if (msg.type === 'hello') clearTimeout(timeout)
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
