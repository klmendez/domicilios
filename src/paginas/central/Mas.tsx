import type { Enlace } from '../../ui/Armazon'
import { Pantalla } from '../../ui/pantalla'
import { AccesoCircular } from '../../ui/inicio'

const DETALLE: Record<string, string> = { '/moviles': 'Personas y documentos', '/emprendimientos': 'Negocios y sus cobros', '/reportes': 'Operativos y financieros', '/configuracion': 'Horario, tarifas y usuarios', '/auditoria': 'Quién cambió qué', '/caja': 'Verificar, liquidar y faltantes', '/perfil': 'Datos, contraseña y salida' }
/** Lo que no cabe en la barra del celular. */
export const Mas = ({ enlaces }: { enlaces: Enlace[] }) => (
  <Pantalla titulo="Más"><nav aria-label="Más opciones" className="grid grow grid-cols-2 content-center gap-x-4 gap-y-5 py-4 sm:grid-cols-3">{enlaces.map((e) => <AccesoCircular key={e.a} a={e.a} icono={e.icono} titulo={e.texto} detalle={DETALLE[e.a]} numero={e.pendientes || undefined} aviso={!!e.pendientes} />)}</nav></Pantalla>
)
