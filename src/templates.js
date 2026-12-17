import { spark48, spark96, soft96, notebook, notebookNew, doubao } from './masks.js'

// A small bounded cache also benefits a batch of files with the same dimensions.
const cache = new Map()
const templates = { spark48, spark96, soft96, notebook, notebookNew, doubao }

export function template(id, width = templates[id].width, height = templates[id].height) {
  const key = [id, width, height].join('/')
  if (cache.has(key)) return cache.get(key)
  const source = templates[id]
  const values = new Float32Array(width * height)
  const sw = source.width
  const sh = source.height
  const data = source.values
  for (let y = 0; y < height; y++) {
    const v = Math.max(0, ((y + 0.5) * sh) / height - 0.5)
    const y0 = Math.floor(v)
    const y1 = Math.min(sh - 1, y0 + 1)
    const fy = v - y0
    for (let x = 0; x < width; x++) {
      const u = Math.max(0, ((x + 0.5) * sw) / width - 0.5)
      const x0 = Math.floor(u)
      const x1 = Math.min(sw - 1, x0 + 1)
      const fx = u - x0
      const a = data[y0 * sw + x0] * (1 - fx) + data[y0 * sw + x1] * fx
      const b = data[y1 * sw + x0] * (1 - fx) + data[y1 * sw + x1] * fx
      values[y * width + x] = ((1 - fy) * a + fy * b) / 255
    }
  }
  const map = { id, width, height, values }
  if (cache.size >= 48) cache.delete(cache.keys().next().value)
  cache.set(key, map)
  return map
}

export function inside(image, x, y, map, pad = 0) {
  return (
    x >= pad &&
    y >= pad &&
    x + map.width + pad <= image.width &&
    y + map.height + pad <= image.height
  )
}

// Pairs straddling the silhouette include an outer row so even the tips are tested.
export function edges(map) {
  if (map.edges) return map.edges
  const { width: w, height: h, values } = map
  const pairs = []
  const get = (x, y) => (x < 0 || x >= w || y < 0 || y >= h ? 0 : values[y * w + x])
  const compare = (x, y, u, v) => {
    const a = get(x, y),
      b = get(u, v)
    if (Math.abs(a - b) < 0.075) return
    pairs.push(a > b ? [x, y, u, v, a, b] : [u, v, x, y, b, a])
  }
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      compare(x, y, x + 1, y)
      compare(x, y, x, y + 1)
    }
  }
  map.edges = pairs
  return pairs
}
