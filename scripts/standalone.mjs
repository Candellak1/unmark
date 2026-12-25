import { readFileSync, writeFileSync } from 'node:fs'

const read = file => readFileSync(file, 'utf8')
const index = read('dist/index.html')
const css = read('dist/' + index.match(/href="([^"]+\.css)"/)[1])
const script = read('dist/' + index.match(/src="([^"]+\.js)"/)[1])
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('dist/mark.svg')).toString('base64')
const licenses = ['react', 'react-dom', 'scheduler', 'fflate', '@xmldom/xmldom', 'lucide-react', '@fontsource-variable/geologica']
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
writeFileSync('dist/unmark.html', html)
