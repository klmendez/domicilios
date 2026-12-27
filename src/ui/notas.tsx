// Oír notas de voz: solo suena una a la vez.
import { LoaderCircle, Mic, Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { nombreMovil } from '../dominio/consultas'
import type { NotaVoz } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { conServidor, verNota } from '../datos/servidor'
import { hace } from './formato'

export const duracion = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

let callar: (() => void) | null = null
/** `traer` se llama una sola vez, al tocar por primera vez. */
export function useSonido(traer: () => Promise<string | null | undefined>, alSonar?: () => void) {
  const [estado, setEstado] = useState<'quieta' | 'cargando' | 'sonando'>('quieta')
  const [aviso, setAviso] = useState('')
  const audio = useRef<HTMLAudioElement | null>(null)
  const alto = useRef(() => { audio.current?.pause(); setEstado('quieta') }).current
  useEffect(() => () => { audio.current?.pause(); if (callar === alto) callar = null }, [])
  async function tocar() {
    if (estado === 'cargando') return
    if (estado === 'sonando') return alto()
    if (callar !== alto) callar?.()
    callar = alto
    setAviso('')
    // Se crea dentro del toque: los iPhone no dejan sonar un audio que nació después.
    const a = (audio.current ??= new Audio())
    try {
      if (!a.src) {
        setEstado('cargando')
        const datos = await traer()
        if (!datos) { setEstado('quieta'); return setAviso('Esta nota ya no está disponible.') }
        a.src = datos
      }
      if (callar !== alto) return setEstado('quieta')
      a.onended = () => setEstado('quieta')
      await a.play()
      setEstado('sonando')
      alSonar?.()
    } catch (e) {
      setEstado('quieta')
      const nombre = (e as Error).name
      if (nombre === 'AbortError') return
      setAviso(nombre === 'NotAllowedError' ? 'Ya está lista: toca otra vez para oírla.' : nombre === 'NotSupportedError' ? 'Este equipo no puede reproducir la nota.' : 'No se pudo abrir la nota. Inténtalo de nuevo.')
    }
  }
  return { estado, aviso, tocar }
}

/** Un renglón que se oye ahí mismo. Con `enlace`, el texto lleva al pedido. */
export function FilaNota({ nota, enlace }: { nota: NotaVoz; enlace?: string }) {
  const { db, ahora, hacer } = useCuenta()
  const { estado, aviso, tocar } = useSonido(async () => (conServidor ? verNota(nota.id) : nota.audio), () => { if (!nota.oida) void hacer('oirNota', { notaId: nota.id }) })
  const quien = nombreMovil(db, nota.movilId), codigo = db.domicilios.find((d) => d.id === nota.domicilioId)?.codigo
  const Icono = estado === 'cargando' ? LoaderCircle : estado === 'sonando' ? Pause : Play
  const texto = <>
    <span className="flex items-center gap-1.5 font-semibold"><Mic size={16} strokeWidth={2} aria-hidden className="shrink-0 text-suave" /><span className="truncate">{quien}{codigo && enlace ? ` · ${codigo}` : ''}</span>{!nota.oida && <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-naranja" />}</span>
    <span className="block truncate text-sm text-suave">{aviso || `${duracion(nota.segundos)} · ${hace(nota.fecha, ahora)}${nota.oida ? '' : ' · sin oír'}`}</span>
  </>
  return (
    <div data-nota className="flex min-h-16 items-center gap-3">
      <button type="button" onClick={tocar} aria-label={`${estado === 'sonando' ? 'Pausar' : 'Oír'} la nota de ${quien}`} className={`grid size-11 shrink-0 place-items-center rounded-full transition-[background-color,scale] duration-150 active:scale-95 ${estado === 'sonando' ? 'bg-azul text-white' : 'bg-azul-claro text-azul'}`}><Icono size={20} strokeWidth={2} aria-hidden className={estado === 'cargando' ? 'animate-spin' : ''} /></button>
      {enlace ? <Link to={enlace} className="min-w-0 flex-1 py-2">{texto}</Link> : <div className="min-w-0 flex-1" role={aviso ? 'alert' : undefined}>{texto}</div>}
    </div>
  )
}
