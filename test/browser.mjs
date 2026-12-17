import { cleanImage, cleanInWorker, cleanBatch } from '../src/index.js'
import { template } from '../src/templates.js'

function assert(condition, message) {
  if (!condition) throw Error(message)
}

function createCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

async function example(type, id, width = 1024, height = 1024) {
  const canvas = createCanvas(width, height)
  const g = canvas.getContext('2d')
  g.fillStyle = '#355976'
  g.fillRect(0, 0, width, height)
  if (id) {
    const map = template(id)
    const x = width - map.width - (id === 'notebook' ? 11 : 96)
    const y = height - map.height - (id === 'notebook' ? 10 : 96)
    const pixels = g.getImageData(x, y, map.width, map.height)
    for (let i = 0; i < map.values.length; i++) {
      const alpha = map.values[i]
      for (let c = 0; c < 3; c++) {
        const p = 4 * i + c
        pixels.data[p] = pixels.data[p] * (1 - alpha) + (id === 'notebook' ? 0 : 255) * alpha
      }
    }
    g.putImageData(pixels, x, y)
  }
  const file = await new Promise((resolve) => canvas.toBlob(resolve, type, 0.95))
  assert(file && file.type === type, 'Could not generate ' + type)
  return file
}

async function readPixel(file, x, y) {
  const bitmap = await createImageBitmap(file)
  const context = createCanvas(1, 1).getContext('2d')
  context.drawImage(bitmap, x, y, 1, 1, 0, 0, 1, 1)
  const pixel = context.getImageData(0, 0, 1, 1).data
  bitmap.close()
  return pixel
}

export async function runBrowserTests() {
  const checks = []
  for (const mime of ['image/png', 'image/jpeg', 'image/webp']) {
    const file = await example(mime, 'spark48')
    const result = await cleanImage(file)
    assert(result.changed && result.blob.type === 'image/png', 'Expected changed ' + mime)
    assert(result.width === 1024 && result.height === 1024, 'Incorrect dimensions')
    assert(result.match.region.x === 880 && result.match.region.y === 880, 'Incorrect coordinates')
    const pixel = await readPixel(result.blob, 904, 904)
    assert(
      [53, 89, 118].every((v, i) => Math.abs(pixel[i] - v) < 12),
      'Visible residue in ' + mime,
    )
    const second = await cleanImage(result.blob)
    assert(!second.changed && second.blob === result.blob, 'Repeated edit of ' + mime)
    checks.push(mime)
  }
  const nlm = await example('image/png', 'notebook', 2752, 1536)
  const worker = await cleanInWorker(nlm)
  assert(worker.changed && worker.match.provider === 'notebooklm', 'Module worker missed the mark')
  assert(worker.match.region.x === 2550 && worker.match.region.y === 1505, 'Worker coordinates')
  assert(!(await cleanImage(worker.blob)).changed, 'Repeated edit on the badge')
  checks.push('module worker', 'NotebookLM', 'idempotence')
  const empty = await example('image/png', null)
  const skipped = await cleanInWorker(empty)
  assert(!skipped.changed && skipped.blob === empty, 'Original blob identity lost')
  const items = []
  for await (const item of cleanBatch([new Blob(['invalid']), empty, nlm], { worker: true })) {
    items.push(item.error ? 'error' : item.result.changed ? 'changed' : 'skipped')
  }
  assert(items.join() === 'error,skipped,changed', 'Batch order or error isolation')
  const controller = new AbortController()
  const pending = cleanInWorker(nlm, { signal: controller.signal })
  controller.abort()
  const aborted = await pending.catch((error) => error.name)
  assert(aborted === 'AbortError', 'Worker did not cancel')
  checks.push('no-op identity', 'batch isolation', 'abort')
  const original = await example('image/png', 'spark48')
  const manual = await cleanImage(original, {
    provider: 'manual',
    region: { x: 878, y: 878, width: 52, height: 52 },
  })
  assert(manual.changed && manual.match.region.x === 878, 'Manual placement')
  assert((await readPixel(manual.blob, 904, 904))[0] === 53, 'Manual fill')
  checks.push('manual region')
  return checks
}
