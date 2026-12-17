import { template, inside } from './templates.js'
import { fit } from './blend.js'

function sparkle(image, sizeHint) {
  // Both insets occur at the same resolution. Test the actual contour before deciding.
  const primary = [
    [48, 96],
    [48, 32],
    [96, 192],
    [96, 64],
    [36, 72],
    [36, 24],
  ]
  const short = Math.min(sizeHint.width, sizeHint.height)
  const scaled = [
    [42, 82],
    [24, 48],
    [24, 16],
    [32, 64],
    [32, 21],
    [64, 128],
    [64, 43],
    [72, 144],
    [72, 48],
    [128, 256],
    [128, 85],
    [192, 128],
    [192, 384],
  ]
  for (const base of [768, 1024]) {
    const size = Math.round((48 * short) / base)
    if (size >= 20 && size <= 192) {
      scaled.push([size, Math.round((96 * short) / base)], [size, Math.round((32 * short) / base)])
    }
  }
  let best = null
  const tried = new Set()
  for (const [size, margin] of [...primary, ...scaled]) {
    if (size + margin >= short) continue
    const key = size + '/' + margin
    if (tried.has(key)) continue
    tried.add(key)
    const x = image.width - margin - size
    const y = image.height - margin - size
    const ids = size <= 48 ? ['spark48'] : ['spark96', 'soft96']
    for (const id of ids) {
      const found = fit(image, template(id, size, size), x, y)
      if (!found) continue
      // Very small non-standard marks have fewer informative edges.
      if (found.score < (size === 48 || size === 96 ? 0.26 : 0.43)) continue
      if (!best || best.score < found.score) best = found
    }
    if (best?.score > 0.75) break
  }
  if (!best) return null
  return { ...best, provider: 'gemini' }
}

// Match the shape of the letters, not just the existence of text in the corner.
// The sign allows both light and dark ink. Test sparse samples before a full pass.
function correlation(image, map, x, y, step) {
  const { width, data } = image
  const { width: w, values } = map
  let a = 0,
    b = 0,
    aa = 0,
    bb = 0,
    ab = 0,
    n = 0
  for (let k = 0; k < values.length; k += step) {
    const p = ((y + Math.floor(k / w)) * width + x + (k % w)) * 4
    if (data[p + 3] !== 255) return 0
    const l = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114
    const t = values[k]
    a += t
    b += l
    aa += t * t
    bb += l * l
    ab += l * t
    n++
  }
  const variance = bb - (b * b) / n
  const support = aa - (a * a) / n
  if (variance < n * 9 || support <= 0) return 0
  return (ab - (a * b) / n) / Math.sqrt(variance * support)
}

function labelAt(image, id, w, h, right, bottom, radius, best) {
  const x = image.width - right - w,
    y = image.height - bottom - h
  if (x < -radius || y < -radius || w < 66 || h < 7 || w > 650) return best
  const map = template(id, w, h)
  const step = Math.max(1, Math.floor((w * h) / 228))
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const cx = x + dx,
        cy = y + dy
      if (!inside(image, cx, cy, map, 2)) continue
      if (Math.abs(correlation(image, map, cx, cy, step)) < 0.46) continue
      const value = correlation(image, map, cx, cy, 1)
      const score = Math.abs(value)
      if (score < 0.68 || score <= (best?.score ?? 0)) continue
      if (id === 'doubao') {
        if (value < 0) continue
        const match = fit(image, map, cx, cy)
        if (match && match.gain >= 0.57) best = { ...match, provider: 'doubao', score }
      } else {
        best = { provider: 'notebooklm', map, x: cx, y: cy, score, method: 'inpaint' }
      }
    }
  }
  return best
}

function notebookLabel(image, sizeHint) {
  const short = Math.min(sizeHint.width, sizeHint.height)
  const long = Math.max(sizeHint.width, sizeHint.height)
  const factors = new Set([1, short / 1536, long / 2752, 0.5, 0.75, 2])
  let best = null
  for (const scale of factors) {
    if (scale < 0.35 || scale > 2.5) continue
    const px = (n) => Math.round(n * scale)
    best = labelAt(image, 'notebook', px(190), px(20), px(11), px(10), 2, best)
    if (best?.score > 0.94) return best
    for (const margin of [24, 10]) {
      best = labelAt(image, 'notebookNew', px(207), px(22), px(margin), px(margin + 1), 3, best)
    }
    if (best?.score > 0.94) break
  }
  return best
}

function doubaoLabel(image, sizeHint) {
  const scale = Math.min(sizeHint.width, sizeHint.height) / 1728
  const px = (n) => Math.round(n * scale)
  // Profile calibrated on portrait images carrying the white 豆包AI生成 label.
  let best = labelAt(image, 'doubao', px(271), px(61), px(29), px(35), 4, null)
  if (!best || best.score > 0.985) return best
  for (const dw of [-1, 0, 1]) {
    for (const dh of [-1, 0, 1]) {
      if (dw || dh)
        best = labelAt(image, 'doubao', px(271) + dw, px(61) + dh, px(29), px(35), 5, best)
    }
  }
  return best
}

export function detect(image, provider, sizeHint = image) {
  if (provider === 'gemini') return sparkle(image, sizeHint)
  if (provider === 'notebooklm') return notebookLabel(image, sizeHint)
  if (provider === 'doubao') return doubaoLabel(image, sizeHint)
  return sparkle(image, sizeHint) ?? notebookLabel(image, sizeHint) ?? doubaoLabel(image, sizeHint)
}
