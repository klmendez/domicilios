import { Navigation, PackageCheck, Phone, TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ESTADOS_CERRADOS, historialMovil, saldoDestinatario, serviciosActivos } from '../../dominio/consultas'
import type { Domicilio, Medio, MotivoNovedad, Prueba } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { PantallaEstado } from '../../ui/Armazon'
import { Boton, Dialogo, Dinero, Estado, Lista, Nota, Opciones, Texto, claseBoton, useEscritorio } from '../../ui/base'
import { useMapaServicio } from '../../ui/Ficha'
import { MEDIOS, MOTIVOS, pesos } from '../../ui/formato'
import { CapturaPrueba } from '../../ui/Prueba'
import { Progreso, Trayecto } from '../../ui/Trayecto'
import { useGps } from './gps'
import { AvisoMarcha, comoLlegar } from './piezas'

export function DetalleServicio() {
  const { id } = useParams()
  const { db, usuario } = useCuenta()
  const d = serviciosActivos(db, usuario.id).find((x) => x.id === id)
  if (d) return <Contenido d={d} />
  // El acceso termina con el servicio: solo se confirma el cierre, sin datos del pedido.
  const cerrado = historialMovil(db, usuario.id).find((x) => x.domicilioId === id && ESTADOS_CERRADOS.includes(x.estado))
  return cerrado
    ? <PantallaEstado icono={PackageCheck} titulo={cerrado.estado === 'entregado' ? 'Entrega registrada' : 'Servicio terminado'} accion={<Link to="/" className={claseBoton()}>Continuar</Link>}>{cerrado.codigo} ya no está en tu lista.</PantallaEstado>
    : <PantallaEstado icono={PackageCheck} titulo="Servicio no disponible" accion={<Link to="/" className={claseBoton()}>Ver mis servicios</Link>}>Terminó o ya no está asignado a ti.</PantallaEstado>
}

const Llamar = ({ n, a }: { n: string; a: string }) => (
  <a href={`tel:${n.replace(/\s/g, '')}`} className="mt-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-azul"><Phone size={16} strokeWidth={2} aria-hidden />Llamar a {a}</a>
)

function Contenido({ d }: { d: Domicilio }) {
  const { db, hacer, cola } = useCuenta()
  const { enMarcha } = useGps()
  const escritorio = useEscritorio()
  const [dialogo, setDialogo] = useState<'entregar' | 'novedad' | 'devolver' | null>(null)
  const { marcas, rutas, movil } = useMapaServicio(d)
  const negocio = db.usuarios.find((u) => u.id === d.emprendimientoId)!
  const nombreNegocio = db.emprendimientos.find((e) => e.id === d.emprendimientoId)!.nombre
  const enCola = cola.some((c) => !c.error && (c.comando.datos as { domicilioId?: string }).domicilioId === d.id)
  const saldo = saldoDestinatario(db, d.id)
  const grande = 'min-h-12 flex-1 text-base lg:min-h-11'
  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col bg-white lg:max-w-[28rem] lg:border-r lg:border-borde">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!escritorio && <Mapa etiqueta="Recorrido del servicio" className="h-52" incrustado marcas={marcas} rutas={rutas} seguible={movil?.id} />}
          <div className="grid gap-5 px-4 py-4 sm:px-5">
            <div className="flex items-start justify-between gap-3">
              <div><h1 className="text-2xl font-semibold">{d.codigo}</h1><Estado de={d.estado} /></div>
              <p className="text-right"><span className="text-sm text-suave">Cobrar al destinatario</span><span className="importe block text-[1.75rem] leading-8">{pesos(saldo)}</span></p>
            </div>
            <Progreso estado={d.estado} corto />
            {enCola && <Nota tono="ambar">Guardaste un cambio sin conexión. Se enviará al volver la señal.</Nota>}
            {!enCola && d.estado === 'novedad' && <Nota tono="ambar">La central está revisando la novedad. Espera su decisión.</Nota>}
            <Trayecto d={d} recogida={<><p className="text-sm text-suave">{nombreNegocio}</p><Llamar n={negocio.telefono} a={nombreNegocio} /></>}
              entrega={<><p className="text-sm text-suave">{d.destinatario.nombre}{d.indicaciones && ` · ${d.indicaciones}`}</p><Llamar n={d.destinatario.telefono} a={d.destinatario.nombre} /></>} />
            <div className="flex items-center justify-between gap-3 border-t border-borde pt-3">
              <p className="min-w-0"><span className="block text-xs font-medium text-suave">Producto</span>{d.producto}</p>
              <a target="_blank" rel="noreferrer" href={comoLlegar(d.estado === 'recogido' ? d.entrega : d.recogida)} className={claseBoton('secundario')}><Navigation size={18} strokeWidth={1.9} aria-hidden />Cómo llegar</a>
            </div>
          </div>
        </div>
        {!enCola && d.estado !== 'novedad' && (
          <footer className="grid gap-2 border-t border-borde px-4 py-3 sm:px-5">
            {enMarcha && <AvisoMarcha />}
            <div className="flex gap-2">
              {d.estado === 'asignado' && <Boton className={grande} disabled={enMarcha} onClick={() => hacer('recoger', { domicilioId: d.id }, 'Recogida registrada.')}>Marcar recogido</Boton>}
              {d.estado === 'recogido' && <Boton className={grande} disabled={enMarcha} onClick={() => setDialogo('entregar')}>Registrar entrega</Boton>}
              {d.estado === 'devolucion_en_curso' && <Boton className={grande} disabled={enMarcha} onClick={() => setDialogo('devolver')}>Confirmar devolución</Boton>}
              {(d.estado === 'asignado' || d.estado === 'recogido') && <Boton variante="peligro" icono={TriangleAlert} className="min-h-12 lg:min-h-11" disabled={enMarcha} onClick={() => setDialogo('novedad')}>Problema</Boton>}
            </div>
          </footer>
        )}
      </div>
      {escritorio && <Mapa etiqueta="Recorrido del servicio" className="h-full flex-1" marcas={marcas} rutas={rutas} seguible={movil?.id} />}
      {dialogo === 'entregar' && <Entregar d={d} alCerrar={() => setDialogo(null)} />}
      {dialogo === 'novedad' && <Novedad d={d} alCerrar={() => setDialogo(null)} />}
      {dialogo === 'devolver' && <Devolver d={d} alCerrar={() => setDialogo(null)} />}
    </div>
  )
}

