// Dictado con el reconocimiento de voz del navegador. Aquí solo se obtiene el texto;
// `dominio/mensaje.ts` lo entiende.
import { useEffect, useRef, useState } from 'react'
import { unirDictado } from '../dominio/mensaje'

// El reconocimiento de voz del navegador aún no está en los tipos de TypeScript.
interface Resultado { isFinal: boolean; 0: { transcript: string } }
interface Reconocedor {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((e: { results: ArrayLike<Resultado> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
const ventana = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor }
const Voz = ventana.SpeechRecognition ?? ventana.webkitSpeechRecognition
export const hayVoz = !!Voz
const FALLOS: Record<string, string> = {
  'not-allowed': 'Sin permiso para el micrófono. Actívalo en el navegador o usa el de tu teclado.',
  'service-not-allowed': 'El dictado no funciona aquí. Usa el micrófono de tu teclado.',
  'audio-capture': 'No encontramos un micrófono en este equipo.',
  'no-speech': 'No se oyó nada. Acércate al micrófono y toca de nuevo.',
  network: 'El dictado necesita internet. Escribe el pedido.',
}
const NO_FUNCIONA = 'El dictado no funciona aquí. Usa el micrófono de tu teclado.'

/** `pulso` cambia cada vez que se reconoce voz: con él se mueven las ondas. */
export function useDictado(inicial = '') {
  const [texto, ponerTexto] = useState(inicial)
  const [oyendo, setOyendo] = useState(false)
  const [aviso, setAviso] = useState('')
  const [segundos, setSegundos] = useState(0)
  const [pulso, setPulso] = useState(0)
  const voz = useRef<Reconocedor | null>(null)
  const actual = useRef(texto)
  actual.current = texto

  const soltar = () => { const v = voz.current; voz.current = null; if (v) { v.onend = v.onresult = v.onerror = null; v.abort() } }
  useEffect(() => soltar, [])
  useEffect(() => { if (!oyendo) return; const i = setInterval(() => setSegundos((s) => s + 1), 1000); return () => clearInterval(i) }, [oyendo])

  function tramo() {
    const v = new Voz!()
    const previo = actual.current.trim()
    let fallo = false, oyo = false
    v.lang = 'es-CO'
    v.interimResults = true
    // En Android el modo continuo repite frases: se dicta por tramos que se encadenan solos.
    v.continuous = !/android/i.test(navigator.userAgent)
    v.onresult = (e) => { oyo = true; const t = unirDictado([previo, ...Array.from(e.results, (r) => r[0].transcript)]); actual.current = t; ponerTexto(t); setPulso((n) => n + 1) }
    v.onerror = (e) => { if (e.error !== 'aborted') { fallo = true; setAviso(FALLOS[e.error] ?? NO_FUNCIONA) } }
    v.onend = () => { if (voz.current !== v) return; voz.current = null; if (!fallo && oyo) { try { tramo(); return } catch { /* se detiene */ } } setOyendo(false) }
    v.start()
    voz.current = v
  }
  function empezar() {
    if (voz.current || !Voz) return
    setAviso('')
    try { tramo(); setOyendo(true) } catch { voz.current = null; setAviso(NO_FUNCIONA) }
  }
  const pausar = () => { soltar(); setOyendo(false) }
  return {
    texto, oyendo, aviso, segundos, pulso, empezar, pausar,
    /** Al escribir se deja de escuchar, para que no se mezclen. */
    escribir: (t: string) => { if (voz.current) pausar(); ponerTexto(t) },
    repetir: () => { pausar(); actual.current = ''; ponerTexto(''); setSegundos(0); empezar() },
  }
}
