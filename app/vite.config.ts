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

/**
 * Đang gõ công thức mà bấm chuột vào ô khác: Univer chèn địa chỉ ô nếu ký tự trước con trỏ là dấu ngăn cách nó biết (, ( + - ...).
 * Dấu ; (Excel Việt Nam) không có trong danh sách và danh sách không được xuất ra ngoài, nên thêm vào lúc đóng gói. Xem src/formulaInput.ts.
 */
function univerSemicolon(): Plugin {
  const at = 'const FORMULA_LEXER_TOKENS = ['
  return {
    name: 'gl-univer-semicolon',
    transform(code, id) {
      if (!/@univerjs[\\/]engine-formula[\\/]lib[\\/]es[\\/]plugin-/.test(id)) return
      if (!code.includes(at)) this.error('Không thấy FORMULA_LEXER_TOKENS trong @univerjs/engine-formula: xem lại gl-univer-semicolon trong vite.config.ts')
      return { code: code.replace(at, `${at} ";",`), map: null }
    },
  }
}

/**
 * Bảng tính đọc và viết số theo kiểu Việt Nam. Các hàm này của Univer không xuất ra ngoài để vá lúc chạy,
 * nên chừa chỗ gọi `globalThis.__glVn` lúc đóng gói. src/vnSheet.ts đặt __glVn; chưa đặt thì chạy như gốc.
 */
function univerVietnam(): Plugin {
  const edits: [RegExp, [string, string][]][] = [
    [/@univerjs[\\/]core[\\/]lib[\\/]es[\\/]index\.js/, [
      ['const getNumfmtParseValueFilter = (value, options = {}) => {',
        'const getNumfmtParseValueFilter = (value, options = {}) => globalThis.__glVn && options.locale === "vi" ? globalThis.__glVn.parse(value, options, glParseRaw) : glParseRaw(value, options);\nconst glParseRaw = (value, options = {}) => {'],
    ]],
    [/@univerjs[\\/]sheets-ui[\\/]lib[\\/]es[\\/]index\.js/, [
      // Bấm F2 rồi Enter mà không sửa gì: công thức hiện kiểu Việt Nam vẫn phải khớp với công thức gốc
      ['if (cellData.f === newDataStream) return null;', 'newDataStream = globalThis.__glVn?.formula?.(newDataStream) ?? newDataStream;\n\t\tif (cellData.f === newDataStream) return null;'],
      // Sao chép sang ứng dụng khác: chữ như đang thấy trên màn hình
      ['if (isNotNullOrUndefined(cell.displayV)) return cell.displayV;', 'if (globalThis.__glVn?.copy(cell)) return globalThis.__glVn.copy(cell);\n\tif (isNotNullOrUndefined(cell.displayV)) return cell.displayV;'],
      ['cell.v : extractPureTextFromCell(cell);\n\t\t\t\tif (content === "") return content;', 'cell.v : globalThis.__glVn?.copy(cell) ?? extractPureTextFromCell(cell);\n\t\t\t\tif (content === "") return content;'],
      // Thanh trạng thái: Tổng, Trung bình...
      ['return numfmt.format(pattern, num, { throws: false });\n\treturn num.toLocaleString();', 'return numfmt.format(pattern, num, { throws: false, ...globalThis.__glVn && { locale: "vi" } });\n\treturn num.toLocaleString(globalThis.__glVn && "vi-VN");'],
    ]],
  ]
  return {
    name: 'gl-univer-vietnam',
    transform(code, id) {
      const hit = edits.find(([file]) => file.test(id))
      if (!hit) return
      for (const [from, to] of hit[1]) {
        if (code.split(from).length !== 2) this.error(`Không thấy đúng một chỗ "${from.slice(0, 60)}" trong ${id}: xem lại gl-univer-vietnam trong vite.config.ts`)
        code = code.replace(from, () => to)
      }
      return { code, map: null }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), onlyofficeLocal(), univerSemicolon(), univerVietnam()],
  // Máy chủ dev gói sẵn thư viện, không qua plugins ở trên
  optimizeDeps: { rolldownOptions: { plugins: [univerSemicolon(), univerVietnam()] } },
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUILD_DATE__: JSON.stringify(new Date().toISOString()) },
  build: {
    // Build ứng dụng công khai và các phần dành cho người dùng cuối.
    rollupOptions: { input: { main: 'index.html', slides: 'slides/index.html' } },
  },
})
