import type { Plugin, ViteDevServer } from 'vite'
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function manifest(files: Record<string, number>) {
  return {
    totalBytes: Object.values(files).reduce((a, b) => a + b, 0),
    count: Object.keys(files).length,
    files,
  }
}
// Walk the transformed module graph on loopback. This includes Vite's injected
// client, optimized vendor chunks, inline source maps and CSS proxy modules.
async function development(server: ViteDevServer) {
  const addr = server.httpServer!.address()
  if (!addr || typeof addr === 'string') throw Error('Vite is not listening')
  const base = 'http://' + (addr.family === 'IPv6' ? '[::1]' : '127.0.0.1') + ':' + addr.port
  const files: Record<string, number> = {}
  async function visit(url: URL) {
    const name = url.pathname
    if (url.origin !== base || !/^\/(src\/|node_modules\/|@vite\/)/.test(name) || name in files) return
    files[name] = 0
    const response = await fetch(url, {
      headers: { 'accept-encoding': 'identity' },
      signal: AbortSignal.timeout(15000),
    })
    if (!response.ok) throw Error('Cannot measure ' + name)
    const bytes = await response.arrayBuffer()
    files[name] = bytes.byteLength
    if (name.endsWith('.woff2')) return
    const source = new TextDecoder().decode(bytes)
    const requests = [
      ...source.matchAll(/(?:\bfrom\s*|\bimport\s*|url\(\\?)(?:["'])([./][^"'\s\\]+)(?:\\?["'])/g),
    ]
    await Promise.all(requests.map((match) => visit(new URL(match[1], url))))
  }
  await Promise.all(['/src/main.ts', '/@vite/client'].map((path) => visit(new URL(path, base))))
  return manifest(files)
}
export function loading(): Plugin {
  let measuring: ReturnType<typeof development> | undefined
  return {
    name: 'windreach-loading',
    configureServer(server) {
      server.watcher.on('all', () => {
        measuring = undefined
      })
      server.middlewares.use('/api/loading-manifest', async (_req, res) => {
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        try {
          res.end(JSON.stringify(await (measuring ??= development(server))))
        } catch (error) {
          measuring = undefined
          server.config.logger.error(String(error))
          res.statusCode = 503
          res.end('{}')
        }
      })
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (ctx.server) return html.replace('/loading-manifest.json', '/api/loading-manifest')
        return html.replace(
          /<link rel="stylesheet"([^>]+)>/g,
          '<link rel="preload" as="style" onload="this.onload=null;this.rel=\'stylesheet\'"$1>',
        )
      },
    },
    writeBundle(options) {
      const out = options.dir!
      const files: Record<string, number> = {}
      for (const name of readdirSync(join(out, 'assets'), { recursive: true, encoding: 'utf8' })) {
        const stat = statSync(join(out, 'assets', name))
        if (stat.isFile() && !name.endsWith('.map')) files['/assets/' + name] = stat.size
      }
      writeFileSync(join(out, 'loading-manifest.json'), JSON.stringify(manifest(files)))
    },
  }
}
