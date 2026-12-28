// Lo que el domiciliario anota cuando el negocio solo pidió que fuera alguien: a dónde va y quién recibe.
import { useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { sinDestino, zonaDe } from '../../dominio/consultas'
import type { Domicilio, Punto } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Casilla, Dinero, Nota, Texto } from '../../ui/base'
import { pagador, pesos } from '../../ui/formato'
import { Acciones, Pantalla } from '../../ui/pantalla'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto, type PuntoParcial } from '../../ui/SelectorPunto'
import { telefonoMalo } from '../emprendimiento/pedido'

interface Anotado { entrega: PuntoParcial; indicaciones: string; nombre: string; telefono: string; valor: number | null }
// Si el vehículo arranca, la pantalla se cierra: lo escrito sigue aquí al detenerse.
const borradores = new Map<string, Anotado>()
const inicial = (d: Domicilio): Anotado => borradores.get(d.id) ?? (sinDestino(d)
  ? { entrega: PUNTO_VACIO, indicaciones: '', nombre: '', telefono: '', valor: null }
  : { entrega: d.entrega, indicaciones: d.indicaciones, nombre: d.destinatario.nombre, telefono: d.destinatario.telefono, valor: d.valorProducto })

export function Destino({ d }: { d: Domicilio }) {
  const { db, usuario, hacer } = useCuenta()
  const navegar = useNavigate()
  const base = `/domicilio/${d.id}`
  const [a, setA] = useState(() => inicial(d))
  const poner = (x: Partial<Anotado>) => { const y = { ...a, ...x }; borradores.set(d.id, y); setA(y) }
  const zona = a.entrega.lat !== null ? zonaDe(db, a.entrega as Punto) : undefined
  const fuera = a.entrega.lat !== null && !zona
  const ubicada = puntoCompleto(a.entrega) && !!zona
  const falta = !a.nombre.trim() || !!telefonoMalo(a.telefono) || a.valor === null
  async function guardar() {
    if (!ubicada || falta) return
    const datos = { domicilioId: d.id, destinatario: { nombre: a.nombre.trim(), telefono: a.telefono.trim() }, entrega: a.entrega as Punto, indicaciones: a.indicaciones.trim(), valorProducto: a.valor! }
    if (!(await hacer('completarEntrega', datos, 'Entrega anotada.'))) return
    borradores.delete(d.id)
    navegar(`${base}/recoger`, { replace: true })
  }
  return (
    <Routes>
      <Route index element={(
        <Pantalla titulo={`Entrega de ${d.codigo}`} volver={base} progreso={{ paso: 1, de: 2 }} encabezado="¿A dónde va?" ancho="forma" alEnviar={() => { if (ubicada) navegar(`${base}/destino/recibe`) }} pie={<Acciones><Boton type="submit" disabled={!ubicada}>Continuar</Boton></Acciones>}>
          <div className="flex grow flex-col"><SelectorPunto flexible etiqueta="Dirección de entrega" tipo="entrega" valor={a.entrega} alCambiar={(entrega) => poner({ entrega })} circulos={db.zonas.filter((z) => z.activa)} /></div>
          {fuera ? <Nota tono="rojo">Ese punto está fuera de la zona de cobertura. Llama a la central.</Nota> : zona && <p className="text-sm text-suave">Zona {zona.nombre}. El domicilio vale <b className="font-semibold text-tinta">{pesos(zona.tarifa)}</b>.</p>}
          <Texto etiqueta="Barrio, torre o referencia (opcional)" autoComplete="off" valor={a.indicaciones} alCambiar={(indicaciones) => poner({ indicaciones })} />
        </Pantalla>
      )} />
      <Route path="recibe" element={!ubicada ? <Navigate to={`${base}/destino`} replace /> : (
        <Pantalla titulo={`Entrega de ${d.codigo}`} volver={`${base}/destino`} progreso={{ paso: 2, de: 2 }} encabezado="¿Quién recibe?" ancho="forma" alEnviar={guardar} pie={<Acciones><Boton type="submit" disabled={falta}>Guardar la entrega</Boton></Acciones>}>
          <Texto etiqueta="Nombre" required autoComplete="off" valor={a.nombre} alCambiar={(nombre) => poner({ nombre })} />
          <Texto etiqueta="Celular" type="tel" required autoComplete="off" validar={telefonoMalo} valor={a.telefono} alCambiar={(telefono) => poner({ telefono })} />
          <Dinero etiqueta="¿Cuánto cobras por el producto?" required disabled={a.valor === 0} valor={a.valor} alCambiar={(valor) => poner({ valor })} />
          <Casilla etiqueta="Ya está pagado: no hay que cobrarlo" valor={a.valor === 0} alCambiar={(si) => poner({ valor: si ? 0 : null })} />
          <Nota>El domicilio, {pesos(zona.tarifa)}, lo paga {pagador(db, d, usuario)}. El negocio recibe un aviso con estos datos.</Nota>
        </Pantalla>
      )} />
      <Route path="*" element={<Navigate to={`${base}/destino`} replace />} />
    </Routes>
  )
}
