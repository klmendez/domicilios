import { useCallback, useEffect, useState } from 'react'
import { vistaPublica, type VistaPublica } from '../dominio/consultas'
import { conServidor, leerSeguimiento, SinRespuesta } from './servidor'
import { useSesion } from './sesion'

const INTERVALO = 8000

/** Lo que ve el destinatario con su enlace. `undefined` mientras llega la primera respuesta. */
export function useSeguimiento(token: string): { v: VistaPublica | null | undefined; conectado: boolean; actualizar: () => void } {
  const { db, ahora, enLinea } = useSesion()
  const [v, setV] = useState<VistaPublica | null>()
  const [conectado, setConectado] = useState(true)
  const actualizar = useCallback(async () => {
    if (!conServidor) return
    try { setV(await leerSeguimiento(token)); setConectado(true) } catch (e) { if (!(e instanceof SinRespuesta)) console.error(e); setConectado(false) }
  }, [token])
  useEffect(() => {
    if (!conServidor) return
    void actualizar()
    const leerSiSeVe = () => { if (!document.hidden) void actualizar() }
    const i = setInterval(leerSiSeVe, INTERVALO)
    document.addEventListener('visibilitychange', leerSiSeVe)
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', leerSiSeVe) }
  }, [actualizar])
  return conServidor ? { v, conectado, actualizar } : { v: vistaPublica(db, token, ahora), conectado: enLinea, actualizar }
}
