/**
 * The AI that reads a drawing.
 *
 * A small pose model (about 63 MB) runs on this phone with ONNX Runtime Web. It
 * never calls a server, so the app stays offline-first: the model downloads once,
 * is kept in the browser's cache, and from then on every drawing is checked with
 * no network at all.
 *
 * Cloudflare Pages refuses a single file over 25 MiB, so `scripts/stage-model.mjs`
 * publishes the model as parts under `/models/` plus a manifest. They are fetched
 * in order and joined here, so the rest of the app never sees the split.
 *
 * Every drawing goes through it (see `cutOut`), and the download is written to the
 * console line by line so a slow phone never looks stuck.
 */

import type { InferenceSession } from 'onnxruntime-web'
import { keypointsToRig, readPeaks, type Heatmaps } from './pose'
import type { Rig } from './rig'

/** Also the Cache Storage key that holds the joined model. */
const MODEL_URL = '/models/drawn-humanoid-pose.onnx'
const MODEL_MANIFEST = '/models/manifest.json'
/** Roughly what the file is; used only to show a percentage before the first byte. */
const MODEL_BYTES = 65_652_166
const CACHE_NAME = 'mustacreates-ai-v1'
const INPUT_WIDTH = 192
const INPUT_HEIGHT = 256
const OUTPUT_WIDTH = 48
const OUTPUT_HEIGHT = 64

const CACHE_KEY = 'mustacreates-ai-model'

const log = (...parts: unknown[]) => console.info('%c[AI]', 'color:#6c4de0;font-weight:700', ...parts)

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

let session: Promise<InferenceSession> | null = null

export type AiStatus =
  | { state: 'idle' }
  | { state: 'downloading'; percent: number }
  | { state: 'ready'; scanned?: 'rig' | 'shape' }
  | { state: 'scanning'; label: string }
  | { state: 'error' }

let currentStatus: AiStatus = { state: 'idle' }
const statusListeners = new Set<(status: AiStatus) => void>()

function setAiStatus(next: AiStatus): void {
  currentStatus = next
  for (const listener of statusListeners) listener(next)
}

export function getAiStatus(): AiStatus {
  return currentStatus
}

export function subscribeAiStatus(listener: (status: AiStatus) => void): () => void {
  statusListeners.add(listener)
  listener(currentStatus)
  return () => {
    statusListeners.delete(listener)
  }
}

/**
 * True when this browser can run the model at all.
 *
 * Automation (`navigator.webdriver`) is skipped on purpose: the end-to-end tests
 * must not download 63 MB or depend on WebAssembly, or every test would get slow
 * and flaky. A real phone is never in that state.
 */
export function aiUsable(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false
  if (navigator.webdriver) return false
  return typeof WebAssembly === 'object'
}

/** Starts the download early, while she is still drawing, and says so in the console. */
export function warmPoseModel(): void {
  if (!aiUsable()) {
    log('skipped: this browser cannot run the model (or it is an automated test)')
    return
  }
  void loadPoseModel().catch(() => undefined)
}

async function cacheStore(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null
  try {
    return await caches.open(CACHE_NAME)
  } catch {
    return null
  }
}

type ModelManifest = { bytes?: number; parts?: string[] }

/**
 * A dropped mobile connection must not cost her the AI.
 *
 * Three, not one: on the first load after an update the previous service worker
 * can still be handling this page's fetches while the new one takes over, and a
 * short pause is enough for the new worker (which leaves `/models/` alone) to
 * take control.
 */
const PART_ATTEMPTS = 3

const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds))

/** One part, retried once. A non-200 counts as a miss, not as bytes. */
async function partResponse(source: string): Promise<Response> {
  let lastError: unknown = null
  for (let attempt = 1; attempt <= PART_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(source)
      if (response.ok) return response
      lastError = new Error(`HTTP ${response.status} from ${source}`)
    } catch (error) {
      lastError = error
    }
    if (attempt < PART_ATTEMPTS) {
      log(`${source} did not arrive, trying again`)
      await pause(600 * attempt)
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`model download failed from ${source}`)
}

/**
 * Keeps the joined model for the next visit.
 *
 * A phone with no room must still get its AI, so a refused write is a warning:
 * the model is in memory and the next visit simply downloads it again.
 */
