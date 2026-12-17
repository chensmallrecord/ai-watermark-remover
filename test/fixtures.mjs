import { template } from '../src/templates.js'

export function frame(width = 480, height = 360, color = [38, 88, 122]) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    const rgb = typeof color === 'function' ? color(i % width, Math.floor(i / width)) : color
    data[i * 4] = rgb[0]
    data[i * 4 + 1] = rgb[1]
    data[i * 4 + 2] = rgb[2]
    data[i * 4 + 3] = rgb[3] ?? 255
  }
  return { width, height, data }
}

export function stamp(original, id, right, bottom, gain = 1, ink = 255, width, height) {
  const map = template(id, width, height)
  const { width: w, height: h, data } = original
  const copy = data.slice()
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const p = ((y + h - map.height - bottom) * w + x + w - map.width - right) * 4
      const alpha = map.values[y * map.width + x] * gain
      for (let c = 0; c < 3; c++) copy[p + c] = data[p + c] * (1 - alpha) + ink * alpha
    }
  }
  return { width: w, height: h, data: copy }
}
