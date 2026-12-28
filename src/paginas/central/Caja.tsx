// La central solo cobra una cuota diaria a cada móvil. El producto y el domicilio no pasan por aquí.
import { CalendarDays, FileSpreadsheet, HandCoins, Scale, SlidersHorizontal, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { cuotaDeHoy, faltante, nombreMovil, porRendirDe, quienPide, ultimoMovil } from '../../dominio/consultas'
import type { Cuota, Movil } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Dialogo, Dinero, Nota, Texto, claseBoton } from '../../ui/base'
import { CUOTAS, DialogoCuota, InsigniaCuota, resumenCuota } from '../../ui/cuota'
import { descargarExcel } from '../../ui/excel'
import { MEDIOS, diaLocal, fechaHora, inicioDia, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Buscar } from '../../ui/ListaDomicilios'
import { Fila, Paginas, Redondo, Secciones } from '../../ui/pantalla'

const diaCorto = (dia: string) => new Date(inicioDia(dia)).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })

export function Caja() {
  const { db, ahora } = useCuenta()
  const valor = db.configuracion.cuotaDiaria
  const aprobados = db.moviles.filter((m) => db.usuarios.find((u) => u.id === m.id)?.estado === 'aprobada')
  const estados = aprobados.map((m) => cuotaDeHoy(db, m.id, ahora)?.estado)
  const porRevisar = estados.filter((x) => x === 'informada').length
  const atrasadas = db.cuotas.filter((c) => c.estado === 'informada').length - porRevisar
  const faltantes = useFaltantes()
  return (
    <Secciones titulo="Caja" base="/caja" partes={[
      { ruta: 'cuota', texto: 'Cuota de hoy', icono: Wallet, detalle: valor ? `${estados.filter((x) => x === 'pagada').length} de ${aprobados.length} pagaron` : 'No se está cobrando', n: porRevisar, elemento: <DeHoy moviles={aprobados} /> },
      { ruta: 'valor', texto: 'Valor de la cuota', icono: SlidersHorizontal, detalle: valor ? `${pesos(valor)} por día` : 'Sin definir', ancho: 'forma', elemento: <Valor /> },
      { ruta: 'cobradas', texto: 'Cuotas cobradas', icono: CalendarDays, detalle: 'Por fecha y móvil', n: atrasadas, elemento: <Cobradas /> },
      { ruta: 'faltantes', texto: 'Faltantes', icono: Scale, detalle: 'Entregas con plata por aclarar', n: faltantes.length, elemento: (
        <Paginas items={faltantes} etiqueta="Faltantes" icono={Scale} vacio="Ninguna entrega tiene dinero por aclarar." llave={(x) => x.id}>
          {(x) => <Fila a={`/domicilio/${x.domicilioId}`} icono={ICONO.novedades} titulo={x.titulo} detalle={x.detalle} despues={<span className="font-semibold tabular-nums text-ambar-texto">{pesos(x.importe)}</span>} />}
        </Paginas>) },
    ]} />
  )
}

/** Lo que el cliente no pagó completo, y lo que un negocio dice que no le entregaron. */
function useFaltantes() {
  const { db } = useCuenta()
  const lleva = (id: string) => { const m = ultimoMovil(db, id); return m ? nombreMovil(db, m) : '' }
  return db.domicilios.filter((d) => d.estado === 'entregado').flatMap((d) => {
    const falta = faltante(db, d.id), titulo = `${d.codigo} · ${quienPide(db, d.emprendimientoId)}`
    const sinRecibir = db.rendiciones.some((r) => r.domicilioId === d.id && r.estado === 'rechazada') ? porRendirDe(db, d) : 0
    return [
      ...(falta ? [{ id: `${d.id}-f`, domicilioId: d.id, titulo, detalle: `${db.pagos.some((p) => p.domicilioId === d.id && p.tipo === 'recaudo' && p.estado === 'rechazado') ? 'La transferencia no llegó' : 'El cliente no completó'} · ${lleva(d.id)}`, importe: falta }] : []),
      ...(sinRecibir ? [{ id: `${d.id}-r`, domicilioId: d.id, titulo, detalle: `El negocio no lo recibió · ${lleva(d.id)}`, importe: sinRecibir }] : []),
    ]
  })
}

