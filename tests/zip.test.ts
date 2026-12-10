import { describe, expect, it } from 'vitest'
import { crc32, makeZip } from '../src/lib/zip'

const encoder = new TextEncoder()

async function read(zip: Blob): Promise<Uint8Array> {
  return new Uint8Array(await zip.arrayBuffer())
}

function endOfCentralDirectory(bytes: Uint8Array): number {
  for (let at = bytes.length - 22; at >= 0; at -= 1) {
    if (
      bytes[at] === 0x50 &&
      bytes[at + 1] === 0x4b &&
      bytes[at + 2] === 0x05 &&
      bytes[at + 3] === 0x06
    ) {
      return at
    }
  }
  return -1
}

describe('crc32', () => {
  it('matches the known checksum for "abc"', () => {
    expect(crc32(encoder.encode('abc'))).toBe(0x352441c2)
  })
})

describe('makeZip', () => {
  it('stores the names and data of every entry', async () => {
    const zip = await makeZip([
      { name: '01-cover.png', data: new Blob([encoder.encode('a')]) },
      { name: '02-page-1.png', data: new Blob([encoder.encode('bb')]) },
    ])
    const bytes = await read(zip)
    const text = new TextDecoder('latin1').decode(bytes)
    expect(text).toContain('01-cover.png')
    expect(text).toContain('02-page-1.png')
  })

  it('reports a central directory size that ends at the end record', async () => {
    // Strict readers (Python zipfile, Windows Explorer) trust this number. Counting
    // the end record in it made them reject the whole archive.
    const zip = await makeZip([
      { name: '01-cover.png', data: new Blob([encoder.encode('a')]) },
      { name: '02-page-1.png', data: new Blob([encoder.encode('bb')]) },
    ])
    const bytes = await read(zip)
    const end = endOfCentralDirectory(bytes)
    expect(end).toBe(bytes.length - 22)
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const count = view.getUint16(end + 10, true)
    const size = view.getUint32(end + 12, true)
    const offset = view.getUint32(end + 16, true)
    expect(count).toBe(2)
    expect(offset + size).toBe(end)
    expect(view.getUint32(offset, true)).toBe(0x02014b50)
  })

  it('handles no entries', async () => {
    const zip = await makeZip([])
    const bytes = await read(zip)
    expect(bytes.length).toBe(22)
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x06054b50)
    expect(view.getUint16(8, true)).toBe(0)
    expect(view.getUint32(12, true)).toBe(0)
  })
})
