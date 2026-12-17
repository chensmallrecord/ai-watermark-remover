import {
  cleanImage,
  cleanInWorker,
  cleanBatch,
  detectWatermark,
  removeWatermark,
} from '@chensmallrecord/ai-watermark-remover'

async function processSelection(file: File, image: ImageData, signal: AbortSignal) {
  const match = detectWatermark(image)
  if (match) removeWatermark(image, { provider: 'manual', region: match.region })
  const workerResult = await cleanInWorker(file, { provider: 'gemini', signal })
  if (workerResult.changed) console.log(workerResult.match.bounds.width)
  for await (const item of cleanBatch([file], { provider: 'notebooklm', worker: true })) {
    if (item.result) console.log(item.file.name, item.result.blob.size)
    else console.log(item.error.message)
  }
  // @ts-expect-error manual mode requires an explicit selection
  await cleanImage(file, { provider: 'manual' })
  // @ts-expect-error the library only accepts local file data
  await cleanImage('https://example.invalid/file.jpg')
  // @ts-expect-error automatic detection cannot silently consume a selection
  removeWatermark(image, { provider: 'auto', region: { x: 0, y: 2, width: 20, height: 7 } })
  return cleanImage(file)
}
void processSelection
