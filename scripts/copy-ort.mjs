/**
 * Copies the ONNX Runtime WebAssembly files into `public/ort`.
 *
 * They are not committed (18 MB of binaries): they come from `onnxruntime-web`
 * on install, and `npm run dev` / `npm run build` run this first. `poseModel.ts`
 * points the runtime at `/ort/`.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const from = join(root, '..', 'node_modules', 'onnxruntime-web', 'dist')
const to = join(root, '..', 'public', 'ort')

if (!existsSync(from)) {
  console.warn('[ort] onnxruntime-web is not installed; skipping the copy')
  process.exit(0)
}

mkdirSync(to, { recursive: true })

// Only the plain wasm build: the app asks for the wasm backend, never WebGPU.
const wanted = readdirSync(from).filter(
  (name) => name.startsWith('ort-wasm-simd-threaded') && !name.includes('.jsep.') && /\.(wasm|mjs)$/.test(name),
)

let bytes = 0
for (const name of wanted) {
  copyFileSync(join(from, name), join(to, name))
  bytes += statSync(join(from, name)).size
}
console.log(`[ort] copied ${wanted.length} file(s), ${(bytes / 1024 / 1024).toFixed(1)} MB to public/ort`)