async function rememberModel(buffer: ArrayBuffer): Promise<void> {
  const cache = await cacheStore()
  if (!cache) return
  try {
    await cache.put(MODEL_URL, new Response(buffer))
  } catch (error) {
    log('no room to keep the model on this phone — it will download again next time', error)
  }
}

/** The build's part list, or `null` when an older deploy published one file. */
async function readManifest(): Promise<ModelManifest | null> {
  try {
    const response = await fetch(MODEL_MANIFEST, { cache: 'no-cache' })
    if (!response.ok) return null
    const manifest = (await response.json()) as ModelManifest
    return Array.isArray(manifest.parts) && manifest.parts.length > 0 ? manifest : null
  } catch {
    return null
  }
}

/**
 * Downloads the model, logging bytes as they arrive.
 *
 * The copy is written to Cache Storage as it finishes, so the next visit reads it
 * from the phone and logs "saved copy" instead of downloading again. The saved
 * copy is the joined model, so a phone never keeps the parts as well.
 */
async function modelBytes(): Promise<ArrayBuffer> {
  const cache = await cacheStore()
  const saved = await cache?.match(MODEL_URL)
  if (saved) {
    log(`model already on this phone — using the saved copy (${mb(MODEL_BYTES)}, no download)`)
    return saved.arrayBuffer()
  }

  const manifest = await readManifest()
  const sources = manifest?.parts ?? [MODEL_URL]
  const total = manifest?.bytes || MODEL_BYTES
  if (!manifest) log('no part manifest here — asking for the model as one file')
  log(
    `downloading the AI model (${mb(total)} in ${sources.length} part${sources.length === 1 ? '' : 's'})` +
      ' — this happens once',
  )
  const started = performance.now()

  const chunks: Uint8Array[] = []
  let received = 0
  let said = -1
  for (const source of sources) {
    const response = await partResponse(source)
    const reader = response.body?.getReader()
    if (!reader) {
      const whole = new Uint8Array(await response.arrayBuffer())
      chunks.push(whole)
      received += whole.byteLength
      continue
    }
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      received += value.byteLength
      const percent = Math.min(100, Math.floor((received / total) * 100))
      setAiStatus({ state: 'downloading', percent })
      // Ten lines, not one per network chunk: the console stays readable.
      if (percent >= said + 10 || percent === 100) {
        said = percent
        log(`model ${percent}% — ${mb(received)} of ${mb(total)}`)
      }
    }
  }

  const bytes = new Uint8Array(received)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.byteLength
  }
  const buffer = bytes.buffer
  await rememberModel(buffer)
  log(
    `model downloaded: ${mb(received)} in ${((performance.now() - started) / 1000).toFixed(1)} s — kept for next time`,
  )
  return buffer
}

