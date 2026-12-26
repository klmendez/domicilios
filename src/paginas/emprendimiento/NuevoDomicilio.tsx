import { Send } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { clientesFrecuentes, nombreZona, zonaDe, type ClienteFrecuente } from '../../dominio/consultas'
import { entenderPedido } from '../../dominio/mensaje'
import type { Medio, Punto, QuienPaga } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { cargarCiudad } from '../../mapa/direcciones'
import { Boton, Casilla, Dinero, Nota, Opciones, Pagina, Superficie, Texto } from '../../ui/base'
import { EntradaRapida } from '../../ui/EntradaRapida'
import { MEDIOS, pesos } from '../../ui/formato'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'
import { Frecuentes } from './Frecuentes'

/** Lo que otra pantalla deja listo para empezar el pedido. */
export interface Arranque { texto?: string; telefono?: string; direccionId?: string }
type Campo = 'entrega' | 'nombre' | 'telefono' | 'producto' | 'valor' | 'quienPaga' | 'indicaciones'
const CAMPOS: [Campo, string][] = [['nombre', 'quién recibe'], ['telefono', 'teléfono'], ['entrega', 'dirección'], ['producto', 'qué lleva'], ['valor', 'cuánto cobrar']]
const lista = (x: string[]) => x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`
const telefonoMalo = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'

export function NuevoDomicilio() {
  const { db, usuario, hacer, ahora } = useCuenta()
  const navegar = useNavigate()
  const arranque = (useLocation().state ?? {}) as Arranque
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const clientes = clientesFrecuentes(db, usuario.id)
  const [recogida, setRecogida] = useState<PuntoParcial>(e.punto)
  const [otraRecogida, setOtraRecogida] = useState(false)
  const [entrega, setEntrega] = useState<PuntoParcial>(PUNTO_VACIO)
  /** Cambia cuando la dirección llega de fuera: el buscador empieza de nuevo con ella. */
  const [llegada, setLlegada] = useState(0)
  const [f, setF] = useState({ referencia: '', producto: '', nombre: '', telefono: '', indicaciones: '' })
  const [valor, setValor] = useState<number | null>(null)
  const [quienPaga, setQuienPaga] = useState<QuienPaga>('destinatario')
  const [conAbono, setConAbono] = useState(false)
  const [abono, setAbono] = useState<{ importe: number | null; medio: Medio; referencia: string; confirmado: boolean }>({ importe: null, medio: 'nequi', referencia: '', confirmado: false })
  const [leido, setLeido] = useState<Set<Campo> | null>(null)
  const [porRevisar, setPorRevisar] = useState<Set<Campo>>(new Set())
  const [sinPunto, setSinPunto] = useState(false)
  const donde = useRef<HTMLDivElement>(null)
  const datos = useRef<HTMLDivElement>(null)

  const revisado = (c: Campo) => setPorRevisar((x) => { if (!x.has(c)) return x; const y = new Set(x); y.delete(c); return y })
  const campo = (k: keyof typeof f) => ({ valor: f[k], alCambiar: (v: string) => { setF((x) => ({ ...x, [k]: v })); revisado(k as Campo) } })
  /** Marca lo que se llenó solo, para que la persona sepa qué mirar. */
  const marca = (c: Campo, hijo: ReactNode) => <div data-llenado={porRevisar.has(c) || undefined} className="min-w-0">{hijo}</div>
  function ponerEntrega(p: PuntoParcial) { setEntrega(p); setLlegada((n) => n + 1); setSinPunto(false) }

  function ponerCliente(c: ClienteFrecuente) {
    setF((x) => ({ ...x, nombre: c.nombre, telefono: c.telefono, indicaciones: c.indicaciones }))
    setQuienPaga(c.quienPaga)
    ponerEntrega(c.entrega)
    setPorRevisar(new Set())
    setLeido(null)
  }
  async function leerMensaje(texto: string) {
    const ciudad = await cargarCiudad().catch(() => null)
    const r = entenderPedido(texto, clientes, ciudad?.esLugar)
    const conocido = r.telefono ? clientes.find((c) => c.telefono.replace(/\D/g, '').slice(-10) === r.telefono!.replace(/\D/g, '').slice(-10)) : undefined
    const hallado = new Set<Campo>()
    // Si el mensaje es de otra persona, no se mezcla con lo que había de la anterior.
    const cifras = (t: string) => t.replace(/\D/g, '').slice(-10)
    const otro = !!((r.nombre && f.nombre && r.nombre.toLowerCase() !== f.nombre.trim().toLowerCase()) || (r.telefono && f.telefono && cifras(r.telefono) !== cifras(f.telefono)))
    if (otro) {
      setF({ referencia: '', producto: '', nombre: '', telefono: '', indicaciones: '' }); setValor(null); setQuienPaga('destinatario')
      setConAbono(false); setAbono({ importe: null, medio: 'nequi', referencia: '', confirmado: false }); ponerEntrega(PUNTO_VACIO)
    }
    setF((x) => ({ ...x, nombre: r.nombre ?? x.nombre, telefono: r.telefono ?? x.telefono, producto: r.producto ?? x.producto, indicaciones: r.indicaciones ?? (r.direccion ? '' : conocido?.indicaciones) ?? x.indicaciones }))
    for (const k of ['nombre', 'telefono', 'producto', 'valor', 'quienPaga', 'indicaciones'] as const) if (r[k] !== undefined) hallado.add(k)
    if (r.valor !== undefined) setValor(r.valor)
    if (r.quienPaga) setQuienPaga(r.quienPaga)
    if (r.direccion) { ponerEntrega({ direccion: r.direccion, lat: null, lng: null }); hallado.add('entrega') }
    else if (conocido) { ponerEntrega(conocido.entrega); hallado.add('entrega') }
    setLeido(hallado)
    setPorRevisar(new Set(hallado))
    if (hallado.size) requestAnimationFrame(() => datos.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }
  const empezado = useRef(false)
  useEffect(() => {
    if (empezado.current) return
    empezado.current = true
    const c = arranque.telefono && clientes.find((x) => x.telefono === arranque.telefono)
    const d = arranque.direccionId && e.direcciones.find((x) => x.id === arranque.direccionId)
    if (c) ponerCliente(c)
    else if (d) ponerEntrega({ direccion: d.direccion, lat: d.lat, lng: d.lng })
    else if (arranque.texto) void leerMensaje(arranque.texto)
  }, [])

  const zonas = db.zonas.filter((z) => z.activa)
  const fuera = (p: PuntoParcial) => p.lat !== null && !zonaDe(db, p as Punto)
  const zona = entrega.lat !== null ? zonaDe(db, entrega as Punto) : undefined
  const { abre, cierra } = db.configuracion
  const hora = new Date(ahora).toTimeString().slice(0, 5)
  const abonoMalo = !!abono.importe && valor !== null && abono.importe > valor
  const usaAbono = conAbono && !!valor
  const faltan = [
    !puntoCompleto(entrega) && (entrega.direccion.trim() ? 'el punto en el mapa' : 'la dirección'), fuera(entrega) && 'una dirección con cobertura', (!puntoCompleto(recogida) || fuera(recogida)) && 'la recogida',
    !f.nombre.trim() && 'quién recibe', !!telefonoMalo(f.telefono) && 'el teléfono', !f.producto.trim() && 'qué lleva', valor === null && 'cuánto cobrar',
    usaAbono && (!abono.importe || abonoMalo || (abono.medio !== 'efectivo' && !abono.referencia.trim())) && 'los datos del abono',
  ].filter((x) => x !== false)

  async function enviar(ev: FormEvent) {
    ev.preventDefault()
    if (!puntoCompleto(entrega) || fuera(entrega) || !puntoCompleto(recogida) || fuera(recogida)) { setSinPunto(true); donde.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return }
    if (faltan.length || valor === null) return
    const r = await hacer('crearDomicilio', {
      emprendimientoId: usuario.id, referencia: f.referencia.trim(), producto: f.producto.trim(), valorProducto: valor,
      destinatario: { nombre: f.nombre.trim(), telefono: f.telefono.trim() }, recogida, entrega, indicaciones: f.indicaciones.trim(), quienPaga,
      abono: usaAbono && abono.importe ? { ...abono, importe: abono.importe } : undefined,
    }, 'Solicitud enviada. La central la cotizará.')
    if (r) navegar(`/domicilio/${r.resultado}`)
  }

  const porCobrar = Math.max(0, (valor ?? 0) - (usaAbono && abono.confirmado ? (abono.importe ?? 0) : 0))
  const noLeido = leido && CAMPOS.filter(([c]) => !leido.has(c)).map(([, t]) => t)
  return (
    <Pagina titulo="Pedir un domicilio">
      {(hora < abre || hora >= cierra) && <div className="mb-3"><Nota tono="ambar">La central atiende de {abre} a {cierra}. Puedes enviar la solicitud y la cotizará al abrir.</Nota></div>}
      <form onSubmit={enviar} className="grid items-start gap-3 lg:grid-cols-2 lg:gap-x-5 lg:gap-y-4">
        <div className="grid min-w-0 gap-3">
          <EntradaRapida inicial={arranque.texto} alLeer={leerMensaje} className="max-sm:-mx-4" />
          <Frecuentes clientes={clientes} direcciones={e.direcciones} alElegirCliente={ponerCliente} alElegirDireccion={(d) => ponerEntrega({ direccion: d.direccion, lat: d.lat, lng: d.lng })} />
        </div>
        <div ref={donde} className="min-w-0 scroll-mt-3 max-lg:order-3 lg:row-span-2">
          <Superficie titulo="¿A dónde lo llevamos?">
            <div className="grid gap-4 pt-1">
              {marca('entrega', <SelectorPunto key={llegada} etiqueta="Dirección de entrega" tipo="entrega" valor={entrega} alCambiar={(p) => { setEntrega(p); setSinPunto(false); if (p.direccion !== entrega.direccion) revisado('entrega') }} circulos={zonas} />)}
              {fuera(entrega) ? <Nota tono="rojo">Ese punto está fuera de la zona de cobertura. Marca uno dentro de los círculos.</Nota>
                : sinPunto && entrega.lat === null ? <Nota tono="rojo">Falta el punto: elige un resultado de la búsqueda o toca el mapa.</Nota>
                  : zona && <p className="-mt-1 text-sm text-suave">Zona {nombreZona(db, zona.id)}. Tarifa de referencia: {pesos(zona.tarifa)}; la central confirma el valor.</p>}
              {marca('indicaciones', <Texto etiqueta="Indicaciones para llegar (opcional)" placeholder="Torre, apartamento, punto de referencia" autoComplete="off" {...campo('indicaciones')} />)}
              {otraRecogida ? <div className="border-t border-borde pt-4"><SelectorPunto etiqueta="¿Dónde recogemos?" tipo="recogida" valor={recogida} alCambiar={setRecogida} guardadas={[{ id: 'negocio', etiqueta: 'Mi negocio', ...e.punto }]} circulos={zonas} /></div>
                : <div className="flex items-center justify-between gap-3 border-t border-borde pt-3"><p className="min-w-0 text-sm"><span className="block text-suave">Recogemos en</span><span className="font-medium">{recogida.direccion}</span></p><Boton variante="texto" onClick={() => setOtraRecogida(true)}>Cambiar</Boton></div>}
              {fuera(recogida) && <Nota tono="rojo">La recogida está fuera de la zona de cobertura.</Nota>}
            </div>
          </Superficie>
        </div>
        <div ref={datos} className="min-w-0 scroll-mt-3 max-lg:order-2">
          <Superficie titulo="El pedido">
            <div className="grid gap-4 pt-1">
              {leido && (leido.size === 0 ? <Nota tono="ambar">No encontramos datos de un pedido en ese texto. Llénalo aquí abajo.</Nota>
                : <Nota tono="naranja">Revisa lo marcado antes de enviar.{noLeido!.length > 0 && <> El mensaje no decía: <b className="font-semibold">{lista(noLeido!)}</b>.</>}</Nota>)}
              <div className="grid gap-4 sm:grid-cols-2">
                {marca('nombre', <Texto etiqueta="¿Quién recibe?" required autoComplete="off" {...campo('nombre')} />)}
                {marca('telefono', <Texto etiqueta="Teléfono" type="tel" required pattern="(\D*\d){7,}\D*" title="Escribe al menos 7 números." autoComplete="off" validar={telefonoMalo} {...campo('telefono')} />)}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {marca('producto', <Texto etiqueta="¿Qué enviamos?" required autoComplete="off" {...campo('producto')} />)}
                <div data-llenado={porRevisar.has('valor') || undefined} className="min-w-0">
                  <Dinero etiqueta="¿Cuánto cobramos?" required disabled={valor === 0} valor={valor} alCambiar={(v) => { setValor(v); revisado('valor') }} />
                  <Casilla etiqueta="Ya está pagado" valor={valor === 0} alCambiar={(si) => { setValor(si ? 0 : null); revisado('valor') }} />
                </div>
              </div>
              {marca('quienPaga', <Opciones etiqueta="¿Quién paga el domicilio?" columnas valor={quienPaga} alCambiar={(v) => { setQuienPaga(v); revisado('quienPaga') }}
                opciones={[{ v: 'destinatario', t: 'Quien recibe' }, { v: 'emprendimiento', t: 'Mi negocio' }, { v: 'mixto', t: 'Entre los dos' }]} />)}
              {quienPaga === 'mixto' && <p className="-mt-2 text-sm text-suave">Definirás cuánto paga cada uno al aceptar la cotización.</p>}
              {!!valor && <Casilla etiqueta="El cliente ya me abonó una parte" valor={conAbono} alCambiar={setConAbono} />}
              {usaAbono && (
                <div className="grid animate-sube gap-4 border-l-2 border-azul pl-4">
                  <Dinero etiqueta="Abono recibido" required valor={abono.importe} alCambiar={(importe) => setAbono({ ...abono, importe })} error={abonoMalo ? 'El abono no puede superar el valor del producto.' : undefined} />
                  <Opciones etiqueta="Medio" columnas valor={abono.medio} alCambiar={(medio) => setAbono({ ...abono, medio })} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
                  {abono.medio !== 'efectivo' && <Texto etiqueta="Referencia del pago" required valor={abono.referencia} alCambiar={(referencia) => setAbono({ ...abono, referencia })} />}
                  <Casilla etiqueta="Ya verifiqué que el dinero llegó" valor={abono.confirmado} alCambiar={(confirmado) => setAbono({ ...abono, confirmado })} />
                  {!abono.confirmado && <Nota tono="ambar">Mientras no lo verifiques, el móvil cobrará el valor completo.</Nota>}
                </div>
              )}
              <Texto etiqueta="Referencia interna (opcional)" placeholder="Número de factura o pedido" autoComplete="off" {...campo('referencia')} />
            </div>
          </Superficie>
        </div>
        <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-between gap-4 border-t border-borde bg-white px-4 py-2.5 max-lg:order-4 max-lg:-mb-8 sm:-mx-5 sm:px-5 lg:col-span-2 lg:mx-0 lg:rounded-lg lg:border lg:shadow-flota">
          <div className="min-w-0 text-sm">
            <p className="whitespace-nowrap text-suave">Cobramos<span className="max-sm:hidden"> por el producto</span></p>
            <p className="importe text-xl leading-6">{pesos(porCobrar)}</p>
          </div>
          <div className="flex shrink-0 items-center gap-4">
            {faltan.length > 0 && <p className="hidden text-right text-sm text-suave sm:block">Falta {lista(faltan)}.</p>}
            <Boton type="submit" icono={Send} className="max-lg:min-h-12 max-lg:text-base lg:min-h-10 lg:px-5">Enviar solicitud</Boton>
          </div>
        </div>
      </form>
    </Pagina>
  )
}
