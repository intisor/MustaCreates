import { useEffect, useRef, useState } from 'react'

type RecognitionResult = ArrayLike<{ transcript: string }> & { isFinal: boolean }

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type RecognitionCtor = new () => Recognition

type SpeechWindow = Window & {
  SpeechRecognition?: RecognitionCtor
  webkitSpeechRecognition?: RecognitionCtor
}

export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  const handler = useRef(onText)
  handler.current = onText

  const speechWindow = window as SpeechWindow
  const Ctor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
  const supported = Boolean(Ctor)

  useEffect(
    () => () => {
      try {
        recognition.current?.stop()
      } catch {
        // already stopped
      }
    },
    [],
  )

  const toggle = () => {
    if (listening) {
      try {
        recognition.current?.stop()
      } catch {
        // already stopped
      }
      setListening(false)
      return
    }
    if (!Ctor) return
    const instance = new Ctor()
    instance.lang = 'en-GB'
    instance.continuous = true
    instance.interimResults = false
    instance.onresult = (event) => {
      let transcript = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        if (result.isFinal) transcript += result[0].transcript
      }
      const text = transcript.trim()
      if (text) handler.current(text)
    }
    instance.onerror = () => setListening(false)
    instance.onend = () => setListening(false)
    try {
      instance.start()
      recognition.current = instance
      setListening(true)
    } catch {
      setListening(false)
    }
  }

  return { supported, listening, toggle }
}
