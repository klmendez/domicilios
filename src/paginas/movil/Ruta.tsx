import { ArrowUp } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { paradas, saldoDestinatario } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { useRutaParadas } from '../../mapa/servicios'
import { marcaMovil, type Marca } from '../../mapa/tipos'
import { Boton, Nota, Vacio, claseBoton, useEscritorio } from '../../ui/base'
import { hace, pesos } from '../../ui/formato'
import { Hoja, type Nivel } from '../../ui/Hoja'
import { ICONO } from '../../ui/iconos'
import { useGps } from './gps'
import { AvisoMarcha, ProximaParada, VERBO } from './piezas'

export function Ruta() {
  const { db, usuario, ahora } = useCuenta()
  const { primero, setPrimero, enMarcha, modo } = useGps()
  const escritorio = useEscritorio()
  const [nivel, setNivel] = useState<Nivel>('medio')
  const [altura, setAltura] = useState(0)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const lista = paradas(db, usuario.id, primero)
  const { rutas, inmediato } = useRutaParadas(lista, m.ubicacion)
  const yo = marcaMovil(db, m, ahora)
  const marcas: Marca[] = [
    ...(yo ? [yo] : []),
    ...lista.map((p, i): Marca => ({ id: p.id, tipo: 'parada', numero: i + 1, siguiente: i === 0, lat: p.punto.lat, lng: p.punto.lng, rotulo: `${VERBO[p.tipo]} ${p.domicilio.codigo.replace('DOM-', '')}`, texto: `Parada ${i + 1}: ${VERBO[p.tipo].toLowerCase()} ${p.domicilio.codigo}` })),
  ]
  const contenido = (
    <div className="px-4 pb-6 sm:px-5">
      {!lista.length ? <Vacio icono={ICONO.recorridos} accion={<Link to="/disponibles" className={claseBoton()}>Ver servicios disponibles</Link>}>Sin paradas por ahora.</Vacio> : <>
        {enMarcha && <div className="mb-3"><AvisoMarcha /></div>}
        <ProximaParada p={lista[0]} recorrido={inmediato} />
        <div className="mt-3 grid gap-2 empty:hidden">
          {inmediato === 'sin' && <Nota tono="ambar">El recorrido no está disponible ahora. Las paradas sí están en su lugar.</Nota>}
          {yo?.estado === 'desactualizado' && <Nota tono="ambar">Tu última ubicación es de {hace(m.ubicacion!.capturada, ahora)}.{modo === 'apagado' && <> <Link to="/perfil" className="font-semibold underline underline-offset-4">Compartir ubicación</Link></>}</Nota>}
        </div>
        {lista.length > 1 && (
          <ol start={2} className="mt-4 divide-y divide-borde border-t border-borde">
            {lista.slice(1).map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 py-3">
                <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-noche text-xs font-bold text-white">{i + 2}</span>
                <Link to={`/domicilio/${p.domicilio.id}`} className="min-h-11 min-w-0 flex-1"><span className="font-semibold">{VERBO[p.tipo]} {p.domicilio.codigo}</span>{p.tipo === 'entrega' && <span className="tabular-nums"> · cobrar {pesos(saldoDestinatario(db, p.domicilio.id))}</span>}<span className="block truncate text-sm text-suave">{p.punto.direccion}</span></Link>
                {p.lista && p.domicilio.id !== lista[0].domicilio.id && <Boton variante="accion" icono={ArrowUp} disabled={enMarcha} onClick={() => setPrimero(p.domicilio.id)} aria-label={`Ir primero a ${VERBO[p.tipo].toLowerCase()} ${p.domicilio.codigo}`}>Ir primero</Boton>}
              </li>
            ))}
          </ol>
        )}
      </>}
    </div>
  )
  const mapa = <Mapa etiqueta="Tu ruta" className="h-full flex-1" marcas={marcas} rutas={rutas} seguible={m.id} creditosArriba={!escritorio} margen={escritorio ? {} : { bottom: altura }} encuadre={lista.map((p) => p.id).join()} />
  if (escritorio) return <div className="flex h-full"><section className="w-[25rem] shrink-0 overflow-y-auto border-r border-borde bg-white"><h1 className="px-5 pb-4 pt-5 text-[1.75rem] font-semibold leading-9">Ruta</h1>{contenido}</section>{mapa}</div>
  return <div className="relative h-full"><h1 className="sr-only">Ruta</h1>{mapa}<Hoja etiqueta="Paradas" nivel={nivel} setNivel={setNivel} alAltura={setAltura} bajo={176}>{contenido}</Hoja></div>
}
