# Validation

The tests distinguish the position of a mark from the quality of the restored pixels. A correct location does not prove the missing pixels were recovered.

## Offline tests

Use Node.js 20 or later. `npm test` runs the deterministic pixel and file tests with no package installation or network access. These cover detection, inverse blending on known inputs, opaque labels, manual selections, immutability, alpha, edits outside the target, empty results, animation rejection, input limits, cancellation and batch errors. The synthetic overlays deliberately use the shipped masks. The independent inputs below exercise changes in real exports.

To check the TypeScript example with TypeScript installed, run `tsc --noEmit --strict --module NodeNext --target ES2022 test/types.ts`.

## Browser checks

Serve the repository root from a local static server such as `python3 -m http.server 8080 --bind 127.0.0.1`. On that local origin run this expression in the browser console.

```js
await (await import('/test/browser.mjs')).runBrowserTests()
```

A Chromium run passed ten checks covering PNG, JPEG, WebP, the module worker, NotebookLM, repeated edits, unchanged file identity, file-level errors, cancellation and manual coordinates. The harness generates its own inputs. No mobile or cross-browser compatibility claim is implied.

## Public sample audit

The optional [benchmark](../scripts/benchmark.mjs) pins public image paths, revisions and Git object IDs in [corpus.json](../scripts/corpus.json). It checks the following cases.

| Input set | Observation on this revision |
| --- | --- |
| [Gemini anchor catalog](https://github.com/GargantuaX/gemini-watermark-remover/tree/3343ce95c63cacb07cf146e21060b48da5fd06ed/src/assets/samples) | All 29 marked images matched the listed size and insets, including a resized 42 px mark. |
| [Additional Gemini images](https://github.com/long66666/gemini-watermark-remover/tree/d2c585f3935904ebb019f42184c3184d51a657a4/test) | Seven positive samples matched the 48 px location. A separate file is discussed below. |
| [NotebookLM collection](https://github.com/DinisCruz/NotebookLM__Infographics-and-slides/tree/be876c9a8eb22c1ba2edd16dcd3ee34333c59877) | Six original footer marks were located. Ten unmarked comparison images or mosaics were skipped. |
| [NotebookLM calibration crop and demos](https://github.com/thecoder8890/removerMark/tree/62569da8ce78bd51019573ec58558673dee42b24/public/demo) | The crop matched. Three unmarked demos were skipped. |
| [Gemini Notebook comparison](https://github.com/encoreshao/nlm-unwatermark/tree/000842aee5bae10df8fcb0f7af2a0e3a9dced316/docs/images) | The newer label matched the reference image. The processed image was skipped. |
| Repeated processing | None of the 44 changed positive inputs matched again. |
| Cropped controls | No match in 224 top-of-image crops from the same corpus using four crop heights. These are correlated controls. |

Of the 59 files, 44 are positive checks, 14 are unmarked checks, and one is disputed. Two of the eight NotebookLM positives are calibration sources. These counts are regression checks on a selected corpus. They cannot establish accuracy on arbitrary uploads.

**Known ambiguity.** The upstream test names `fixtures-gemini-no-watermark.png` as a negative. There is a visible star-shaped patch at the expected location and the library changes it. Counting the upstream label gives one possible false positive. The benchmark reports the discrepancy separately. Always offer a before/after view. A faint outline can survive high compression. Lettering across lines, gradients or other text can leave a local blur.

Doubao is experimental and excluded from the real-export counts. A [contact sheet](https://github.com/innkl/image-watermark-remover/tree/7736634332f92e6bed77f60c73f9c768bdc6cf95/examples) provided one calibration crop. Scaled crops and synthetic tests demonstrate matching but are not independent original exports.

## Reproduce the optional checks

These commands require the optional developer image decoder. Only the calibration and benchmark scripts download missing **public fixtures**. The distributed library and offline tests do not require them.

```sh
npm install --no-save --package-lock=false sharp@0.34.5
npm run benchmark -- --download
npm run benchmark
node scripts/calibrate.mjs
node scripts/example.mjs
```

The first benchmark downloads about 158 MiB to `.lab/`, ignored by Git. Supply a local fixture directory with `npm run benchmark -- /path/to/images` to use an existing collection. The calibration script reads the pinned, MIT-licensed references and recreates `src/masks.js`. The example script renders the synthetic README comparison. Do not publish private uploads or make public issue attachments a requirement for support.