function Entregar({ d, alCerrar }: { d: Domicilio; alCerrar: () => void }) {
  const { db, hacer } = useCuenta()
  const saldo = saldoDestinatario(db, d.id)
  const [efectivo, setEfectivo] = useState<number | null>(saldo)
  const [transferido, setTransferido] = useState<number | null>(null)
  const [medio, setMedio] = useState<Medio>('nequi')
  const [receptor, setReceptor] = useState<'central' | 'emprendimiento'>('central')
  const [referencia, setReferencia] = useState('')
  const [prueba, setPrueba] = useState<Prueba>({ tipo: 'codigo', valor: '' })
  const [nota, setNota] = useState('')
  const total = (efectivo ?? 0) + (transferido ?? 0)
  const falta = saldo - total
  async function enviar(e: FormEvent) {
    e.preventDefault()
    const recaudos = [
      ...(efectivo ? [{ medio: 'efectivo' as const, importe: efectivo, receptor: 'movil' as const, referencia: '' }] : []),
      ...(transferido ? [{ medio, importe: transferido, receptor, referencia }] : []),
    ]
    if (await hacer('entregar', { domicilioId: d.id, recaudos, prueba, nota }, 'Entrega registrada.')) alCerrar()
  }
  return (
    <Dialogo titulo={`Entregar ${d.codigo}`} alCerrar={alCerrar}>
      <form onSubmit={enviar} className="grid gap-4">
        {saldo === 0 ? <Nota tono="verde">No hay que cobrar nada.</Nota> : <>
          <div><p className="text-sm text-suave">Debes cobrar</p><p className="importe text-[1.75rem] leading-9">{pesos(saldo)}</p></div>
          <Dinero etiqueta="Recibido en efectivo" valor={efectivo} alCambiar={setEfectivo} />
          <Dinero etiqueta="Recibido por transferencia" valor={transferido} alCambiar={(v) => { setTransferido(v); setEfectivo(Math.max(0, saldo - (v ?? 0)) || null) }} />
          {!!transferido && <div className="grid gap-4 border-l-2 border-azul pl-4">
            <Lista etiqueta="Medio" valor={medio} alCambiar={setMedio} opciones={{ nequi: MEDIOS.nequi, daviplata: MEDIOS.daviplata, transferencia: MEDIOS.transferencia }} />
            <Lista etiqueta="¿A quién le transfirió?" valor={receptor} alCambiar={setReceptor} opciones={{ central: 'A la central', emprendimiento: 'Al emprendimiento' }} />
            <Texto etiqueta="Referencia" required valor={referencia} alCambiar={setReferencia} />
          </div>}
          {falta < 0 && <Nota tono="rojo">Te pasaste por {pesos(-falta)}. Corrige los valores.</Nota>}
          {falta > 0 && <><Nota tono="ambar">Faltan {pesos(falta)}. La central lo revisará.</Nota><Texto etiqueta="¿Por qué falta dinero?" required valor={nota} alCambiar={setNota} /></>}
        </>}
        <CapturaPrueba tipos={['codigo', 'foto', 'firma']} valor={prueba} alCambiar={setPrueba} />
        <Boton type="submit" className="min-h-12 text-base lg:min-h-11" disabled={falta < 0 || !prueba.valor}>Confirmar entrega</Boton>
      </form>
    </Dialogo>
  )
}

function Novedad({ d, alCerrar }: { d: Domicilio; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [motivo, setMotivo] = useState<MotivoNovedad>('cliente_ausente')
  const [detalle, setDetalle] = useState('')
  return (
    <Dialogo titulo={`Problema con ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('reportarNovedad', { domicilioId: d.id, motivo, detalle }, 'La central recibió la novedad.')) alCerrar() }}>
        <Opciones etiqueta="¿Qué pasó?" valor={motivo} alCambiar={setMotivo} opciones={(Object.keys(MOTIVOS) as MotivoNovedad[]).map((v) => ({ v, t: MOTIVOS[v] }))} />
        <Texto etiqueta="Detalle" required valor={detalle} alCambiar={setDetalle} />
        <Boton type="submit">Avisar a la central</Boton>
      </form>
    </Dialogo>
  )
}

function Devolver({ d, alCerrar }: { d: Domicilio; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [prueba, setPrueba] = useState<Prueba>({ tipo: 'firma', valor: '' })
  return (
    <Dialogo titulo={`Devolver ${d.codigo}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('confirmarDevolucion', { domicilioId: d.id, prueba }, 'Devolución registrada.')) alCerrar() }}>
        <p>Entrega el producto en {d.recogida.direccion} y registra quién lo recibe.</p>
        <CapturaPrueba tipos={['firma', 'foto']} valor={prueba} alCambiar={setPrueba} />
        <Boton type="submit" disabled={!prueba.valor}>Confirmar devolución</Boton>
      </form>
    </Dialogo>
  )
}
