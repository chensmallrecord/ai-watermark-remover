import { cleanImage } from './file.js'

self.onmessage = async ({ data }) => {
  try {
    const result = await cleanImage(data.file, data.options)
    self.postMessage({ result })
  } catch (error) {
    self.postMessage({ error: { name: error.name, message: error.message } })
  }
}
