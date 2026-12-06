import { describe, expect, it } from 'vitest'
import { bubblesOf, layoutBubbles, type Bubble } from '../src/components/cartoonRender'
import { addActor, addLine, newShot, type Shot } from '../src/lib/cartoon'

/** A stand-in for canvas `measureText`: roughly 0.55em per character. */
const measure = (text: string, fontSize: number) => text.length * fontSize * 0.55

const stage = 640

function shotWithBubbles(texts: { text: string; x?: number; y?: number }[]): Shot {
  let shot = newShot()
  let cartoon = { id: 'k', title: '', shots: [shot], createdAt: 0, updatedAt: 0 }
  const actorIds: string[] = []
  texts.forEach((item, index) => {
    const id = `a${index}`
    cartoon = addActor(cartoon, shot.id, `c${index}`, id, { x: item.x ?? 0.2 + index * 0.2, y: 0.9 })
    actorIds.push(id)
  })
  texts.forEach((item, index) => {
    cartoon = addLine(cartoon, shot.id, actorIds[index], item.text)
  })
  shot = cartoon.shots[0]
  return shot
}

const boxes = (bubbles: Bubble[]) => layoutBubbles(stage, bubbles, measure).map((placed) => placed.box)

const intersects = (
  a: { left: number; top: number; width: number; height: number },
  b: { left: number; top: number; width: number; height: number },
) => a.left < b.left + b.width && a.left + a.width > b.left && a.top < b.top + b.height && a.top + a.height > b.top

describe('bubbles', () => {
  it('ignores a line with no words', () => {
    const shot = shotWithBubbles([{ text: 'Hi!' }, { text: '   ' }])
    expect(bubblesOf(shot)).toHaveLength(1)
  })

  it('gives every speaking line its own bubble, in order', () => {
    const shot = shotWithBubbles([{ text: 'One' }, { text: 'Two' }, { text: 'Three' }])
    expect(bubblesOf(shot).map((bubble) => bubble.text)).toEqual(['One', 'Two', 'Three'])
  })

  it('stacks two speakers so the bubbles do not cover each other', () => {
    const shot = shotWithBubbles([
      { text: 'Where are we going?', x: 0.3, y: 0.9 },
      { text: 'To the moon!', x: 0.7, y: 0.9 },
    ])
    const [first, second] = boxes(bubblesOf(shot))
    expect(intersects(first, second)).toBe(false)
  })

  it('keeps a four-way conversation readable', () => {
    const shot = shotWithBubbles([
      { text: 'Look!', x: 0.2, y: 0.9 },
      { text: 'Over there!', x: 0.4, y: 0.9 },
      { text: 'I can see it.', x: 0.6, y: 0.9 },
      { text: 'Me too.', x: 0.8, y: 0.9 },
    ])
    const all = boxes(bubblesOf(shot))
    expect(all).toHaveLength(4)
    for (let i = 0; i < all.length; i += 1) {
      for (let j = i + 1; j < all.length; j += 1) {
        expect(intersects(all[i], all[j]), `bubble ${i} overlaps ${j}`).toBe(false)
      }
    }
  })

  it('keeps every bubble inside the stage', () => {
    const shot = shotWithBubbles([
      { text: 'I am at the very left edge and I have quite a lot to say', x: 0.02, y: 0.95 },
      { text: 'And I am at the very right edge and I also have a lot to say', x: 0.98, y: 0.95 },
    ])
    for (const box of boxes(bubblesOf(shot))) {
      expect(box.left).toBeGreaterThanOrEqual(0)
      expect(box.top).toBeGreaterThanOrEqual(0)
      expect(box.left + box.width).toBeLessThanOrEqual(stage + 0.001)
      expect(box.top + box.height).toBeLessThanOrEqual(stage + 0.001)
    }
  })

  it('puts a narrator bubble at the top of the frame', () => {
    let cartoon = { id: 'k', title: '', shots: [newShot()], createdAt: 0, updatedAt: 0 }
    cartoon = addLine(cartoon, cartoon.shots[0].id, null, 'Once upon a time')
    const [box] = boxes(bubblesOf(cartoon.shots[0]))
    expect(box.top).toBeLessThan(stage * 0.3)
  })

  it('shrinks a long speech instead of letting it run off the page', () => {
    const long = 'This is a very long speech. '.repeat(12)
    const shot = shotWithBubbles([{ text: long }])
    const [placed] = layoutBubbles(stage, bubblesOf(shot), measure)
    expect(placed.box.top + placed.box.height).toBeLessThanOrEqual(stage)
    expect(placed.fitted.lines.length).toBeGreaterThan(1)
  })

  it('does not care how big the stage is', () => {
    const shot = shotWithBubbles([{ text: 'Small' }, { text: 'Screen' }])
    const bubbles = bubblesOf(shot)
    const small = layoutBubbles(160, bubbles, (text, size) => text.length * size * 0.55)
    const large = layoutBubbles(1280, bubbles, (text, size) => text.length * size * 0.55)
    // Everything scales with the frame: same proportions, different pixels.
    expect(small[0].box.left / 160).toBeCloseTo(large[0].box.left / 1280, 1)
  })
})
