import { useEffect, useRef, useState, type ReactNode } from 'react'

export type Nivel = 'bajo' | 'medio' | 'alto'
const NIVELES: Nivel[] = ['bajo', 'medio', 'alto']
const TEXTO: Record<Nivel, string> = { bajo: 'Ampliar el panel', medio: 'Ampliar el panel del todo', alto: 'Reducir el panel' }

/** Panel inferior con tres alturas. Se arrastra desde la cabecera o se cambia con su botón. */
export function Hoja({ nivel, setNivel, alAltura, bajo = 148, cabecera, children, etiqueta }: {
  nivel: Nivel; setNivel: (n: Nivel) => void; alAltura?: (px: number) => void; bajo?: number; cabecera?: ReactNode; children: ReactNode; etiqueta: string
}) {
  const nodo = useRef<HTMLElement>(null)
  const [total, setTotal] = useState(0)
  const [arrastre, setArrastre] = useState<number | null>(null)
  const inicio = useRef({ y: 0, alto: 0, t: 0, movido: false })
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setTotal(e.contentRect.height))
    o.observe(nodo.current!.parentElement!)
    return () => o.disconnect()
  }, [])
  const alturas: Record<Nivel, number> = { bajo: Math.min(bajo, total), medio: Math.round(total * 0.54), alto: Math.max(0, total - 12) }
  const alto = arrastre ?? alturas[nivel]
  // El mapa solo reencuadra con alturas donde queda mapa a la vista.
  useEffect(() => { if (total && nivel !== 'alto') alAltura?.(alturas[nivel]) }, [nivel, total])

  const soltar = (y: number) => {
    const { alto: a, t, y: y0, movido } = inicio.current
    setArrastre(null)
    if (!movido) return
    const velocidad = (y0 - y) / Math.max(1, performance.now() - t)
    const final = a + (y0 - y) + velocidad * 160
    setNivel(NIVELES.reduce((m, n) => (Math.abs(alturas[n] - final) < Math.abs(alturas[m] - final) ? n : m)))
  }
  return (
    <section ref={nodo} aria-label={etiqueta} style={{ height: alto }}
      className={`absolute inset-x-0 bottom-0 z-20 flex flex-col overflow-hidden rounded-t-xl bg-white shadow-hoja md:left-3 md:right-auto md:w-[26rem] ${arrastre === null ? 'transition-[height] duration-300 ease-natural' : ''}`}>
      <div className="shrink-0 touch-none"
        onPointerDown={(e) => { inicio.current = { y: e.clientY, alto, t: performance.now(), movido: false } }}
        onPointerMove={(e) => {
          if (!e.buttons) return
          const dy = inicio.current.y - e.clientY
          if (!inicio.current.movido && Math.abs(dy) < 6) return
          if (!inicio.current.movido) { inicio.current.movido = true; e.currentTarget.setPointerCapture(e.pointerId) }
          setArrastre(Math.max(80, Math.min(alturas.alto, inicio.current.alto + dy)))
        }}
        onPointerUp={(e) => soltar(e.clientY)} onPointerCancel={(e) => soltar(e.clientY)}>
        <button type="button" aria-label={TEXTO[nivel]} onClick={() => { if (!inicio.current.movido) setNivel(nivel === 'bajo' ? 'medio' : nivel === 'medio' ? 'alto' : 'bajo') }}
          className="grid h-8 w-full place-items-center"><span className="h-1 w-10 rounded-full bg-control" /></button>
        {cabecera}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </section>
  )
}
