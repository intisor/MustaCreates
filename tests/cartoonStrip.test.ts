import { describe, expect, it } from 'vitest'
import { layoutCartoonStrip } from '../src/lib/cartoonStrip'

describe('layoutCartoonStrip', () => {
  it('lays out at least one panel even when shotCount is zero', () => {
    const layout = layoutCartoonStrip(0)
    expect(layout.panels).toHaveLength(1)
    expect(layout.width).toBeGreaterThan(0)
    expect(layout.height).toBeGreaterThan(layout.panelSize)
  })

  it('stacks 3 panels vertically without overlap inside the canvas bounds', () => {
    const layout = layoutCartoonStrip(3)
    expect(layout.panels).toHaveLength(3)
    for (let i = 0; i < layout.panels.length; i += 1) {
      const panel = layout.panels[i]
      expect(panel.x).toBe(layout.padding)
      expect(panel.x + panel.size).toBeLessThanOrEqual(layout.width - layout.padding)
      expect(panel.y + panel.size).toBeLessThanOrEqual(layout.height - layout.padding)
      if (i > 0) {
        const prev = layout.panels[i - 1]
        expect(panel.y).toBeGreaterThan(prev.y + prev.size)
      }
    }
  })
})
