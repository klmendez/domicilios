// Lo que ve quien recibe, con su enlace. Sin registro, sin menú y sin datos de otros pedidos.
import { Check, CircleCheck, CircleHelp, KeyRound, Link2Off, ListChecks, Phone, Wallet } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { anunciar, detenerAvisos } from '../ui/sonido'
import { Link, Navigate, Route, Routes, useParams } from 'react-router-dom'
import { ubicacionVigente, type VistaPublica } from '../dominio/consultas'
import type { EstadoDomicilio } from '../dominio/tipos'
import { useSeguimiento } from '../datos/seguimiento'
import { conServidor } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import type { Marca as MarcaMapa } from '../mapa/tipos'
import { PantallaEstado } from '../ui/Armazon'
import { Boton, Nota, claseBoton, useEscritorio } from '../ui/base'
import { fechaHora, hace, pesos } from '../ui/formato'
import { ConCabecera } from '../ui/cabecera'
import { ICONO } from '../ui/iconos'
import { Acciones, Exito, Fila, Filas, Pantalla, Redondo } from '../ui/pantalla'
import { Progreso } from '../ui/Trayecto'

const TITULAR: Partial<Record<EstadoDomicilio, string>> = {
  aceptado: 'Buscamos quién lo lleve', cotizado: 'Estamos preparando tu pedido', solicitado: 'Estamos preparando tu pedido', asignado: 'Van a recoger tu pedido',
  recogido: 'Tu pedido va en camino', entregado: 'Pedido entregado', cancelado: 'Este pedido se canceló', novedad: 'Tu entrega tuvo un contratiempo',
}
const HITO: Record<string, string> = { Solicitado: 'Pidieron el domicilio', Asignado: 'Un domiciliario lo va a recoger', Recogido: 'Salió hacia tu dirección', Entregado: 'Lo entregamos', Cancelado: 'Se canceló' }

export function Seguimiento() {
  const { token = '' } = useParams()
  const { v, conectado, actualizar } = useSeguimiento(token)
  const { enLinea } = useSesion()
  if (v === undefined) return <p role="status" className="grid h-dvh animate-brillo place-items-center text-suave">{conectado ? 'Buscando tu pedido…' : 'Sin conexión. Se volverá a intentar.'}</p>
  if (!v) return <div className="h-dvh"><PantallaEstado icono={Link2Off} titulo="Este enlace ya no funciona" accion={!conServidor && <Link to="/" className={claseBoton('secundario')}>Volver a la demo</Link>}>Venció o fue cambiado por seguridad. Pide uno nuevo al negocio que te vendió.</PantallaEstado></div>
  return (
    <main className="flex h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <ConCabecera quien={{ nombre: v.codigo, rol: 'Cliente' }}><div className="min-h-0 flex-1"><Partes v={v} token={token} conectado={conectado && enLinea} actualizar={actualizar} /></div></ConCabecera>
    </main>
  )
}
interface P { v: VistaPublica; token: string; conectado: boolean; actualizar: () => void }

