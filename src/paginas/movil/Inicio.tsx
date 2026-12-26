import { Bell, MapPinned, PackagePlus, Satellite, Wallet } from 'lucide-react'
import { bandeja, impedimentoMovil, paradas, saldoDestinatario, serviciosActivos, serviciosCercanos, ubicacionVigente } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Nota, Vacio } from '../../ui/base'
import { hace, pesos, tramo } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Fila, Filas, Llamado, Pantalla } from '../../ui/pantalla'
import { useGps } from './gps'
import { ControlGps, Disponibilidad, ProximaParada } from './piezas'

export function Inicio() {
  const { db, usuario, ahora, cola } = useCuenta()
  const { modo, error, primero } = useGps()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const activos = serviciosActivos(db, usuario.id)
  const lista = paradas(db, usuario.id, primero)
  const porCobrar = activos.filter((d) => d.estado !== 'devolucion_en_curso').reduce((s, d) => s + saldoDestinatario(db, d.id), 0)
  const ofertas = serviciosCercanos(db, usuario)
  // El más cercano al que todavía puede postularse.
  const cerca = !impedimentoMovil(db, m, ahora) && ofertas.find((s) => !s.ofertado)
  // Un servicio recién asignado se anuncia unos minutos, salvo que ya sea la próxima parada.
  const nuevo = db.notificaciones.filter((n) => n.para === bandeja(usuario) && !n.leida && ahora - n.fecha < 10 * 60_000 && n.domicilioId !== lista[0]?.domicilio.id && activos.some((d) => d.id === n.domicilioId && d.estado === 'asignado')).at(-1)
  const anuncio = nuevo && activos.find((d) => d.id === nuevo.domicilioId)
  const pendientes = cola.filter((c) => !c.error && c.comando.tipo !== 'enviarUbicacion').length
  const gps = error ? 'Sin permiso o sin señal de GPS' : modo === 'apagado' ? 'No compartes tu ubicación' : m.ubicacion ? `Ubicación ${hace(m.ubicacion.capturada, ahora)}${ubicacionVigente(m.ubicacion, ahora) ? '' : ', desactualizada'}` : 'Buscando tu ubicación…'
  return (
    <Pantalla titulo="Inicio">
      <Disponibilidad />
      {anuncio ? <Llamado a={`/domicilio/${anuncio.id}`} icono={Bell} accion="Ver" tono="azul">Te asignaron {anuncio.codigo}</Llamado>
        : pendientes > 0 && <Nota tono="ambar">{pendientes === 1 ? 'Un cambio guardado' : `${pendientes} cambios guardados`}, por enviar.</Nota>}
      {!anuncio && cerca && <Llamado a={`/disponible/${cerca.id}`} icono={ICONO.domicilios} accion="Ver">{cerca.aRecogidaKm === null ? `La central necesita un domi en ${cerca.zona.split(' → ')[0]}` : <>La central necesita un domi<span className="block text-base font-bold">a {tramo(cerca.aRecogidaKm)}</span></>}</Llamado>}
      <div className={lista[0] ? 'border-t border-borde pt-3' : 'flex grow flex-col justify-center lg:grow-0'}>
        {lista[0] ? <ProximaParada p={lista[0]}  />
          : <Vacio icono={ICONO.recorridos}>{activos.some((d) => d.estado === 'novedad') ? 'La central está revisando tu novedad. Espera su decisión.' : m.disponible ? 'Sin paradas por ahora. Te avisaremos cuando te asignen un servicio.' : 'Actívate para empezar tu jornada.'}</Vacio>}
      </div>
      <Filas etiqueta="Tu jornada">
        {activos.length > 0 && <Fila a="/servicios" icono={Wallet} titulo="Por cobrar hoy" detalle={activos.length === 1 ? '1 servicio activo' : `${activos.length} servicios activos`} despues={<span className="importe text-lg">{pesos(porCobrar)}</span>} />}
        <Fila a="/disponibles" icono={PackagePlus} titulo="Servicios disponibles" detalle={ofertas[0]?.aRecogidaKm != null && `El más cercano, a ${tramo(ofertas[0].aRecogidaKm)}`} despues={<span className="font-semibold tabular-nums text-suave">{ofertas.length}</span>} />
        <Fila a="/disponibilidad" icono={modo === 'apagado' || error ? MapPinned : Satellite} titulo="Ubicación" detalle={<span className={modo === 'apagado' || error ? 'font-medium text-ambar-texto' : ''}>{gps}</span>} />
      </Filas>
    </Pantalla>
  )
}

export function PantallaDisponibilidad() {
  const { db, usuario, ahora } = useCuenta()
  const impedimento = impedimentoMovil(db, db.moviles.find((x) => x.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo="Disponibilidad" volver="/">
      <Disponibilidad />
      {impedimento && impedimento !== 'No está disponible' && <Filas><Fila a={impedimento.startsWith('Alcanzó') ? '/servicios' : '/perfil/documentos'} icono={ICONO.novedades} titulo={<span className="text-ambar-texto">{impedimento}</span>} detalle="No recibirás servicios nuevos" /></Filas>}
      <div className="border-t border-borde pt-4"><ControlGps /></div>
    </Pantalla>
  )
}
