import { Check, Link2Off, Phone } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ubicacionVigente, type VistaPublica } from '../dominio/consultas'
import type { EstadoDomicilio } from '../dominio/tipos'
import { useSeguimiento } from '../datos/seguimiento'
import { conServidor } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import type { Marca } from '../mapa/tipos'
import { PantallaEstado } from '../ui/Armazon'
import { Boton, Nota, claseBoton, useEscritorio } from '../ui/base'
import { ESTADOS, hace, pesos } from '../ui/formato'
import { Hoja, type Nivel } from '../ui/Hoja'
import { ICONO, Logo } from '../ui/iconos'
import { Progreso } from '../ui/Trayecto'

const TITULAR: Partial<Record<EstadoDomicilio, string>> = {
  aceptado: 'Buscamos quién lleve tu pedido', cotizado: 'Tu pedido se está preparando', solicitado: 'Tu pedido se está preparando', asignado: 'Van a recoger tu pedido',
  recogido: 'Tu pedido va en camino', entregado: 'Tu pedido fue entregado', cancelado: 'Este pedido se canceló', novedad: 'Tu entrega tuvo un contratiempo',
}

export function Seguimiento() {
  const { token = '' } = useParams()
  const { v, conectado, actualizar } = useSeguimiento(token)
  if (v === undefined) return <p role="status" className="grid h-dvh animate-brillo place-items-center text-suave">{conectado ? 'Buscando tu pedido…' : 'Sin conexión. Se volverá a intentar.'}</p>
  if (!v) return <div className="h-dvh"><PantallaEstado icono={Link2Off} titulo="Este enlace no está disponible" accion={!conServidor && <Link to="/" className={claseBoton('secundario')}>Volver a la demo</Link>}>Venció, fue revocado o no es correcto. Pide uno nuevo al negocio que te vendió.</PantallaEstado></div>
  return <Vista v={v} token={token} conectado={conectado} actualizar={actualizar} />
}

function Vista({ v, token, conectado, actualizar }: { v: VistaPublica; token: string; conectado: boolean; actualizar: () => void }) {
  const { ahora, hacer } = useSesion()
  const escritorio = useEscritorio()
  const [nivel, setNivel] = useState<Nivel>('medio')
  const [altura, setAltura] = useState(0)
  const vigente = ubicacionVigente(v.ubicacion ?? undefined, ahora)
  const marcas: Marca[] = [
    { id: 'entrega', tipo: 'entrega', lat: v.entrega.lat, lng: v.entrega.lng, texto: 'Tu dirección', rotulo: 'Tu dirección' },
    ...(v.ubicacion ? [{ id: 'movil', tipo: 'movil' as const, estado: vigente ? 'servicio' as const : 'desactualizado' as const, lat: v.ubicacion.lat, lng: v.ubicacion.lng, capturada: v.ubicacion.capturada,
      rumbo: vigente ? v.ubicacion.rumbo : undefined, rotulo: vigente ? v.movil! : hace(v.ubicacion.capturada, ahora), texto: `${v.movil}, ${hace(v.ubicacion.capturada, ahora)}` }] : []),
  ]
  const contenido = (
    <div className="grid gap-4 px-4 pb-6 sm:px-5 lg:px-8">
      <div>
        <h1 className="text-[1.375rem] font-semibold leading-7 lg:text-[1.75rem] lg:leading-9">{TITULAR[v.estado] ?? 'Tu pedido tuvo un cambio'}</h1>
        <p className="mt-0.5 text-sm text-suave">{v.codigo} · {ESTADOS[v.estado]} · de {v.negocio}</p>
      </div>
      <Progreso estado={v.estado} corto />
      {!conectado && <Nota tono="ambar">Sin conexión. Ves los últimos datos recibidos.</Nota>}
      {v.ubicacion ? <p className={`flex items-center gap-2 text-sm font-medium ${vigente ? 'text-azul' : 'text-ambar-texto'}`}><ICONO.moviles size={18} strokeWidth={1.9} aria-hidden />{v.movil} · {vigente ? 'ubicación' : 'última ubicación'} {hace(v.ubicacion.capturada, ahora)}{v.ubicacion.simulada && ' (simulada)'}</p>
        : v.estado === 'recogido' && <Nota tono="ambar">El domiciliario aún no comparte su ubicación.</Nota>}
      {['novedad', 'cancelado', 'devuelto', 'devolucion_en_curso'].includes(v.estado) && <Nota tono="ambar">El negocio te dará más información.</Nota>}
      <div className="grid grid-cols-2 divide-x divide-borde border-y border-borde py-3">
        <div><p className="text-xs font-medium text-suave">{v.saldo ? 'Pagas al recibir' : 'Pendiente de pago'}</p><p className="importe text-2xl leading-8">{pesos(v.saldo)}</p></div>
        {v.codigoEntrega && <div className="pl-4"><p className="text-xs font-medium text-suave">Código de entrega</p><p data-codigo className="importe text-2xl leading-8 tracking-[0.12em]!">{v.codigoEntrega}</p></div>}
      </div>
      {v.codigoEntrega && <p className="-mt-2 text-sm text-suave">Da el código solo cuando tengas el pedido en tus manos.</p>}
      {v.recepcionConfirmada ? <Nota tono="verde" icono={Check}>Confirmaste que recibiste el pedido.</Nota>
        : (v.estado === 'recogido' || v.estado === 'entregado') && <Boton className="lg:min-h-11" onClick={async () => { await hacer('confirmarRecepcion', { token }, 'Gracias por confirmar.'); actualizar() }}>Confirmar recepción</Boton>}
      <div className="grid grid-cols-2 gap-2">
        {[[v.telefonoCentral, 'la central'], [v.telefonoNegocio, 'el negocio']].filter(([t]) => t).map(([t, a]) => (
          <a key={a} href={`tel:${t.replace(/\s/g, '')}`} className={`${claseBoton('secundario')} px-2! lg:min-h-11`}><Phone size={16} strokeWidth={2} aria-hidden />Llamar a{a === 'el negocio' ? 'l negocio' : ' la central'}</a>
        ))}
      </div>
    </div>
  )
  const marca = <div className="flex items-center gap-2.5"><Logo className="size-8" /><span className="font-bold tracking-tight text-noche">DOMI</span></div>
  const mapa = <Mapa etiqueta="Ubicación de tu pedido" className="h-full flex-1" marcas={marcas} seguible={v.ubicacion ? 'movil' : undefined} creditosArriba={!escritorio} margen={escritorio ? {} : { bottom: altura }} />
  if (escritorio)
    return <div className="flex h-dvh"><main className="flex w-[27rem] shrink-0 flex-col overflow-y-auto border-r border-borde bg-white"><div className="flex items-center justify-between px-8 pb-8 pt-6">{marca}{!conServidor && <Link to="/" className="py-2 text-sm font-medium text-suave hover:text-azul">Volver a la demo</Link>}</div>{contenido}</main>{mapa}</div>
  return (
    <main className="relative h-dvh overflow-hidden">
      {mapa}
      <Hoja etiqueta="Estado de tu pedido" nivel={nivel} setNivel={setNivel} alAltura={setAltura} bajo={150}>{contenido}<div className="flex items-center justify-between px-4 pb-6">{marca}{!conServidor && <Link to="/" className="inline-flex min-h-11 items-center text-sm font-medium text-suave">Volver a la demo</Link>}</div></Hoja>
    </main>
  )
}
