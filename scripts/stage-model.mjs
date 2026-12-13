/**
 * Splits the pose model into pieces small enough for Cloudflare Pages.
 *
 * Pages refuses any single file over 25 MiB, and the model is 62.6 MB, so it is
 * published as numbered parts plus a manifest. `poseModel.ts` reads the manifest,
 * fetches the parts in order and joins them back into one buffer before the AI
 * starts, so the rest of the app still sees a single model.
 *
 * The whole file lives in `assets/models` (not `public`): only the parts are
 * allowed into the deployment. `npm run dev` and `npm run build` run this first.
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'assets', 'models', 'drawn-humanoid-pose.onnx')
const out = join(root, 'public', 'models')
const manifestPath = join(out, 'manifest.json')

/** Comfortably below the 25 MiB Pages cap, so a part never fails to upload. */
const PART_BYTES = 20 * 1024 * 1024
const PREFIX = 'drawn-humanoid-pose.onnx'

const log = (...parts) => console.log('[model]', ...parts)

if (!existsSync(source)) {
  log('assets/models/drawn-humanoid-pose.onnx is missing; drawings will fall back to the shape guess')
  process.exit(0)
}

const bytes = statSync(source).size
const count = Math.ceil(bytes / PART_BYTES)
const names = Array.from(
  { length: count },
  (_, index) => `${PREFIX}.part-${String(index).padStart(3, '0')}`,
)

mkdirSync(out, { recursive: true })

const sizeOfPart = (index) => (index === count - 1 ? bytes - PART_BYTES * index : PART_BYTES)

const upToDate = () => {
  if (!existsSync(manifestPath)) return false
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    if (manifest.bytes !== bytes) return false
    if (manifest.parts?.length !== count) return false
    return names.every(
      (name, index) => existsSync(join(out, name)) && statSync(join(out, name)).size === sizeOfPart(index),
    )
  } catch {
    return false
  }
}

if (!upToDate()) {
  const from = openSync(source, 'r')
  try {
    for (let index = 0; index < count; index += 1) {
      const size = sizeOfPart(index)
      const piece = Buffer.allocUnsafe(size)
      let at = 0
      while (at < size) {
        const read = readSync(from, piece, at, size - at, PART_BYTES * index + at)
        if (read === 0) throw new Error(`unexpected end of ${PREFIX} at ${PART_BYTES * index + at}`)
        at += read
      }
      writeFileSync(join(out, names[index]), piece)
    }
  } finally {
    closeSync(from)
  }

  writeFileSync(
    manifestPath,
    `${JSON.stringify(
      {
        name: PREFIX,
        bytes,
        partBytes: PART_BYTES,
        parts: names.map((name) => `/models/${name}`),
      },
      null,
      2,
    )}\n`,
  )
  log(`split ${(bytes / 1024 / 1024).toFixed(1)} MB into ${count} part(s) under public/models`)
} else {
  log(`already split into ${count} part(s)`)
}

// A whole copy in public/ is over the Pages file cap, so it must never be uploaded.
for (const name of readdirSync(out)) {
  if (name.startsWith(PREFIX) && !names.includes(name)) rmSync(join(out, name), { force: true })
}
