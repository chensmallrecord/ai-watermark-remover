import { checkDimensions } from './core.js'

const MAX_FILE_BYTES = 64 * 1024 * 1024
const invalid = () => new TypeError('Expected a valid still PNG, JPEG or WebP image.')
const animated = () => new TypeError('Animated images are not supported.')

// Validate the file bytes before decoding. This also catches APNG and animated
// WebP instead of silently discarding all but the first frame.
export async function inspectFile(file) {
  if (!(file instanceof Blob)) throw new TypeError('Pass a File or Blob.')
  if (file.size > MAX_FILE_BYTES) throw new RangeError('Maximum input size is 64 MiB.')
  if (file.size < 20) throw invalid()
  const b = new DataView(await file.arrayBuffer())
  const tag = (i) => String.fromCharCode(...new Uint8Array(b.buffer, i, 4))
  const result = (type, width, height) => {
    checkDimensions(width, height)
    return type
  }
  if (b.getUint32(0) === 0x89504e47 && b.getUint32(4) === 0x0d0a1a0a) {
    if (file.size < 45 || tag(12) !== 'IHDR' || b.getUint32(8) !== 13) throw invalid()
    for (let p = 33; p + 12 <= file.size; ) {
      const size = b.getUint32(p)
      if (p + size + 12 > file.size) throw invalid()
      const name = tag(p + 4)
      if (name === 'acTL') throw animated()
      if (name === 'IDAT') return result('image/png', b.getUint32(16), b.getUint32(20))
      p += 12 + size
    }
  } else if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const u24 = (p) => b.getUint16(p, true) + b.getUint8(p + 2) * 65536
    let width, height
    for (let p = 12; p + 8 <= file.size; ) {
      const name = tag(p)
      const size = b.getUint32(p + 4, true)
      const start = p + 8
      if (start + size > file.size) throw invalid()
      if (name === 'ANIM' || name === 'ANMF') throw animated()
      if (name === 'VP8X' && size >= 10) {
        if (b.getUint8(start) & 2) throw animated()
        checkDimensions(1 + u24(start + 4), 1 + u24(start + 7))
      } else if (name === 'VP8 ' && size >= 10) {
        width = b.getUint16(start + 6, true) & 0x3fff
        height = b.getUint16(start + 8, true) & 0x3fff
        checkDimensions(width, height)
      } else if (name === 'VP8L' && size >= 5) {
        const packed = b.getUint32(start + 1, true)
        width = (packed & 0x3fff) + 1
        height = ((packed >>> 14) & 0x3fff) + 1
        checkDimensions(width, height)
      }
      p = start + size + (size & 1)
    }
    if (width && height) return result('image/webp', width, height)
  } else if (b.getUint16(0) === 0xffd8) {
    for (let p = 2; p + 4 <= file.size; ) {
      if (b.getUint8(p++) !== 0xff) throw invalid()
      while (p < file.size && b.getUint8(p) === 0xff) p++
      if (p + 3 > file.size) break
      const marker = b.getUint8(p++)
      if (marker === 0xda || marker === 0xd9) break
      const length = b.getUint16(p)
      if (length < 2 || p + length > file.size) throw invalid()
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && length >= 8) {
        return result('image/jpeg', b.getUint16(p + 5), b.getUint16(p + 3))
      }
      p += length
    }
  }
  throw invalid()
}
