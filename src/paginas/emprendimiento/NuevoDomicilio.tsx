import { ArrowRight } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { nombreZona, zonaDe } from '../../dominio/consultas'
import type { Medio, Punto, QuienPaga } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Casilla, Dinero, Nota, Opciones, Pagina, Superficie, Texto } from '../../ui/base'
import { MEDIOS, PAGADORES, pesos } from '../../ui/formato'
import { Trayecto } from '../../ui/Trayecto'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'

export function NuevoDomicilio() {
  const { db, usuario, hacer, ahora } = useCuenta()
  const navegar = useNavigate()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const negocio = { id: 'negocio', etiqueta: 'Mi negocio', ...e.punto }
  const [recogida, setRecogida] = useState<PuntoParcial>(e.punto)
  const [entrega, setEntrega] = useState<PuntoParcial>(PUNTO_VACIO)
  const [guardar, setGuardar] = useState(false)
  const [f, setF] = useState({ referencia: '', producto: '', nombre: '', telefono: '', indicaciones: '' })
  const [valor, setValor] = useState<number | null>(null)
  const [quienPaga, setQuienPaga] = useState<QuienPaga>('destinatario')
  const [conAbono, setConAbono] = useState(false)
  const [abono, setAbono] = useState<{ importe: number | null; medio: Medio; referencia: string; confirmado: boolean }>({ importe: null, medio: 'nequi', referencia: '', confirmado: false })
  const campo = (k: keyof typeof f) => ({ valor: f[k], alCambiar: (v: string) => setF({ ...f, [k]: v }) })
  const zonas = db.zonas.filter((z) => z.activa)
  const fuera = (p: PuntoParcial) => p.lat !== null && !zonaDe(db, p as Punto)
  const zona = entrega.lat !== null ? zonaDe(db, entrega as Punto) : undefined
  const { abre, cierra } = db.configuracion
  const hora = new Date(ahora).toTimeString().slice(0, 5)
  const esNueva = puntoCompleto(entrega) && !e.direcciones.some((d) => d.lat === entrega.lat && d.lng === entrega.lng)
  const [paso, setPaso] = useState(0)
  const [otraRecogida, setOtraRecogida] = useState(false)
  const telefonoMalo = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'
  const pasos = [
    puntoCompleto(recogida) && puntoCompleto(entrega) && !fuera(recogida) && !fuera(entrega),
    !!f.nombre.trim() && !telefonoMalo(f.telefono) && !!f.producto.trim(),
    valor !== null && (!conAbono || (!!abono.importe && abono.importe <= valor && (abono.medio === 'efectivo' || !!abono.referencia.trim()))),
  ]
  const listo = puntoCompleto(recogida) && puntoCompleto(entrega) && !fuera(recogida) && !fuera(entrega) && pasos.every(Boolean) && valor !== null

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    if (paso < 2) { if (pasos[paso]) setPaso(paso + 1); return }
    if (!listo || !puntoCompleto(recogida) || !puntoCompleto(entrega)) return
    const r = await hacer('crearDomicilio', {
      emprendimientoId: usuario.id, referencia: f.referencia.trim(), producto: f.producto.trim(), valorProducto: valor,
      destinatario: { nombre: f.nombre.trim(), telefono: f.telefono.trim() }, recogida, entrega, indicaciones: f.indicaciones.trim(), quienPaga,
      abono: conAbono && abono.importe ? { ...abono, importe: abono.importe } : undefined,
    }, 'Solicitud enviada. La central la cotizará.')
    if (!r) return
    if (guardar && esNueva) await hacer('guardarDireccion', { etiqueta: f.nombre, punto: entrega })
    navegar(`/domicilio/${r.resultado}`)
  }

  const porCobrar = Math.max(0, (valor ?? 0) - (conAbono && abono.confirmado ? (abono.importe ?? 0) : 0))
  const linea = (t: string, v: string) => <p className="flex justify-between gap-4 py-1.5"><span className="text-suave">{t}</span><span className="text-right font-medium tabular-nums">{v}</span></p>
  const falta = ['Marca la entrega dentro de la zona de cobertura para continuar.', 'Completa el nombre, el teléfono y el producto para continuar.', conAbono ? 'Completa el valor del producto y el abono.' : 'Escribe el valor del producto.'][paso]
  return (
    <Pagina estrecha titulo="Solicitar domicilio">
      {(hora < abre || hora >= cierra) && <div className="mb-4"><Nota tono="ambar">La central atiende de {abre} a {cierra}. Puedes enviar la solicitud y la cotizará al abrir.</Nota></div>}
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-5">
        <Superficie>
          <ol className="mb-5 grid grid-cols-3 gap-2">
            {['Lugar', 'Pedido', 'Cobro'].map((t, i) => (
              <li key={t} aria-current={i === paso ? 'step' : undefined}>
                <button type="button" disabled={i > paso && !pasos.slice(0, i).every(Boolean)} onClick={() => setPaso(i)} className="w-full pb-1 pt-2 text-left text-sm disabled:text-suave">
                  <span className="mb-1.5 block h-1.5 overflow-hidden rounded-full bg-borde"><span className={`block h-full origin-left rounded-full transition-transform duration-300 ease-natural ${i > paso ? 'scale-x-0' : ''} ${i === paso ? 'bg-naranja' : 'bg-vivo'}`} /></span>
                  <span className={i === paso ? 'font-semibold' : ''}>{i + 1}. {t}</span>
                </button>
              </li>
            ))}
          </ol>
          <form onSubmit={enviar} key={paso} className="grid animate-vista gap-4">
            {paso === 0 && <>
              <SelectorPunto etiqueta="¿A dónde lo llevamos?" tipo="entrega" valor={entrega} alCambiar={setEntrega} guardadas={e.direcciones} circulos={zonas} />
              {fuera(entrega) ? <Nota tono="rojo">Ese punto está fuera de la zona de cobertura. Marca uno dentro de los círculos.</Nota>
                : zona && <p className="text-sm text-suave">Zona {nombreZona(db, zona.id)}. Tarifa de referencia: {pesos(zona.tarifa)}; la central confirma el valor.</p>}
              {esNueva && <Casilla etiqueta="Guardar esta dirección con el nombre del destinatario" valor={guardar} alCambiar={setGuardar} />}
              {otraRecogida ? <div className="border-t border-borde pt-4"><SelectorPunto etiqueta="¿Dónde recogemos?" tipo="recogida" valor={recogida} alCambiar={setRecogida} guardadas={[negocio]} circulos={zonas} /></div>
                : <div className="flex items-center justify-between gap-3 border-t border-borde pt-3"><p className="min-w-0 text-sm"><span className="block text-suave">Recogemos en</span><span className="font-medium">{recogida.direccion}</span></p><Boton variante="texto" onClick={() => setOtraRecogida(true)}>Cambiar</Boton></div>}
              {fuera(recogida) && <Nota tono="rojo">La recogida está fuera de la zona de cobertura.</Nota>}
            </>}
            {paso === 1 && <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Texto etiqueta="¿Quién recibe?" required autoFocus autoComplete="off" {...campo('nombre')} />
                <Texto etiqueta="Teléfono" type="tel" required autoComplete="off" validar={telefonoMalo} {...campo('telefono')} />
              </div>
              <Texto etiqueta="Indicaciones (opcional)" placeholder="Torre, apartamento, punto de referencia" {...campo('indicaciones')} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Texto etiqueta="¿Qué enviamos?" required {...campo('producto')} />
                <Texto etiqueta="Referencia (opcional)" {...campo('referencia')} />
              </div>
            </>}
            {paso === 2 && <>
              <Dinero etiqueta="Valor del producto" required autoFocus valor={valor} alCambiar={setValor} ayuda="Escribe 0 si ya está pagado y no hay que cobrarlo." />
              <Opciones etiqueta="¿Quién paga el domicilio?" columnas valor={quienPaga} alCambiar={setQuienPaga} opciones={(Object.keys(PAGADORES) as QuienPaga[]).map((v) => ({ v, t: v === 'emprendimiento' ? 'Mi negocio' : PAGADORES[v] }))} />
              {quienPaga === 'mixto' && <p className="-mt-2 text-sm text-suave">Definirás cuánto paga cada uno al aceptar la cotización.</p>}
              {!!valor && <Casilla etiqueta="El destinatario ya me abonó" valor={conAbono} alCambiar={setConAbono} />}
              {conAbono && (
                <div className="grid animate-sube gap-4 border-l-2 border-azul pl-4">
                  <Dinero etiqueta="Abono recibido" required valor={abono.importe} alCambiar={(importe) => setAbono({ ...abono, importe })} error={abono.importe && valor !== null && abono.importe > valor ? 'El abono no puede superar el valor del producto.' : undefined} />
                  <Opciones etiqueta="Medio" columnas valor={abono.medio} alCambiar={(medio) => setAbono({ ...abono, medio })} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
                  {abono.medio !== 'efectivo' && <Texto etiqueta="Referencia del pago" required valor={abono.referencia} alCambiar={(referencia) => setAbono({ ...abono, referencia })} />}
                  <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={abono.confirmado} alCambiar={(confirmado) => setAbono({ ...abono, confirmado })} />
                  {!abono.confirmado && <Nota tono="ambar">Mientras no lo verifiques, el móvil cobrará el valor completo.</Nota>}
                </div>
              )}
            </>}
            <div className="flex gap-2 border-t border-borde pt-4">
              {paso > 0 && <Boton variante="secundario" onClick={() => setPaso(paso - 1)}>Atrás</Boton>}
              <Boton type="submit" className="grow lg:min-h-10" disabled={paso < 2 ? !pasos[paso] : !listo}>{paso < 2 ? <>Continuar<ArrowRight size={18} aria-hidden /></> : 'Enviar solicitud'}</Boton>
            </div>
            {!pasos[paso] && <p className="-mt-1 text-sm text-suave">{falta}</p>}
          </form>
        </Superficie>
        <Superficie titulo="Resumen" className="text-sm">
          <Trayecto d={{ estado: 'solicitado', recogida: { lat: 0, lng: 0, direccion: recogida.direccion || 'Por definir' }, entrega: { lat: 0, lng: 0, direccion: entrega.direccion || 'Por definir' } }} />
          <div className="mt-4 divide-y divide-borde border-t border-borde">
            {linea('Producto', valor === null ? '—' : pesos(valor))}
            {conAbono && abono.importe ? linea(abono.confirmado ? 'Abono verificado' : 'Abono sin verificar', `− ${pesos(abono.importe)}`) : null}
            {linea('Domicilio', quienPaga === 'mixto' ? 'Entre los dos' : quienPaga === 'emprendimiento' ? 'Lo pagas tú' : 'Lo paga quien recibe')}
            <p className="flex items-end justify-between gap-4 pt-3"><span className="text-suave">Producto por cobrar</span><span className="importe text-xl">{pesos(porCobrar)}</span></p>
          </div>
          <p className="mt-2 text-suave">El valor del domicilio se suma al aceptar la cotización{zona && `; la referencia es ${pesos(zona.tarifa)}`}.</p>
        </Superficie>
      </div>
    </Pagina>
  )
}
