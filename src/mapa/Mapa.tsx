import { Component, Suspense, lazy, type ReactNode } from 'react'
import type { PropsMapa } from './tipos'

// El motor del mapa pesa: se descarga solo cuando una pantalla lo necesita.
const MapaGL = lazy(() => import('./MapaGL'))

class Respaldo extends Component<{ children: ReactNode; className: string }, { fallo: boolean }> {
  state = { fallo: false }
  static getDerivedStateFromError() { return { fallo: true } }
  render() {
    return this.state.fallo
      ? <div role="status" className={`grid place-items-center bg-borde/60 p-4 text-center text-suave ${this.props.className}`}>El mapa no está disponible ahora. El resto de la pantalla funciona.</div>
      : this.props.children
  }
}

export function Mapa(p: PropsMapa) {
  const className = p.className ?? 'h-64'
  return (
    <section aria-label={p.etiqueta} className="contents">
      <Respaldo className={className}>
        <Suspense fallback={<div className={`animate-brillo bg-borde/70 ${className}`} />}><MapaGL {...p} /></Suspense>
      </Respaldo>
    </section>
  )
}
