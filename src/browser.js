import { cleanImage, checkAbort } from './file.js'
import { checkOptions } from './core.js'

export { cleanImage }

// Use one disposable module worker per call. Terminating it cancels decoding,
// matching and export without leaving a queue or holding the caller's file.
export function cleanInWorker(file, options = {}) {
  const { signal, ...settings } = options
  return new Promise((resolve, reject) => {
    checkAbort(signal)
    checkOptions(settings)
    const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })
    const finish = (callback, value) => {
      worker.terminate()
      signal?.removeEventListener('abort', abort)
      callback(value)
    }
    const abort = () =>
      finish(reject, signal.reason ?? new DOMException('Operation aborted', 'AbortError'))
    signal?.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      if (data.error) {
        const error = new Error(data.error.message)
        error.name = data.error.name
        finish(reject, error)
      } else {
        if (!data.result.changed) data.result.blob = file
        finish(resolve, data.result)
      }
    }
    worker.onerror = (event) =>
      finish(reject, Error(event.message || 'Could not start the image worker.'))
    worker.onmessageerror = () => finish(reject, Error('Could not read the worker result.'))
    try {
      worker.postMessage({ file, options: settings })
    } catch (error) {
      finish(reject, error)
    }
  })
}

// Each item is released before decoding the next. One corrupt image does not
// prevent a caller from saving the other files in the selection.
export async function* cleanBatch(files, options = {}) {
  const { worker = false, ...settings } = options
  checkOptions(settings)
  const run = worker ? cleanInWorker : cleanImage
  let index = 0
  for (const file of files) {
    checkAbort(settings.signal)
    let item
    try {
      item = { index, file, result: await run(file, settings) }
    } catch (error) {
      checkAbort(settings.signal)
      item = { index, file, error }
    }
    yield item
    index++
  }
}
