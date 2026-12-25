export function downloadFile(name: string, contents: string | Uint8Array, mime = 'text/plain') {
  const file = typeof contents === 'string' ? new Blob([contents], { type: mime + ';charset=utf-8' })
    : new Blob([new Uint8Array(contents)], { type: mime })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
