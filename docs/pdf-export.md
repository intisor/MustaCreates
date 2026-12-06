# PDF export

`src/lib/pdf.ts` builds a storybook PDF with `pdf-lib`, loaded on demand from
`App.tsx` so it stays in its own chunk (179 kB gzip).

## Layout (420 x 595 px pages)

- **Cover** — cream page, optional cover character sprite (scaled to fit 230 px),
  title (25 pt bold), "A story by …", "Made in MustaCreates" footer.
- **Cast** — one card per character with sprite, name, age/powers/fear. New page
  when a card no longer fits.
- **Story pages** — page number, up to 4 cast sprites (46 px), wrapped body
  text at 12.5 pt. A page breaks mid-story if it runs out of room.
- **Back cover** — "The End", title, author, "Made in MustaCreates by …",
  date.

## Notes

- Standard PDF fonts only (Helvetica / HelveticaBold), so emoji and fancy
  punctuation are stripped by `clean()`.
- Long words are broken character-by-character so an enormous word cannot hang
  the layout.
- Sprites are embedded as PNG; a failed embed is skipped rather than failing
  the export.
- Author name comes from studio settings (default "Mustaeenah"); the auto-credit
  always reads "Made in MustaCreates by <author>".
- Filename is `<slugified-title>-mustacreates.pdf`.
