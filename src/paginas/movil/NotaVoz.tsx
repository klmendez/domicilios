import { Mic, Pause, Play, RotateCcw, Send, Square } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { SEGUNDOS_NOTA, notasDeVoz } from '../../dominio/consultas'
import type { Domicilio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Nota } from '../../ui/base'
import { hace } from '../../ui/formato'
import { hayGrabadora, useGrabadora, type Grabacion } from '../../ui/grabadora'
import { duracion, useSonido } from '../../ui/notas'
import { Ondas } from '../../ui/Ondas'
import { Acciones, Pantalla } from '../../ui/pantalla'
import { useGps } from './gps'
import { AvisoMarcha } from './piezas'

/** Le habla a la central, sobre un servicio o en general. */
export function PantallaNota({ d }: { d?: Domicilio }) {
  const { db, usuario, ahora, hacer } = useCuenta()
  const { enMarcha } = useGps()
  const navegar = useNavigate()
  const g = useGrabadora()
  const volver = d ? `/domicilio/${d.id}` : '/avisos'
  const grabando = g.estado === 'grabando', grabada = g.estado === 'grabada'
  const ultima = notasDeVoz(db, usuario, d?.id)[0]
  async function enviar() {
    const nota = g.nota ?? (await g.parar())
    if (nota && (await hacer('enviarNota', { ...nota, domicilioId: d?.id }, 'La central recibió tu nota.'))) navegar(volver, { replace: true })
  }
  return (
    <Pantalla titulo={d ? `Nota de ${d.codigo}` : 'Nota de voz'} volver={volver} ancho="forma"
      pie={<div className="grid gap-2">{enMarcha && !grabando && <AvisoMarcha />}<Acciones><Boton icono={Send} disabled={!(grabada || (grabando && g.segundos >= 1))} onClick={enviar}>Enviar a la central</Boton></Acciones></div>}>
      <div className="flex flex-col items-center gap-1 text-center">
        <p role="status" className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-sm font-semibold ${grabando ? 'bg-naranja-claro text-naranja-texto' : 'bg-[#eaeef4] text-[#505c70]'}`}><span aria-hidden className={`size-2 rounded-full ${grabando ? 'bg-naranja' : 'bg-control'}`} />{grabando ? 'Grabando' : grabada ? 'Lista para enviar' : 'Sin grabar'}</p>
        <h2 className="mt-1 text-[1.375rem] font-bold leading-7 tracking-tight">{grabando ? 'Te escuchamos' : grabada ? 'Óyela o envíala' : 'Toca para hablar'}</h2>
        <p className="tabular-nums text-suave" aria-label="Duración">{duracion(g.segundos)} de {duracion(SEGUNDOS_NOTA)}</p>
      </div>
      {hayGrabadora ? (
        <div className="flex min-h-26 max-h-52 grow basis-0 items-center justify-center gap-4">
          <Ondas activa={grabando} pulso={g.pulso} />
          {grabada && g.nota ? <Escuchar key={g.nota.audio.length} nota={g.nota} /> : (
            <button type="button" disabled={(enMarcha && !grabando) || g.estado === 'pidiendo'} onClick={grabando ? g.parar : g.empezar} aria-label={grabando ? 'Terminar de grabar' : 'Grabar'} aria-pressed={grabando}
              className={`${REDONDO} ${grabando ? 'bg-azul shadow-[0_0_0_10px_rgb(21_83_183/0.12),0_0_0_20px_rgb(21_83_183/0.06)]' : 'bg-azul disabled:bg-control'}`}>{grabando ? <Square size={34} fill="currentColor" strokeWidth={0} aria-hidden /> : <Mic size={40} strokeWidth={1.8} aria-hidden />}</button>
          )}
          <Ondas activa={grabando} pulso={g.pulso} espejo />
        </div>
      ) : <Nota tono="ambar">Este navegador no puede grabar notas de voz. Abre DOMI en Chrome o Safari.</Nota>}
      {grabada && <Boton variante="secundario" icono={RotateCcw} disabled={enMarcha} onClick={g.empezar}>Grabar de nuevo</Boton>}
      {g.aviso && <p role="alert" className="text-center text-sm font-medium text-rojo-texto">{g.aviso}</p>}
      {ultima && !grabando && !grabada && <p className="text-center text-sm text-suave">Enviaste una {hace(ultima.fecha, ahora)}. {ultima.oida ? 'La central ya la oyó.' : 'La central aún no la ha oído.'}</p>}
      <p className="text-center text-xs text-suave">Solo la oye la central. Se borra a los 30 días.</p>
    </Pantalla>
  )
}
const REDONDO = 'grid size-24 shrink-0 place-items-center rounded-full text-white transition-[background-color,box-shadow,scale] duration-250 active:scale-95'
function Escuchar({ nota }: { nota: Grabacion }) {
  const { estado, tocar } = useSonido(async () => nota.audio)
  return <button type="button" onClick={tocar} aria-label={estado === 'sonando' ? 'Pausar mi nota' : 'Oír mi nota'} className={`${REDONDO} bg-azul`}>{estado === 'sonando' ? <Pause size={40} strokeWidth={1.8} aria-hidden /> : <Play size={40} strokeWidth={1.8} aria-hidden className="translate-x-0.5" />}</button>
}
