// Graba notas de voz cortas con el micrófono. El micrófono se suelta apenas termina.
import { useEffect, useRef, useState } from 'react'
import { SEGUNDOS_NOTA } from '../dominio/consultas'

// Primero el formato que reproducen todos los equipos, incluidos los iPhone.
const FORMATOS = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
export const hayGrabadora = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
export interface Grabacion { audio: string; segundos: number }

const aTexto = (b: Blob, tipo: string) => new Promise<string>((listo, falla) => {
  const l = new FileReader()
  l.onload = () => listo(`data:${tipo.split(';')[0]};base64,${String(l.result).split('base64,')[1] ?? ''}`)
  l.onerror = () => falla(l.error)
  l.readAsDataURL(b)
})

export function useGrabadora() {
  const [estado, setEstado] = useState<'lista' | 'pidiendo' | 'grabando' | 'grabada'>('lista')
  const [segundos, setSegundos] = useState(0)
  const [pulso, setPulso] = useState(0)
  const [aviso, setAviso] = useState('')
  const [nota, setNota] = useState<Grabacion | null>(null)
  const actual = useRef<{ parar: () => Promise<Grabacion | null>; soltar: () => void } | null>(null)
  const montada = useRef(true)
  useEffect(() => { montada.current = true; return () => { montada.current = false; actual.current?.soltar(); actual.current = null } }, [])

  async function empezar() {
    if (actual.current || estado === 'pidiendo') return
    setAviso(''); setNota(null); setSegundos(0); setPulso(0); setEstado('pidiendo')
    let pista: MediaStream
    try { pista = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch (e) {
      if (!montada.current) return
      setEstado('lista')
      return setAviso((e as DOMException).name === 'NotAllowedError' ? 'Sin permiso para el micrófono. Actívalo en los ajustes del navegador.' : 'No encontramos un micrófono libre en este equipo.')
    }
    const apagar = () => pista.getTracks().forEach((t) => t.stop())
    if (!montada.current) return apagar()
    let grabadora: MediaRecorder
    try { grabadora = new MediaRecorder(pista, { mimeType: FORMATOS.find((f) => MediaRecorder.isTypeSupported(f)), audioBitsPerSecond: 32_000 }) } catch {
      apagar(); setEstado('lista')
      return setAviso('Este navegador no puede grabar notas de voz.')
    }
    const partes: Blob[] = []
    grabadora.ondataavailable = (e) => { if (e.data.size) partes.push(e.data) }
    // Las ondas siguen el volumen real de la voz.
    const contexto = new AudioContext(), oido = contexto.createAnalyser()
    contexto.createMediaStreamSource(pista).connect(oido)
    const muestra = new Uint8Array(oido.fftSize)
    const desde = performance.now()
    const van = () => (performance.now() - desde) / 1000
    const reloj = setInterval(() => {
      setSegundos(Math.min(SEGUNDOS_NOTA, Math.floor(van())))
      oido.getByteTimeDomainData(muestra)
      if (muestra.some((x) => Math.abs(x - 128) > 8)) setPulso((n) => n + 1)
      if (van() >= SEGUNDOS_NOTA) void parar()
    }, 300)
    const cerrar = () => { clearInterval(reloj); apagar(); void contexto.close().catch(() => {}) }
    let fin: Promise<Grabacion | null> | undefined
    const parar = () => (fin ??= (async () => {
      const duro = Math.min(SEGUNDOS_NOTA, Math.round(van()))
      if (grabadora.state !== 'inactive') await new Promise<void>((r) => { grabadora.onstop = () => r(); grabadora.stop() })
      cerrar()
      actual.current = null
      const hecha = duro >= 1 && partes.length ? { audio: await aTexto(new Blob(partes), grabadora.mimeType || partes[0].type), segundos: duro } : null
      if (montada.current) { setNota(hecha); setSegundos(hecha?.segundos ?? 0); setEstado(hecha ? 'grabada' : 'lista'); if (!hecha) setAviso('La nota quedó muy corta. Graba de nuevo.') }
      return hecha
    })())
    // Si otra aplicación toma el micrófono, se conserva lo que alcanzó a grabar.
    pista.getAudioTracks()[0].onended = () => void parar()
    actual.current = { parar, soltar: () => { grabadora.ondataavailable = null; if (grabadora.state !== 'inactive') grabadora.stop(); cerrar() } }
    grabadora.start(1000)
    setEstado('grabando')
  }
  return { estado, segundos, pulso, aviso, nota, empezar, parar: async () => (await actual.current?.parar()) ?? null }
}
