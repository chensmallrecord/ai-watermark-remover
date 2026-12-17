// Reproducible, entirely synthetic before/after crops for the project README.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'
import { removeWatermark } from '../src/index.js'
import { stamp } from '../test/fixtures.mjs'

const svg = (w, h, body) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<g font-family="Arial, Helvetica, sans-serif">${body}</g></svg>`)
const width = 300,
  height = 230
const curves = Array.from(
  { length: 32 },
  (_, i) =>
    `<path d="M-10 ${95 + 6 * i} C75 ${120 + 4 * i},86 ${18 + 2 * i},167 ${110 + 2 * i} S 256 ${172 - 5 * i},310 ${54 + 4 * i}"
    fill="none" stroke="url(#line)" stroke-width="1.25" opacity="${0.95 - i / 49}"/>`,
).join('')
const art = svg(
  width,
  height,
  `<defs>
  <linearGradient id="shade" x2=".95" y2=".8"><stop stop-color="#302566"/><stop offset="1" stop-color="#052037"/></linearGradient>
  <linearGradient id="line" x2="1" y2=".1"><stop stop-color="#8967fa"/><stop offset=".44" stop-color="#e195dc"/>
  <stop offset=".8" stop-color="#5fe1d2"/><stop offset="1" stop-color="#5088ef"/></linearGradient>
  </defs><rect width="100%" height="100%" fill="url(#shade)"/>${curves}`,
)
const badge = svg(
  width,
  height,
  `<defs>
  <linearGradient id="paper" x2="1" y2=".4"><stop stop-color="#f4eddf"/><stop offset="1" stop-color="#f9f6f0"/></linearGradient>
  </defs><rect width="100%" height="100%" fill="url(#paper)"/>
  <path d="M30 179H276" stroke="#424e55" stroke-width="1.25"/>
  ${[30, 50, 31, 54, 33, 18].map((v, i) => `<rect x="${35 + i * 41}" width="29" y="${177 - v}" height="${v}" rx="3" fill="${i === 4 ? '#df7048' : '#276b6b'}"/>`).join('')}`,
)
const layers = []
async function row(source, id, right, bottom, ink, top, crop) {
  const data = await sharp(source).ensureAlpha().raw().toBuffer()
  const before = stamp(
    { width, height, data: new Uint8ClampedArray(data) },
    id,
    right,
    bottom,
    1,
    ink,
  )
  const result = removeWatermark(before)
  if (!result.changed) throw Error('Demo failed for ' + id)
  for (const [i, frame] of [before, result.image].entries()) {
    const input = await sharp(frame.data, { raw: { width, height, channels: 4 } })
      .extract(crop)
      .resize(540, crop.height * 2)
      .png()
      .toBuffer()
    layers.push({ input, left: i * 558, top })
  }
}
await row(art, 'spark48', 96, 96, 255, 50, { left: 15, top: 34, width: 270, height: 152 })
await row(badge, 'notebook', 11, 10, 0, 372, { left: 30, top: 116, width: 270, height: 114 })
const header = svg(
  1098,
  50,
  `<g fill="#5d6b78" font-weight="bold" font-size="21" letter-spacing="1.3">
  <text x="0" y="28">BEFORE</text><text x="558" y="28">AFTER</text></g>`,
)
await sharp({ create: { width: 1098, height: 600, channels: 3, background: '#ffffff' } })
  .composite([{ input: header, left: 0, top: 0 }, ...layers])
  .png()
  .toFile(fileURLToPath(new URL('../docs/example.png', import.meta.url)))
