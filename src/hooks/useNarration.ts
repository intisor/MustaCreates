import { useCallback, useEffect, useRef, useState } from 'react'
import { pageNarration } from '../lib/narrate'

type SpeechWindow = Window & {
  speechSynthesis?: SpeechSynthesis
  SpeechSynthesisUtterance?: typeof SpeechSynthesisUtterance
}

/**
 * "Read it to me": the phone's own voice, no files and no network.
 *
 * Uses `speechSynthesis`, which is already on the device — so this still works
 * offline on the shared Android phone. The text is spoken in sentence-sized
 * chunks because Android drops the end of long utterances.
 */
export function useNarration() {
  const speech = (window as SpeechWindow).speechSynthesis
  const Utterance = (window as SpeechWindow).SpeechSynthesisUtterance
  const supported = Boolean(speech && Utterance)

  const [reading, setReading] = useState(false)
  const queue = useRef<string[]>([])
  const cancelled = useRef(false)

  const stop = useCallback(() => {
    cancelled.current = true
    queue.current = []
    try {
      speech?.cancel()
    } catch {
      // nothing was speaking
    }
    setReading(false)
  }, [speech])

  // A page turn or leaving the reader must not leave a voice talking.
  useEffect(() => stop, [stop])

  const speak = useCallback(
    (text: string) => {
      if (!supported || !speech || !Utterance) return
      stop()
      const chunks = pageNarration(text)
      if (chunks.length === 0) return

      cancelled.current = false
      queue.current = chunks
      setReading(true)

      const next = () => {
        if (cancelled.current) return
        const chunk = queue.current.shift()
        if (!chunk) {
          setReading(false)
          return
        }
        const utterance = new Utterance(chunk)
        utterance.rate = 0.92 // a touch slower, so a young reader can follow
        utterance.pitch = 1.05
        utterance.onend = next
        utterance.onerror = () => setReading(false)
        speech.speak(utterance)
      }

      next()
    },
    [speech, supported, stop, Utterance],
  )

  return { supported, reading, speak, stop }
}
