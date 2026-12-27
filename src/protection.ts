// Offsets follow textarea.selectionStart (UTF-16). Earlier matches take priority.
const reasons = ['', 'Код', 'Формула', 'Адрес', 'Число и единица измерения', 'Граница слов', 'Отступ', 'Таблица']
export function protectedText(value: string) {
  let mask: Uint8Array | undefined
  function guard(start: number, end: number, kind: number) {
    mask ??= new Uint8Array(value.length)
    for (let i = start; i < end; i++) if (!mask[i]) mask[i] = kind
  }
  function mark(pattern: RegExp, kind: number) {
    for (const match of value.matchAll(pattern)) guard(match.index, match.index + match[0].length, kind)
  }

  let fence = '', blockMath = false, offset = 0
  // Walk lines without allocating a separate array for the whole document.
  for (const [line] of value.matchAll(/[^\n\u0085\u2028\u2029]*[\n\u0085\u2028\u2029]|[^\n\u0085\u2028\u2029]+$/g)) {
    const end = offset + line.length
    const delimiter = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      guard(offset, end, 1)
      if (delimiter?.[0] === fence[0] && delimiter.length >= fence.length && line.trim() === delimiter) fence = ''
    } else if (delimiter && !blockMath) {
      guard(offset, end, 1)
      fence = delimiter
    } else if (blockMath || /^\s*\$\$/.test(line)) {
      guard(offset, end, 2)
      if ((line.match(/\$\$/g)?.length ?? 0) % 2) blockMath = !blockMath
    } else if (/^\s*(?:[\p{L}\p{N}_.^()]+\s*(?:=|:=|≈|≤|≥)|[∑∫√∏]|\\(?:frac|sum|sqrt|int)\b)/u.test(line)) {
      guard(offset, end, 2)
    } else if (/^\s*(?:(?:async +)?(?:def|class|function|const|let|var|import|return|export|from|if|for|while)\b[\s(]|(?:print|console\.log)\s*\(|<\/?[a-z][^>]*>)/.test(line)) {
      guard(offset, end, 1)
    } else if (/^\s*\|.*\|\s*$/.test(line) || /\t\S[^\t]*\t/.test(line)) {
      guard(offset, end, 7)
    } else {
      const indent = /^[ \t]+(?=\S)/.exec(line)
      if (indent) guard(offset, offset + indent[0].length, 6)
    }
    offset = end
  }
  mark(/`+[^`\r\n]*`+/g, 1)
  mark(/\$[^$\n\r]+\$/g, 2)
  for (const [open, close] of [['\\(', '\\)'], ['\\[', '\\]']]) {
    let pos = 0
    while ((pos = value.indexOf(open, pos)) >= 0) {
      const stop = value.indexOf(close, pos + 2)
      if (stop < 0) break
      guard(pos, stop + 2, 2)
      pos = stop + 2
    }
  }
  mark(/(?:https?:\/\/|ftp:\/\/|www\.|mailto:)[^\s\u0085<>"`]+/giu, 3)
  if (value.includes('@') || value.includes('/')) for (const word of value.matchAll(/[^\s\u0085<>"`]+/gu)) {
    const at = word[0].indexOf('@')
    if ((at > 0 && word[0].indexOf('.', at + 2) >= 0) || /^(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}\//u.test(word[0])) {
      guard(word.index, word.index + word[0].length, 3)
    }
  }
  mark(/(?<=\d)[\u00a0\u202f\u2007\u2009](?=[\p{L}\p{N}%‰°₽€$])/gu, 4)
  for (const run of value.matchAll(/[\u200B\uFEFF]+/gu)) {
    const start = run.index, end = start + run[0].length
    // Keep break opportunities for scripts that can use them to separate words.
    const adjacent = value.slice(Math.max(0, start - 2), start) + value.slice(end, end + 2)
    if (/[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(adjacent)) {
      guard(start, end, 5)
    }
  }
  const flags = mask
  return flags ? (at: number) => reasons[flags[at]] || '' : () => ''
}
