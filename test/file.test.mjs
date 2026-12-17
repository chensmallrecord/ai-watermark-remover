import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanImage, cleanInWorker, cleanBatch } from '../src/index.js'
import { inspectFile } from '../src/format.js'

function pngHeader(width, height, type = 'IDAT') {
  const bytes = Buffer.alloc(45)
  bytes.write('89504e470d0a1a0a0000000d49484452', 'hex')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  bytes.write(type, 37)
  return new Blob([bytes])
}

test('inspect the real format even with an empty or incorrect MIME type', async () => {
  assert.equal(await inspectFile(pngHeader(1440, 960)), 'image/png')
  const jpeg = Buffer.from('ffd8ffe000040000ffc2000b080003000501011100ffd9', 'hex')
  assert.equal(await inspectFile(new Blob([jpeg], { type: 'text/plain' })), 'image/jpeg')
  const webp = Buffer.from('5249464612000000574542505650384c050000002f0000000000', 'hex')
  assert.equal(await inspectFile(new Blob([webp])), 'image/webp')
})

test('reject animation rather than silently saving the first frame', async () => {
  await assert.rejects(inspectFile(pngHeader(16, 16, 'acTL')), /Animated/)
  const webp = Buffer.from('524946461600000057454250565038580a00000002000000000000000000', 'hex')
  await assert.rejects(inspectFile(new Blob([webp])), /Animated/)
})

test('skip dangerous dimensions, unrecognized, truncated or unsupported files before decoding', async () => {
  await assert.rejects(inspectFile(pngHeader(6400, 4800)), RangeError)
  await assert.rejects(inspectFile(pngHeader(0, 240)), RangeError)
  await assert.rejects(inspectFile(pngHeader(24, 18000)), RangeError)
  await assert.rejects(inspectFile('https://example.invalid/file.jpg'), TypeError)
  for (const bytes of [
    Buffer.alloc(0),
    Buffer.alloc(24),
    Buffer.from('GIF89a'.repeat(8)),
    Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    Buffer.from('ffd8ffe0ffff0000000000000000000000000000000000', 'hex'),
  ]) {
    await assert.rejects(cleanImage(new Blob([bytes], { type: 'image/png' })), TypeError)
  }
})

test('aborted calls do not decode files or start workers', async () => {
  const controller = new AbortController()
  controller.abort()
  const options = { signal: controller.signal }
  await assert.rejects(cleanImage(new Blob(), options), { name: 'AbortError' })
  await assert.rejects(cleanInWorker(new Blob(), options), { name: 'AbortError' })
  await assert.rejects(cleanBatch([new Blob()], options).next(), { name: 'AbortError' })
})

test('bad files are isolated in a batch and invalid options are not swallowed', async () => {
  const files = [new Blob(['a']), new Blob(['b'])]
  let i = 0
  for await (const item of cleanBatch(files)) {
    assert.equal(item.index, i)
    assert.equal(item.file, files[i++])
    assert.ok(item.error instanceof TypeError)
  }
  assert.equal(i, 2)
  await assert.rejects(cleanBatch(files, { provider: 'invalid' }).next(), TypeError)
})