/** Loads ONNX Runtime and the model once, and shares the same session for every drawing. */
export function loadPoseModel(): Promise<InferenceSession> {
  if (!session) {
    session = (async () => {
      const ort = await import('onnxruntime-web')
      // Threads need cross-origin isolation, which this PWA does not ask for, so one
      // thread. The WASM files are copied into /ort by `scripts/copy-ort.mjs`.
      ort.env.wasm.numThreads = 1
      ort.env.wasm.wasmPaths = '/ort/'
      ort.env.logLevel = 'error'
      log('AI engine loaded, getting the model ready')
      const bytes = await modelBytes()
      const created = await ort.InferenceSession.create(bytes, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      log('AI ready — every drawing is checked from now on')
      setAiStatus({ state: 'ready' })
      return created
    })().catch((error) => {
      session = null
      setAiStatus({ state: 'error' })
      log('AI could not start, drawings fall back to the shape guess:', error)
      throw error
    })
  }
  return session
}

const IMAGENET_MEAN = [0.485, 0.456, 0.406] as const
const IMAGENET_STD = [0.229, 0.224, 0.225] as const
const LETTERBOX_PAD = 0.1

/**
 * Draws the sticker on white with aspect-ratio-preserving padding, normalizes
 * with ImageNet mean/std (matching the ResNet-50 MMPose training pipeline), and
 * returns the tensor buffer plus the normalized placement box inside 192×256.
 */
function inputOf(bitmap: ImageBitmap): {
  input: Float32Array
  box: { x: number; y: number; w: number; h: number }
} | null {
  const canvas = document.createElement('canvas')
  canvas.width = INPUT_WIDTH
  canvas.height = INPUT_HEIGHT
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  // The model was trained on paper, not on transparency: white is the page.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, INPUT_WIDTH, INPUT_HEIGHT)

  const availW = INPUT_WIDTH * (1 - LETTERBOX_PAD * 2)
  const availH = INPUT_HEIGHT * (1 - LETTERBOX_PAD * 2)
  const scale = Math.min(availW / Math.max(1, bitmap.width), availH / Math.max(1, bitmap.height))
  const drawW = bitmap.width * scale
  const drawH = bitmap.height * scale
  const drawX = (INPUT_WIDTH - drawW) / 2
  const drawY = (INPUT_HEIGHT - drawH) / 2
  context.drawImage(bitmap, drawX, drawY, drawW, drawH)

  const image = context.getImageData(0, 0, INPUT_WIDTH, INPUT_HEIGHT)
  const pixels = INPUT_WIDTH * INPUT_HEIGHT
  const input = new Float32Array(pixels * 3)
  for (let index = 0; index < pixels; index += 1) {
    const r = image.data[index * 4] / 255
    const g = image.data[index * 4 + 1] / 255
    const b = image.data[index * 4 + 2] / 255
    input[index] = (r - IMAGENET_MEAN[0]) / IMAGENET_STD[0]
    input[pixels + index] = (g - IMAGENET_MEAN[1]) / IMAGENET_STD[1]
    input[pixels * 2 + index] = (b - IMAGENET_MEAN[2]) / IMAGENET_STD[2]
  }
  return {
    input,
    box: {
      x: drawX / INPUT_WIDTH,
      y: drawY / INPUT_HEIGHT,
      w: drawW / INPUT_WIDTH,
      h: drawH / INPUT_HEIGHT,
    },
  }
}

/**
 * Runs one drawing through the AI and returns a skeleton, or `null`.
 *
 * It never throws: a phone that cannot load the model must still keep drawings,
 * so a failure is a console warning and the caller's shape guess stands.
 */
export async function poseRigOf(blob: Blob, label = 'drawing'): Promise<Rig | null> {
  if (!aiUsable()) return null
  setAiStatus({ state: 'scanning', label })
  try {
    const [ort, ready] = await Promise.all([import('onnxruntime-web'), loadPoseModel()])
    const bitmap = await createImageBitmap(blob)
    const prepared = inputOf(bitmap)
    bitmap.close()
    if (!prepared) return null

    const tensor = new ort.Tensor('float32', prepared.input, [1, 3, INPUT_HEIGHT, INPUT_WIDTH])
    const started = performance.now()
    const result = await ready.run({ input: tensor })
    const heatmaps = result.heatmaps
    if (!heatmaps) {
      log(`no heatmaps for ${label}`)
      return null
    }

    const data = heatmaps.data as Float32Array
    const count = heatmaps.dims[1]
    const height = heatmaps.dims[2]
    const width = heatmaps.dims[3]
    const maps: Heatmaps = {
      data,
      count,
      width: width || OUTPUT_WIDTH,
      height: height || OUTPUT_HEIGHT,
    }
    const peaks = readPeaks(maps).map((peak) => ({
      ...peak,
      x: Math.min(1, Math.max(0, (peak.x - prepared.box.x) / prepared.box.w)),
      y: Math.min(1, Math.max(0, (peak.y - prepared.box.y) / prepared.box.h)),
    }))
    const sure = peaks.filter((peak) => peak.score >= 0.2).length
    const rig = keypointsToRig(peaks)
    const took = Math.round(performance.now() - started)
    log(
      `${label}: ${sure} of ${count} body points found in ${took} ms — ` +
        (rig ? 'skeleton fitted by the AI' : 'no person here, keeping the shape guess'),
    )
    setAiStatus({ state: 'ready', scanned: rig ? 'rig' : 'shape' })
    return rig
  } catch (error) {
    log(`could not read ${label}, keeping the shape guess:`, error)
    if (session) setAiStatus({ state: 'ready' })
    return null
  }
}

/** Clears the saved model, so the next drawing downloads it again. */
export async function forgetPoseModel(): Promise<void> {
  session = null
  const cache = await cacheStore()
  await cache?.delete(MODEL_URL)
  log('model forgotten — the next drawing downloads it again')
}

export const POSE_MODEL = { url: MODEL_URL, cache: CACHE_KEY, bytes: MODEL_BYTES }
