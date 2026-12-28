import { FileSpreadsheet, ListFilter } from 'lucide-react'
import { useState } from 'react'
import { esInvitado, nombreMovil, nombreZona, saldoCargo, porRendirDe, quienPide, saldoDestinatario, tarifa } from '../../dominio/consultas'
import type { ConceptoCargo, Cuota } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Cifras, Dialogo, Lista, Texto, useEscritorio } from '../../ui/base'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, diaLocal, fechaHora, finDia, inicioDia, pesos } from '../../ui/formato'
import { ICONO, ICONO_ESTADO } from '../../ui/iconos'
import { Fila, Paginas, Secciones } from '../../ui/pantalla'

const DIA = 86_400_000
interface Filtros { desde: string; hasta: string; emprendimiento: string; movil: string; estado: string; zona: string }

export function Reportes({ volver }: { volver?: string }) {
  const { ahora } = useCuenta()
  const [f, setF] = useState<Filtros>({ desde: diaLocal(ahora - 7 * DIA), hasta: diaLocal(ahora), emprendimiento: '', movil: '', estado: '', zona: '' })
  return (
    <Secciones titulo="Reportes" base="/reportes" volver={volver} partes={[
      { ruta: 'operativos', texto: 'Operativos', icono: ICONO.domicilios, detalle: 'Servicios por fecha, zona y móvil', ancho: 'todo', elemento: <Operativos f={f} setF={setF} /> },
      { ruta: 'financieros', texto: 'Financieros', icono: ICONO.recaudos, detalle: 'Cuotas, domicilios y productos', ancho: 'todo', elemento: <Financieros f={f} setF={setF} /> },
    ]} />
  )
}
interface P { f: Filtros; setF: (f: Filtros) => void }

function Barra({ f, setF, financiero, excel }: P & { financiero?: boolean; excel: () => unknown }) {
  const { db } = useCuenta()
  const [abierto, setAbierto] = useState(false)
  const n = [f.emprendimiento, ...(financiero ? [] : [f.movil, f.estado, f.zona])].filter(Boolean).length
  const campo = (k: keyof Filtros) => ({ valor: f[k], alCambiar: (v: string) => setF({ ...f, [k]: v }) })
  const dia = (d: string) => (d ? new Date(inicioDia(d)).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '…')
  return (
    <div className="flex items-center gap-2">
      <Boton variante="secundario" icono={ListFilter} className="min-w-0 flex-1 lg:flex-none" onClick={() => setAbierto(true)}><span className="truncate">{dia(f.desde)} a {dia(f.hasta)}{n > 0 && ` · ${n} ${n === 1 ? 'filtro' : 'filtros'}`}</span></Boton>
      <Boton variante="secundario" icono={FileSpreadsheet} onClick={excel} aria-label="Descargar Excel">Excel</Boton>
      {abierto && (
        <Dialogo titulo="Período y filtros" alCerrar={() => setAbierto(false)}>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); setAbierto(false) }}>
            <div className="grid grid-cols-2 gap-3"><Texto etiqueta="Desde" type="date" required {...campo('desde')} /><Texto etiqueta="Hasta" type="date" required {...campo('hasta')} /></div>
            <Lista etiqueta="Emprendimiento" {...campo('emprendimiento')} opciones={[['', 'Todos'], ...db.emprendimientos.filter((e) => !esInvitado(db, e.id)).map((e): [string, string] => [e.id, e.nombre])]} />
            {!financiero && <>
              <Lista etiqueta="Móvil" {...campo('movil')} opciones={[['', 'Todos'], ...db.moviles.map((m): [string, string] => [m.id, m.codigo])]} />
              <Lista etiqueta="Zona de entrega" {...campo('zona')} opciones={[['', 'Todas'], ...db.zonas.map((z): [string, string] => [z.id, z.nombre])]} />
              <Lista etiqueta="Estado" {...campo('estado')} opciones={{ '': 'Todos', ...ESTADOS }} />
            </>}
            <Boton type="submit">Ver el reporte</Boton>
          </form>
        </Dialogo>
      )}
    </div>
  )
}

