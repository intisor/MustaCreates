import { cocoKeypointsToRig, decodePoseHeatmaps, type Rig } from '../lib/rig'

const MODEL_PATH = '/models/drawn-humanoid-pose.onnx'
const INPUT_W = 192
const INPUT_H = 256
const MEAN = [0.485, 0.456, 0.406] as const
const STD = [0.229, 0.224, 0.225] as const

let sessionPromise: Promise<import('onnxruntime-web').InferenceSession | null> | null = null

async function getSession() {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      try {
        const ort = await import('onnxruntime-web')
        ort.env.wasm.numThreads = 1
        return await ort.InferenceSession.create(MODEL_PATH, {
          executionProviders: ['wasm'],
        })
      } catch {
        return null
      }
    })()
  }
  return sessionPromise
}

/**
 * Runs Meta's Animated Drawings pose estimator (ONNX) on-device via
 * `onnxruntime-web` (lazy-loaded). Expects `/models/drawn-humanoid-pose.onnx`
 * in `public/models/`. Returns `null` if the model is not present or no pose
 * is found, leaving the instant `fitRig` silhouette guess in place.
 */
export async function detectRigWithAi(sprite: Blob): Promise<Rig | null> {
  try {
    const session = await getSession()
    if (!session) return null
    const ort = await import('onnxruntime-web')

    const bitmap = await createImageBitmap(sprite)
    const pad = 16
    const innerW = INPUT_W - pad * 2
    const innerH = INPUT_H - pad * 2
    const scale = Math.min(
      innerW / Math.max(1, bitmap.width),
      innerH / Math.max(1, bitmap.height),
    )
    const drawW = bitmap.width * scale
    const drawH = bitmap.height * scale
    const drawX = (INPUT_W - drawW) / 2
    const drawY = (INPUT_H - drawH) / 2

    const canvas = document.createElement('canvas')
    canvas.width = INPUT_W
    canvas.height = INPUT_H
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return null
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, INPUT_W, INPUT_H)
    ctx.drawImage(bitmap, drawX, drawY, drawW, drawH)
    bitmap.close()

    const { data } = ctx.getImageData(0, 0, INPUT_W, INPUT_H)
    const plane = INPUT_W * INPUT_H
    const nchw = new Float32Array(3 * plane)
    for (let i = 0; i < plane; i += 1) {
      const r = data[i * 4] / 255
      const g = data[i * 4 + 1] / 255
      const b = data[i * 4 + 2] / 255
      nchw[i] = (r - MEAN[0]) / STD[0]
      nchw[plane + i] = (g - MEAN[1]) / STD[1]
      nchw[plane * 2 + i] = (b - MEAN[2]) / STD[2]
    }

    const inputName = session.inputNames[0]
    const outputName = session.outputNames[0]
    const tensor = new ort.Tensor('float32', nchw, [1, 3, INPUT_H, INPUT_W])
    const outputs = await session.run({ [inputName]: tensor })
    const out = outputs[outputName]
    if (!out || out.dims.length < 4) return null

    const [, numJoints, mapH, mapW] = out.dims
    const keypoints = decodePoseHeatmaps(out.data as Float32Array, numJoints, mapH, mapW)
    return cocoKeypointsToRig(keypoints, {
      left: drawX / INPUT_W,
      top: drawY / INPUT_H,
      right: (drawX + drawW) / INPUT_W,
      bottom: (drawY + drawH) / INPUT_H,
    })
  } catch {
    return null
  }
}
