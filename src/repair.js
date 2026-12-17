// Opaque lettering destroys information. Interpolate only across the strokes,
// using nearer boundary pairs more heavily than distant ones. A straight run
// can be filled in a single pass, including runs touching an image boundary.
export function repair(image, match) {
  const {
    region: { x, y, width: w, height: h },
    map,
  } = match
  const { width, height, data } = image
  const mask = new Uint8Array(w * h)
  const refine = match.method === 'hybrid'
  const edgeOnly = map?.id === 'soft96'
  if (!map) {
    mask.fill(1)
  } else {
    const radius = map.id === 'doubao' ? 1 : match.padding
    for (let j = 0; j < map.height; j++) {
      for (let i = 0; i < map.width; i++) {
        const alpha = map.values[j * map.width + i]
        if (alpha < 0.035 || (edgeOnly && Math.abs(alpha - 77 / 255) < 0.012)) continue
        if (
          map.id === 'doubao' &&
          alpha >= 0.58 &&
          i > 0 &&
          i < map.width - 1 &&
          j > 0 &&
          j < map.height - 1
        ) {
          const index = j * map.width + i
          const near = Math.min(
            map.values[index - 1],
            map.values[index + 1],
            map.values[index - map.width],
            map.values[index + map.width],
          )
          if (near > 0.15) continue
        }
        const col = match.x - x + i,
          row = match.y - y + j
        for (let dy = -radius; dy <= radius; dy++) {
          const start = (row + dy) * w + col - radius
          mask.fill(1, start, start + radius * 2 + 1)
        }
      }
    }
  }

  const rgb = new Float32Array(w * h * 3)
  const weights = new Float32Array(w * h)
  function sweep(vertical) {
    const lines = vertical ? w : h
    const length = vertical ? h : w
    const step = vertical ? w : 1
    const stride = vertical ? width * 4 : 4
    const limit = vertical ? height : width
    const offset = vertical ? y : x
    for (let line = 0; line < lines; line++) {
      const row = vertical ? line : line * w
      const base = (y * width + x + (vertical ? line : line * width)) * 4
      let i = 0
      while (i < length) {
        if (!mask[row + i * step]) {
          i++
          continue
        }
        const start = i
        while (i < length && mask[row + i * step]) i++
        const end = i
        const left = base + (start - 1) * stride,
          right = base + end * stride
        const hasLeft = start + offset > 0 && data[left + 3] === 255
        const hasRight = end + offset < limit && data[right + 3] === 255
        if (!hasLeft && !hasRight) continue
        const span = end - start + 1
        let weight = (hasLeft && hasRight ? 1 : 0.25) / (span * span)
        if (map && hasLeft && hasRight) {
          const contrast = Math.max(
            Math.abs(data[left] - data[right]),
            Math.abs(data[left + 1] - data[right + 1]),
            Math.abs(data[left + 2] - data[right + 2]),
          )
          weight /= 1 + (contrast / 14) ** 2
          if (refine && contrast > (edgeOnly ? 12 : 40)) continue
        }
        for (let pos = start; pos < end; pos++) {
          const k = row + pos * step
          const t = !hasLeft ? 1 : !hasRight ? 0 : (pos - start + 1) / span
          for (let c = 0; c < 3; c++) {
            const first = hasLeft ? data[left + c] : 0
            const last = hasRight ? data[right + c] : 0
            rgb[3 * k + c] += weight * ((1 - t) * first + t * last)
          }
          weights[k] += weight
        }
      }
    }
  }
  sweep(false)
  sweep(true)
  let changed = 0
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k] || !weights[k]) continue
    const p = ((y + Math.floor(k / w)) * width + x + (k % w)) * 4
    if (data[p + 3] !== 255) continue
    // For faint halos keep texture wherever the neighbouring endpoints
    // disagree. For opaque text the interpolated colour is the only estimate.
    const mix = refine ? Math.min(1, weights[k] * (edgeOnly ? 105 : 235)) : 1
    let touched = false
    for (let c = 0; c < 3; c++) {
      const value = data[p + c]
      data[p + c] = Math.round(value * (1 - mix) + (mix * rgb[3 * k + c]) / weights[k])
      touched ||= data[p + c] !== value
    }
    if (touched) changed++
  }
  return changed
}
