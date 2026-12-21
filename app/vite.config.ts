import react from '@vitejs/plugin-react'
import { defineConfig, type Connect, type Plugin } from 'vite'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

/**
 * Khi phát triển: phục vụ lõi ONLYOFFICE ở /onlyoffice/ giống vỏ Windows (desktop/OnlyOffice.cs).
 * Cần chạy `node onlyoffice/fetch.mjs` một lần để tải lõi; chưa tải thì app dùng trình soạn Văn bản cũ.
 */
function onlyofficeLocal(): Plugin {
  const dir = fileURLToPath(new URL('../onlyoffice/', import.meta.url))
  const root = `${dir}dist/${process.platform === 'win32' ? 'win' : 'linux'}`
  let handler: Promise<Connect.NextHandleFunction> | null = null
  const middleware = (log: (m: string) => void): Connect.NextHandleFunction => (req, res, next) => {
    if (!req.url?.startsWith('/onlyoffice/') || !existsSync(`${root}/version.json`)) return next()
    handler ??= import(pathToFileURL(`${dir}server.mjs`).href).then((m) => {
      const oo = m.createOnlyoffice({ root, glDir: `${dir}gl`, log })
      return (rq, rs, nx) => { oo.handle(rq, rs).then((done: boolean) => { if (!done) nx() }, nx) }
    })
    handler.then((h) => h(req, res, next), next)
  }
  return {
    name: 'gl-onlyoffice-local',
    configureServer(server) { server.middlewares.use(middleware((m) => server.config.logger.info(m))) },
    configurePreviewServer(server) { server.middlewares.use(middleware((m) => server.config.logger.info(m))) },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), onlyofficeLocal()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
  build: {
    // Build ứng dụng công khai và các phần dành cho người dùng cuối.
    rollupOptions: { input: { main: 'index.html', slides: 'slides/index.html' } },
  },
})
