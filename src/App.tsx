import { Navigate, Route, Routes } from 'react-router-dom'
import { serviciosActivos, tienePermiso } from './dominio/consultas'
import { useSesion } from './datos/sesion'
import { Armazon, CuentaInactiva, Mensajes, type Enlace } from './ui/Armazon'
import { ICONO } from './ui/iconos'
import { Ingreso } from './paginas/Ingreso'
import { Registro } from './paginas/Registro'
import { Seguimiento } from './paginas/Seguimiento'
import { DetalleDomicilio } from './paginas/DetalleDomicilio'
import { Operacion, POR_ATENDER } from './paginas/central/Operacion'
import { Solicitudes } from './paginas/central/Solicitudes'
import { Moviles } from './paginas/central/Moviles'
import { Emprendimientos } from './paginas/central/Emprendimientos'
import { Caja } from './paginas/central/Caja'
import { Reportes } from './paginas/central/Reportes'
import { Configuracion } from './paginas/central/Configuracion'
import { Auditoria } from './paginas/central/Auditoria'
import { Inicio as InicioE } from './paginas/emprendimiento/Inicio'
import { NuevoDomicilio } from './paginas/emprendimiento/NuevoDomicilio'
import { Pedidos } from './paginas/emprendimiento/Pedidos'
import { Recaudos } from './paginas/emprendimiento/Recaudos'
import { Direcciones } from './paginas/emprendimiento/Direcciones'
import { ProveedorGps } from './paginas/movil/gps'
import { Inicio as InicioM } from './paginas/movil/Inicio'
import { Servicios } from './paginas/movil/Servicios'
import { Ruta } from './paginas/movil/Ruta'
import { CuentaMovil } from './paginas/movil/CuentaMovil'
import { Perfil } from './paginas/movil/Perfil'
import { DetalleServicio } from './paginas/movil/DetalleServicio'

export function App() {
  return (
    <>
      <Mensajes />
      <Routes>
        <Route path="/registro" element={<Registro />} />
        <Route path="/seguimiento/:token" element={<Seguimiento />} />
        <Route path="/*" element={<Privado />} />
      </Routes>
    </>
  )
}

function Privado() {
  const { usuario, db } = useSesion()
  if (!usuario) return <Ingreso />
  if (usuario.estado !== 'aprobada') return <CuentaInactiva />

  if (usuario.rol === 'movil')
    return (
      <ProveedorGps>
        <Armazon enlaces={[
          { a: '/', texto: 'Inicio', icono: ICONO.inicio },
          { a: '/servicios', texto: 'Servicios', icono: ICONO.domicilios },
          { a: '/ruta', texto: 'Ruta', icono: ICONO.recorridos, pendientes: serviciosActivos(db, usuario.id).length },
          { a: '/cuenta', texto: 'Cuentas', icono: ICONO.recaudos },
          { a: '/perfil', texto: 'Perfil', icono: ICONO.perfil },
        ]}>
          <Routes>
            <Route index element={<InicioM />} />
            <Route path="servicios" element={<Servicios vista="asignados" />} />
            <Route path="disponibles" element={<Servicios vista="disponibles" />} />
            <Route path="ruta" element={<Ruta />} />
            <Route path="cuenta" element={<CuentaMovil />} />
            <Route path="perfil" element={<Perfil />} />
            <Route path="domicilio/:id" element={<DetalleServicio />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Armazon>
      </ProveedorGps>
    )

  if (usuario.rol === 'emprendimiento')
    return (
      <Armazon enlaces={[
        { a: '/', texto: 'Inicio', icono: ICONO.inicio },
        { a: '/pedidos', texto: 'Mis pedidos', corto: 'Pedidos', icono: ICONO.domicilios, pendientes: db.domicilios.filter((d) => d.emprendimientoId === usuario.id && d.estado === 'cotizado').length },
        { a: '/nuevo', texto: 'Solicitar', icono: ICONO.solicitar, destacado: true },
        { a: '/recaudos', texto: 'Recaudos', icono: ICONO.recaudos },
        { a: '/direcciones', texto: 'Direcciones', corto: 'Lugares', icono: ICONO.ubicacion },
      ]}>
        <Routes>
          <Route index element={<InicioE />} />
          <Route path="nuevo" element={<NuevoDomicilio />} />
          <Route path="pedidos" element={<Pedidos />} />
          <Route path="recaudos" element={<Recaudos />} />
          <Route path="direcciones" element={<Direcciones />} />
          <Route path="domicilio/:id" element={<DetalleDomicilio />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Armazon>
    )

  const puede = (p: Parameters<typeof tienePermiso>[1]) => tienePermiso(usuario, p)
  const porAprobar = (rol: 'movil' | 'emprendimiento') => (puede('cuentas') ? db.usuarios.filter((u) => u.rol === rol && u.estado === 'pendiente').length : 0)
  const porVerificar = db.pagos.filter((p) => p.estado === 'informado').length + db.entregas.filter((e) => e.estado === 'informado').length
  const enlaces: (Enlace | false)[] = [
    { a: '/', texto: 'Operación', corto: 'Inicio', icono: ICONO.inicio, pendientes: db.domicilios.filter((d) => POR_ATENDER.includes(d.estado) && d.estado !== 'cotizado').length },
    { a: '/solicitudes', texto: 'Solicitudes', icono: ICONO.solicitudes },
    { a: '/moviles', texto: 'Móviles', icono: ICONO.moviles, pendientes: porAprobar('movil') },
    puede('caja') && { a: '/caja', texto: 'Caja y liquidaciones', corto: 'Caja', icono: ICONO.recaudos, pendientes: porVerificar },
    { a: '/emprendimientos', texto: 'Emprendimientos', corto: 'Negocios', icono: ICONO.emprendimientos, pendientes: porAprobar('emprendimiento') },
    { a: '/reportes', texto: 'Reportes', icono: ICONO.reportes },
    puede('configuracion') && { a: '/configuracion', texto: 'Configuración', icono: ICONO.configuracion },
    puede('auditoria') && { a: '/auditoria', texto: 'Auditoría', icono: ICONO.auditoria },
  ]
  return (
    <Armazon enlaces={enlaces.filter((e) => !!e)}>
      <Routes>
        <Route index element={<Operacion />} />
        <Route path="solicitudes" element={<Solicitudes />} />
        <Route path="moviles" element={<Moviles />} />
        <Route path="emprendimientos" element={<Emprendimientos />} />
        {puede('caja') && <Route path="caja" element={<Caja />} />}
        <Route path="reportes" element={<Reportes />} />
        {puede('configuracion') && <Route path="configuracion" element={<Configuracion />} />}
        {puede('auditoria') && <Route path="auditoria" element={<Auditoria />} />}
        <Route path="domicilio/:id" element={<DetalleDomicilio />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Armazon>
  )
}
