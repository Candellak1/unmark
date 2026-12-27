import { readFileSync, writeFileSync } from 'node:fs'
import { build } from 'vite'

// The website loads PDF.js on demand. Bundle the same modules into one
// in-memory entry for the offline HTML without changing the web build.
const offline = await build({
  mode: 'offline',
  logLevel: 'error',
  build: { write: false, rolldownOptions: { output: { codeSplitting: false } } },
})
const read = file => readFileSync(file, 'utf8')
const index = offline.output.find(f => f.fileName === 'index.html').source
const css = offline.output.find(f => f.fileName.endsWith('.css')).source
const script = offline.output.find(f => f.isEntry).code
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('dist/mark.svg')).toString('base64')
const licenses = ['react', 'react-dom', 'scheduler', 'pdfjs-dist', 'fflate', '@xmldom/xmldom', 'lucide-react', '@fontsource-variable/geologica']
  .map(name => name + '\n' + read('node_modules/' + name + '/LICENSE')).join('\n\n')

const html = index
  .replace(/<script [^>]+><\/script>/, () =>
    '<script type="module">' + script.replaceAll(/<\/script/gi, '<\\/script').replaceAll('./mark.svg', icon) + '</script>')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
  .replace('./mark.svg', icon)
  .replace('</html>', () => '<!--\n' + licenses.replaceAll('--', '—') + '\n-->\n</html>')
if (html.includes('./assets/') || html.includes('./mark.svg') || html.includes('@fontsource-variable/geologica/files/')) {
  throw new Error('Unresolved external assets')
}
writeFileSync('dist/licenses.txt', licenses)
writeFileSync('dist/unmark.html', html)