function Partes(p: P) {
  const { v, token } = p
  const { ahora } = useSesion()
  const escritorio = useEscritorio()
  const anterior = useRef(v)
  useEffect(() => detenerAvisos, [])
  useEffect(() => {
    if (anterior.current.codigo === v.codigo && anterior.current.estado !== v.estado) {
      anunciar(`${v.codigo}. ${TITULAR[v.estado] ?? 'Tu pedido tuvo un cambio'}.`)
    }
    anterior.current = v
  }, [v])
  const base = `/seguimiento/${token}`
  const vigente = ubicacionVigente(v.ubicacion ?? undefined, ahora)
  const marcas: MarcaMapa[] = [
    { id: 'entrega', tipo: 'entrega', lat: v.entrega.lat, lng: v.entrega.lng, texto: 'Tu dirección', rotulo: 'Tu dirección' },
    ...(v.ubicacion ? [{ id: 'movil', tipo: 'movil' as const, estado: vigente ? 'servicio' as const : 'desactualizado' as const, lat: v.ubicacion.lat, lng: v.ubicacion.lng, capturada: v.ubicacion.capturada,
      rumbo: vigente ? v.ubicacion.rumbo : undefined, rotulo: vigente ? v.movil! : hace(v.ubicacion.capturada, ahora), texto: `${v.movil}, ${hace(v.ubicacion.capturada, ahora)}` }] : []),
  ]
  const mapa = <Mapa etiqueta="Ubicación de tu pedido" className="absolute! inset-0" marcas={marcas} seguible={v.ubicacion ? 'movil' : undefined} />
  const rutas = (
    <Routes>
      <Route index element={<Estado {...p} base={base} vigente={vigente} mapa={escritorio ? null : mapa} />} />
      <Route path="cobro" element={(
        <Pantalla titulo="Lo que pagas" volver={base} ancho="medio">
          <dl className="lista">
            {([['Producto', v.cobro.producto], ['Domicilio', v.cobro.domicilio], ['Ya pagaste', -v.cobro.pagado]] as [string, number][]).map(([t, x]) => <div key={t} className="flex min-h-13 items-center justify-between"><dt className="text-suave">{t}</dt><dd className="font-semibold tabular-nums">{pesos(x)}</dd></div>)}
            <div className="flex min-h-16 items-center justify-between"><dt className="font-bold">{v.saldo ? 'Pagas al recibir' : 'No debes nada'}</dt><dd className="importe text-[1.75rem]">{pesos(v.saldo)}</dd></div>
          </dl>
          {v.cobro.domicilio === 0 && v.estado !== 'entregado' && <Nota>El valor del domicilio lo paga quien lo envía o aún no está definido.</Nota>}
        </Pantalla>)} />
      <Route path="progreso" element={(
        <Pantalla titulo="Progreso" volver={base} ancho="medio">
          <ol className="ml-2.5 border-l-2 border-borde">
            {v.hitos.map((h, i) => <li key={h.titulo + h.fecha} className="relative pb-5 pl-6 last:pb-0"><span aria-hidden className={`absolute -left-[11px] top-0 grid size-5 place-items-center rounded-full text-white ring-4 ring-fondo ${i === v.hitos.length - 1 && v.estado !== 'entregado' ? 'bg-naranja' : 'bg-verde'}`}><Check size={12} strokeWidth={3} /></span><p className="font-semibold leading-5">{HITO[h.titulo] ?? h.titulo}</p><p className="text-sm text-suave">{fechaHora(h.fecha)}</p></li>)}
          </ol>
        </Pantalla>)} />
      <Route path="recibir" element={<Recibir {...p} base={base} />} />
      <Route path="ayuda" element={(
        <Pantalla titulo="Ayuda" volver={base} encabezado="¿Con quién quieres hablar?" ancho="medio">
          <Filas>
            {v.telefonoCentral && <Fila a={`tel:${v.telefonoCentral.replace(/\s/g, '')}`} externo antes={<Redondo icono={Phone} />} titulo="La central" detalle="Demoras o problemas al recibir" etiqueta="Llamar a la central" />}
            {v.telefonoNegocio && <Fila a={`tel:${v.telefonoNegocio.replace(/\s/g, '')}`} externo antes={<Redondo icono={ICONO.emprendimientos} />} titulo={v.negocio} detalle="El producto, el precio o un cambio" etiqueta="Llamar al negocio" />}
          </Filas>
          <p className="text-sm text-suave">Ten a mano el código {v.codigo}.</p>
        </Pantalla>)} />
      <Route path="*" element={<Navigate to={base} replace />} />
    </Routes>
  )
  return escritorio ? <div className="flex h-full"><div className="plana flex w-[27rem] shrink-0 flex-col border-r border-borde bg-white"><div className="min-h-0 flex-1">{rutas}</div></div><div className="relative flex-1">{mapa}</div></div> : rutas
}

