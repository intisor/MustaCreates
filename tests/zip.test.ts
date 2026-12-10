import { describe, expect, it } from 'vitest'
import { crc32, makeZip } from '../src/lib/zip'

const encoder = new TextEncoder()

describe('crc32', () => {
  it('matches the known checksum of "123456789"', () => {
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926)
  })

  it('is 0 for empty input', () => {
    expect(crc32(new Uint8Array())).toBe(0)
  })
})

/** Reads the bytes back so the test checks real structure, not just that it ran. */
async function readZip(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  return { bytes, view }
}

describe('makeZip', () => {
  it('starts with a local file header', async () => {
    const zip = await makeZip([{ name: 'a.png', data: new Blob([encoder.encode('hi')]) }])
    const { view } = await readZip(zip)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
  })

  it('records the stored size and checksum of the entry', async () => {
    const data = new Blob([encoder.encode('hello')])
    const zip = await makeZip([{ name: 'hello.txt', data }])
    const { view, bytes } = await readZip(zip)

    expect(view.getUint16(8, true), 'stored, not deflated').toBe(0)
    expect(view.getUint32(14, true), 'crc').toBe(crc32(encoder.encode('hello')))
    expect(view.getUint32(18, true), 'compressed size').toBe(5)
    expect(view.getUint32(22, true), 'uncompressed size').toBe(5)

    const nameLength = view.getUint16(26, true)
    expect(nameLength).toBe('hello.txt'.length)
    const name = new TextDecoder().decode(bytes.slice(30, 30 + nameLength))
    expect(name).toBe('hello.txt')
  })

  it('ends with an end-of-central-directory record naming every entry', async () => {
    const entries = [
      { name: '01-cover.png', data: new Blob([encoder.encode('a')]) },
      { name: '02-page-1.png', data: new Blob([encoder.encode('bb')]) },
    ]
    const zip = await makeZip(entries)
    const { view, bytes } = await readZip(zip)

    const tail = bytes.length - 22
    expect(view.getUint32(tail, true), 'end of central directory').toBe(0x06054b50)
    expect(view.getUint16(tail + 8, true), 'entries on this disk').toBe(2)
    expect(view.getUint16(tail + 10, true), 'entries in total').toBe(2)

    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('01-cover.png')
    expect(text).toContain('02-page-1.png')
  })

  it('points each central directory entry at its local header', async () => {
    const first = new Blob([encoder.encode('one')])
    const second = new Blob([encoder.encode('two')])
    const zip = await makeZip([
      { name: 'a.png', data: first },
      { name: 'b.png', data: second },
    ])
    const { view, bytes } = await readZip(zip)

    // The central directory starts at the first 0x02014b50 after the data.
    let at = 0
    const offsets: number[] = []
    while (at < bytes.length - 4) {
      if (view.getUint32(at, true) === 0x02014b50) {
        offsets.push(view.getUint32(at + 42, true))
      }
      at += 1
    }
    expect(offsets.length).toBe(2)
    // Each offset must be the start of a local header.
    for (const offset of offsets) expect(view.getUint32(offset, true)).toBe(0x04034b50)
    // And they must be increasing: the first entry really is first.
    expect(offsets[0]).toBeLessThan(offsets[1])
  })

  it('writes UTF-8 file names', async () => {
    const zip = await makeZip([{ name: 'página-1.png', data: new Blob([encoder.encode('x')]) }])
    const { bytes } = await readZip(zip)
    expect(new TextDecoder().decode(bytes)).toContain('página-1.png')
  })

  it('reports a central directory size that ends at the end record', async () => {
    // Strict readers (Python zipfile, Windows Explorer) trust this number. Counting
    // the 22-byte end record in it made them reject the whole archive.
    const zip = await makeZip([
      { name: '01-cover.png', data: new Blob([encoder.encode('a')]) },
      { name: '02-page-1.png', data: new Blob([encoder.encode('bb')]) },
    ])
    const { view, bytes } = await readZip(zip)
    const end = bytes.length - 22
    const size = view.getUint32(end + 12, true)
    const offset = view.getUint32(end + 16, true)
    expect(offset + size).toBe(end)
    expect(view.getUint32(offset, true)).toBe(0x02014b50)
  })

  it('handles no entries', async () => {
    const zip = await makeZip([])
    const { view, bytes } = await readZip(zip)
    expect(bytes.length).toBe(22)
    expect(view.getUint16(10, true)).toBe(0)
  })
})
