import { useState } from 'react'
import { tienePermiso } from '../dominio/consultas'
import type { Usuario } from '../dominio/tipos'
import { conServidor } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { RestablecerClave } from './Acceso'
import { Boton, Dialogo, Insignia, Texto } from './base'

export const InsigniaCuenta = ({ u }: { u: Usuario }) =>
  u.estado === 'aprobada' ? null : <Insignia tono={u.estado === 'pendiente' ? 'ambar' : 'rojo'}>Cuenta {u.estado}</Insignia>

export function BotonesCuenta({ u }: { u: Usuario }) {
  const { usuario, hacer } = useCuenta()
  const [estado, setEstado] = useState<'rechazada' | 'suspendida' | null>(null)
  const [motivo, setMotivo] = useState('')
  const [clave, setClave] = useState(false)
  if (!tienePermiso(usuario, 'cuentas') || u.id === usuario.id) return null
  const negativo = u.estado === 'pendiente' ? 'rechazada' : 'suspendida'
  return (
    <>
      {u.estado !== 'aprobada' && <Boton variante="accion" onClick={() => hacer('cambiarEstadoCuenta', { usuarioId: u.id, estado: 'aprobada', motivo: '' }, 'Cuenta aprobada.')}>{u.estado === 'pendiente' ? 'Aprobar' : 'Reactivar'}</Boton>}
      {(u.estado === 'pendiente' || u.estado === 'aprobada') && <Boton variante="peligro" onClick={() => setEstado(negativo)}>{negativo === 'rechazada' ? 'Rechazar' : 'Suspender'}</Boton>}
      {conServidor && u.estado === 'aprobada' && <Boton variante="secundario" onClick={() => setClave(true)} aria-label={`Contraseña de ${u.nombre}`}>Contraseña</Boton>}
      {clave && <RestablecerClave u={u} alCerrar={() => setClave(false)} />}
      {estado && (
        <Dialogo titulo={`${estado === 'rechazada' ? 'Rechazar' : 'Suspender'} a ${u.nombre}`} alCerrar={() => setEstado(null)}>
          <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('cambiarEstadoCuenta', { usuarioId: u.id, estado, motivo }, `Cuenta ${estado}.`)) setEstado(null) }}>
            <Texto etiqueta="Motivo" required valor={motivo} alCambiar={setMotivo} autoFocus />
            <Boton type="submit" variante="peligro">{estado === 'rechazada' ? 'Rechazar cuenta' : 'Suspender cuenta'}</Boton>
          </form>
        </Dialogo>
      )}
    </>
  )
}
