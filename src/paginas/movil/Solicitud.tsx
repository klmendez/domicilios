// Un servicio que la central ofrece a todos los móviles: de dónde a dónde, a cuánto queda y cuánto vale.
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Route } from 'lucide-react'
import { RADIO_SECTOR_KM, cercania, desvioKm, impedimentoMovil, serviciosActivos, serviciosCercanos } from '../../dominio/consultas'
import type { ResumenServicio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import { Boton } from '../../ui/base'
import { km as enKm, pesos, tramo } from '../../ui/formato'
import { sonar } from '../../ui/sonido'
import { useGps } from './gps'

// ------------------------------------------------- Las que la persona dejó pasar
const CLAVE = 'domi-pasados'
const oyentes = new Set<() => void>()
const leer = () => localStorage.getItem(CLAVE) ?? ''
// Con la tarifa: si el servicio vuelve con otro precio, se ofrece de nuevo.
const llave = (usuarioId: string, s: ResumenServicio) => `${usuarioId}:${s.id}:${s.tarifa}`
function dejarPasar(usuarioId: string, lista: ResumenServicio[]) {
  localStorage.setItem(CLAVE, [...leer().split(' ').filter(Boolean), ...lista.map((s) => llave(usuarioId, s))].slice(-200).join(' '))
  oyentes.forEach((f) => f())
}
/** Servicios a los que puede ofrecerse y sobre los que aún no decide, del más cercano al más lejano. */
export function usePorDecidir() {
  const { db, usuario, ahora } = useCuenta()
  const pasados = useSyncExternalStore((f) => { oyentes.add(f); return () => oyentes.delete(f) }, leer).split(' ')
  if (impedimentoMovil(db, db.moviles.find((x) => x.id === usuario.id)!, ahora)) return []
  return serviciosCercanos(db, usuario).filter((s) => !s.ofertado && !pasados.includes(llave(usuario.id, s)))
}

// ------------------------------------------------------------------- Tarjeta
const Punta = ({ letra, className, titulo, detalle, lejos, sobre }: { letra: string; className: string; titulo: string; detalle: string; lejos: string | null; sobre: string }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-1">
    <span aria-hidden className={`grid size-8 shrink-0 place-items-center text-sm font-bold ${className}`}>{letra}</span>
    <span className="min-w-0 flex-[1_1_8rem]"><span className="block truncate font-semibold">{titulo}</span><span className="block truncate text-sm text-suave">{detalle}</span></span>
    {lejos && <span className="ml-auto shrink-0 text-right"><span className="block text-sm font-semibold tabular-nums">{lejos}</span><span className="block text-xs text-suave">{sobre}</span></span>}
  </li>
)
const corto = (recta: number) => (recta < 0.05 ? 'Muy cerca' : `${enKm(cercania(recta).km)} · ${cercania(recta).minutos} min`)

/** Lo que hay que saber para decidir. De la entrega solo se muestra el sector: la dirección llega al asignarse. */
export function DatosSolicitud({ s }: { s: ResumenServicio }) {
  const { db, usuario, ahora } = useCuenta()
  const lleva = serviciosActivos(db, usuario.id).length
  const desvio = desvioKm(db, usuario.id, s)
  const yo = marcaMovil(db, db.moviles.find((m) => m.id === usuario.id)!, ahora)
  const marcas: Marca[] = [
    ...(yo ? [{ ...yo, rotulo: 'Tú' }] : []),
    { id: 'a', tipo: 'recogida', lat: s.recogida.lat, lng: s.recogida.lng, rotulo: 'A', texto: `Recoges en ${s.negocio}, ${s.recogida.direccion}` },
    { id: 'b', tipo: 'entrega', lat: s.destino.lat, lng: s.destino.lng, rotulo: 'B', texto: `Entregas en el sector ${s.destino.zona}, punto aproximado` },
  ]
  return (
    <>
      <div className="relative -mx-4 -mt-3 min-h-36 grow basis-0"><Mapa etiqueta="De dónde a dónde" className="absolute! inset-0" marcas={marcas} circulos={[{ ...s.destino, radioKm: RADIO_SECTOR_KM }]} sinControles margen={{ top: 12, bottom: 44, left: 48 }} /></div>
      <div className="flex flex-wrap items-end justify-between gap-x-3">
        <p><span className="block text-sm text-suave">Valor del domicilio</span><span className="importe block text-[1.75rem] leading-8">{pesos(s.tarifa)}</span></p>
        <p className="text-right"><span className="block text-sm text-suave">De A hasta B</span><span className="block font-semibold tabular-nums leading-7">{tramo(s.distanciaKm)}</span></p>
      </div>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <Punta letra="A" className="rounded-[9px] bg-azul-claro text-azul" titulo={s.negocio} detalle={s.recogida.direccion} lejos={s.aRecogidaKm === null ? null : corto(s.aRecogidaKm)} sobre="desde donde estás" />
        <Punta letra="B" className="rounded-full bg-noche text-white" titulo={`Sector ${s.destino.zona}`} detalle="La dirección llega al asignártelo" lejos={null} sobre="" />
      </ol>
      {lleva > 0 && <p className="flex items-center gap-2 rounded-md bg-azul-claro px-3 py-2 text-sm font-medium text-azul"><Route size={18} strokeWidth={1.9} aria-hidden className="shrink-0" />
        <span>Ya llevas {lleva}.{desvio !== null && (desvio < 0.3 ? ' Este te queda en el camino.' : ` Este te suma unos ${enKm(desvio)}.`)}</span></p>}
    </>
  )
}

function Tarjeta({ s, total }: { s: ResumenServicio; total: number }) {
  const { usuario, hacer } = useCuenta()
  const porDecidir = usePorDecidir()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  const pasar = () => dejarPasar(usuario.id, [s])
  return (
    <dialog ref={ref} aria-labelledby="solicitud" onCancel={(e) => { e.preventDefault(); pasar() }}
      className="mx-0 mb-0 mt-auto h-[min(92dvh,42rem)] max-h-none w-full max-w-none animate-hoja flex-col overflow-hidden rounded-t-xl bg-white pb-[env(safe-area-inset-bottom)] shadow-hoja open:flex lg:m-auto lg:w-[30rem] lg:animate-modal lg:rounded-lg">
      <header className="flex min-h-13 shrink-0 items-center gap-2 px-4">
        <h2 id="solicitud" className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">Nuevo servicio <span className="text-sm font-medium tracking-normal text-suave">{s.codigo}</span></h2>
        {total > 1 && <Link to="/disponibles" onClick={() => dejarPasar(usuario.id, porDecidir)} className="flex min-h-11 items-center text-sm font-semibold text-azul">Ver los {total}</Link>}
      </header>
      <div className="dialogo-cuerpo min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-3"><div className="flex min-h-full flex-col gap-3">
        <DatosSolicitud s={s} />
      </div></div>
      <footer className="flex shrink-0 gap-2 border-t border-borde px-4 py-3 *:min-h-13">
        <Boton variante="secundario" className="min-w-0 flex-1 px-2! text-base!" onClick={pasar}>Pasar</Boton>
        <Boton className="min-w-0 flex-[2.5] px-2! text-base!" onClick={() => hacer('ofertar', { domicilioId: s.id }, 'Te ofreciste. La central decide y te avisamos.')}>Me ofrezco</Boton>
      </footer>
    </dialog>
  )
}

/** La tarjeta solo sube en estas pantallas, nunca en medio de una entrega o un formulario. */
const DONDE = ['/', '/servicios', '/ruta']
/** Vive mientras el domiciliario tiene la aplicación abierta: suena, vibra y muestra lo nuevo. */
export function AlertaSolicitudes() {
  const { db, usuario, avisar } = useCuenta()
  const { enMarcha } = useGps()
  const { pathname } = useLocation()
  const lista = usePorDecidir()

  const vistas = useRef(new Set<string>())
  const nuevas = lista.filter((s) => !vistas.current.has(s.id)).map((s) => s.id).join()
  useEffect(() => {
    if (!nuevas) return
    nuevas.split(',').forEach((id) => vistas.current.add(id))
    sonar('nuevo')
  }, [nuevas])

  // Lo que decide la central también suena y se ve en cualquier pantalla.
  const mias = db.notificaciones.filter((n) => n.para === usuario.id)
  const leidas = useRef<Set<string> | null>(null)
  useEffect(() => {
    leidas.current ??= new Set(mias.map((n) => n.id))
    for (const n of mias) {
      if (leidas.current.has(n.id)) continue
      leidas.current.add(n.id)
      if (n.leida || n.texto.startsWith('Nuevo servicio disponible')) continue
      const asignado = n.texto.startsWith('Te asignaron')
      sonar(asignado ? 'bien' : 'aviso')
      avisar(n.texto, asignado ? 'ok' : 'info')
    }
  }, [mias.length, mias.at(-1)?.id])

  if (!lista[0] || enMarcha || !DONDE.includes(pathname)) return null
  return <Tarjeta key={lista[0].id} s={lista[0]} total={lista.length} />
}
