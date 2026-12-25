export function downloadFile(name: string, contents: string, mime = 'text/plain') {
  const file = new Blob([contents], { type: mime + ';charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1500)
}
