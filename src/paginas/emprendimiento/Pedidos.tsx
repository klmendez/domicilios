import { domiciliosVisibles } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Pagina } from '../../ui/base'
import { BuscadorDomicilios } from '../../ui/Buscador'

export function Pedidos() {
  const { db, usuario } = useCuenta()
  return <Pagina titulo="Mis pedidos"><BuscadorDomicilios domicilios={domiciliosVisibles(db, usuario)} /></Pagina>
}