const ORDEN: Record<string, number> = { informada: 0, rechazada: 1, habilitada: 2, pagada: 3 }
function DeHoy({ moviles }: { moviles: Movil[] }) {
  const { db, ahora } = useCuenta()
  const [q, setQ] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const m = moviles.find((x) => x.id === abierto)
  if (!db.configuracion.cuotaDiaria) return (
    <div className="grid grow content-center justify-items-center gap-4 text-center">
      <Redondo icono={Wallet} className="size-16! bg-azul-claro text-azul" />
      <div className="grid gap-1"><h2 className="text-xl font-bold">Aún no cobras cuota</h2><p className="max-w-[34ch] text-suave">Todos los móviles reciben solicitudes. Cuando fijes un valor, solo les llegan a los que paguen o tú habilites.</p></div>
      <Link to="/caja/valor" className={claseBoton()}>Fijar el valor</Link>
    </div>
  )
  const lista = moviles
    .map((x) => ({ m: x, u: db.usuarios.find((u) => u.id === x.id)!, c: cuotaDeHoy(db, x.id, ahora) }))
    .filter(({ m, u }) => `${m.codigo} ${u.nombre}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => (ORDEN[a.c?.estado ?? 'rechazada'] - ORDEN[b.c?.estado ?? 'rechazada']) || a.m.codigo.localeCompare(b.m.codigo, 'es', { numeric: true }))
  return (
    <>
      <div className="flex"><Buscar etiqueta="Buscar un móvil" valor={q} alCambiar={setQ} /></div>
      <Paginas items={lista} clave={q} etiqueta="Cuota de hoy" icono={ICONO.moviles} vacio="Ningún móvil coincide." llave={(x) => x.m.id}>
        {(x) => <div data-cuota={x.m.codigo} className="grid"><Fila alTocar={() => setAbierto(x.m.id)} antes={<Redondo icono={ICONO.moviles} />} titulo={`${x.m.codigo} · ${x.u.nombre}`} detalle={!x.c || x.c.estado === 'rechazada' ? `Placa ${x.m.placa}` : resumenCuota(db, x.m.id, ahora)} despues={<InsigniaCuota c={x.c} />} /></div>}
      </Paginas>
      {m && <DialogoCuota m={m} alCerrar={() => setAbierto(null)} />}
    </>
  )
}

function Valor() {
  const { db, hacer } = useCuenta()
  const actual = db.configuracion.cuotaDiaria
  const [valor, setValor] = useState<number | null>(actual || null)
  return (
    <form className="flex grow flex-col gap-3" onSubmit={(e) => { e.preventDefault(); if (valor !== null) void hacer('fijarCuota', { importe: valor }, valor ? `La cuota quedó en ${pesos(valor)} por día.` : 'Ya no se cobra cuota.') }}>
      <Dinero etiqueta="Lo que paga cada móvil por día" required valor={valor} alCambiar={setValor} ayuda="Escribe 0 para no cobrar." />
      <Nota>{actual ? 'El cambio aplica desde ya. Quien pagó hoy no paga de nuevo.' : 'Al guardarlo, los móviles que no hayan pagado hoy dejan de recibir solicitudes. Pueden terminar las que ya llevan.'}</Nota>
      <Boton type="submit" disabled={valor === null || valor === actual} className="mt-auto min-h-12 lg:mt-2 lg:min-h-11">Guardar</Boton>
    </form>
  )
}

function Cobradas() {
  const { db, ahora, hacer } = useCuenta()
  const [desde, setDesde] = useState(diaLocal(ahora - 6 * 86_400_000))
  const [hasta, setHasta] = useState(diaLocal(ahora))
  const [abierta, setAbierta] = useState<string | null>(null)
  // Un pago sin revisar se muestra siempre, aunque sea de otro día.
  const lista = db.cuotas.filter((c) => c.estado === 'informada' || ((!desde || c.dia >= desde) && (!hasta || c.dia <= hasta)))
    .sort((a, b) => Number(b.estado === 'informada') - Number(a.estado === 'informada') || b.fecha - a.fecha)
  const pagadas = lista.filter((c) => c.estado === 'pagada')
  const x = lista.find((c) => c.id === abierta && c.estado === 'informada')
  const revisar = async (c: Cuota, verificar: boolean) => { if (await hacer('revisarCuota', { cuotaId: c.id, verificar }, verificar ? 'Pago confirmado.' : 'Le avisamos que el pago no llegó.')) setAbierta(null) }
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:max-w-md"><Texto etiqueta="Desde" type="date" valor={desde} alCambiar={setDesde} /><Texto etiqueta="Hasta" type="date" valor={hasta} alCambiar={setHasta} /></div>
      <div className="flex items-end justify-between gap-3"><Cifras datos={[['Cobrado', pesos(pagadas.reduce((s, c) => s + c.importe, 0))], ['Cuotas', pagadas.length]]} />
        <Boton variante="secundario" icono={FileSpreadsheet} disabled={!lista.length} onClick={() => descargarExcel(`cuotas ${desde} a ${hasta}`, ['Día', 'Móvil', 'Valor COP', 'Medio', 'Referencia', 'Estado', 'Registró'], lista.map((c) => [c.dia, nombreMovil(db, c.movilId), c.importe, MEDIOS[c.medio], c.referencia, CUOTAS[c.estado].t, c.registradoPor]))}>Excel</Boton></div>
      <Paginas items={lista} clave={desde + hasta} etiqueta="Cuotas cobradas" icono={HandCoins} vacio="No hay cuotas en esas fechas." llave={(c) => c.id}>
        {(c) => <Fila alTocar={c.estado === 'informada' ? () => setAbierta(c.id) : undefined} titulo={`${nombreMovil(db, c.movilId)}${c.importe ? ` · ${pesos(c.importe)}` : ''}`} detalle={`${diaCorto(c.dia)}${c.estado === 'habilitada' ? '' : ` · ${MEDIOS[c.medio]} ${c.referencia}`}`} despues={<InsigniaDe c={c} />} />}
      </Paginas>
      {x && (
        <Dialogo titulo={`Cuota del ${diaCorto(x.dia)}`} alCerrar={() => setAbierta(null)}>
          <div className="flex min-h-full flex-col gap-4">
            <div><p className="text-sm text-suave">{nombreMovil(db, x.movilId)}</p><p className="importe text-[1.75rem] leading-9">{pesos(x.importe)}</p></div>
            <dl className="lista">{[['Medio', MEDIOS[x.medio]], ['Referencia', x.referencia || 'Sin referencia'], ['Avisó', fechaHora(x.fecha)]].map(([t, v]) => <div key={t} className="flex min-h-12 items-center justify-between gap-4"><dt className="text-suave">{t}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
            <div className="mt-auto flex gap-2 *:min-h-12 *:first:flex-1"><Boton onClick={() => revisar(x, true)}>Sí, llegó</Boton><Boton variante="peligro" onClick={() => revisar(x, false)}>No llegó</Boton></div>
          </div>
        </Dialogo>
      )}
    </>
  )
}
const InsigniaDe = ({ c }: { c: Cuota }) => (c.estado === 'rechazada' ? <span className="shrink-0 text-sm text-suave">No cuenta</span> : <InsigniaCuota c={c} />)
