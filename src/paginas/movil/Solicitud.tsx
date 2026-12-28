// Un servicio que la central ofrece a todos los móviles: de dónde a dónde, a cuánto queda y cuánto vale.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { HandCoins, Route, ShoppingBag } from 'lucide-react'
import { RADIO_SECTOR_KM, cercania, cuposUsados, desvioKm, impedimentoMovil, recorridoKm, serviciosCercanos, ubicacionVigente } from '../../dominio/consultas'
import type { ResumenServicio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { useRecorridos } from '../../mapa/rutas'
import { lineas, type Marca } from '../../mapa/tipos'
import { Boton, claseBoton } from '../../ui/base'
import { entreTarifas, km as enKm, pesos, tramo } from '../../ui/formato'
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
  const lleva = cuposUsados(db, usuario.id), n = s.destinos.length
  const desvio = desvioKm(db, usuario.id, s)
  const ubicacion = db.moviles.find((m) => m.id === usuario.id)?.ubicacion
  const [intento, setIntento] = useState(0)
  const recorrido = useRecorridos([{ id: s.id, lugares: [s.recogida, ...s.destinos] }].filter(() => !s.sinDestino), intento)[s.id]
  const rutas = lineas(s.id, recorrido)
  const marcas: Marca[] = [
    ...(ubicacion && ubicacionVigente(ubicacion, ahora) ? [{ id: 'yo', tipo: 'yo' as const, lat: ubicacion.lat, lng: ubicacion.lng, texto: 'Tu ubicación' }] : []),
    { id: 'a', tipo: 'recogida', lat: s.recogida.lat, lng: s.recogida.lng, rotulo: 'A', texto: `${s.tipo === 'compra' ? 'Compras' : 'Recoges'} en ${s.tipo === 'compra' ? '' : `${s.negocio}, `}${s.recogida.direccion}` },
    ...(s.sinDestino ? [] : s.destinos).map((x, i): Marca => ({ id: `b${i}`, tipo: 'entrega', lat: x.lat, lng: x.lng, rotulo: n > 1 ? `B${i + 1}` : 'B', texto: `Entregas en el sector ${x.zona}, punto aproximado` })),
  ]
  return (
    <>
      <div className="relative -mx-4 -mt-3 min-h-36 grow basis-0"><Mapa etiqueta="De dónde a dónde" className="absolute! inset-0" marcas={marcas} rutas={rutas} circulos={(s.sinDestino ? [] : s.destinos).map((x) => ({ ...x, radioKm: RADIO_SECTOR_KM }))} sinControles margen={{ top: 12, bottom: 44, left: 48 }} /></div>
      {recorrido === 'sin' && <div className="flex items-center gap-2">
        <p role="status" className="flex-1 text-sm text-ambar-texto">Ruta vial no disponible. Los destinos muestran el sector aproximado.</p>
        <Boton variante="accion" onClick={() => setIntento((n) => n + 1)}>Reintentar</Boton>
      </div>}
      <div className="flex flex-wrap items-end justify-between gap-x-3">
        <p><span className="block text-sm text-suave">{n > 1 ? `Valor de las ${n} entregas` : 'Valor del domicilio'}</span><span className="importe block text-[1.75rem] leading-8">{s.sinDestino ? 'Según la zona' : <>{pesos(s.tarifa)} <span className="text-sm">COP</span></>}</span>{s.sinDestino && <span className="block text-sm text-suave">{entreTarifas(db)} COP</span>}</p>
        {!s.sinDestino && <p className="text-right"><span className="block text-sm text-suave">{n > 1 ? `1 recogida · ${n} entregas` : 'De A hasta B'}</span><span className="block font-semibold tabular-nums leading-7">{typeof recorrido === 'object' ? `${enKm(recorrido.km)} · ${recorrido.minutos} min` : tramo(recorridoKm(s))}</span></p>}
      </div>
      <ol className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <Punta letra="A" className="rounded-[9px] bg-azul-claro text-azul" titulo={s.tipo === 'compra' ? 'Hacer una compra' : s.negocio} detalle={s.recogida.direccion} lejos={!ubicacionVigente(ubicacion, ahora) || s.aRecogidaKm === null ? null : corto(s.aRecogidaKm)} sobre="desde donde estás" />
        <Punta letra="B" className="rounded-full bg-noche text-white" titulo={n > 1 ? `${n} entregas: ${[...new Set(s.destinos.map((x) => x.zona))].join(', ')}` : s.sinDestino ? 'Entrega por definir' : `Sector ${s.destino.zona}`} detalle={s.sinDestino ? 'La anotas tú al recoger' : n > 1 ? 'Las direcciones llegan al asignártelo' : 'La dirección llega al asignártelo'} lejos={null} sobre="" />
      </ol>
      {s.tipo && <p className="flex items-center gap-2 rounded-md bg-naranja-claro px-3 py-2 text-sm font-medium"><ShoppingBag size={18} strokeWidth={1.9} aria-hidden className="shrink-0 text-naranja-texto" /><span>{s.tipo === 'compra' ? `Pagas la compra, hasta ${pesos(s.compra ?? 0)}, y la recuperas al entregar.` : 'Es una vuelta o trámite.'}</span></p>}
      {!!s.cobra && <p className="flex items-center gap-2 rounded-md bg-naranja-claro px-3 py-2 text-sm font-medium"><HandCoins size={18} strokeWidth={1.9} aria-hidden className="shrink-0 text-naranja-texto" /><span>Cobras {pesos(s.cobra)} del producto. El negocio puede pedirte que se los pagues al recoger.</span></p>}
      {lleva > 0 && <p className="flex items-center gap-2 rounded-md bg-azul-claro px-3 py-2 text-sm font-medium text-azul"><Route size={18} strokeWidth={1.9} aria-hidden className="shrink-0" />
        <span>Ya llevas {lleva}.{desvio !== null && (desvio < 0.3 ? ' Este te queda en el camino.' : ` Este te suma unos ${enKm(desvio)}.`)}</span></p>}
    </>
  )
}