function Estado({ v, conectado, base, vigente, mapa }: P & { base: string; vigente: boolean; mapa: React.ReactNode }) {
  const { ahora } = useSesion()
  const entregado = v.estado === 'entregado'
  const recibible = !v.recepcionConfirmada && (v.estado === 'recogido' || entregado)
  return (
    <Pantalla titulo={TITULAR[v.estado] ?? 'Tu pedido tuvo un cambio'}
      pie={<Acciones>{recibible && <Link to={`${base}/recibir`} className={claseBoton()}>{entregado ? 'Confirmar que lo recibí' : 'Ya tengo mi pedido'}</Link>}<Link to={`${base}/ayuda`} className={claseBoton('secundario')}><CircleHelp size={18} strokeWidth={1.9} aria-hidden />Ayuda</Link></Acciones>}>
      {entregado ? <Exito titulo="¡Llegó tu pedido!">{v.recepcionConfirmada ? 'Gracias por confirmar que lo recibiste.' : `${v.negocio} agradece tu compra.`}</Exito> : mapa && <div className="relative -mx-4 -mt-3 min-h-40 grow basis-0">{mapa}</div>}
      <Progreso estado={v.estado} corto />
      {!conectado && <Nota tono="ambar">Sin conexión. Ves los últimos datos recibidos.</Nota>}
      {v.ubicacion ? <p className={`flex items-center gap-2 text-sm font-medium ${vigente ? 'text-azul' : 'text-ambar-texto'}`}><ICONO.moviles size={18} strokeWidth={1.9} aria-hidden />{v.movil} · {vigente ? 'ubicación' : 'última ubicación'} {hace(v.ubicacion.capturada, ahora)}{v.ubicacion.simulada && ' (simulada)'}</p>
        : v.estado === 'recogido' && <Nota tono="ambar">El domiciliario aún no comparte su ubicación.</Nota>}
      {['novedad', 'cancelado', 'devuelto', 'devolucion_en_curso'].includes(v.estado) && <Nota tono="ambar">{v.negocio} te dará más información.</Nota>}
      <Filas etiqueta="Tu pedido">
        <Fila a={`${base}/cobro`} icono={Wallet} titulo={v.saldo ? 'Pagas al recibir' : 'No debes nada'} despues={<span className="importe text-lg">{pesos(v.saldo)}</span>} />
        {v.codigoEntrega && <Fila a={`${base}/recibir`} icono={KeyRound} titulo="Código de entrega" despues={<span data-codigo className="importe text-lg tracking-[0.12em]!">{v.codigoEntrega}</span>} />}
        <Fila a={`${base}/progreso`} icono={ListChecks} titulo="Progreso" despues={v.hitos.length > 0 && <span className="text-sm text-suave">{fechaHora(v.hitos.at(-1)!.fecha)}</span>} />
      </Filas>
    </Pantalla>
  )
}

function Recibir({ v, token, actualizar, base }: P & { base: string }) {
  const { hacer } = useSesion()
  const puede = !v.recepcionConfirmada && (v.estado === 'recogido' || v.estado === 'entregado')
  return (
    <Pantalla titulo="Recibir el pedido" volver={base} ancho="medio" pie={puede && <Acciones><Boton icono={CircleCheck} onClick={async () => { await hacer('confirmarRecepcion', { token }); actualizar() }}>Sí, ya lo recibí</Boton></Acciones>}>
      {v.recepcionConfirmada ? <Exito titulo="Recepción confirmada">Gracias por avisarnos.</Exito> : <>
        {v.codigoEntrega && <div className="flex grow flex-col items-center justify-center gap-2 text-center"><p className="text-suave">Tu código de entrega</p><p className="importe text-5xl tracking-[0.16em]!">{v.codigoEntrega}</p></div>}
        <Nota>{v.codigoEntrega ? 'Dale este código al domiciliario solo cuando tengas el pedido en tus manos.' : 'Confirma solo si ya tienes el pedido contigo.'}</Nota>
        {v.saldo > 0 && <p>Debes pagar <b className="font-semibold">{pesos(v.saldo)}</b> al recibirlo.</p>}
      </>}
    </Pantalla>
  )
}
