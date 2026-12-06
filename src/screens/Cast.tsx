import type { Character } from '../types'
import { pictureUrl } from '../lib/blobUrl'
import { characterLabel } from '../lib/names'

type Props = {
  characters: Character[]
  onOpen: (id: string | null) => void
}

export default function Cast({ characters, onOpen }: Props) {
  return (
    <section>
      <div className="section-head">
        <h1>Character Bible</h1>
        <p>Every drawing becomes a sticker she can drop into any story. Update a drawing here and it updates everywhere.</p>
      </div>

      <div className="cast-grid">
        {characters.map((character, index) => {
          const url = pictureUrl(character)
          const label = characterLabel(character, index)
          return (
            <button key={character.id} className="cast-card" onClick={() => onOpen(character.id)}>
              <div className="cast-art">
                {url ? (
                  <img src={url} alt="" />
                ) : (
                  <span>{label.slice(0, 1).toUpperCase()}</span>
                )}
              </div>
              <strong>{label}</strong>
              <span className="cast-trait">{character.powers || character.notes || 'Tap to add details'}</span>
            </button>
          )
        })}

        <button className="cast-card add" onClick={() => onOpen(null)}>
          <div className="cast-art add-art">+</div>
          <strong>New character</strong>
          <span className="cast-trait">Draw it, snap it, cut it out</span>
        </button>
      </div>
    </section>
  )
}
