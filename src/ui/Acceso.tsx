// Usuario y contraseña. Solo se usa con servidor: la demo no pide credenciales.
import { KeyRound, Plus, WandSparkles } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { Subrol, Usuario } from '../dominio/tipos'
import { cambiarMiClave, conServidor, crearCuentaCentral, restablecerClave } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { Boton, Datos, Dialogo, FormPasos, Insignia, Lista, Texto } from './base'
import { SUBROLES } from './formato'
import { Buscar, Filtrar } from './ListaDomicilios'
import { Avatar, Fila, Paginas } from './pantalla'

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
      <FormPasos enviar="Crear cuenta" alEnviar={async () => { if (await intentar(() => crearCuentaCentral({ ...f, ...acceso, subrol }), 'Cuenta creada.')) alCerrar() }} pasos={[
        <Fragment key="1"><Texto etiqueta="Nombre" {...campo('nombre')} /><Texto etiqueta="Correo" type="email" {...campo('correo')} /><Texto etiqueta="Teléfono" type="tel" {...campo('telefono')} /></Fragment>,
        <Fragment key="2"><Lista etiqueta="Permisos" valor={subrol} alCambiar={setSubrol} opciones={SUBROLES} /><CamposAcceso {...acceso} alCambiar={setAcceso} /></Fragment>,
      ]} />
    </Dialogo>
  )
}

const PERFIL = (u: Usuario) => (u.rol === 'central' ? SUBROLES[u.subrol!] : u.rol === 'movil' ? 'Domiciliario' : 'Emprendimiento')
/** Todas las cuentas en un solo sitio: la administración pone la contraseña y los permisos de cualquiera. */
export function Usuarios() {
  const { db, usuario } = useCuenta()
  const [texto, setTexto] = useState('')
  const [rol, setRol] = useState('')
  const [abierta, setAbierta] = useState<string | null>(null)
  const [nueva, setNueva] = useState(false)
  const orden = { central: 0, emprendimiento: 1, movil: 2 }
  const q = texto.trim().toLowerCase()
  const lista = db.usuarios.filter((u) => u.estado !== 'rechazada' && !u.invitado && (conServidor || u.rol === 'central') && (!rol || u.rol === rol) && `${u.nombre} ${u.usuario ?? ''} ${PERFIL(u)}`.toLowerCase().includes(q))
    .sort((a, b) => orden[a.rol] - orden[b.rol] || a.nombre.localeCompare(b.nombre, 'es'))
  const u = abierta && db.usuarios.find((x) => x.id === abierta)
  return (
    <>
      {conServidor && <div className="flex gap-2"><Buscar etiqueta="Buscar una cuenta" valor={texto} alCambiar={setTexto} /><Filtrar etiqueta="Perfil" className="w-32" valor={rol} alCambiar={setRol} opciones={{ '': 'Todos', central: 'Central', emprendimiento: 'Negocios', movil: 'Móviles' }} /></div>}
      <Paginas items={lista} clave={q + rol} etiqueta="Cuentas" icono={KeyRound} vacio="Ninguna cuenta coincide." llave={(x) => x.id}>
        {(x) => <Fila alTocar={() => setAbierta(x.id)} etiqueta={`Administrar ${x.usuario ?? x.nombre}`} antes={<Avatar nombre={x.nombre} />} titulo={x.usuario ?? x.nombre} detalle={x.usuario ? `${x.nombre} · ${PERFIL(x)}` : PERFIL(x)} despues={x.id === usuario.id && <Insignia tono="azul">Tu cuenta</Insignia>} />}
      </Paginas>
      {conServidor && <Boton variante="accion" icono={Plus} className="lg:self-start" onClick={() => setNueva(true)}>Agregar persona a la central</Boton>}
      {nueva && <NuevaCuentaCentral alCerrar={() => setNueva(false)} />}
      {u && <Administrar u={u} alCerrar={() => setAbierta(null)} />}
    </>
  )
}
function Administrar({ u, alCerrar }: { u: Usuario; alCerrar: () => void }) {
  const { usuario, hacer } = useCuenta()
  const [clave, setClave] = useState(false)
  if (clave) return u.id === usuario.id ? <CambiarMiClave alCerrar={alCerrar} /> : <RestablecerClave u={u} alCerrar={alCerrar} />
  return (
    <Dialogo titulo={u.nombre} alCerrar={alCerrar}>
      <div className="flex min-h-full flex-col gap-4">
        <Datos filas={[...(u.usuario ? [['Usuario', u.usuario] as [string, string]] : []), ['Perfil', PERFIL(u)], ['Teléfono', u.telefono]]} />
        {u.rol === 'central' && <Lista etiqueta="Permisos" valor={u.subrol!} disabled={u.id === usuario.id} ayuda={u.id === usuario.id ? 'No puedes cambiar tus propios permisos.' : undefined}
          alCambiar={(subrol: Subrol) => void hacer('cambiarSubrol', { usuarioId: u.id, subrol }, 'Permisos actualizados.')} opciones={SUBROLES} />}
        {conServidor && <Boton icono={KeyRound} className="mt-auto min-h-12 lg:mt-0" onClick={() => setClave(true)}>Cambiar la contraseña</Boton>}
      </div>
    </Dialogo>
  )
}
