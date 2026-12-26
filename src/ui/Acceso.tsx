// Usuario y contraseña. Solo se usa con servidor: la demo no pide credenciales.
import { KeyRound, WandSparkles } from 'lucide-react'
import { useState } from 'react'
import type { Subrol, Usuario } from '../dominio/tipos'
import { cambiarMiClave, crearCuentaCentral, restablecerClave } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { Boton, Dialogo, Insignia, Lista, Superficie, Texto } from './base'
import { SUBROLES } from './formato'

const MINIMO = 6
const errorClave = (v: string) => v.length < MINIMO && `Escribe al menos ${MINIMO} caracteres.`
const errorUsuario = (v: string) => !/^[a-z0-9][a-z0-9._-]{2,29}$/.test(v) && 'Usa entre 3 y 30 letras o números, sin espacios ni tildes.'

/** Doce letras y números en grupos, sin los que se confunden al dictarla (0 y o, 1 y l). */
function claveSegura() {
  const signos = 'abcdefghijkmnpqrstuvwxyz23456789' // 32: cada byte se reparte sin sesgo
  const t = [...crypto.getRandomValues(new Uint8Array(12))].map((n) => signos[n % 32]).join('')
  return `${t.slice(0, 4)}-${t.slice(4, 8)}-${t.slice(8)}`
}
const Generar = ({ alCambiar }: { alCambiar: (v: string) => void }) => <Boton variante="texto" icono={WandSparkles} className="-ml-2 -mt-2 justify-self-start" onClick={() => alCambiar(claveSegura())}>Generar una segura</Boton>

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
  const [visible, setVisible] = useState(false)
  return (
    <Dialogo titulo="Cambiar mi contraseña" alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await intentar(() => cambiarMiClave(actual, nueva), 'Contraseña cambiada.')) alCerrar() }}>
        <input type="text" autoComplete="username" value={usuario.usuario ?? ''} readOnly hidden />
        <Texto etiqueta="Contraseña actual" type="password" autoComplete="current-password" required valor={actual} alCambiar={setActual} />
        <Texto etiqueta="Contraseña nueva" ayuda={visible ? 'Anótala antes de guardar. Se cerrarán tus otras sesiones.' : `Al menos ${MINIMO} caracteres. Se cerrarán tus otras sesiones.`} type={visible ? 'text' : 'password'} autoComplete="new-password" minLength={MINIMO} required validar={errorClave} valor={nueva} alCambiar={setNueva} />
        <Generar alCambiar={(v) => { setNueva(v); setVisible(true) }} />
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
        <Generar alCambiar={setNueva} />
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

const PERFIL = (u: Usuario) => (u.rol === 'central' ? SUBROLES[u.subrol!] : u.rol === 'movil' ? 'Domiciliario' : 'Emprendimiento')
/** Todas las cuentas en un solo sitio: la administración pone la contraseña de cualquiera. */
export function Contrasenas() {
  const { db, usuario } = useCuenta()
  const [texto, setTexto] = useState('')
  const [abierta, setAbierta] = useState<Usuario | null>(null)
  const orden = { central: 0, emprendimiento: 1, movil: 2 }
  const cuentas = db.usuarios.filter((u) => u.estado !== 'rechazada').sort((a, b) => orden[a.rol] - orden[b.rol] || a.nombre.localeCompare(b.nombre, 'es'))
  const q = texto.trim().toLowerCase()
  const lista = cuentas.filter((u) => `${u.nombre} ${u.usuario} ${PERFIL(u)}`.toLowerCase().includes(q))
  return (
    <Superficie titulo="Usuarios y contraseñas">
      {cuentas.length > 8 && <div className="mb-2"><Texto etiqueta="Buscar una cuenta" type="search" valor={texto} alCambiar={setTexto} /></div>}
      <ul className="divide-y divide-borde">
        {lista.map((u) => (
          <li key={u.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="truncate font-semibold">{u.usuario} {u.id === usuario.id && <Insignia tono="azul">Tu cuenta</Insignia>}</p>
              <p className="truncate text-sm text-suave">{u.nombre} · {PERFIL(u)}</p>
            </div>
            <Boton variante="secundario" icono={KeyRound} onClick={() => setAbierta(u)} aria-label={`Cambiar la contraseña de ${u.usuario}`}>Cambiar</Boton>
          </li>
        ))}
      </ul>
      {!lista.length && <p className="py-3 text-suave">Ninguna cuenta coincide.</p>}
      {abierta && (abierta.id === usuario.id ? <CambiarMiClave alCerrar={() => setAbierta(null)} /> : <RestablecerClave u={abierta} alCerrar={() => setAbierta(null)} />)}
    </Superficie>
  )
}
