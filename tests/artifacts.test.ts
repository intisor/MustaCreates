import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const publicFile = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url))
const publicText = (name: string) => publicFile(name).toString('utf8')

const manifest = JSON.parse(publicText('manifest.webmanifest'))

describe('web app manifest', () => {
  it('is named after the studio', () => {
    expect(manifest.name).toBe('MustaCreates')
    expect(manifest.short_name).toBe('MustaCreates')
  })

  it('installs as a standalone app starting at the root', () => {
    expect(manifest.display).toBe('standalone')
    expect(manifest.start_url).toBe('/')
    expect(manifest.scope).toBe('/')
  })

  it('has a paper background and ink theme colour', () => {
    expect(manifest.background_color.toLowerCase()).toBe('#fffaf2')
    expect(manifest.theme_color.toLowerCase()).toBe('#1b1726')
  })

  it('declares 192px, 512px and maskable icons', () => {
    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    const purposes = manifest.icons.map((icon: { purpose?: string }) => icon.purpose ?? 'any')
    expect(purposes).toContain('maskable')
  })
})

describe('icons', () => {
  const pngSignature = (bytes: Buffer) =>
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))

  it('ships real PNGs matching their declared sizes', () => {
    for (const icon of manifest.icons as Array<{ src: string; sizes: string }>) {
      const bytes = publicFile(icon.src.replace(/^\//, ''))
      expect(pngSignature(bytes), icon.src).toBe(true)
      const width = bytes.readUInt32BE(16)
      const height = bytes.readUInt32BE(20)
      const [declaredWidth, declaredHeight] = icon.sizes.split('x').map(Number)
      expect(width).toBe(declaredWidth)
      expect(height).toBe(declaredHeight)
    }
  })
})

describe('service worker', () => {
  const source = publicText('sw.js')

  it('precaches the app shell on install', () => {
    expect(source).toContain("addEventListener('install'")
    expect(source).toContain('cache.addAll')
    expect(source).toContain("'/index.html'")
  })

  it('cleans up old caches on activate', () => {
    expect(source).toContain("addEventListener('activate'")
    expect(source).toContain('caches.delete')
  })

  it('serves navigations from the network with an offline fallback', () => {
    expect(source).toContain("addEventListener('fetch'")
    expect(source).toContain("request.mode === 'navigate'")
  })

  it('only caches same-origin GET requests', () => {
    expect(source).toContain("request.method !== 'GET'")
    expect(source).toContain('url.origin !== self.location.origin')
  })
})

describe('html shell', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')

  it('mounts the app and links the manifest', () => {
    expect(html).toContain('<div id="root"></div>')
    expect(html).toContain('rel="manifest"')
    expect(html).toContain('/src/main.tsx')
  })

  it('is mobile ready', () => {
    expect(html).toContain('width=device-width')
    expect(html).toContain('name="theme-color"')
    expect(html).toContain('apple-mobile-web-app-title')
  })
})
