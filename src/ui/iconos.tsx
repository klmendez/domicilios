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

export const Logo = ({ className = 'size-8' }: { className?: string }) => (
  <svg viewBox="0 0 512 512" className={className} aria-hidden>
    <rect width="512" height="512" rx="116" fill="#1553B7" />
    <path d="M256 440c-13 0-24-6-32-17-51-64-108-121-108-199a140 140 0 0 1 280 0c0 78-57 135-108 199-8 11-19 17-32 17Z" fill="#fff" />
    <rect x="186" y="156" width="140" height="132" rx="22" fill="#1553B7" />
    <path d="M234 156h44v58a8 8 0 0 1-12 7l-10-6-10 6a8 8 0 0 1-12-7Z" fill="#FF8A1F" />
  </svg>
)
/** Nombre de la plataforma: el marcador naranja es el punto de la i. */
export const Marca = ({ grande, clara }: { grande?: boolean; clara?: boolean }) => (
  <span className={`inline-block ${clara ? 'text-white' : 'text-azul'} ${grande ? 'text-[1.75rem]' : 'text-2xl'}`}>
    <span className="relative block pr-3.5 font-extrabold leading-none tracking-tight">DOMi
      <svg viewBox="0 0 24 24" aria-hidden className="absolute -top-1.5 right-0 size-4"><path d="M12 23.5C9.500 20.500 3 15 3 9.500a9 9 0 0 1 18 0c0 5.500-6.500 11-9 14Z" fill="#ff8a1f" /><circle cx="12" cy="9.500" r="3.600" fill="#fff" /></svg>
    </span>
    <span className={`mt-0.5 block text-xs font-medium leading-4 ${clara ? 'text-white/80' : 'text-suave'}`}>por AKORA</span>
  </span>
)
