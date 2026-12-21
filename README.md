# AI Watermark Remover

**[Try WatermarkPeel at watermarkpeel.com](https://watermarkpeel.com/)** — Remove visible watermarks from Gemini and NotebookLM images in your browser. No installation or upload required.

[中文说明](./README.zh-CN.md) · [页面接入与自定义域名](./docs/integration.zh-CN.md) · [Test results](./docs/validation.md)

Remove visible corner marks from **still images you own or have permission to edit**. An MIT-licensed JavaScript library for your own site, with TypeScript declarations and no runtime dependencies. The library works locally in a browser or module worker. It has no upload endpoint, API key, account, analytics or model download.

![Synthetic crops of a Gemini sparkle on overlapping curves and a NotebookLM label below a chart, before and after processing](./docs/example.png)

*These are controlled test images. [Generate the comparison](./scripts/example.mjs) using the same code as the library. Results on real images vary.*

## Use it

Install directly from this repository. No npm registry publication is required. Pin a reviewed commit in production.

```sh
npm install github:chensmallrecord/ai-watermark-remover
```

```js
import { cleanInWorker } from '@chensmallrecord/ai-watermark-remover'

export async function preview(file, signal) {
  const result = await cleanInWorker(file, { provider: 'auto', signal })
  if (!result.changed) return { original: file }
  return {
    original: file,
    preview: result.blob,
    highlight: result.match.region,
    provider: result.match.provider,
  }
}
```

For a plain static site, serve the entire [src](./src) directory from the same origin and import `./src/index.js` as an ES module. Keep the [license](./LICENSE) and [third-party notices](./THIRD_PARTY_NOTICES.md) with your distribution. Your page, styling, hosting and domain remain separate.

## What works

| Provider | Best input | How it works |
| --- | --- | --- |
| `gemini` | Original Gemini / Nano Banana exports with a white sparkle | Match multiple sizes and insets, estimate opacity from edge pairs and invert the blend. A soft-edge variant also receives local repair. |
| `notebooklm` | PNG infographics with a NotebookLM or Gemini Notebook footer | Match the actual glyphs and interpolate across their strokes. Plain and gently graded backgrounds work best. |
| `doubao` | White 豆包AI生成 label, experimental | Match a scaled label, reverse its blend and refine the edges. Compressed copies can show faint outlines. |
| `manual` | Other small marks on simple backgrounds | Pass an explicit rectangle in original image pixels. Everything opaque inside the selection may be replaced. |

`auto` tries Gemini, NotebookLM and Doubao in that order. It processes at most one match. If you know the source, choose that provider. Preview all changes before saving. A low-confidence input can be skipped, and a similar-looking symbol can occasionally trigger a match.

## API

| Export | Result |
| --- | --- |
| `detectWatermark(pixels, options?)` | Match or `null`. No mutation. |
| `removeWatermark(pixels, options?)` | Synchronous RGBA result. Reads `{ width, height, data }` with 8-bit RGBA bytes. Also works in Node.js. |
| `cleanImage(file, options?)` | Browser `Promise` returning a file result on the current thread. |
| `cleanInWorker(file, options?)` | Same interface using a disposable module worker. Supports cancellation during processing. |
| `cleanBatch(files, options?)` | Async generator. Set `worker: true` for sequential worker processing. File errors are isolated. |

See the [complete types](./src/index.d.ts). Every result includes `changed`, `changedPixels` and `match`. The file API returns the **original Blob** when skipped. A changed result contains a new PNG at the decoded dimensions. `match.bounds` is the mark itself and `match.region` includes any extra repaired edge. `score` is a heuristic, not a probability.

```js
import { cleanImage, cleanBatch } from '@chensmallrecord/ai-watermark-remover'

const repaired = await cleanImage(file, {
  provider: 'manual',
  region: { x: 890, y: 925, width: 110, height: 36 },
})

for await (const item of cleanBatch(files, { provider: 'notebooklm', worker: true })) {
  if (item.error) console.warn(item.index, item.error.message)
  else if (item.result.changed) await savePreview(item.result.blob, item.file.name)
}
```

`savePreview` is supplied by your app. Pass an `AbortSignal` as `signal` to cancel a file or batch. If module workers or worker canvases are unavailable, call `cleanImage` on the main thread.

## Limits

- Input is a local still PNG, JPEG or WebP up to 64 MiB, 24 megapixels and 16,384 pixels per side. Manual selections have a one-megapixel limit. Smaller devices may run out of canvas memory earlier.
- A semi-transparent overlay can be estimated. Opaque pixels, lossy compression, cropping, or an unknown mark can prevent faithful reconstruction. The algorithm skips non-opaque pixels. Canvas export can change color handling and omit EXIF, profiles or provenance metadata. Keep the source.
- This library targets visible marks only. It does not detect or target SynthID and makes no claim about the survival of hidden signals after re-encoding. Respect attribution, licensing and disclosure requirements. It does not process video, animations, PDFs or presentations.

## Development

Run `npm test` with Node.js 20+ for offline tests. No package installation is needed for those tests. [Validation instructions](./docs/validation.md) cover the separate browser tests, optional public corpus and reproducible mask generation.

## License and attribution

[MIT](./LICENSE). Numerical templates are derived from MIT-licensed calibration assets. See [third-party notices](./THIRD_PARTY_NOTICES.md) for exact files, authors and terms. Provider names identify compatibility. This is an independent project.
