import { inflateSync } from 'node:zlib'

/** pdf-lib draws text as hex strings inside Tj operators. */
function decodeContent(source: string): string {
  const parts: string[] = []

  const hexPattern = /<([0-9A-Fa-f\s]+)>\s*Tj/g
  let match = hexPattern.exec(source)
  while (match) {
    const hex = match[1].replace(/\s+/g, '')
    let decoded = ''
    for (let index = 0; index + 1 < hex.length; index += 2) {
      decoded += String.fromCharCode(parseInt(hex.slice(index, index + 2), 16))
    }
    parts.push(decoded)
    match = hexPattern.exec(source)
  }

  const literalPattern = /\(((?:\\.|[^\\()])*)\)\s*Tj/g
  let literal = literalPattern.exec(source)
  while (literal) {
    parts.push(literal[1].replace(/\\([()\\])/g, '$1'))
    literal = literalPattern.exec(source)
  }

  return parts.join('\n')
}

/** Inflates every PDF stream and returns the text drawn on the pages. */
export function pdfStreamText(bytes: Uint8Array): string {
  const buffer = Buffer.from(bytes)
  const chunks: string[] = []
  let index = 0

  for (;;) {
    const start = buffer.indexOf('stream', index, 'latin1')
    if (start === -1) break
    let dataStart = start + 'stream'.length
    if (buffer[dataStart] === 0x0d) dataStart += 1
    if (buffer[dataStart] === 0x0a) dataStart += 1
    const end = buffer.indexOf('endstream', dataStart, 'latin1')
    if (end === -1) break
    const chunk = buffer.subarray(dataStart, end)
    try {
      chunks.push(inflateSync(chunk).toString('latin1'))
    } catch {
      chunks.push(chunk.toString('latin1'))
    }
    index = end + 'endstream'.length
  }

  return decodeContent(chunks.join('\n'))
}
