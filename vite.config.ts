import { loading } from './server/loading.ts'
import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { banner, lanOptions } from './server/lan.ts'
import { host } from './server/realm.ts'
import { backend } from './src/backend/protocol.ts'
function start(server: ViteDevServer | PreviewServer) {
  if (!server.httpServer || backend(server.config.env).mode === 'supabase') return
  const http = server.httpServer as import('node:http').Server
  server.middlewares.use(host(http))
  banner(http)
}
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\.core\.js$/ },
            { name: 'three-renderer', test: /three\.module\.js$/ },
            { name: 'supabase-sdk', test: /node_modules\/@supabase\// },
            { name: 'postprocessing', test: /node_modules\/postprocessing\// },
            {
              name: 'game-world',
              test: /src\/(world\/|game\.ts|classes\.ts|mounts\.ts|progression\.ts|encounters\.ts|interaction\.ts|community\.ts)/,
            },
            { name: 'game-ui', test: /src\/(ui\/|assist\.ts|questNavigator\.ts)/ },
          ],
        },
      },
    },
  },
  preview: { ...lanOptions, port: 4173 },
  server: {
    ...lanOptions,
    port: 5174,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.realm/**'] },
    watch: { ignored: ['**/.realm/**'] },
  },
  plugins: [loading(), { name: 'windreach', configureServer: start, configurePreviewServer: start }],
})
