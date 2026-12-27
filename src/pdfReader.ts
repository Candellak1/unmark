import { getDocument, PDFWorker, PermissionFlag, PasswordException } from 'pdfjs-dist/legacy/build/pdf.mjs'
import PdfPort from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&inline'
import { PdfProblem, readPages } from './pdf'

export async function extractPdf(file: File, range: string, signal: AbortSignal, progress: (page: number, total: number) => void) {
  signal.throwIfAborted()
  const data = new Uint8Array(await file.arrayBuffer())
  signal.throwIfAborted()
  if (!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-')) {
    throw new PdfProblem('Не удалось прочитать PDF. Проверь формат файла')
  }
  let port: Worker
  try { port = new PdfPort() }
  catch { throw new PdfProblem('Браузер заблокировал обработку PDF') }
  const worker = PDFWorker.create({ port, verbosity: 0 })
  const interrupted = new Promise<never>((_, reject) => {
    port.onerror = () => reject(new PdfProblem('Не удалось запустить обработчик PDF в браузере'))
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  async function extract() {
    const task = getDocument({
      data, worker, verbosity: 0, useWorkerFetch: false, useWasm: false,
      disableFontFace: true, isOffscreenCanvasSupported: false, enableXfa: false,
    })
    try {
      const doc = await task.promise
      const permissions = await doc.getPermissions()
      if (permissions && !permissions.has(PermissionFlag.COPY)) {
        throw new PdfProblem('Автор PDF ограничил копирование текста')
      }
      return await readPages(doc, range, progress)
    } finally {
      if (!signal.aborted) await task.destroy()
    }
  }
  try {
    return await Promise.race([extract(), interrupted])
  } catch (error) {
    if (error instanceof PdfProblem) throw error
    if (error instanceof PasswordException) throw new PdfProblem('PDF защищён паролем. Выбери незашифрованную копию')
    throw new PdfProblem('Не удалось извлечь текст. Проверь целостность PDF')
  } finally {
    port.onerror = null
    worker.destroy()
    port.terminate()
  }
}
