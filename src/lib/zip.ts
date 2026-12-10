/**
 * A minimal ZIP writer for bundling page pictures.
 *
 * Store-only (no compression) on purpose: PNGs are already compressed, so deflate
 * would add CPU on a cheap phone and save almost nothing. That keeps this to a few
 * dozen lines with no dependency.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

export type ZipEntry = { name: string; data: Blob }

type Prepared = { name: Uint8Array; data: Uint8Array; crc: number; offset: number }

function writer(size: number) {
  const buffer = new ArrayBuffer(size)
  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  let at = 0
  return {
    bytes,
    /** Bytes written so far — the buffer is allocated with room to spare. */
    get length() {
      return at
    },
    u16(value: number) {
      view.setUint16(at, value, true)
      at += 2
    },
    u32(value: number) {
      view.setUint32(at, value >>> 0, true)
      at += 4
    },
    raw(chunk: Uint8Array) {
      bytes.set(chunk, at)
      at += chunk.length
    },
    done() {
      return bytes.subarray(0, at)
    },
  }
}

function dosTime(date = new Date()): number {
  const time =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)
  return time & 0xffff
}

function dosDate(date = new Date()): number {
  const year = Math.max(1980, date.getFullYear()) - 1980
  return ((year << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff
}

export async function makeZip(entries: ZipEntry[]): Promise<Blob> {
  const encoder = new TextEncoder()
  const prepared: Prepared[] = []
  let offset = 0

  const parts: BlobPart[] = []
  const time = dosTime()
  const date = dosDate()

  for (const entry of entries) {
    const name = encoder.encode(entry.name)
    const data = new Uint8Array(await entry.data.arrayBuffer())
    const crc = crc32(data)

    const header = writer(30 + name.length)
    header.u32(0x04034b50) // local file header
    header.u16(20) // version needed
    header.u16(0x0800) // UTF-8 names
    header.u16(0) // stored
    header.u16(time)
    header.u16(date)
    header.u32(crc)
    header.u32(data.length)
    header.u32(data.length)
    header.u16(name.length)
    header.u16(0)
    header.raw(name)

    parts.push(header.done(), data)
    prepared.push({ name, data, crc, offset })
    // header (30 + name) + data
    offset += 30 + name.length + data.length
  }

  // Room for the entries plus the 22-byte end record. The size field written into
  // that record counts the entries only.
  const directory = writer(
    prepared.reduce((total, item) => total + 46 + item.name.length, 0) + 22,
  )
  const start = offset
  for (const item of prepared) {
    directory.u32(0x02014b50) // central directory header
    directory.u16(20) // version made by
    directory.u16(20) // version needed
    directory.u16(0x0800)
    directory.u16(0) // stored
    directory.u16(time)
    directory.u16(date)
    directory.u32(item.crc)
    directory.u32(item.data.length)
    directory.u32(item.data.length)
    directory.u16(item.name.length)
    directory.u16(0) // extra length
    directory.u16(0) // comment length
    directory.u16(0) // disk number
    directory.u16(0) // internal attributes
    directory.u32(0) // external attributes
    directory.u32(item.offset)
    directory.raw(item.name)
  }

  // Measured before the end record writes itself: strict readers (Python zipfile,
  // Windows Explorer) add these 22 bytes themselves and reject the archive if the
  // size already includes them.
  const size = directory.length
  const count = prepared.length
  directory.u32(0x06054b50) // end of central directory
  directory.u16(0)
  directory.u16(0)
  directory.u16(count)
  directory.u16(count)
  directory.u32(size)
  directory.u32(start)
  directory.u16(0)

  parts.push(directory.done())
  return new Blob(parts, { type: 'application/zip' })
}
