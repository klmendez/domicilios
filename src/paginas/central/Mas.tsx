import type { Enlace } from '../../ui/Armazon'
import { Fila, Filas, Numero, Pantalla, Redondo } from '../../ui/pantalla'

const DETALLE: Record<string, string> = { '/moviles': 'Personas y documentos', '/emprendimientos': 'Negocios y sus cobros', '/reportes': 'Operativos y financieros', '/configuracion': 'Horario, tarifas y usuarios', '/auditoria': 'Quién cambió qué', '/caja': 'Verificar, liquidar y faltantes', '/perfil': 'Datos, contraseña y salida' }
/** Lo que no cabe en la barra del celular. */
export const Mas = ({ enlaces }: { enlaces: Enlace[] }) => (
  <Pantalla titulo="Más"><Filas etiqueta="Más opciones">{enlaces.map((e) => <Fila key={e.a} a={e.a} antes={<Redondo icono={e.icono} />} titulo={e.texto} detalle={DETALLE[e.a]} despues={!!e.pendientes && <Numero n={e.pendientes} />} />)}</Filas></Pantalla>
)
