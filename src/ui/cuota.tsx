// La cuota diaria: lo único que cobra la central. La ven el móvil y la central con las mismas palabras.
import { useState } from 'react'
import { SIN_CUOTA, cuotaDeHoy, nombreMovil, tieneAcceso } from '../dominio/consultas'
import type { Cuota, Db, Medio, Movil } from '../dominio/tipos'
import { useCuenta } from '../datos/sesion'
import { Boton, Dialogo, Insignia, Nota, Opciones, Telefono, type Tono } from './base'
import { MEDIOS, fechaHora, pesos } from './formato'

export const CUOTAS: Record<Cuota['estado'], { t: string; tono: Tono }> = {
  pagada: { t: 'Pagó', tono: 'verde' }, informada: { t: 'Por confirmar', tono: 'ambar' }, habilitada: { t: 'Sin pago', tono: 'azul' }, rechazada: { t: 'No llegó', tono: 'rojo' },
}
export const InsigniaCuota = ({ c }: { c: Cuota | undefined }) => {
  const { t, tono } = c && c.estado !== 'rechazada' ? CUOTAS[c.estado] : { t: 'No ha pagado', tono: 'gris' as const }
  return <Insignia tono={tono}>{t}</Insignia>
}
/** Cómo va el móvil hoy, en una línea. */
export function resumenCuota(db: Db, movilId: string, ahora: number) {
  if (!db.configuracion.cuotaDiaria) return 'Hoy no se cobra'
  const c = cuotaDeHoy(db, movilId, ahora)
  return !c || c.estado === 'rechazada' ? SIN_CUOTA : { pagada: `Pagó ${pesos(c.importe)}`, informada: 'Pago por confirmar', habilitada: 'Habilitado sin pago' }[c.estado]
}

/** Todo lo que la central puede hacer con el acceso de un móvil hoy. */
export function DialogoCuota({ m, alCerrar }: { m: Movil; alCerrar: () => void }) {
  const { db, ahora, hacer } = useCuenta()
  const u = db.usuarios.find((x) => x.id === m.id)!
  const c = cuotaDeHoy(db, m.id, ahora)
  const valor = db.configuracion.cuotaDiaria
  const acceso = tieneAcceso(db, m.id, ahora)
  const [medio, setMedio] = useState<Medio>('efectivo')
  const cerrar = async (r: Promise<unknown>) => { if (await r) alCerrar() }
  const habilitar = (como: 'pagada' | 'sin_pago' | 'quitar', listo: string) => cerrar(hacer('habilitarMovil', { movilId: m.id, como, medio }, listo))
  const revisar = (verificar: boolean) => cerrar(hacer('revisarCuota', { cuotaId: c!.id, verificar }, verificar ? 'Pago confirmado. Ya le llegan solicitudes.' : 'Le avisamos que el pago no llegó.'))
  const viva = c && c.estado !== 'rechazada' ? c : undefined
  return (
    <Dialogo titulo={nombreMovil(db, m.id)} alCerrar={alCerrar}>
      <div className="flex min-h-full flex-col gap-4">
        <div className="flex items-end justify-between gap-3"><div><p className="text-sm text-suave">Cuota de hoy</p><p className="importe text-[1.75rem] leading-9">{pesos(viva && viva.estado !== 'habilitada' ? viva.importe : valor)}</p></div>{valor > 0 && <InsigniaCuota c={c} />}</div>
        <dl className="lista">{([['Nombre', u.nombre], ['Teléfono', <Telefono n={u.telefono} />], ...(viva && viva.estado !== 'habilitada' ? [['Medio', `${MEDIOS[viva.medio]} ${viva.referencia}`]] : []), ...(viva ? [['Fecha', fechaHora(viva.fecha)], ...(viva.estado === 'informada' ? [] : [['Registró', viva.registradoPor]])] : [])] as [string, React.ReactNode][]).map(([t, v]) => <div key={t} className="flex min-h-12 items-center justify-between gap-4"><dt className="text-suave">{t}</dt><dd className="min-w-0 truncate font-medium">{v}</dd></div>)}</dl>
        {!valor ? <Nota>No estás cobrando cuota: le llegan solicitudes sin pagar.</Nota>
          : viva?.estado === 'informada' ? <div className="mt-auto flex gap-2 *:min-h-12 *:first:flex-1"><Boton onClick={() => revisar(true)}>Sí, llegó</Boton><Boton variante="peligro" onClick={() => revisar(false)}>No llegó</Boton></div>
          : viva?.estado !== 'pagada' && <>
            {!acceso && <Nota>No le llegan solicitudes nuevas. Puede terminar las que ya lleva.</Nota>}
            <Opciones etiqueta="¿Cómo te pagó?" columnas valor={medio} alCambiar={setMedio} opciones={(Object.keys(MEDIOS) as Medio[]).map((v) => ({ v, t: MEDIOS[v] }))} />
            <div className="mt-auto grid gap-2 *:min-h-12"><Boton onClick={() => habilitar('pagada', 'Pago recibido. Ya le llegan solicitudes.')}>Recibí {pesos(valor)}</Boton>{!acceso && <Boton variante="secundario" onClick={() => habilitar('sin_pago', 'Puede trabajar hoy sin pagar.')}>Dejarlo trabajar sin pagar</Boton>}</div>
          </>}
        {valor > 0 && acceso && <Boton variante="peligro" className={`min-h-12 ${viva?.estado === 'pagada' ? 'mt-auto' : ''}`} onClick={() => habilitar('quitar', 'Le retiraste el acceso de hoy.')}>Quitarle el acceso de hoy</Boton>}
      </div>
    </Dialogo>
  )
}
