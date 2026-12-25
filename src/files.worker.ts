import { makeArchive, processFile } from './files.ts'
import type { Job } from './fileTypes.ts'

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  try {
    const result = 'archive' in data
      ? { data: makeArchive(data.archive) }
      : processFile(data.file.name, new Uint8Array(await data.file.arrayBuffer()), data.options)
    self.postMessage({ result }, { transfer: [result.data.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Не удалось прочитать файл' })
  }
}