function Operativos({ f, setF }: P) {
  const escritorio = useEscritorio()
  const { db } = useCuenta()
  const pagado = (id: string, e: 'verificado' | 'informado') => db.pagos.filter((p) => p.domicilioId === id && p.estado === e).reduce((s, p) => s + p.importe, 0)
  const filas = db.domicilios
    .map((d) => ({ d, movilId: db.asignaciones.filter((a) => a.domicilioId === d.id).at(-1)?.movilId }))
    .filter(({ d, movilId }) => (!f.desde || d.creado >= inicioDia(f.desde)) && (!f.hasta || d.creado <= finDia(f.hasta))
      && (!f.emprendimiento || d.emprendimientoId === f.emprendimiento) && (!f.movil || movilId === f.movil) && (!f.estado || d.estado === f.estado) && (!f.zona || d.zonaId === f.zona))
    .sort((a, b) => b.d.creado - a.d.creado)
    .map(({ d, movilId }) => ({ d, movil: movilId ? nombreMovil(db, movilId) : '', tarifa: tarifa(d) ?? 0, verificado: pagado(d.id, 'verificado'), informado: pagado(d.id, 'informado'), saldo: saldoDestinatario(db, d.id) }))
  const entregados = filas.filter((x) => x.d.estado === 'entregado')
  const suma = (g: (x: (typeof filas)[number]) => number) => filas.reduce((s, x) => s + g(x), 0)
  return (
    <>
      <Barra f={f} setF={setF} excel={() => descargarExcel(`domicilios ${f.desde} a ${f.hasta}`,
        ['Código', 'Creado', 'Estado', 'Emprendimiento', 'Referencia', 'Zona', 'Móvil', 'Producto COP', 'Domicilio COP', 'Verificado COP', 'Por verificar COP', 'Saldo destinatario COP'],
        filas.map((x) => [x.d.codigo, fechaHora(x.d.creado), ESTADOS[x.d.estado], quienPide(db, x.d.emprendimientoId), x.d.referencia, nombreZona(db, x.d.zonaId), x.movil, x.d.valorProducto, x.tarifa, x.verificado, x.informado, x.saldo]))} />
      <Cifras datos={[['Servicios', filas.length], ['Entregados', entregados.length], ['Domicilios', pesos(entregados.reduce((s, x) => s + x.tarifa, 0))], ['Verificado', pesos(suma((x) => x.verificado))], ['Por verificar', pesos(suma((x) => x.informado))]]} />
      <Paginas items={filas} clave={JSON.stringify(f)} etiqueta="Servicios" icono={ICONO.reportes} vacio="No hay servicios con esos filtros." llave={(x) => x.d.id}>
        {(x) => <Fila a={`/domicilio/${x.d.id}`} icono={ICONO_ESTADO[x.d.estado]} titulo={`${x.d.codigo} · ${ESTADOS[x.d.estado]}`} detalle={[quienPide(db, x.d.emprendimientoId), ...(escritorio ? [x.movil, nombreZona(db, x.d.zonaId)] : [])].filter(Boolean).join(' · ')}
          despues={<span className="text-right"><span className="block font-semibold tabular-nums">{pesos(x.tarifa)}</span>{x.saldo > 0 && <span className="text-xs text-suave">saldo {pesos(x.saldo)}</span>}</span>} />}
      </Paginas>
    </>
  )
}

const DEL_MOVIL: [ConceptoCargo, string][] = [['domicilio', 'Domicilios'], ['devolucion', 'Devoluciones'], ['cancelacion', 'Cancelaciones']]
function Financieros({ f, setF }: P) {
  const { db } = useCuenta()
  const cargos = db.cargos.filter((c) => !c.anulado && (!f.desde || c.fecha >= inicioDia(f.desde)) && (!f.hasta || c.fecha <= finDia(f.hasta)) && (!f.emprendimiento || c.emprendimientoId === f.emprendimiento))
  const total = (lista: { importe: number }[]) => lista.reduce((s, c) => s + c.importe, 0)
  const cuotas = (estado: Cuota['estado']) => total(db.cuotas.filter((c) => c.estado === estado && (!f.desde || c.dia >= f.desde) && (!f.hasta || c.dia <= f.hasta)))
  const productos = cargos.filter((c) => c.acreedor === 'emprendimiento')
  const delMovil = DEL_MOVIL.map(([c, t]): [string, number] => [t, total(cargos.filter((x) => x.concepto === c && x.acreedor === 'movil'))])
  const grupos: [string, string, [string, number][]][] = [
    ['Central', 'Lo que gana la central', [['Cuotas cobradas', cuotas('pagada')], ['Cuotas por confirmar', cuotas('informada')]]],
    ['Domiciliarios', 'Lo que ganan por sus servicios', [...delMovil.filter(([, v], i) => !i || v), ['Total', delMovil.reduce((s, [, v]) => s + v, 0)]]],
    ['Negocios', 'Productos vendidos con domicilio', [['Valor de los productos', total(productos)], ['Por cobrar al cliente', productos.reduce((s, c) => s + saldoCargo(db, c), 0)],
      ['Por recibir de los móviles', db.domicilios.filter((d) => !f.emprendimiento || d.emprendimientoId === f.emprendimiento).reduce((s, d) => s + porRendirDe(db, d), 0)]]],
  ]
  return (
    <>
      <Barra f={f} setF={setF} financiero excel={() => descargarExcel(`finanzas ${f.desde} a ${f.hasta}`, ['Grupo', 'Concepto', 'Valor COP'], grupos.flatMap(([g, , x]) => x.map(([t, v]) => [g, t, v])))} />
      <div className="grid gap-3 lg:grid-cols-3 lg:gap-8">
        {grupos.map(([g, detalle, filas]) => (
          <section key={g} className="border-t-2 border-azul pt-2"><h2 className="font-bold">{g}</h2><p className="text-sm text-suave">{detalle}</p>
            <dl className="mt-1">{filas.map(([t, v]) => <div key={t} className={`flex items-baseline justify-between gap-3 py-1 ${t === 'Total' ? 'font-bold' : ''}`}><dt>{t}</dt><dd className="font-semibold tabular-nums">{pesos(v)}</dd></div>)}</dl></section>
        ))}
      </div>
      <p className="text-sm text-suave">La central solo recibe las cuotas. Lo pendiente de los móviles es a hoy.</p>
    </>
  )
}
