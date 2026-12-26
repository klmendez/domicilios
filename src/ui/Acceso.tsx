// Usuario y contraseña. Solo se usa con servidor: la demo no pide credenciales.
import { useState } from 'react'
import type { Subrol, Usuario } from '../dominio/tipos'
import { cambiarMiClave, crearCuentaCentral, restablecerClave } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { Boton, Dialogo, Lista, Texto } from './base'
import { SUBROLES } from './formato'

const MINIMO = 6
const errorClave = (v: string) => v.length < MINIMO && `Escribe al menos ${MINIMO} caracteres.`
const errorUsuario = (v: string) => !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(v) && 'Usa entre 3 y 30 letras o números, sin espacios ni tildes.'

export function CamposAcceso({ usuario, clave, alCambiar }: { usuario: string; clave: string; alCambiar: (x: { usuario: string; clave: string }) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Texto etiqueta="Usuario para entrar" autoComplete="username" autoCapitalize="none" spellCheck={false} required validar={errorUsuario} valor={usuario} alCambiar={(v) => alCambiar({ clave, usuario: v.toLowerCase().trim() })} />
      <Texto etiqueta="Contraseña" ayuda={`Al menos ${MINIMO} caracteres.`} type="password" autoComplete="new-password" minLength={MINIMO} required validar={errorClave} valor={clave} alCambiar={(v) => alCambiar({ usuario, clave: v })} />
    </div>
  )
}

export function CambiarMiClave({ alCerrar }: { alCerrar: () => void }) {
  const { intentar, usuario } = useCuenta()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  return (
    <Dialogo titulo="Cambiar mi contraseña" alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await intentar(() => cambiarMiClave(actual, nueva), 'Contraseña cambiada.')) alCerrar() }}>
        <input type="text" autoComplete="username" value={usuario.usuario ?? ''} readOnly hidden />
        <Texto etiqueta="Contraseña actual" type="password" autoComplete="current-password" required valor={actual} alCambiar={setActual} />
        <Texto etiqueta="Contraseña nueva" ayuda={`Al menos ${MINIMO} caracteres.`} type="password" autoComplete="new-password" minLength={MINIMO} required validar={errorClave} valor={nueva} alCambiar={setNueva} />
        <Boton type="submit">Guardar contraseña</Boton>
      </form>
    </Dialogo>
  )
}

export function RestablecerClave({ u, alCerrar }: { u: Usuario; alCerrar: () => void }) {
  const { intentar } = useCuenta()
  const [nueva, setNueva] = useState('')
  return (
    <Dialogo titulo={`Contraseña de ${u.nombre}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await intentar(() => restablecerClave(u.id, nueva), 'Contraseña cambiada.')) alCerrar() }}>
        <p className="text-sm text-suave">Entra con el usuario <b className="font-semibold text-tinta">{u.usuario}</b>. Entrégale la contraseña nueva en persona o por teléfono, y pídele que la cambie.</p>
        <Texto etiqueta="Contraseña nueva" ayuda={`Al menos ${MINIMO} caracteres. Se cerrarán sus sesiones abiertas.`} autoComplete="off" minLength={MINIMO} required validar={errorClave} valor={nueva} alCambiar={setNueva} autoFocus />
        <Boton type="submit">Guardar contraseña</Boton>
      </form>
    </Dialogo>
  )
}

export function NuevaCuentaCentral({ alCerrar }: { alCerrar: () => void }) {
  const { intentar } = useCuenta()
  const [f, setF] = useState({ nombre: '', correo: '', telefono: '' })
  const [acceso, setAcceso] = useState({ usuario: '', clave: '' })
  const [subrol, setSubrol] = useState<Subrol>('despacho')
  const campo = (k: keyof typeof f) => ({ valor: f[k], alCambiar: (v: string) => setF({ ...f, [k]: v }), required: true, autoComplete: 'off' })
  return (
    <Dialogo titulo="Agregar persona a la central" alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await intentar(() => crearCuentaCentral({ ...f, ...acceso, subrol }), 'Cuenta creada.')) alCerrar() }}>
        <Texto etiqueta="Nombre" {...campo('nombre')} />
        <div className="grid gap-4 sm:grid-cols-2"><Texto etiqueta="Correo" type="email" {...campo('correo')} /><Texto etiqueta="Teléfono" type="tel" {...campo('telefono')} /></div>
        <Lista etiqueta="Permisos" valor={subrol} alCambiar={setSubrol} opciones={SUBROLES} />
        <CamposAcceso {...acceso} alCambiar={setAcceso} />
        <Boton type="submit">Crear cuenta</Boton>
      </form>
    </Dialogo>
  )
}
