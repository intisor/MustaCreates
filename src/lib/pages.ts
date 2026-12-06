import type { Project, StoryPage } from '../types'

export function newStoryPage(): StoryPage {
  return { id: crypto.randomUUID(), text: '', cast: [], starCharacterId: null }
}

export function addStoryPage(pages: StoryPage[]): StoryPage[] {
  return [...pages, newStoryPage()]
}

export function removeStoryPage(pages: StoryPage[], id: string): StoryPage[] {
  if (pages.length <= 1) {
    return pages.map((page) => (page.id === id ? { ...page, text: '', cast: [], starCharacterId: null } : page))
  }
  return pages.filter((page) => page.id !== id)
}

export function moveStoryPage(pages: StoryPage[], index: number, direction: number): StoryPage[] {
  const target = index + direction
  if (target < 0 || target >= pages.length) return pages
  const next = [...pages]
  const [moved] = next.splice(index, 1)
  next.splice(target, 0, moved)
  return next
}

export function togglePageCast(page: StoryPage, characterId: string): StoryPage {
  const removing = page.cast.includes(characterId)
  const cast = removing ? page.cast.filter((id) => id !== characterId) : [...page.cast, characterId]
  return {
    ...page,
    cast,
    // If the page's star is removed from the cast, the page picks another.
    starCharacterId:
      removing && page.starCharacterId === characterId ? (cast[0] ?? null) : page.starCharacterId,
  }
}

/** The character a page should draw large: the chosen star, else the first in cast. */
export function pageStar(page: StoryPage): string | null {
  const star = page.starCharacterId ?? null
  if (star && page.cast.includes(star)) return star
  return page.cast[0] ?? null
}

/**
 * Keeps stories valid when a character is deleted.
 *
 * Every page that used her loses her from `cast`, and a page that starred her
 * hands the star role to whoever is left next.
 */
export function removeCharacterFromProjects(projects: Project[], characterId: string): Project[] {
  return projects.map((project) => ({
    ...project,
    coverCharacterId: project.coverCharacterId === characterId ? null : project.coverCharacterId,
    pages: project.pages.map((page) => {
      const cast = page.cast.filter((id) => id !== characterId)
      return {
        ...page,
        cast,
        starCharacterId:
          page.starCharacterId === characterId ? (cast[0] ?? null) : (page.starCharacterId ?? null),
      }
    }),
  }))}
