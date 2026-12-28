import { Bell, Hourglass, MapPinned, PackagePlus, Satellite, Wallet } from 'lucide-react'
import { useState } from 'react'
import { SIN_CUOTA, bandeja, cobroAlRecoger, cuotaDeHoy, impedimentoMovil, porSitio, saldoDestinatario, serviciosActivos, serviciosCercanos, tieneAcceso, ubicacionVigente } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Casilla, Nota } from '../../ui/base'
import { hace, km, pesos, tramo } from '../../ui/formato'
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
  const vigente = ubicacionVigente(m.ubicacion, ahora)
  const gps = error ? 'Sin señal o permiso' : modo === 'apagado' ? 'En pausa'
    : !m.ubicacion ? 'Buscando…' : vigente ? hace(m.ubicacion.capturada, ahora) : 'Desactualizada'
  const sitios = porSitio(lista)
  const acceso = tieneAcceso(db, m.id, ahora), revisando = !acceso && cuotaDeHoy(db, m.id, ahora)?.estado === 'informada'
  return (
    <InicioApp encabezado={<Disponibilidad enInicio />}>
      <div className="inicio-operacion flex min-h-16 flex-1 flex-col">
        <div className="inicio-avisos mt-2 grid shrink-0 gap-2 empty:hidden">
          {anuncio ? <Llamado a={`/domicilio/${anuncio.id}`} icono={Bell} accion="Ver" tono="azul">Te asignaron {anuncio.codigo}</Llamado>
            : pendientes > 0 && <Nota tono="ambar">{pendientes === 1 ? 'Un cambio guardado' : `${pendientes} cambios guardados`}, por enviar.</Nota>}
          {!anuncio && !cerca && espera[0] && <Llamado a={espera.length > 1 ? '/disponibles' : `/disponible/${espera[0].id}`} icono={Hourglass} accion="Ver" tono="azul">{espera.length > 1 ? `${espera.length} ofertas en espera` : `${espera[0].codigo} · En espera`}</Llamado>}
          {!anuncio && cerca && <Llamado a={`/disponible/${cerca.id}`} icono={ICONO.domicilios} accion="Ver">{!vigente || cerca.aRecogidaKm === null ? `Recogida en ${cerca.zona.split(' → ')[0]}` : `Recogida a ${tramo(cerca.aRecogidaKm)}`}</Llamado>}
          {!anuncio && !acceso && sitios.length > 0 && <Llamado a="/cuenta/cuota" icono={Wallet} accion="Ver">{revisando ? 'La central revisa tu cuota' : 'Paga la cuota para recibir más servicios'}</Llamado>}
        </div>
        <AccionCircular a={sitios.length ? '/ruta' : !acceso ? '/cuenta/cuota' : m.disponible ? '/disponibles' : '/disponibilidad'} icono={sitios.length ? ICONO.recorridos : revisando ? Hourglass : !acceso ? Wallet : m.disponible ? PackagePlus : ICONO.moviles} titulo={sitios.length ? <>Ver mi <br />ruta</> : revisando ? <>Cuota en <br />revisión</> : !acceso ? <>Pagar la <br />cuota</> : m.disponible ? <>Buscar <br />servicios</> : <>Activar <br />jornada</>} compacta={sitios.length > 0} />
      </div>
      {sitios.length > 0 ? <div className="inicio-parada shrink-0 rounded-[1.25rem] bg-white p-3.5 ring-1 ring-azul/10"><ProximaParada sitio={sitios[0]} total={sitios.length} /></div>
        : activos.some((d) => d.estado === 'novedad') && <Nota tono="ambar">La central está revisando tu novedad. Espera su decisión.</Nota>}
      <nav aria-label="Accesos rápidos" className="mt-3 grid shrink-0 grid-cols-3 gap-2 lg:gap-8">
        <AccesoCircular a="/disponibles" icono={PackagePlus} titulo="Disponibles" numero={ofertas.length} detalle={vigente && ofertas[0]?.aRecogidaKm != null ? `A ${km(ofertas[0].aRecogidaKm)}` : undefined} />
        <AccesoCircular a="/servicios" icono={Wallet} titulo="Por cobrar" detalle={pesos(porCobrar)} numero={activos.length} />
        <AccesoCircular a="/disponibilidad" icono={modo === 'apagado' || error ? MapPinned : Satellite} titulo="Ubicación" detalle={gps} aviso={!!error || (modo !== 'apagado' && !vigente)} />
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
      {impedimento && impedimento !== 'No está disponible' && <Filas><Fila a={impedimento === SIN_CUOTA ? '/cuenta/cuota' : impedimento.startsWith('Alcanzó') ? '/servicios' : '/perfil/documentos'} icono={ICONO.novedades} titulo={<span className="text-ambar-texto">{impedimento}</span>} detalle="No recibirás servicios nuevos" /></Filas>}
      <ControlGps />
      <Casilla etiqueta="Sonido, voz y vibración para los avisos" valor={sonido} alCambiar={(si) => { activarSonido(si); setSonido(si) }} />
      <p className="-mt-3 pl-8 text-sm text-suave">Funciona con DOMI abierta en la pantalla.</p>
    </Pantalla>
  )
}
