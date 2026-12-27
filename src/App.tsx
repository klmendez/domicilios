import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { agrupar, solicitudPorAtender, tienePermiso } from './dominio/consultas'
import { useSesion } from './datos/sesion'
import { Armazon, CuentaInactiva, Mensajes, type Enlace } from './ui/Armazon'
import { useEscritorio } from './ui/base'
import { ICONO } from './ui/iconos'
import { AccesoCircular } from './ui/inicio'
import { Avisos, PantallaLiquidacion, RutasCuenta } from './paginas/Comunes'
import { Ingreso } from './paginas/Ingreso'
import { Invitado } from './paginas/Invitado'
import { Registro } from './paginas/Registro'
import { Seguimiento } from './paginas/Seguimiento'
import { DetalleDomicilio } from './paginas/DetalleDomicilio'
import { InicioCentral, MapaCentral, Operacion } from './paginas/central/Operacion'
import { Solicitudes } from './paginas/central/Solicitudes'
import { Moviles } from './paginas/central/Moviles'
import { Emprendimientos } from './paginas/central/Emprendimientos'
import { Caja, CuentaContraparte, Liquidar } from './paginas/central/Caja'
import { Reportes } from './paginas/central/Reportes'
import { Configuracion } from './paginas/central/Configuracion'
import { Auditoria } from './paginas/central/Auditoria'
import { Mas } from './paginas/central/Mas'
import { Inicio as InicioE, RepetirEnvio } from './paginas/emprendimiento/Inicio'
import { NuevoDomicilio } from './paginas/emprendimiento/NuevoDomicilio'
import { Cotizaciones, DetalleCotizacion, Pedidos } from './paginas/emprendimiento/Pedidos'
import { Cuentas, PlanComercial } from './paginas/emprendimiento/Cuentas'
import { Lugares } from './paginas/emprendimiento/Lugares'
import { ProveedorGps } from './paginas/movil/gps'
import { Inicio as InicioM, PantallaDisponibilidad } from './paginas/movil/Inicio'
import { PantallaNota } from './paginas/movil/NotaVoz'
import { AlertaSolicitudes } from './paginas/movil/Solicitud'
import { Disponible, Servicios } from './paginas/movil/Servicios'
import { Paradas, Ruta } from './paginas/movil/Ruta'
import { CuentaMovil, EntregarDinero } from './paginas/movil/CuentaMovil'
import { Documentos } from './paginas/movil/Perfil'
import { DetalleServicio } from './paginas/movil/DetalleServicio'

export function App() {
  return (
    <>
      <Mensajes />
      <Routes>
        <Route path="/registro/*" element={<Registro />} />
        <Route path="/seguimiento/:token/*" element={<Seguimiento />} />
        <Route path="/*" element={<Privado />} />
      </Routes>
    </>
  )
}

function Privado() {
  const { usuario, db } = useSesion()
  if (!usuario) return <Routes><Route path="invitado/*" element={<Invitado />} /><Route path="*" element={<Ingreso />} /></Routes>
  if (usuario.estado !== 'aprobada') return <CuentaInactiva />
  if (usuario.rol === 'movil') return <Domiciliario />
  if (usuario.rol === 'emprendimiento') return <Negocio porResponder={agrupar(db.domicilios.filter((d) => d.emprendimientoId === usuario.id && d.estado === 'cotizado')).length} invitado={!!usuario.invitado} />
  return <Central />
}
const alInicio = <Route path="*" element={<Navigate to="/" replace />} />

