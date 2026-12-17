import { edges, inside } from './templates.js'

// Subsampling and compression flatten the very edge of some stars.
// Re-estimate across a wider span only after a contour has been confirmed.
function wideGain(image, map, x, y, initial) {
  const { data, width } = image
  const { width: w, height: h, values } = map
  const d = map.id === 'soft96' ? 7 : 4
  if (!inside(image, x, y, map, d)) return initial
  const slopes = []
  const shifts = [
    [d, 0],
    [-d, 0],
    [0, d],
    [0, -d],
  ]
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const a = values[j * w + i]
      if (a < 0.23) continue
      const p = ((y + j) * width + x + i) * 4
      for (const [dx, dy] of shifts) {
        const u = i + dx,
          v = j + dy
        const b = u < 0 || v < 0 || u >= w || v >= h ? 0 : values[v * w + u]
        if (b > 0.08) continue
        const q = p + (dy * width + dx) * 4
        if (data[q + 3] !== 255 || data[p + 3] !== 255) continue
        const high = data[p] + data[p + 1] + data[p + 2]
        const low = data[q] + data[q + 1] + data[q + 2]
        const basis = a * (765 - low) - b * (765 - high)
        if (basis > 18) slopes.push((high - low) / basis)
      }
    }
  }
  if (slopes.length < 50) return initial
  slopes.sort((a, b) => a - b)
  const estimate = slopes[slopes.length >> 1]
  if (Math.abs(initial - estimate) > 0.22 || estimate < 0.32 || estimate > 1.2) return initial
  return estimate
}

// On a locally smooth background, two adjacent brightnesses A, B across
// the logo satisfy A-B = gain * [a*(255-B) - b*(255-A)]. Each pair gives
// a vote. Use a robust median so a line or a highlight cannot set the gain.
export function fit(image, map, x, y) {
  if (!inside(image, x, y, map, 1)) return null
  const { width, data } = image
  const pairs = edges(map)
  const votes = []
  const samples = []
  let direction = 0,
    signal = 0,
    basisSum = 0,
    variation = 0
  for (let i = 0; i < pairs.length; i++) {
    const [ax, ay, bx, by, a, b] = pairs[i]
    const p = ((y + ay) * width + x + ax) * 4
    const q = ((y + by) * width + x + bx) * 4
    if (data[p + 3] !== 255 || data[q + 3] !== 255) return null
    const hi = (data[p] + data[p + 1] + data[p + 2]) / 3
    const lo = (data[q] + data[q + 1] + data[q + 2]) / 3
    const delta = hi - lo
    const basis = a * (255 - lo) - b * (255 - hi)
    direction += Math.sign(delta)
    variation += Math.abs(delta)
    signal += delta
    basisSum += basis
    if (basis < 1.35) continue
    votes.push(delta / basis)
    samples.push([delta, basis, ax >= map.width / 2 ? 1 : 0, ay >= map.height / 2 ? 1 : 0])
  }
  // Use all boundary pairs here. Ignoring weak or negative pairs would bias
  // a textured, almost-white page toward apparently positive matches.
  if (direction < 0.35 * pairs.length || variation < pairs.length * 1.4) return null
  if (votes.length < Math.max(20, pairs.length * 0.28)) return null
  votes.sort((a, b) => a - b)
  const middle = Math.floor(votes.length / 2)
  let gain = (votes[middle] + votes[(votes.length - 1) >> 1]) / 2
  if (gain < 0.28 || gain > 1.38) return null
  if (map.id === 'doubao' && gain > 1.18) return null
  if (signal < 0.5 * gain * basisSum || signal > 1.7 * gain * basisSum) return null

  // Local gradients unrelated to the mark have inconsistent signs or sizes.
  let score = 0,
    weight = 0,
    evidence = 0
  const quadrants = [0, 0, 0, 0]
  for (const [delta, basis, right, bottom] of samples) {
    const expected = gain * basis
    const error = Math.abs(delta - expected)
    const w = Math.min(1, expected / 5)
    const agreement = Math.max(-0.4, 1 - error / (1.5 + expected))
    score += w * agreement
    weight += w
    if (error < 1 + expected * 0.55 && delta > 0.8) {
      quadrants[right + bottom * 2]++
      evidence++
    }
  }
  score /= weight
  if (evidence < 0.32 * votes.length || quadrants.some((n) => n < evidence * 0.05)) return null
  if (score < 0.21) return null
  if (
    map.id === 'soft96' ||
    (map.id === 'spark48' && (score < 0.55 || gain > 0.8 || map.width !== 48))
  ) {
    gain = wideGain(image, map, x, y, gain)
  }
  // Quantization on clean flat patches can bias the estimate by a few levels.
  // Snap very close estimates to the two common compositor settings.
  if (map.id !== 'soft96' && map.id !== 'doubao') {
    if (Math.abs(gain - 0.6) < 0.026) gain = 0.6
    if (Math.abs(gain - 1) < 0.024) gain = 1
  }
  if (map.id === 'doubao') {
    gain = wideGain(image, map, x, y, gain)
    if (gain > 0.91 && gain < 1.1) gain = 1
  }
  if (map.id === 'spark48' && score < 0.55 && gain > 0.5 && gain < 0.68) gain = 0.6
  // Simulate the inverse at the outline. Reject candidates that introduce edges.
  let remaining = 0
  for (const [ax, ay, bx, by, a, b] of pairs) {
    const p = ((y + ay) * width + x + ax) * 4
    const q = ((y + by) * width + x + bx) * 4
    const hi = (data[p] + data[p + 1] + data[p + 2]) / 3
    const lo = (data[q] + data[q + 1] + data[q + 2]) / 3
    remaining += Math.abs(
      (hi - 255 * a * gain) / (1 - a * gain) - (lo - 255 * b * gain) / (1 - b * gain),
    )
  }
  if (remaining > 0.96 * variation) return null
  return { map, x, y, gain, score, method: 'unblend' }
}

export function unblend(image, match) {
  const { map, x, y, gain } = match
  const { data, width } = image
  let changed = 0
  for (let j = 0; j < map.height; j++) {
    for (let i = 0; i < map.width; i++) {
      const alpha = Math.min(0.82, map.values[j * map.width + i] * gain)
      if (alpha < 0.003) continue
      const p = ((y + j) * width + x + i) * 4
      if (data[p + 3] !== 255) continue
      let touched = false
      for (let c = 0; c < 3; c++) {
        const pixel = data[p + c]
        data[p + c] = Math.max(0, Math.min(255, Math.round((pixel - 255 * alpha) / (1 - alpha))))
        touched ||= data[p + c] !== pixel
      }
      if (touched) changed++
    }
  }
  return changed
}
