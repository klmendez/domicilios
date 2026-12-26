import { useState } from 'react'
import { ESTADOS_CERRADOS } from '../dominio/consultas'
import type { Domicilio, EstadoDomicilio } from '../dominio/tipos'
import { Lista, Superficie, Texto } from './base'
import { ESTADOS } from './formato'
import { ListaDomicilios } from './ListaDomicilios'

type Filtro = 'activos' | 'todos' | EstadoDomicilio
const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function BuscadorDomicilios({ domicilios }: { domicilios: Domicilio[] }) {
  const [texto, setTexto] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('activos')
  const q = normal(texto.trim())
  const lista = domicilios
    .filter((d) => filtro === 'todos' || (filtro === 'activos' ? !ESTADOS_CERRADOS.includes(d.estado) : d.estado === filtro))
    .filter((d) => !q || normal([d.codigo, d.referencia, d.producto, d.destinatario.nombre, d.entrega.direccion].join(' ')).includes(q))
    .sort((a, b) => b.creado - a.creado)
  return (
    <Superficie>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,26rem)_14rem]">
        <Texto etiqueta="Buscar" type="search" placeholder="Código, referencia, destinatario o dirección" valor={texto} alCambiar={setTexto} />
        <Lista etiqueta="Estado" valor={filtro} alCambiar={setFiltro} opciones={{ activos: 'Activos', todos: 'Todos', ...ESTADOS }} />
      </div>
      <ListaDomicilios domicilios={lista} vacio="Ningún domicilio coincide. Prueba con otro estado o búsqueda." />
    </Superficie>
  )
}
