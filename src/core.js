import { detect } from './detect.js'
import { unblend } from './blend.js'
import { repair } from './repair.js'

export const MAX_PIXELS = 24_000_000
export const MAX_SIDE = 16_384

export function checkDimensions(width, height) {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_SIDE ||
    height > MAX_SIDE ||
    width * height > MAX_PIXELS
  ) {
    throw new RangeError(
      'Image dimensions must be positive, at most 16384 per side and 24 MP in total.',
    )
  }
}

export function checkOptions(options) {
  const { provider = 'auto', region } = options
  if (!['auto', 'gemini', 'notebooklm', 'doubao', 'manual'].includes(provider)) {
    throw new TypeError('Unknown watermark provider.')
  }
  if (provider === 'manual') {
    if (
      !region ||
      ![region.x, region.y, region.width, region.height].every(Number.isSafeInteger) ||
      region.width < 1 ||
      region.height < 1 ||
      region.x < 0 ||
      region.y < 0 ||
      region.width * region.height > 1_000_000
    ) {
      throw new RangeError(
        'Manual mode requires a positive integer region of at most one megapixel.',
      )
    }
  } else if (region !== undefined) {
    throw new TypeError('Choose provider "manual" to edit a selected rectangle.')
  }
  return provider
}

function matchImage(image, options, sizeHint) {
  const { width, height, data } = image
  checkDimensions(width, height)
  if (
    !(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
    data.length !== width * height * 4
  ) {
    throw new TypeError('Expected width × height × 4 bytes of RGBA pixels.')
  }
  const provider = checkOptions(options)
  if (provider === 'manual') {
    const { x, y, width: w, height: h } = options.region
    if (x + w > width || y + h > height || (w === width && h === height)) {
      throw new RangeError('Select a region inside the image with some surrounding background.')
    }
    return { provider, region: { x, y, width: w, height: h }, method: 'inpaint', score: null }
  }
  const match = detect(image, provider, sizeHint)
  if (!match) return null
  const { map, x, y } = match
  if (map.id === 'doubao' || map.id === 'soft96') match.method = 'hybrid'
  const desiredPadding =
    match.method === 'unblend' ? 0 : map.id === 'notebookNew' || map.height > 24 ? 2 : 1
  const padding = Math.min(desiredPadding, x, y, width - x - map.width, height - y - map.height)
  match.padding = padding
  match.region = {
    x: x - padding,
    y: y - padding,
    width: map.width + 2 * padding,
    height: map.height + 2 * padding,
  }
  return match
}

function description(match) {
  const { provider, method, score, region } = match
  const bounds = match.map
    ? { x: match.x, y: match.y, width: match.map.width, height: match.map.height }
    : { ...region }
  return {
    provider,
    method,
    score,
    region,
    bounds,
    template: match.map?.id ?? null,
    gain: match.gain ?? null,
  }
}

export function detectWatermark(image, options = {}) {
  const match = matchImage(image, options)
  return match && description(match)
}

// Count each changed pixel once even when both passes affect it.
function hybrid(image, match) {
  const { x, y, width, height } = match.region
  const row = (j) => ((y + j) * image.width + x) * 4
  const previous = new Uint8Array(width * height * 4)
  for (let j = 0; j < height; j++) {
    previous.set(image.data.subarray(row(j), row(j) + width * 4), j * width * 4)
  }
  unblend(image, match)
  repair(image, match)
  let count = 0
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const p = row(j) + 4 * i,
        q = 4 * (j * width + i)
      if (
        image.data[p] !== previous[q] ||
        image.data[p + 1] !== previous[q + 1] ||
        image.data[p + 2] !== previous[q + 2]
      )
        count++
    }
  }
  return count
}

// The browser adapter owns its decoded buffer. Public pixel calls never mutate
// the caller's data and share the input by reference only on a no-op.
export function processPixels(image, options, owned, sizeHint) {
  const match = matchImage(image, options, sizeHint)
  const unchanged = { image, changed: false, changedPixels: 0, match: null }
  if (!match) return unchanged
  const output = owned
    ? image
    : {
        width: image.width,
        height: image.height,
        data: new Uint8ClampedArray(image.data),
      }
  const apply = { hybrid, unblend, inpaint: repair }[match.method]
  const changedPixels = apply(output, match)
  if (!changedPixels) return unchanged
  return { image: output, changed: true, changedPixels, match: description(match) }
}

export function removeWatermark(image, options = {}) {
  return processPixels(image, options, false)
}
