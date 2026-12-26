import { MapPin } from 'lucide-react'
import type { ClienteFrecuente } from '../../dominio/consultas'
import type { Emprendimiento } from '../../dominio/tipos'

/** A quién se le envía más: un toque llena nombre, teléfono y dirección. */
export function Frecuentes({ clientes, direcciones, alElegirCliente, alElegirDireccion }: {
  clientes: ClienteFrecuente[]; direcciones: Emprendimiento['direcciones']
  alElegirCliente: (c: ClienteFrecuente) => void; alElegirDireccion: (d: Emprendimiento['direcciones'][number]) => void
}) {
  if (!clientes.length && !direcciones.length) return null
  const clase = 'flex min-h-14 w-44 shrink-0 snap-start items-center gap-2.5 rounded-md border border-borde bg-white px-3 py-1.5 text-left transition-[border-color,background-color,scale] hover:border-control hover:bg-azul-claro active:scale-[0.98]'
  const textos = (t: string, s: string) => <span className="min-w-0"><span className="block truncate text-sm font-semibold">{t}</span><span className="block truncate text-xs text-suave">{s}</span></span>
  return (
    <section aria-label="Clientes y direcciones frecuentes" className="min-w-0">
      <h2 className="mb-1.5 text-sm font-medium">Enviar de nuevo a</h2>
      <ul className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:thin] sm:mx-0 sm:scroll-px-0 sm:px-0">
        {clientes.slice(0, 8).map((c) => (
          <li key={c.telefono}><button type="button" className={clase} onClick={() => alElegirCliente(c)}>
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-azul-claro text-sm font-bold text-azul">{c.nombre[0]?.toUpperCase()}</span>{textos(c.nombre, c.entrega.direccion)}
          </button></li>
        ))}
        {direcciones.map((d) => (
          <li key={d.id}><button type="button" className={clase} onClick={() => alElegirDireccion(d)}>
            <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-fondo text-azul"><MapPin size={17} /></span>{textos(d.etiqueta, d.direccion)}
          </button></li>
        ))}
      </ul>
    </section>
  )
}
