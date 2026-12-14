import { describe, expect, it } from 'vitest'
import {
  MOVIE_MIMES,
  cartoonFromStory,
  holdForWords,
  movieFileName,
  movieFormats,
  pickMovieFormat,
  stripFileName,
  MAX_STORY_ACTORS,
} from '../src/lib/movie'
import type { Project } from '../src/types'

const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1',
  title: 'The dragon who lost her sock',
  pages: [
    { id: 'a', text: 'Once there was a dragon.', cast: ['dragon', 'cat'], starCharacterId: 'cat' },
    { id: 'b', text: '', cast: [] },
    { id: 'c', text: 'She found it!', cast: ['dragon', 'dragon', ''] },
  ],
  coverCharacterId: null,
  createdAt: 1,
  updatedAt: 2,
  ...over,
})

describe('movie formats', () => {
  it('asks for MP4 first, because a phone plays it', () => {
    const all = movieFormats(() => true)
    expect(all.length).toBe(MOVIE_MIMES.length)
    expect(all[0].extension).toBe('mp4')
    expect(all[all.length - 1].extension).toBe('webm')
  })

  it('skips what the browser cannot record', () => {
    const formats = movieFormats((mime) => mime.startsWith('video/webm'))
    expect(formats.map((format) => format.extension)).toEqual(['webm', 'webm', 'webm'])
    expect(pickMovieFormat((mime) => mime === 'video/webm;codecs=vp9')).toEqual({
      mime: 'video/webm;codecs=vp9',
      extension: 'webm',
    })
  })

  it('has no video format to offer when nothing is supported', () => {
    expect(pickMovieFormat(() => false)).toBeNull()
  })
})

describe('movie file names', () => {
  it('names the file after the cartoon and its real container', () => {
    expect(movieFileName('The Dragon!', 'mp4')).toBe('the-dragon-cartoon.mp4')
    expect(movieFileName('', 'webm')).toBe('my-cartoon.webm')
    expect(stripFileName('The Dragon!')).toBe('the-dragon-cartoon.png')
  })
})

describe('story to cartoon', () => {
  it('makes one shot per page, in reading order', () => {
    const cartoon = cartoonFromStory(project())
    expect(cartoon.shots).toHaveLength(3)
    expect(cartoon.title).toBe('The dragon who lost her sock')
  })

  it('puts her words in a narrator box and the star first', () => {
    const cartoon = cartoonFromStory(project())
    const first = cartoon.shots[0]
    expect(first.lines).toHaveLength(1)
    expect(first.lines[0].speakerId).toBeNull()
    expect(first.lines[0].text).toBe('Once there was a dragon.')
    // The star she chose leads, even though the dragon was listed first.
    expect(first.actors.map((actor) => actor.characterId)).toEqual(['cat', 'dragon'])
  })

  it('draws nobody twice on a page, even after a cast edit', () => {
    const cartoon = cartoonFromStory(project())
    expect(cartoon.shots[2].actors.map((actor) => actor.characterId)).toEqual(['dragon'])
    expect(cartoon.shots[2].actors.length).toBeLessThanOrEqual(MAX_STORY_ACTORS)
  })

  it('keeps a page with no words and no cast as a real shot', () => {
    const cartoon = cartoonFromStory(project())
    expect(cartoon.shots[1].actors).toHaveLength(0)
    expect(cartoon.shots[1].lines).toHaveLength(0)
    expect(cartoon.shots[1].holdMs).toBeGreaterThanOrEqual(600)
  })

  it('gives more words a longer hold, but never past the limit', () => {
    expect(holdForWords('Hi!')).toBeGreaterThan(2600)
    expect(holdForWords('x'.repeat(500))).toBe(6600)
  })

  it('never returns a cartoon with no shots', () => {
    const cartoon = cartoonFromStory(project({ pages: [] }))
    expect(cartoon.shots).toHaveLength(1)
    expect(cartoon.title).toBe('The dragon who lost her sock')
  })

  it('names an untitled story, like every other part of the app', () => {
    expect(cartoonFromStory(project({ title: '   ' })).title).toBe('My story')
  })
})
