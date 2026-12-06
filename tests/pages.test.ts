import { describe, expect, it } from 'vitest'
import {
  addStoryPage,
  moveStoryPage,
  newStoryPage,
  removeCharacterFromProjects,
  removeStoryPage,
  pageStar,
  togglePageCast,
} from '../src/lib/pages'
import type { Project, StoryPage } from '../src/types'

const page = (id: string, text = ''): StoryPage => ({ id, text, cast: [], starCharacterId: null })

const pages = (): StoryPage[] => [page('a', 'A'), page('b', 'B'), page('c', 'C')]

const project = (overrides: Partial<Project> = {}): Project => ({
  id: 'p1',
  title: 'Story',
  pages: pages(),
  coverCharacterId: 'c1',
  createdAt: 0,
  updatedAt: 0,
  ...overrides,
})

describe('newStoryPage', () => {
  it('creates an empty page with a unique id', () => {
    const first = newStoryPage()
    const second = newStoryPage()
    expect(first.text).toBe('')
    expect(first.cast).toEqual([])
    expect(first.id).not.toBe(second.id)
  })
})

describe('addStoryPage', () => {
  it('appends a blank page without touching the others', () => {
    const next = addStoryPage(pages())
    expect(next).toHaveLength(4)
    expect(next.slice(0, 3).map((item) => item.id)).toEqual(['a', 'b', 'c'])
    expect(next[3].text).toBe('')
  })

  it('does not mutate the original list', () => {
    const original = pages()
    addStoryPage(original)
    expect(original).toHaveLength(3)
  })
})

describe('removeStoryPage', () => {
  it('removes the requested page', () => {
    const next = removeStoryPage(pages(), 'b')
    expect(next.map((item) => item.id)).toEqual(['a', 'c'])
  })

  it('ignores an unknown id', () => {
    expect(removeStoryPage(pages(), 'zzz')).toHaveLength(3)
  })

  it('clears the last page instead of leaving no pages', () => {
    const next = removeStoryPage([page('only', 'Words')], 'only')
    expect(next).toHaveLength(1)
    expect(next[0].text).toBe('')
    expect(next[0].cast).toEqual([])
  })
})

describe('moveStoryPage', () => {
  it('moves a page down', () => {
    expect(moveStoryPage(pages(), 0, 1).map((item) => item.id)).toEqual(['b', 'a', 'c'])
  })

  it('moves a page up', () => {
    expect(moveStoryPage(pages(), 2, -1).map((item) => item.id)).toEqual(['a', 'c', 'b'])
  })

  it('refuses to move past the start', () => {
    expect(moveStoryPage(pages(), 0, -1).map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('refuses to move past the end', () => {
    expect(moveStoryPage(pages(), 2, 1).map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('leaves the original array untouched', () => {
    const original = pages()
    moveStoryPage(original, 0, 1)
    expect(original.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('togglePageCast', () => {
  it('adds a character to the page', () => {
    expect(togglePageCast(page('a'), 'c1').cast).toEqual(['c1'])
  })

  it('removes a character already on the page', () => {
    const withCast: StoryPage = { ...page('a'), cast: ['c1', 'c2'] }
    expect(togglePageCast(withCast, 'c1').cast).toEqual(['c2'])
  })

  it('keeps the text and id', () => {
    const next = togglePageCast(page('a', 'Words'), 'c1')
    expect(next.id).toBe('a')
    expect(next.text).toBe('Words')
  })

  it('does not duplicate a character', () => {
    const once = togglePageCast(page('a'), 'c1')
    const twice = togglePageCast(once, 'c1')
    expect(twice.cast).toEqual([])
  })

  it('hands the star role to someone else when the star is removed', () => {
    const starred: StoryPage = { ...page('a'), cast: ['c1', 'c2'], starCharacterId: 'c1' }
    const next = togglePageCast(starred, 'c1')
    expect(next.cast).toEqual(['c2'])
    expect(next.starCharacterId).toBe('c2')
  })

  it('keeps the star when a different character is removed', () => {
    const starred: StoryPage = { ...page('a'), cast: ['c1', 'c2'], starCharacterId: 'c1' }
    const next = togglePageCast(starred, 'c2')
    expect(next.starCharacterId).toBe('c1')
  })
})

describe('pageStar', () => {
  it('uses the chosen star', () => {
    const starred: StoryPage = { ...page('a'), cast: ['c1', 'c2'], starCharacterId: 'c2' }
    expect(pageStar(starred)).toBe('c2')
  })

  it('falls back to the first character in the cast', () => {
    const bare: StoryPage = { ...page('a'), cast: ['c3', 'c1'] }
    expect(pageStar(bare)).toBe('c3')
  })

  it('ignores a star that is no longer in the cast', () => {
    const stale: StoryPage = { ...page('a'), cast: ['c2'], starCharacterId: 'c1' }
    expect(pageStar(stale)).toBe('c2')
  })

  it('returns null for an empty page', () => {
    expect(pageStar(page('a'))).toBeNull()
  })
})

describe('removeCharacterFromProjects', () => {
  it('clears a cover star that was deleted', () => {
    const [next] = removeCharacterFromProjects([project()], 'c1')
    expect(next.coverCharacterId).toBeNull()
  })

  it('strips the character from every page cast', () => {
    const story = project({
      pages: [
        { id: 'a', text: '', cast: ['c1', 'c2'] },
        { id: 'b', text: '', cast: ['c1'] },
      ],
    })
    const [next] = removeCharacterFromProjects([story], 'c1')
    expect(next.pages[0].cast).toEqual(['c2'])
    expect(next.pages[1].cast).toEqual([])
  })

  it('leaves unrelated projects and pages alone', () => {
    const other = project({ id: 'p2', coverCharacterId: 'c9', pages: [page('z')] })
    const [, untouched] = removeCharacterFromProjects([project(), other], 'c1')
    expect(untouched.coverCharacterId).toBe('c9')
    expect(untouched.pages).toHaveLength(1)
  })

  it('keeps the story title and page order', () => {
    const [next] = removeCharacterFromProjects([project()], 'c1')
    expect(next.title).toBe('Story')
    expect(next.pages.map((item) => item.id)).toEqual(['a', 'b', 'c'])
  })

  it('passes the star role on when the star character is deleted', () => {
    const story = project({
      pages: [{ id: 'a', text: '', cast: ['c1', 'c2'], starCharacterId: 'c1' }],
    })
    const [next] = removeCharacterFromProjects([story], 'c1')
    expect(next.pages[0].cast).toEqual(['c2'])
    expect(next.pages[0].starCharacterId).toBe('c2')
  })

  it('clears the star when the deleted character was the only one', () => {
    const story = project({
      pages: [{ id: 'a', text: '', cast: ['c1'], starCharacterId: 'c1' }],
    })
    const [next] = removeCharacterFromProjects([story], 'c1')
    expect(next.pages[0].starCharacterId).toBeNull()
  })
})