function Tarjeta({ s, total }: { s: ResumenServicio; total: number }) {
  const { db, usuario } = useCuenta()
  const porDecidir = usePorDecidir()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  const pasar = () => dejarPasar(usuario.id, [s])
  return (
    <dialog ref={ref} aria-labelledby="solicitud" onCancel={(e) => { e.preventDefault(); pasar() }}
      className="mx-0 mb-0 mt-auto max-h-[92dvh] w-full max-w-none animate-hoja flex-col overflow-hidden rounded-t-xl bg-white pb-[env(safe-area-inset-bottom)] shadow-hoja open:flex lg:m-auto lg:w-[30rem] lg:animate-modal lg:rounded-lg">
      <header className="flex min-h-13 shrink-0 items-center gap-2 px-4">
        <h2 id="solicitud" className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">Nuevo servicio <span className="text-sm font-medium tracking-normal text-suave">{s.codigo}</span></h2>
        {total > 1 && <Link to="/disponibles" onClick={() => dejarPasar(usuario.id, porDecidir)} className="flex min-h-11 items-center text-sm font-semibold text-azul">Ver los {total}</Link>}
      </header>
      <div className="min-h-0 overflow-y-auto px-4 pb-4">
        <p className="text-sm text-suave">Recogida · {s.tipo === 'compra' ? 'Compra' : s.negocio}</p>
        <p className="font-semibold">{s.recogida.direccion}</p>
        <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3">{s.sinDestino ? <span className="font-semibold">Entrega por definir · {entreTarifas(db)}</span> : <span className="importe text-2xl">{pesos(s.tarifa)} COP</span>}{s.destinos.length > 1 && <span className="font-semibold">1 recogida · {s.destinos.length} entregas</span>}</p>
        {s.tipo && <p className="text-sm text-suave">{s.tipo === 'compra' ? `Pagas la compra, hasta ${pesos(s.compra ?? 0)}, y la recuperas al entregar.` : 'Es una vuelta o trámite.'}</p>}
        {!!s.cobra && <p className="text-sm text-suave">Cobras {pesos(s.cobra)} del producto. El negocio puede pedirte que se los pagues al recoger.</p>}
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-borde px-4 py-3 *:min-h-13">
        <Boton variante="secundario" className="min-w-0 flex-1 px-2! text-base!" onClick={pasar}>Pasar</Boton>
        <Link className={`${claseBoton()} min-w-0 flex-[2.5] px-2! text-base!`} to={`/disponible/${s.id}`} onClick={pasar}>Ver ruta</Link>
      </footer>
    </dialog>
  )
}

/** La tarjeta solo sube en estas pantallas, nunca en medio de una entrega o un formulario. */
const DONDE = ['/', '/servicios', '/ruta']
/** La tarjeta complementa el aviso hablado compartido por todos los perfiles. */
export function AlertaSolicitudes() {
  const { enMarcha } = useGps()
  const { pathname } = useLocation()
  const lista = usePorDecidir()

  if (!lista[0] || enMarcha || !DONDE.includes(pathname)) return null
  return <Tarjeta key={lista[0].id} s={lista[0]} total={lista.length} />
}
