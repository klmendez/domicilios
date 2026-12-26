import { Camera, KeyRound, PenLine } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Prueba, TipoPrueba } from '../dominio/tipos'
import { Boton, Opciones, Texto } from './base'

/** Reduce la foto antes de guardarla: basta como evidencia y no llena el almacenamiento. */
async function reducir(archivo: File): Promise<string> {
  const img = await createImageBitmap(archivo)
  const escala = Math.min(1, 900 / Math.max(img.width, img.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(img.width * escala)
  lienzo.height = Math.round(img.height * escala)
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height)
  return lienzo.toDataURL('image/jpeg', 0.7)
}
const TIPOS = { codigo: { t: 'Código', icono: KeyRound }, foto: { t: 'Foto', icono: Camera }, firma: { t: 'Firma', icono: PenLine } }

export function CapturaPrueba({ tipos, valor, alCambiar }: { tipos: TipoPrueba[]; valor: Prueba; alCambiar: (p: Prueba) => void }) {
  const [error, setError] = useState('')
  return (
    <div className="grid gap-4">
      <Opciones etiqueta="Prueba de entrega" columnas valor={valor.tipo} alCambiar={(tipo) => alCambiar({ tipo, valor: '' })} opciones={tipos.map((v) => ({ v, ...TIPOS[v] }))} />
      {valor.tipo === 'codigo' && (
        <Texto etiqueta="Código del destinatario" ayuda="Aparece en su enlace de seguimiento." inputMode="numeric" maxLength={4} autoComplete="off"
          valor={valor.valor} alCambiar={(v) => alCambiar({ tipo: 'codigo', valor: v.replace(/\D/g, '') })} validar={(v) => v.length < 4 && 'El código tiene 4 números.'} />
      )}
      {valor.tipo === 'foto' && (
        <label className="grid min-h-24 cursor-pointer place-items-center rounded-md border border-dashed border-control bg-fondo p-3 text-sm font-semibold text-azul has-focus-visible:outline-2 has-focus-visible:outline-vivo">
          {valor.valor ? <img src={valor.valor} alt="Foto elegida como prueba" className="max-h-48 rounded-sm" /> : <span className="flex items-center gap-2"><Camera size={20} aria-hidden />Tomar o elegir una foto</span>}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try { alCambiar({ tipo: 'foto', valor: await reducir(f) }); setError('') } catch { setError('No se pudo leer la imagen. Prueba con otra.') }
          }} />
        </label>
      )}
      {error && <p role="alert" className="text-sm font-medium text-rojo-texto">{error}</p>}
      {valor.tipo === 'firma' && <Firma alCambiar={(v) => alCambiar({ tipo: 'firma', valor: v })} />}
    </div>
  )
}

function Firma({ alCambiar }: { alCambiar: (v: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const trazando = useRef(false)
  const punto = (e: React.PointerEvent) => {
    const c = ref.current!, r = c.getBoundingClientRect()
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height] as const
  }
  const limpiar = () => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); alCambiar('') }
  return (
    <div>
      <div className="flex items-center justify-between"><p className="text-sm font-medium">Firma de quien recibe</p><Boton variante="texto" onClick={limpiar}>Borrar</Boton></div>
      <canvas ref={ref} width={600} height={220} aria-label="Espacio para firmar con el dedo" className="w-full touch-none rounded-md border border-control bg-white"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); trazando.current = true; const x = ref.current!.getContext('2d')!; x.lineWidth = 4; x.lineCap = 'round'; x.strokeStyle = '#101828'; x.beginPath(); x.moveTo(...punto(e)) }}
        onPointerMove={(e) => { if (!trazando.current) return; const x = ref.current!.getContext('2d')!; x.lineTo(...punto(e)); x.stroke() }}
        onPointerUp={() => { trazando.current = false; alCambiar(ref.current!.toDataURL('image/png')) }} />
    </div>
  )
}
