// Un icono por concepto en toda la plataforma (Lucide, trazo de 1,75).
import {
  Ban, Bell, ChartNoAxesColumn, CircleCheck, CircleDollarSign, CircleX, ClipboardList, Headset, History, House, MapPin, Menu, Motorbike, Package, PackageCheck,
  Plus, Receipt, Route, Settings, Store, TriangleAlert, Undo2, User, UserSearch, Wallet, type LucideIcon,
} from 'lucide-react'
import type { EstadoDomicilio, Rol } from '../dominio/tipos'

export const ICONO = {
  inicio: House, solicitudes: ClipboardList, domicilios: Package, moviles: Motorbike, emprendimientos: Store, ubicacion: MapPin, recorridos: Route,
  recaudos: Wallet, liquidaciones: Receipt, notificaciones: Bell, configuracion: Settings, novedades: TriangleAlert, perfil: User,
  reportes: ChartNoAxesColumn, auditoria: History, solicitar: Plus, mas: Menu,
} satisfies Record<string, LucideIcon>

export const ICONO_ROL: Record<Rol, LucideIcon> = { emprendimiento: Store, movil: Motorbike, central: Headset }

export const ICONO_ESTADO: Record<EstadoDomicilio, LucideIcon> = {
  solicitado: ClipboardList, cotizado: CircleDollarSign, aceptado: UserSearch, asignado: Store, recogido: Motorbike, entregado: CircleCheck,
  rechazado: CircleX, cancelado: Ban, novedad: TriangleAlert, devolucion_en_curso: Undo2, devuelto: PackageCheck,
}

/** Nombre de la plataforma: el marcador naranja es el punto de la i. */
export const Marca = ({ grande, clara, compacta }: { grande?: boolean; clara?: boolean; compacta?: boolean }) => (
  <span className={`inline-block shrink-0 ${clara ? 'text-white' : 'text-azul'} ${compacta ? 'text-base' : grande ? 'text-[2.5rem]' : 'text-2xl'}`}>
    <span className={`relative block font-extrabold leading-none tracking-tight ${compacta ? 'pr-2.5' : grande ? 'pr-5' : 'pr-3.5'}`}>DOMi
      <svg viewBox="0 0 24 24" aria-hidden className={`absolute right-0 ${compacta ? '-top-1 size-3' : grande ? '-top-2 size-6' : '-top-1.5 size-4'}`}><path d="M12 23.5C9.500 20.500 3 15 3 9.500a9 9 0 0 1 18 0c0 5.500-6.500 11-9 14Z" fill="#ff8a1f" /><circle cx="12" cy="9.500" r="3.600" fill="#fff" /></svg>
    </span>
    <span className={`mt-0.5 block ${compacta ? 'text-[0.5625rem] font-semibold leading-3' : grande ? 'text-base font-medium leading-5' : 'text-xs font-medium leading-4'} ${clara ? 'text-white/80' : 'text-suave'}`}>por AKORA</span>
  </span>
)
