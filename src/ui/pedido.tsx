// Un color por pedido (un envío con varias entregas es uno solo), para no confundir paquetes ni cobros cuando se llevan varios. Siempre acompaña al código: nunca es la única pista.
import { serviciosActivos } from '../dominio/consultas'
import type { Db } from '../dominio/tipos'

// Lejos del naranja, el verde y el rojo de los estados. Todos admiten letra blanca encima.
const COLORES = ['#0f766e', '#7c3aed', '#be185d', '#0369a1', '#4d7c0f', '#57534e']
/** Cada pedido conserva su color mientras el móvil lo lleva. */
export function coloresPedidos(db: Db, movilId: string): Record<string, string> {
  const r: Record<string, string> = {}
  const deEnvio = new Map<string, string>()
  for (const d of serviciosActivos(db, movilId)) {
    const envio = d.envioId ?? d.id, visto = deEnvio.get(envio)
    if (visto) { r[d.id] = visto; continue }
    const n = Number(d.codigo.replace(/\D/g, '')) || 0
    const libre = COLORES.map((_, i) => COLORES[(n + i) % COLORES.length]).find((c) => !Object.values(r).includes(c))
    r[d.id] = libre ?? COLORES[n % COLORES.length]
    deEnvio.set(envio, r[d.id])
  }
  return r
}
export const Pedido = ({ codigo, color }: { codigo: string; color: string }) => <span className="inline-flex h-5.5 shrink-0 items-center rounded-sm px-1.5 text-xs font-bold tabular-nums text-white" style={{ background: color }}>{codigo}</span>
