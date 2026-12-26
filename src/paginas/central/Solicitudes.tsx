import { useCuenta } from '../../datos/sesion'
import { BuscadorDomicilios } from '../../ui/ListaDomicilios'
import { Pantalla } from '../../ui/pantalla'

export function Solicitudes() {
  const { db } = useCuenta()
  return <Pantalla titulo="Solicitudes" ancho="todo"><BuscadorDomicilios domicilios={db.domicilios} /></Pantalla>
}
