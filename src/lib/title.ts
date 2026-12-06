/**
 * The name to show for a story she never titled.
 *
 * Kept in one place because the shelf, the reader, the PDF and the page pictures all
 * have to agree — otherwise the same story is "Untitled story" in one place and
 * "My story" in another.
 */
export const UNTITLED = 'My story'

export function storyTitle(project: { title: string }): string {
  return project.title.trim() || UNTITLED
}
