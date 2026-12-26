import { PackageX } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { asignacionVigente, domiciliosVisibles } from '../dominio/consultas'
import type { Domicilio } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import { PantallaEstado } from '../ui/Armazon'
import { claseBoton, useEscritorio } from '../ui/base'
import { Ficha, useMapaServicio } from '../ui/Ficha'

export function DetalleDomicilio() {
  const { id } = useParams()
  const { db, usuario } = useCuenta()
  const d = domiciliosVisibles(db, usuario).find((x) => x.id === id)
  if (!d) return <PantallaEstado icono={PackageX} titulo="Domicilio no encontrado" accion={<Link to="/" className={claseBoton()}>Volver al inicio</Link>}>No existe o tu perfil no puede verlo.</PantallaEstado>
  return <Contenido d={d} />
}
function Contenido({ d }: { d: Domicilio }) {
  const { db } = useCuenta()
  const escritorio = useEscritorio()
  const { marcas, rutas } = useMapaServicio(d)
  const mapa = <Mapa etiqueta="Recorrido del domicilio" marcas={marcas} rutas={rutas} incrustado={!escritorio} seguible={asignacionVigente(db, d.id)?.movilId} className={escritorio ? 'h-full flex-1' : 'h-56'} />
  if (escritorio) return <div className="flex h-full">{mapa}<div className="w-[58%] max-w-[56rem] overflow-y-auto border-l border-borde bg-white pt-2">
    <Ficha d={d} pagina /></div></div>
  return <div className="h-full overflow-y-auto bg-white">{mapa}<Ficha d={d} pagina /></div>
}
