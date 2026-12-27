import { Bell, Hourglass, MapPinned, PackagePlus, Satellite, Wallet } from 'lucide-react'
import { useState } from 'react'
import { bandeja, cobroAlRecoger, impedimentoMovil, porSitio, saldoDestinatario, serviciosActivos, serviciosCercanos, ubicacionVigente } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Casilla, Nota } from '../../ui/base'
import { hace, pesos, tramo } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { AccesoCircular, AccionCircular, InicioApp } from '../../ui/inicio'
import { Fila, Filas, Llamado, Pantalla } from '../../ui/pantalla'
import { activarSonido, sonidoActivo } from '../../ui/sonido'
import { useGps } from './gps'
import { usePorDecidir } from './Solicitud'
import { ControlGps, Disponibilidad, ProximaParada } from './piezas'

export function Inicio() {
  const { db, usuario, ahora, cola } = useCuenta()
  const { modo, error, lista } = useGps()
  const m = db.moviles.find((x) => x.id === usuario.id)!
  const activos = serviciosActivos(db, usuario.id)
  const porCobrar = activos.filter((d) => d.estado !== 'devolucion_en_curso').reduce((s, d) => s + saldoDestinatario(db, d.id) + (d.estado === 'asignado' ? cobroAlRecoger(db, d) : 0), 0)
  const ofertas = serviciosCercanos(db, usuario)
  // El más cercano sobre el que aún no decide: se ve aquí cuando va en marcha y la tarjeta no puede subir.
  const [cerca] = usePorDecidir()
  const espera = ofertas.filter((s) => s.ofertado)
  // Un servicio recién asignado se anuncia unos minutos, salvo que ya sea la próxima parada.
  const nuevo = db.notificaciones.filter((n) => n.para === bandeja(usuario) && !n.leida && ahora - n.fecha < 10 * 60_000 && n.domicilioId !== lista[0]?.domicilio.id && activos.some((d) => d.id === n.domicilioId && d.estado === 'asignado')).at(-1)
  const anuncio = nuevo && activos.find((d) => d.id === nuevo.domicilioId)
  const pendientes = cola.filter((c) => !c.error && c.comando.tipo !== 'enviarUbicacion').length
  const gps = error ? 'Sin permiso o sin señal de GPS' : modo === 'apagado' ? 'Se activa con tu disponibilidad' : m.ubicacion ? `Ubicación ${hace(m.ubicacion.capturada, ahora)}${ubicacionVigente(m.ubicacion, ahora) ? '' : ', desactualizada'}` : 'Buscando tu ubicación…'
  const sitios = porSitio(lista)
  return (
    <InicioApp nombre={`Móvil ${m.codigo}`} detalle="Mi jornada" titulo={sitios.length ? '¡Vamos a entregar!' : '¿Listo para salir?'}>
      <div className="mt-4 shrink-0 rounded-2xl bg-white p-3 ring-1 ring-azul/10"><Disponibilidad /></div>
      <div className="mt-2 grid shrink-0 gap-2 empty:hidden">
      {anuncio ? <Llamado a={`/domicilio/${anuncio.id}`} icono={Bell} accion="Ver" tono="azul">Te asignaron {anuncio.codigo}</Llamado>
        : pendientes > 0 && <Nota tono="ambar">{pendientes === 1 ? 'Un cambio guardado' : `${pendientes} cambios guardados`}, por enviar.</Nota>}
      {!anuncio && !cerca && espera[0] && <Llamado a={espera.length > 1 ? '/disponibles' : `/disponible/${espera[0].id}`} icono={Hourglass} accion="Ver" tono="azul">{espera.length > 1 ? `Te ofreciste a ${espera.length} servicios` : `Te ofreciste a ${espera[0].codigo}`}<span className="block font-medium text-suave">Esperando a la central</span></Llamado>}
      {!anuncio && cerca && <Llamado a={`/disponible/${cerca.id}`} icono={ICONO.domicilios} accion="Ver">{cerca.aRecogidaKm === null ? `La central necesita un domi en ${cerca.zona.split(' → ')[0]}` : <>La central necesita un domi<span className="block text-base font-bold">a {tramo(cerca.aRecogidaKm)}</span></>}</Llamado>}
      </div>
      <AccionCircular a={sitios.length ? '/ruta' : m.disponible ? '/disponibles' : '/disponibilidad'} icono={sitios.length ? ICONO.recorridos : m.disponible ? PackagePlus : ICONO.moviles} titulo={sitios.length ? <>Ver mi<br />ruta</> : m.disponible ? <>Buscar<br />servicios</> : <>Activar<br />jornada</>} compacta={sitios.length > 0} />
      {sitios.length > 0 ? <div className="shrink-0 rounded-[1.25rem] bg-white p-3.5 ring-1 ring-azul/10"><ProximaParada sitio={sitios[0]} total={sitios.length} /></div>
        : activos.some((d) => d.estado === 'novedad') ? <Nota tono="ambar">La central está revisando tu novedad. Espera su decisión.</Nota>
          : m.disponible && <p className="shrink-0 text-center text-sm text-suave">Te avisaremos cuando te asignen un servicio.</p>}
      <nav aria-label="Accesos rápidos" className="mt-3 grid shrink-0 grid-cols-3 gap-2 lg:gap-8">
        <AccesoCircular a="/disponibles" icono={PackagePlus} titulo="Disponibles" numero={ofertas.length} detalle={ofertas[0]?.aRecogidaKm != null ? `A ${tramo(ofertas[0].aRecogidaKm)}` : undefined} />
        <AccesoCircular a="/servicios" icono={Wallet} titulo="Por cobrar" detalle={pesos(porCobrar)} numero={activos.length} />
        <AccesoCircular a="/disponibilidad" icono={modo === 'apagado' || error ? MapPinned : Satellite} titulo="Ubicación" detalle={gps} aviso={!!error || (modo !== 'apagado' && !ubicacionVigente(m.ubicacion, ahora))} />
      </nav>
    </InicioApp>
  )
}

export function PantallaDisponibilidad() {
  const [sonido, setSonido] = useState(sonidoActivo)
  const { db, usuario, ahora } = useCuenta()
  const impedimento = impedimentoMovil(db, db.moviles.find((x) => x.id === usuario.id)!, ahora)
  return (
    <Pantalla titulo="Disponibilidad" volver="/">
      <Disponibilidad />
      {impedimento && impedimento !== 'No está disponible' && <Filas><Fila a={impedimento.startsWith('Alcanzó') ? '/servicios' : '/perfil/documentos'} icono={ICONO.novedades} titulo={<span className="text-ambar-texto">{impedimento}</span>} detalle="No recibirás servicios nuevos" /></Filas>}
      <ControlGps />
      <Casilla etiqueta="Sonido, voz y vibración para los avisos" valor={sonido} alCambiar={(si) => { activarSonido(si); setSonido(si) }} />
      <p className="-mt-3 pl-8 text-sm text-suave">Funciona con DOMI abierta en la pantalla.</p>
    </Pantalla>
  )
}
