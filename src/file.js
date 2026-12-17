import { checkDimensions, checkOptions, processPixels } from './core.js'
import { inspectFile } from './format.js'

export function checkAbort(signal) {
  if (signal?.aborted) throw signal.reason ?? new DOMException('Operation aborted', 'AbortError')
}

function surface(width, height) {
  if (
    typeof OffscreenCanvas === 'function' &&
    typeof OffscreenCanvas.prototype.convertToBlob === 'function'
  ) {
    return new OffscreenCanvas(width, height)
  }
  if (typeof document === 'undefined') throw Error('Canvas is unavailable in this worker.')
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function encode(canvas) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type: 'image/png' })
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error('PNG export failed.'))),
      'image/png',
    )
  })
}

export async function cleanImage(file, options = {}) {
  checkOptions(options)
  const { signal } = options
  checkAbort(signal)
  const inputType = await inspectFile(file)
  checkAbort(signal)
  if (typeof createImageBitmap !== 'function')
    throw Error('This browser does not support createImageBitmap.')
  const bitmap = await createImageBitmap(file)
  let canvas
  try {
    checkAbort(signal)
    const { width, height } = bitmap
    checkDimensions(width, height)
    canvas = surface(width, height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw Error('Cannot allocate a 2D canvas for this image.')
    context.drawImage(bitmap, 0, 0)
    bitmap.close()
    // The largest built-in footprint fits inside 768 × 768. Keep the full
    // canvas for output but avoid copying an entire 24 MP frame into JS.
    const box = options.region
    const x = Math.max(0, box ? box.x - 1 : width - 768)
    const y = Math.max(0, box ? box.y - 1 : height - 768)
    const right = box ? Math.min(width, box.x + box.width + 1) : width
    const bottom = box ? Math.min(height, box.y + box.height + 1) : height
    if (box && (box.x + box.width > width || box.y + box.height > height)) {
      throw new RangeError('The selected region falls outside this image.')
    }
    const local = box ? { ...options, region: { ...box, x: box.x - x, y: box.y - y } } : options
    const pixels = context.getImageData(x, y, right - x, bottom - y)
    const { changed, changedPixels, match } = processPixels(pixels, local, true, { width, height })
    checkAbort(signal)
    const info = { changed, changedPixels, width, height, match, inputType }
    if (!changed) return { ...info, blob: file }
    const region = match.region
    context.putImageData(pixels, x, y, region.x, region.y, region.width, region.height)
    region.x += x
    region.y += y
    match.bounds.x += x
    match.bounds.y += y
    const blob = await encode(canvas)
    checkAbort(signal)
    return { ...info, blob }
  } finally {
    bitmap.close()
    if (canvas) canvas.width = canvas.height = 0
  }
}
