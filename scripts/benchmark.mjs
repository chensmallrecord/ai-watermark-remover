// Optional benchmark against fixed public images. No benchmark code is imported
// by the client library. Downloading is opt-in and never sends local images.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { detectWatermark, removeWatermark } from '../src/index.js'

const { files, revs } = JSON.parse(
  await readFile(new URL('./corpus.json', import.meta.url), 'utf8'),
)
const args = process.argv.slice(2)
const download = args.includes('--download')
const dir = args.find((arg) => !arg.startsWith('--')) ?? '.lab'
await mkdir(dir, { recursive: true })
const { default: sharp } = await import('sharp').catch(() => {
  throw Error(
    'Install the optional benchmark decoder with npm install --no-save --package-lock=false sharp@0.34.5',
  )
})

async function load(repo, path, name, sha) {
  const destination = join(dir, name)
  let bytes
  try {
    bytes = await readFile(destination)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
    if (!download) throw Error('Missing ' + name + '. Use --download to fetch the public fixtures.')
    const url = [
      'https://raw.githubusercontent.com',
      repo,
      revs[repo],
      path.split('/').map(encodeURIComponent).join('/'),
    ].join('/')
    const response = await fetch(url, { signal: AbortSignal.timeout(90000) })
    if (!response.ok) throw Error('Download failed for ' + name + ' (' + response.status + ')')
    bytes = Buffer.from(await response.arrayBuffer())
  }
  const digest = createHash('sha1')
    .update('blob ' + bytes.length + '\0')
    .update(bytes)
    .digest('hex')
  if (digest !== sha) throw Error('Git object ID differs for ' + name)
  if (download)
    await writeFile(destination, bytes, { flag: 'wx' }).catch((error) => {
      if (error.code !== 'EEXIST') throw error
    })
  const { data, info } = await sharp(bytes)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height }
}

const counts = { gemini: 0, notebooklm: 0, unchanged: 0, disputed: 0, crops: 0, repeated: 0 }
const failures = []
for (const [repo, path, name, expected, sha] of files) {
  const image = await load(repo, path, name, sha)
  const { width, height } = image
  const outcome = removeWatermark(image)
  const match = outcome.match
  let ok
  if (Array.isArray(expected)) {
    const [size, right, bottom] = expected
    const bounds = match?.bounds
    ok =
      match?.provider === 'gemini' &&
      bounds.width === size &&
      bounds.height === size &&
      bounds.x === width - right - size &&
      bounds.y === height - bottom - size
    if (ok) counts.gemini++
  } else if (!expected) {
    ok = !outcome.changed && outcome.image === image
    if (ok) counts.unchanged++
  } else if (expected === 'disputed') {
    console.warn('Review separately, conflicting evidence:', name, match?.template ?? 'skipped')
    counts.disputed++
    ok = true
  } else {
    ok = match?.provider === 'notebooklm' && match.template === expected
    if (ok) counts.notebooklm++
  }
  if (!ok) failures.push([name, 'unexpected result', match])
  if (outcome.changed && expected !== 'disputed') {
    counts.repeated++
    if (detectWatermark(outcome.image)) failures.push([name, 'detected a second time'])
  }
  if (width >= 500 && height >= 500) {
    // Use regions well above the original mark. No image is re-encoded.
    for (const fraction of [0.2, 0.4, 0.6, 0.7]) {
      const rows = Math.floor(height * fraction)
      const crop = { width, height: rows, data: image.data.subarray(0, width * rows * 4) }
      counts.crops++
      if (detectWatermark(crop)) failures.push([name, 'unexpected match in a crop', fraction])
    }
  }
}
console.log({ ...counts, failures })
if (failures.length) process.exitCode = 1
