import { useCuenta } from '../../datos/sesion'
import { Pagina } from '../../ui/base'
import { BuscadorDomicilios } from '../../ui/Buscador'

export function Solicitudes() {
  const { db } = useCuenta()
  return <Pagina titulo="Solicitudes"><BuscadorDomicilios domicilios={db.domicilios} /></Pagina>
}
