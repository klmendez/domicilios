import { FileSpreadsheet, HandCoins, History, ListPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { historialMovil, movimientosPendientes, saldoContraparte } from '../../dominio/consultas'
import type { Medio } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Dinero, Estado, Insignia, Opciones, Texto, claseBoton, useEscritorio } from '../../ui/base'
import { Liquidaciones, Movimientos, Saldo } from '../../ui/Cuentas'
import { descargarExcel } from '../../ui/excel'
import { ESTADOS, MEDIOS, fechaHora, pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Filtrar } from '../../ui/ListaDomicilios'
import { Acciones, Fila, Paginas, Pantalla, Secciones } from '../../ui/pantalla'

export function CuentaMovil() {
  const { db, usuario } = useCuenta()
  const escritorio = useEscritorio()
  const saldo = saldoContraparte(db, 'movil', usuario.id)
  const historial = historialMovil(db, usuario.id)
  const entregas = db.entregas.filter((e) => e.movilId === usuario.id)
  const mias = db.liquidaciones.filter((l) => l.contraparteId === usuario.id)
  const informar = <Link to="/entregar-dinero" className={claseBoton()}><HandCoins size={18} aria-hidden />Entregar dinero</Link>
  return (
    <Secciones titulo="Mis cuentas" base="/cuenta" acciones={escritorio && informar} resumen={<div className="superficie flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><Saldo saldo={saldo} />{informar}</div>} partes={[
      { ruta: 'movimientos', texto: 'Movimientos', icono: ListPlus, detalle: `${movimientosPendientes(db, 'movil', usuario.id).length} por liquidar`, elemento: <><div className="superficie"><Saldo saldo={saldo} /></div><Movimientos db={db} tipo="movil" id={usuario.id} /></> },
      { ruta: 'entregas', texto: 'Dinero entregado', icono: HandCoins, detalle: `${entregas.filter((e) => e.estado === 'informado').length} por verificar`, elemento: (
        <Paginas items={[...entregas].reverse()} etiqueta="Entregas de dinero" icono={HandCoins} vacio="Aún no informas entregas de dinero." llave={(e) => e.id}>
          {(e) => <Fila icono={HandCoins} titulo={pesos(e.importe)} detalle={`${MEDIOS[e.medio]} · ${fechaHora(e.fecha)}`} despues={<Insignia tono={{ informado: 'ambar', verificado: 'verde', rechazado: 'rojo' }[e.estado] as 'ambar'}>{{ informado: 'Por verificar', verificado: 'Verificada', rechazado: 'Rechazada' }[e.estado]}</Insignia>} />}
        </Paginas>) },
      { ruta: 'historial', texto: 'Historial', icono: History, detalle: historial.length === 1 ? '1 servicio' : `${historial.length} servicios`, elemento: <Historial /> },
      { ruta: 'liquidaciones', texto: 'Liquidaciones', icono: ICONO.liquidaciones, detalle: mias.length ? `${mias.length} ${mias.length === 1 ? 'comprobante' : 'comprobantes'}` : 'Aún no hay', elemento: <Liquidaciones lista={mias} /> },
    ]} />
  )
}
function Historial() {
  const { db, usuario } = useCuenta()
  const [ver, setVer] = useState('')
  const todo = historialMovil(db, usuario.id)
  const lista = todo.filter((h) => !ver || h.estado === ver)
  return (
    <>
      <div className="flex justify-between gap-2"><Filtrar etiqueta="Resultado" className="w-40" valor={ver} alCambiar={setVer} opciones={{ '': 'Todos', entregado: 'Entregados', devuelto: 'Devueltos', cancelado: 'Cancelados' }} />
        <Boton variante="secundario" icono={FileSpreadsheet} disabled={!lista.length} onClick={() => descargarExcel('mis servicios', ['Código', 'Estado', 'Zona', 'Terminado', 'Recaudado COP'], lista.map((h) => [h.codigo, ESTADOS[h.estado], h.zona, fechaHora(h.cerrada), h.recaudado]))}>Excel</Boton></div>
      <Paginas items={lista} clave={ver} etiqueta="Historial" icono={History} vacio="Aún no hay servicios aquí." llave={(h) => h.id}>
        {(h) => <Fila titulo={<span className="flex items-center gap-2">{h.codigo}<Estado de={h.estado} /></span>} detalle={`${h.zona} · ${fechaHora(h.cerrada)}`} despues={<span className="font-semibold tabular-nums">{pesos(h.recaudado)}</span>} />}
      </Paginas>
    </>
  )
}
export function EntregarDinero() {
  const { db, usuario, hacer } = useCuenta()
  const navegar = useNavigate()
  const saldo = saldoContraparte(db, 'movil', usuario.id)
  const [importe, setImporte] = useState<number | null>(saldo > 0 ? saldo : null)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const [referencia, setReferencia] = useState('')
  return (
    <Pantalla titulo="Entregar dinero" volver="/cuenta" encabezado="¿Cuánto entregas a la central?" ancho="forma" alEnviar={async () => { if (importe && (await hacer('informarEntregaDinero', { importe, medio, referencia }, 'Caja verificará la entrega.'))) navegar('/cuenta/entregas', { replace: true }) }}
      pie={<Acciones><Boton type="submit" disabled={!importe}>Informar a caja</Boton></Acciones>}>
      <Dinero etiqueta="Valor" required valor={importe} alCambiar={setImporte} ayuda={saldo > 0 ? `Debes ${pesos(saldo)}.` : 'No debes dinero ahora.'} />
      <Opciones etiqueta="Medio" columnas valor={medio} alCambiar={setMedio} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
      {medio !== 'efectivo' && <Texto etiqueta="Referencia" required valor={referencia} alCambiar={setReferencia} />}
    </Pantalla>
  )
}
