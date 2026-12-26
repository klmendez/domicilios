// Dictar o pegar un pedido. Aquí solo se obtiene el texto; `dominio/mensaje.ts` lo entiende.
import { ClipboardPaste, Mic, Sparkles, Square } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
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
const FALLOS: Record<string, string> = {
  'not-allowed': 'No hay permiso para usar el micrófono. Actívalo en el navegador o usa el micrófono de tu teclado.',
  'audio-capture': 'No encontramos un micrófono en este equipo.',
  'no-speech': 'No se oyó nada. Inténtalo de nuevo, más cerca del micrófono.',
  network: 'El dictado necesita internet. Escribe o pega el pedido.',
}

export function EntradaRapida({ alLeer, inicial = '', className = '' }: { alLeer: (texto: string) => void; inicial?: string; className?: string }) {
  const id = useId()
  const [texto, setTexto] = useState(inicial)
  const [oyendo, setOyendo] = useState(false)
  const [aviso, setAviso] = useState('')
  const voz = useRef<Reconocedor | null>(null)
  const actual = useRef(texto)
  actual.current = texto
  const leer = useRef(alLeer)
  leer.current = alLeer
  useEffect(() => () => { const v = voz.current; if (v) { v.onend = v.onresult = v.onerror = null; v.abort() } }, [])

  function dictar() {
    if (voz.current) { voz.current.stop(); return }
    if (!Voz) return
    const v = new Voz()
    const previo = actual.current.trim()
    let huboError = false
    v.lang = 'es-CO'
    v.interimResults = true
    // En Android el modo continuo repite frases: se dicta por tramos y se puede volver a tocar para seguir.
    v.continuous = !/android/i.test(navigator.userAgent)
    v.onresult = (e) => { const t = unirDictado([previo, ...Array.from(e.results, (r) => r[0].transcript)]); actual.current = t; setTexto(t) }
    v.onerror = (e) => { if (e.error !== 'aborted') { huboError = true; setAviso(FALLOS[e.error] ?? 'El dictado no funciona aquí. Usa el micrófono de tu teclado.') } }
    v.onend = () => { voz.current = null; setOyendo(false); if (!huboError && actual.current.trim() !== previo) leer.current(actual.current) }
    setAviso('')
    try { v.start(); voz.current = v; setOyendo(true) } catch { setAviso('El dictado no funciona aquí. Usa el micrófono de tu teclado.') }
  }
  async function pegar() {
    try {
      const t = (await navigator.clipboard.readText()).trim()
      if (!t) return setAviso('No hay nada copiado. Copia primero el mensaje.')
      setAviso(''); setTexto(t.slice(0, 4000)); leer.current(t.slice(0, 4000))
    } catch { setAviso('Mantén pulsado el cuadro y elige Pegar.') }
  }

  const boton = 'inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3.5 text-sm font-semibold transition-[background-color,scale] duration-120 active:scale-[0.97] focus-visible:outline-white'
  return (
    <section aria-label="Pedido rápido" className={`min-w-0 bg-noche p-4 text-white sm:rounded-lg sm:p-5 ${className}`}>
      <label htmlFor={id} className="block text-lg font-semibold leading-6">Dilo o pega el mensaje del cliente</label>
      <p className="mb-3 mt-0.5 text-sm text-white/75">Llenamos el pedido y tú lo revisas antes de enviarlo.</p>
      <textarea id={id} rows={3} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} aria-describedby={`${id}-e`}
        placeholder="Una torta para Laura, 310 555 1234, Calle 5 # 6-20, cobrar 45 mil"
        onPaste={(e) => { const campo = e.currentTarget; const pegado = e.clipboardData.getData('text'); if (pegado.trim().length > 12) setTimeout(() => leer.current(campo.value)) }}
        className="block w-full resize-y rounded-md border-0 bg-white px-3 py-2.5 text-base text-tinta outline-none placeholder:text-suave focus:shadow-[0_0_0_3px_rgb(255_138_31/0.7)] lg:text-sm" />
      <div className="mt-3 flex flex-wrap gap-2">
        {Voz && (
          <button type="button" aria-pressed={oyendo} onClick={dictar} className={`${boton} max-sm:grow ${oyendo ? 'bg-white text-rojo-texto' : 'bg-naranja text-noche hover:bg-[#ff9d44]'}`}>
            {oyendo ? <Square size={16} fill="currentColor" aria-hidden /> : <Mic size={18} aria-hidden />}{oyendo ? 'Terminar' : 'Dictar'}
          </button>
        )}
        {'clipboard' in navigator && <button type="button" onClick={pegar} className={`${boton} max-sm:grow bg-white/12 hover:bg-white/20`}><ClipboardPaste size={18} aria-hidden />Pegar</button>}
        <button type="button" disabled={!texto.trim() || oyendo} onClick={() => alLeer(texto)} className={`${boton} bg-white/12 hover:bg-white/20 disabled:opacity-50 max-sm:w-full max-sm:disabled:hidden sm:ml-auto`}><Sparkles size={18} aria-hidden />Llenar el pedido</button>
      </div>
      <p id={`${id}-e`} role="status" className="mt-2.5 text-xs text-white/75">
        {aviso ? <span className="text-sm font-medium text-[#ffd0a3]">{aviso}</span> : oyendo ? <span className="text-sm font-medium text-white">Te escuchamos. Di quién recibe, el teléfono, la dirección, qué lleva y cuánto cobrar.</span>
          : Voz ? 'Al dictar, tu navegador convierte la voz en texto y puede enviarla a su propio servicio.' : 'Para dictar, usa el micrófono de tu teclado.'}
      </p>
    </section>
  )
}
