/** Width and height in decoded pixels. Rows are tightly packed, RGBA, 8 bits/channel. */
export interface Pixels {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

export interface Region {
  x: number
  y: number
  width: number
  height: number
}

export type Provider = 'gemini' | 'notebooklm' | 'doubao'
export type Options =
  | { provider?: 'auto' | Provider; region?: never }
  | { provider: 'manual'; region: Region }

export type FileOptions = Options & { signal?: AbortSignal }
export type BatchOptions = FileOptions & { worker?: boolean }

export interface Match {
  provider: Provider | 'manual'
  template: 'spark48' | 'spark96' | 'soft96' | 'notebook' | 'notebookNew' | 'doubao' | null
  method: 'unblend' | 'inpaint' | 'hybrid'
  /** Match quality, not a probability. Manual edits have no score. */
  score: number | null
  /** Template opacity multiplier. Null for opaque labels and manual edits. */
  gain: number | null
  /** Detected mark or user selection, in decoded image coordinates. */
  bounds: Region
  /** Maximum area touched, including any edge repair. */
  region: Region
}

export type Status =
  | { changed: true; match: Match; changedPixels: number }
  | { changed: false; match: null; changedPixels: 0 }

export type PixelResult = Status & { image: Pixels }
export type FileResult = Status & {
  blob: Blob
  width: number
  height: number
  inputType: 'image/png' | 'image/jpeg' | 'image/webp'
}

export type BatchItem<T extends Blob = Blob> = { index: number; file: T } & (
  | { result: FileResult; error?: never }
  | { result?: never; error: Error }
)

export function detectWatermark(image: Pixels, options?: Options): Match | null
export function removeWatermark(image: Pixels, options?: Options): PixelResult
export function cleanImage(file: Blob, options?: FileOptions): Promise<FileResult>
export function cleanInWorker(file: Blob, options?: FileOptions): Promise<FileResult>
export function cleanBatch<T extends Blob>(
  files: Iterable<T>,
  options?: BatchOptions,
): AsyncGenerator<BatchItem<T>, void, unknown>
