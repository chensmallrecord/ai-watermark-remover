<p align="center">
  <a href="https://watermarkpeel.com/"><img src="https://watermarkpeel.com/icon.svg" width="76" height="76" alt="WatermarkPeel"></a>
</p>

<h1 align="center">AI Watermark Remover</h1>

<p align="center">
  Remove visible corner marks from Gemini and NotebookLM images in your browser.<br>
  <strong>Local processing</strong> &nbsp;·&nbsp; Zero runtime dependencies &nbsp;·&nbsp; TypeScript declarations &nbsp;·&nbsp; <a href="./LICENSE">MIT</a>
</p>

<p align="center">
  <strong><a href="https://watermarkpeel.com/">Try the editor at watermarkpeel.com ↗</a></strong>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#supported-marks">Supported marks</a> &nbsp;·&nbsp;
  <a href="#api">API</a> &nbsp;·&nbsp;
  <a href="./docs/validation.md">Test results</a> &nbsp;·&nbsp;
  <a href="./README.zh-CN.md">中文说明</a>
</p>

![Before and after processing a Gemini sparkle over curved lines and a NotebookLM label below a chart](./docs/example.png)

<p align="center">
  <sub>Two synthetic examples processed by this library. Results vary with the background and image quality. <a href="./scripts/example.mjs">Reproduce the comparison</a></sub>
</p>

## Quick start

**Just editing an image?** Open [WatermarkPeel](https://watermarkpeel.com/), select a PNG, JPEG or WebP, then compare the original with the preview before downloading. Only edit images you own or have permission to modify.

**Building your own editor?** Install the JavaScript library from GitHub. Pin a reviewed commit for production.

```sh
npm install github:chensmallrecord/ai-watermark-remover
```

Pass a browser `File` to `cleanInWorker`. The library runs in a disposable Web Worker without uploading the image, downloading a model or calling an API.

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

> [!TIP]
> If you know the image source, set `provider` to `'gemini'` or `'notebooklm'`. This narrows the search and reduces the chance of matching a similar symbol.

<details>
<summary><strong>Use the library on a static site without a bundler</strong></summary>

Serve the entire [src directory](./src) from the same origin as your page. Import `./src/index.js` as an ES module. Keep the [license](./LICENSE) and [third-party notices](./THIRD_PARTY_NOTICES.md) with your distribution.

[页面接入与自定义域名指南](./docs/integration.zh-CN.md)

</details>

## Supported marks

| Provider | Best input | What the library does |
| --- | --- | --- |
| `auto` | Unknown source | Tries Gemini, NotebookLM and Doubao in order. Stops after one match. |
| `gemini` | Original Gemini or Nano Banana export with a white sparkle | Matches the size and inset, estimates opacity and reverses the blend. Repairs soft edges locally. |
| `notebooklm` | PNG infographic with a NotebookLM or Gemini Notebook footer | Matches the letters and fills their strokes from nearby pixels. Works best on flat colors and gentle gradients. |
| `doubao` | White 豆包AI生成 label | **Experimental.** Reverses the blend and refines edges. Compressed copies may retain a faint outline. |
| `manual` | Small mark on a simple background | Repairs a rectangle you select in original image pixels. Any opaque pixel inside it may change. |

## API

| Function | Use it to |
| --- | --- |
| `cleanInWorker(file, options?)` | Process a file off the main thread with cancellation support. |
| `cleanImage(file, options?)` | Process a file on the main thread when module workers or worker canvases are unavailable. |
| `cleanBatch(files, options?)` | Iterate over results asynchronously. Each file has its own result or error. |
| `detectWatermark(pixels, options?)` | Find a match without changing the input. Returns `null` if nothing matches. |
| `removeWatermark(pixels, options?)` | Process 8-bit RGBA data synchronously in a browser or Node.js. |

### Reading a result

- **Changed** — `result.blob` contains a PNG at the decoded dimensions. Use `match.bounds` to outline the mark or `match.region` to show the full repair.
- **Skipped** — `result.blob` is the original Blob and `match` is `null`. The detector may skip a low-confidence match.
- **Diagnostics** — `changedPixels` counts modified pixels. Treat `match.score` as a heuristic, never a probability.

Pixel functions accept `{ width, height, data }` with 8-bit RGBA bytes. Pass an `AbortSignal` as `signal` to cancel a file or batch. See the [TypeScript declarations](./src/index.d.ts) for all options and return types.

<details>
<summary><strong>Repair a selected rectangle</strong></summary>

```js
import { cleanImage } from '@chensmallrecord/ai-watermark-remover'

const repaired = await cleanImage(file, {
  provider: 'manual',
  region: { x: 890, y: 925, width: 110, height: 36 },
})
```

</details>

<details>
<summary><strong>Process a batch of NotebookLM images</strong></summary>

```js
import { cleanBatch } from '@chensmallrecord/ai-watermark-remover'

const options = { provider: 'notebooklm', worker: true }

for await (const item of cleanBatch(files, options)) {
  if (item.error) console.warn(item.index, item.error.message)
  else if (item.result.changed) await savePreview(item.result.blob, item.file.name)
}
```

Your app supplies `savePreview`. With `worker: true`, files run sequentially in workers.

</details>

## Limits

| Still images | File size | Total pixels | Longest side | Manual selection |
| --- | --- | --- | --- | --- |
| PNG, JPEG, WebP | 64 MiB | 24 MP | 16,384 px | 1 MP |

Devices with limited canvas memory may reach smaller limits. The library excludes video, animations, PDFs and presentations.

**Keep the original.** Opaque marks, compression and cropping can prevent faithful reconstruction. The algorithm skips non-opaque pixels. Canvas export can change color handling and omit EXIF, color profiles or provenance metadata.

**Visible marks only.** The library does not detect or target SynthID. It makes no guarantees about hidden signals after re-encoding. Respect attribution, licensing and disclosure requirements.

## Development

Run the offline tests with Node.js 20 or later. No package installation is required for these tests.

```sh
npm test
```

The [validation guide](./docs/validation.md) covers browser tests, the optional public corpus and reproducible mask generation.

## License and attribution

Released under the [MIT License](./LICENSE). Numerical templates come from MIT-licensed calibration assets. See the [third-party notices](./THIRD_PARTY_NOTICES.md) for files, authors and terms.

This independent project uses provider names to identify compatibility.