function Domiciliario() {
  const { pathname } = useLocation()
  const enlaces: Enlace[] = [
    { a: '/', texto: 'Inicio', icono: ICONO.inicio },
    { a: pathname === '/disponibles' ? '/disponibles' : '/servicios', texto: 'Servicios', icono: ICONO.domicilios },
    { a: '/ruta', texto: 'Ruta', icono: ICONO.recorridos },
    { a: '/cuenta', texto: 'Cuentas', icono: ICONO.recaudos },
    { a: '/perfil', texto: 'Perfil', icono: ICONO.perfil },
  ]
  return (
    <ProveedorGps>
      <AlertaSolicitudes />
      <Armazon enlaces={enlaces} abajo={enlaces}>
        <Routes>
          <Route index element={<InicioM />} />
          <Route path="disponibilidad" element={<PantallaDisponibilidad />} />
          <Route path="servicios" element={<Servicios vista="asignados" />} />
          <Route path="disponibles" element={<Servicios vista="disponibles" />} />
          <Route path="disponible/:id" element={<Disponible />} />
          <Route path="ruta" element={<Ruta />} />
          <Route path="ruta/paradas" element={<Paradas />} />
          <Route path="cuenta/*" element={<CuentaMovil />} />
          <Route path="entregar-dinero" element={<EntregarDinero />} />
          <Route path="liquidacion/:id" element={<PantallaLiquidacion volver="/cuenta/liquidaciones" />} />
          <Route path="perfil/*" element={<RutasCuenta extras={<><AccesoCircular a="/perfil/documentos" icono={ICONO.liquidaciones} titulo="Documentos" /><AccesoCircular a="/disponibilidad" icono={ICONO.ubicacion} titulo="Disponibilidad y ubicación" /></>}><Route path="documentos" element={<Documentos />} /></RutasCuenta>} />
          <Route path="domicilio/*" element={<DetalleServicio />} />
          <Route path="avisos" element={<Avisos />} />
          <Route path="nota" element={<PantallaNota />} />
          {alInicio}
        </Routes>
      </Armazon>
    </ProveedorGps>
  )
}

function Negocio({ porResponder, invitado }: { porResponder: number; invitado: boolean }) {
  const enlaces: Enlace[] = [
    { a: '/', texto: 'Inicio', icono: ICONO.inicio },
    { a: '/pedidos', texto: 'Pedidos', icono: ICONO.domicilios, pendientes: porResponder },
    { a: '/nuevo', texto: 'Solicitar', icono: ICONO.solicitar, destacado: true },
    { a: '/cuentas', texto: 'Cuentas', icono: ICONO.recaudos },
    { a: '/lugares', texto: 'Lugares', icono: ICONO.ubicacion },
  ]
  return (
    <Armazon enlaces={enlaces} abajo={enlaces}>
      <Routes>
        <Route index element={<InicioE />} />
        <Route path="repetir" element={<RepetirEnvio />} />
        <Route path="nuevo/*" element={<NuevoDomicilio />} />
        {/* Al abrirse la sesión de invitado, sigue directo a pedir. */}
        <Route path="invitado/*" element={<Navigate to="/nuevo" replace />} />
        <Route path="pedidos" element={<Pedidos />} />
        <Route path="cotizaciones" element={<Cotizaciones />} />
        <Route path="cotizaciones/:id" element={<DetalleCotizacion />} />
        <Route path="cuentas/*" element={<Cuentas />} />
        <Route path="liquidacion/:id" element={<PantallaLiquidacion volver="/cuentas/liquidaciones" />} />
        <Route path="lugares/*" element={<Lugares />} />
        <Route path="domicilio/*" element={<DetalleDomicilio />} />
        <Route path="avisos" element={<Avisos />} />
        <Route path="perfil/*" element={<RutasCuenta volver="/" extras={!invitado && <AccesoCircular a="/perfil/plan" icono={ICONO.liquidaciones} titulo="Plan comercial" />}><Route path="plan" element={<PlanComercial />} /></RutasCuenta>} />
        {alInicio}
      </Routes>
    </Armazon>
  )
}

