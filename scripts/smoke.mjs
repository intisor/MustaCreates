/**
 * Backend smoke test: serves the production build over HTTP and checks that every
 * artifact the PWA needs is actually reachable with a sane content type.
 *
 * Run with: npm run smoke   (build first)
 */
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

const root = resolve('dist')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

const results = []
function check(name, ok, detail = '') {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1')
  let pathname = decodeURIComponent(url.pathname)
  if (pathname === '/' || pathname === '') pathname = '/index.html'
  const filePath = join(root, pathname)
  if (!filePath.startsWith(root + sep)) {
    response.writeHead(403, { 'content-type': 'text/plain' }).end('forbidden')
    return
  }
  try {
    const body = await readFile(filePath)
    response.writeHead(200, {
      'content-type': types[extname(filePath)] ?? 'application/octet-stream',
      'content-length': String(body.length),
    })
    response.end(body)
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain' }).end('not found')
  }
})

await new Promise((done) => server.listen(0, '127.0.0.1', done))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`

async function get(path) {
  const response = await fetch(base + path)
  const buffer = Buffer.from(await response.arrayBuffer())
  return {
    status: response.status,
    type: response.headers.get('content-type') ?? '',
    buffer,
    text: buffer.toString('utf8'),
  }
}

try {
  const home = await get('/')
  check(
    'serves the app shell',
    home.status === 200 && home.type.includes('text/html'),
    `${home.status} ${home.type}`,
  )
  check('shell mounts the app', home.text.includes('id="root"'))
  check('shell links the manifest', home.text.includes('manifest.webmanifest'))

  const scriptPath = /src="([^"]+\.js)"/.exec(home.text)?.[1]
  check('shell references a built JS bundle', Boolean(scriptPath), scriptPath ?? 'missing')
  if (scriptPath) {
    const script = await get(scriptPath)
    check(
      'serves the JS bundle',
      script.status === 200 && script.type.includes('javascript'),
      `${script.status} ${script.type}`,
    )
    check('JS bundle is not empty', script.buffer.length > 20_000, `${script.buffer.length} bytes`)
  }

  const stylePath = /href="([^"]+\.css)"/.exec(home.text)?.[1]
  if (stylePath) {
    const css = await get(stylePath)
    check(
      'serves the CSS bundle',
      css.status === 200 && css.type.includes('text/css'),
      `${css.status} ${css.type}`,
    )
  } else {
    check('shell references a built CSS bundle', false, 'missing')
  }

  const manifestResponse = await get('/manifest.webmanifest')
  check(
    'serves the manifest',
    manifestResponse.status === 200 && manifestResponse.type.includes('manifest'),
    `${manifestResponse.status} ${manifestResponse.type}`,
  )

  const manifest = JSON.parse(manifestResponse.text)
  check('manifest is installable-shaped', manifest.display === 'standalone' && manifest.name === 'MustaCreates')

  for (const icon of manifest.icons) {
    const response = await get(icon.src)
    check(
      `serves ${icon.src}`,
      response.status === 200 && response.type.includes('image/png') && response.buffer.length > 0,
      `${response.status} ${response.type}`,
    )
  }

  const serviceWorker = await get('/sw.js')
  check(
    'serves the service worker',
    serviceWorker.status === 200 && serviceWorker.type.includes('javascript'),
    `${serviceWorker.status} ${serviceWorker.type}`,
  )
  check('worker handles fetches', serviceWorker.text.includes("addEventListener('fetch'"))
  check('worker caches assets', serviceWorker.text.includes('caches.open'))

  // The model is split because Cloudflare Pages refuses a single file over 25 MiB.
  const modelManifest = await get('/models/manifest.json')
  if (modelManifest.status === 404) {
    console.log('SKIP  AI model checks (no model staged in this build)')
  } else {
    check(
      'serves the AI model manifest',
      modelManifest.status === 200 && modelManifest.type.includes('json'),
      `${modelManifest.status} ${modelManifest.type}`,
    )
    const model = JSON.parse(modelManifest.text)
    const parts = Array.isArray(model.parts) ? model.parts : []
    check('AI model is published as parts', parts.length > 0, `${parts.length} part(s)`)
    let served = 0
    for (const part of parts) {
      const response = await get(part)
      check(
        `serves ${part} under the Pages file cap`,
        response.status === 200 &&
          response.buffer.length > 0 &&
          response.buffer.length <= 25 * 1024 * 1024,
        `${response.buffer.length} bytes`,
      )
      served += response.buffer.length
    }
    check('the parts add up to the whole model', served === model.bytes, `${served} of ${model.bytes}`)
  }

  const missing = await get('/definitely-not-a-file')
  check('returns 404 for unknown paths', missing.status === 404, String(missing.status))
} catch (error) {
  check('smoke run completed', false, error instanceof Error ? error.message : String(error))
} finally {
  server.close()
}

const failed = results.filter((result) => !result.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length > 0) process.exitCode = 1
