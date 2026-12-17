import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectWatermark, removeWatermark } from '../src/index.js'
import { frame, stamp } from './fixtures.mjs'

function checkChanges(input, result) {
  const {
    image: { data, width, height },
    match: { region: box },
  } = result
  assert.equal(width, input.width)
  assert.equal(height, input.height)
  let count = 0
  for (let i = 0; i < data.length; i += 4) {
    assert.equal(data[i + 3], input.data[i + 3])
    if (
      data[i] === input.data[i] &&
      data[i + 1] === input.data[i + 1] &&
      data[i + 2] === input.data[i + 2]
    )
      continue
    const x = (i / 4) % width,
      y = Math.floor(i / (width * 4))
    assert.ok(x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)
    count++
  }
  assert.ok(result.changed)
  assert.ok(count > 0)
  assert.equal(count, result.changedPixels)
}

for (const [id, size, margin, gain] of [
  ['spark48', 48, 32, 1],
  ['spark48', 48, 96, 0.6],
  ['spark96', 96, 64, 1],
  ['spark96', 96, 192, 0.6],
  ['soft96', 96, 192, 1],
  ['spark48', 24, 48, 0.6],
]) {
  test(`Gemini ${id} at ${size}px / ${margin}px`, () => {
    const original = frame(480, 360, (x, y) => [x / 3, y / 2, 108])
    const input = stamp(original, id, margin, margin, gain, 255, size, size)
    const snapshot = input.data.slice()
    const match = detectWatermark(input)
    assert.equal(match.provider, 'gemini')
    assert.deepEqual(match.bounds, {
      x: 480 - size - margin,
      y: 360 - size - margin,
      width: size,
      height: size,
    })
    const result = removeWatermark(input)
    assert.deepEqual(result.match, match)
    assert.deepEqual(input.data, snapshot)
    checkChanges(input, result)
    const errors = result.image.data.reduce(
      (max, v, i) => Math.max(max, Math.abs(v - original.data[i])),
      0,
    )
    assert.ok(errors <= 5, 'Peak channel error ' + errors)
    assert.equal(removeWatermark(result.image).changed, false)
  })
}

for (const [id, color, ink, right, bottom] of [
  ['notebook', 220, 0, 11, 10],
  ['notebook', 22, 255, 10, 9],
  ['notebookNew', 224, 0, 24, 25],
]) {
  test(`${id} on background ${color}`, () => {
    const original = frame(640, 320, [color, color, color])
    const input = stamp(original, id, right, bottom, 1, ink)
    assert.equal(detectWatermark(input, { provider: 'gemini' }), null)
    const result = removeWatermark(input)
    assert.equal(result.match.provider, 'notebooklm')
    assert.equal(result.match.template, id)
    checkChanges(input, result)
    assert.deepEqual(result.image.data, original.data)
  })
}

test('the notebook mask preserves unmarked content between glyphs', () => {
  const input = stamp(frame(), 'notebook', 11, 10, 1, 0)
  const offset = ((360 - 22) * 480 + 480 - 201 + 31) * 4
  input.data.set([238, 44, 190, 255], offset)
  const result = removeWatermark(input)
  assert.ok(result.changed)
  assert.deepEqual(
    result.image.data.slice(offset, offset + 4),
    input.data.slice(offset, offset + 4),
  )
})

test('Doubao profile matches a scaled portrait and preserves outer pixels', () => {
  const original = frame(768, 1024)
  const input = stamp(original, 'doubao', 13, 16, 1, 255, 120, 27)
  const result = removeWatermark(input)
  assert.equal(result.match.provider, 'doubao')
  checkChanges(input, result)
  assert.equal(removeWatermark(result.image).changed, false)
})

test('ordinary text-like lines, gradients, noisy paper, flat and tiny images are untouched', () => {
  let seed = 1337
  const noise = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (const input of [
    frame(3, 2),
    frame(1, 1),
    frame(),
    frame(384, 384, [235, 235, 235]),
    frame(800, 480, (x, y) => [x / 4, y / 2, 192]),
    frame(768, 768, (x, y) => [x % 8 < 4 && y > 715 && y < 750 ? 15 : 244, 205, 88]),
    frame(768, 768, () => [250 - noise() * 9, 244 - noise() * 7, 247 - noise() * 11]),
    frame(1024, 576, () => [noise() * 255, noise() * 255, noise() * 255]),
    frame(480, 360, [12, 86, 124, 0]),
  ]) {
    assert.equal(detectWatermark(input), null)
    const result = removeWatermark(input)
    assert.equal(result.changed, false)
    assert.equal(result.image, input)
  }
})

test('a non-opaque surface is skipped', () => {
  const image = stamp(frame(480, 360, [22, 33, 77, 127]), 'spark48', 32, 32)
  assert.equal(removeWatermark(image).changed, false)
})

test('manual repair works on an edge and does not mutate the input', () => {
  const image = frame(32, 24)
  const region = { x: 26, y: 20, width: 6, height: 4 }
  for (let y = 20; y < 24; y++) for (let x = 26; x < 32; x++) image.data[4 * (y * 32 + x)] = 255
  const result = removeWatermark(image, { provider: 'manual', region })
  assert.equal(result.match.score, null)
  checkChanges(image, result)
  assert.deepEqual(result.image.data, frame(32, 24).data)
  assert.equal(image.data.at(-4), 255)
})

test('raw API rejects bad layouts, unsupported providers and unsafe target areas', () => {
  const image = frame(32, 24)
  assert.throws(() => removeWatermark({ ...image, width: 0 }), RangeError)
  assert.throws(() => removeWatermark({ ...image, data: new Uint8Array(1) }), TypeError)
  assert.throws(() => removeWatermark({ ...image, data: new Float32Array(32 * 24 * 4) }), TypeError)
  assert.throws(() => removeWatermark({ ...image, height: 17000 }), RangeError)
  assert.throws(() => detectWatermark(image, { provider: 'unknown' }), TypeError)
  assert.throws(() => removeWatermark(image, { region: {} }), TypeError)
  for (const region of [
    null,
    {},
    { x: 0, y: 0, width: 32, height: 24 },
    { x: 30, y: 10, width: 3, height: 3 },
    { x: 0, y: 0, width: 1001, height: 1001 },
    { x: -1, y: 0, width: 3, height: 3 },
    { x: 0, y: 0.5, width: 3, height: 3 },
  ]) {
    assert.throws(() => removeWatermark(image, { provider: 'manual', region }), RangeError)
  }
})

test('a soft mark near the opposite boundary never extends the repair outside the image', () => {
  const input = stamp(frame(161, 161), 'soft96', 64, 64)
  const result = removeWatermark(input)
  assert.ok(result.changed)
  assert.ok(result.match.region.x >= 0 && result.match.region.y >= 0)
  checkChanges(input, result)
})