function Central() {
  const { usuario, db, ahora } = useSesion()
  const escritorio = useEscritorio()
  const puede = (p: Parameters<typeof tienePermiso>[1]) => tienePermiso(usuario!, p)
  const porAprobar = (rol: 'movil' | 'emprendimiento') => (puede('cuentas') ? db.usuarios.filter((u) => u.rol === rol && u.estado === 'pendiente').length : 0)
  const porVerificar = db.pagos.filter((p) => p.estado === 'informado').length + db.entregas.filter((e) => e.estado === 'informado').length
  const por = {
    inicio: { a: '/', texto: 'Inicio', icono: ICONO.inicio },
    solicitudes: { a: '/solicitudes', texto: 'Solicitudes', icono: ICONO.solicitudes, pendientes: agrupar(db.domicilios.filter((d) => solicitudPorAtender(d, ahora))).length },
    mapa: { a: '/mapa', texto: 'Mapa', icono: ICONO.recorridos },
    moviles: { a: '/moviles', texto: 'Móviles', icono: ICONO.moviles, pendientes: porAprobar('movil') },
    caja: puede('caja') && { a: '/caja', texto: 'Caja', icono: ICONO.recaudos, pendientes: porVerificar },
    negocios: { a: '/emprendimientos', texto: 'Emprendimientos', icono: ICONO.emprendimientos, pendientes: porAprobar('emprendimiento') },
    reportes: { a: '/reportes', texto: 'Reportes', icono: ICONO.reportes },
    configuracion: puede('configuracion') && { a: '/configuracion', texto: 'Configuración', icono: ICONO.configuracion },
    auditoria: puede('auditoria') && { a: '/auditoria', texto: 'Auditoría', icono: ICONO.auditoria },
    cuenta: { a: '/perfil', texto: 'Mi cuenta', icono: ICONO.perfil },
  }
  const lista = (x: (Enlace | false)[]) => x.filter((e): e is Enlace => !!e)
  const resto = lista([por.caja ? por.moviles : false, por.negocios, por.reportes, por.configuracion, por.auditoria, por.cuenta])
  const abajo = lista([por.inicio, por.solicitudes, por.mapa, por.caja || por.moviles, { a: '/mas', texto: 'Más', icono: ICONO.mas, pendientes: resto.reduce((s, e) => s + (e.pendientes ?? 0), 0) }])
  const mas = escritorio ? undefined : '/mas'
  return (
    <Armazon enlaces={lista([por.inicio, por.solicitudes, por.moviles, por.caja, por.negocios, por.reportes, por.configuracion, por.auditoria])} abajo={abajo}>
      <Routes>
        <Route index element={escritorio ? <Operacion /> : <InicioCentral />} />
        <Route path="solicitudes" element={<Solicitudes />} />
        <Route path="mapa" element={escritorio ? <Navigate to="/" replace /> : <MapaCentral />} />
        <Route path="moviles/*" element={<Moviles volver={por.caja ? mas : undefined} />} />
        <Route path="emprendimientos/*" element={<Emprendimientos volver={mas} />} />
        {por.caja && <>
          <Route path="caja/*" element={<Caja />} />
          <Route path="saldo/:tipo/:id" element={<CuentaContraparte />} />
          <Route path="liquidar/:tipo/:id" element={<Liquidar />} />
          <Route path="liquidacion/:id" element={<PantallaLiquidacion volver="/caja/liquidaciones" />} />
        </>}
        <Route path="reportes/*" element={<Reportes volver={mas} />} />
        {por.configuracion && <Route path="configuracion/*" element={<Configuracion volver={mas} />} />}
        {por.auditoria && <Route path="auditoria" element={<Auditoria volver={mas} />} />}
        <Route path="mas" element={escritorio ? <Navigate to="/" replace /> : <Mas enlaces={resto} />} />
        <Route path="domicilio/*" element={<DetalleDomicilio />} />
        <Route path="avisos" element={<Avisos />} />
        <Route path="perfil/*" element={<RutasCuenta volver={mas ?? '/'} />} />
        {alInicio}
      </Routes>
    </Armazon>
  )
}
