import { cleanPdf } from './pdf.ts'
import { makeArchive, processFile } from './files.ts'
import type { Job } from './fileTypes.ts'

self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    const result = 'archive' in data
      ? { data: makeArchive(data.archive) }
      : 'pdf' in data ? cleanPdf(data.pdf, data.options)
      : processFile(data.name, new Uint8Array(data.bytes), data.options)
    self.postMessage({ result }, { transfer: [result.data.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Не удалось прочитать файл' })
  }
}
