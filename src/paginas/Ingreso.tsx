import { CircleAlert, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import { ErrorDominio } from '../dominio/motor'
import type { Rol, Usuario } from '../dominio/tipos'
import { restablecerDemo } from '../datos/almacen'
import { conServidor, iniciarSesion } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Boton, Insignia, Segmentos, Texto, claseBoton } from '../ui/base'
import { SUBROLES } from '../ui/formato'
import { ICONO, ICONO_ROL } from '../ui/iconos'
import { Fila, Filas, Paginas, Pantalla, Redondo } from '../ui/pantalla'
import { MarcoAcceso, Portada } from '../ui/Portada'

export function Ingreso() {
  const entrada = <Portada>{conServidor ? <ConClave /> : <Perfiles />}</Portada>
  return (
    <Routes>
      <Route index element={entrada} />
      <Route path="entrar" element={entrada} />
      <Route path="ayuda-clave" element={(
        <MarcoAcceso><Pantalla titulo="Recuperar el acceso" volver="/" encabezado="Pide una contraseña nueva a la central" ancho="forma">
          <Filas>
            <Fila antes={<Redondo icono={ICONO_ROL.central} />} titulo="Llama o visita la central" detalle="Dile tu nombre de usuario" />
            <Fila antes={<Redondo icono={ICONO.configuracion} />} titulo="Te pone una contraseña nueva" detalle="Se cierran tus sesiones abiertas" />
            <Fila antes={<Redondo icono={ICONO.perfil} />} titulo="Entra y cámbiala" detalle="En Mi cuenta, Cambiar mi contraseña" />
          </Filas>
          <p className="text-sm text-suave">Por seguridad, la central nunca te pide tu contraseña.</p>
        </Pantalla></MarcoAcceso>)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

const Titulo = ({ children }: { children: string }) => <h1 className="text-[1.375rem] font-bold leading-7 tracking-tight lg:text-[1.75rem] lg:leading-9">{children}</h1>

function ConClave() {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  async function enviar() {
    setOcupado(true)
    setError('')
    try { await iniciarSesion(usuario, clave) } catch (e) {
      if (!(e instanceof ErrorDominio)) console.error(e)
      setError(e instanceof ErrorDominio ? e.message : 'No se pudo entrar. Revisa tu conexión e inténtalo de nuevo.')
      setClave('')
      setOcupado(false)
    }
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); void enviar() }} className="[&_input]:min-h-12">
      <Titulo>Entra a tu cuenta</Titulo>
      <div className="mt-4 grid gap-3.5 lg:mt-6 lg:gap-5">
        <Texto etiqueta="Usuario o correo" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required valor={usuario} alCambiar={setUsuario} />
        <Texto etiqueta="Contraseña" name="password" type="password" autoComplete="current-password" required valor={clave} alCambiar={setClave} />
      </div>
      {error && <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-medium text-rojo-texto"><CircleAlert size={18} strokeWidth={1.9} aria-hidden className="mt-px shrink-0" />{error}</p>}
      <Link to="/ayuda-clave" className="flex min-h-11 w-fit items-center text-sm font-semibold text-azul underline-offset-4 hover:underline">Olvidé mi contraseña</Link>
      <Boton type="submit" disabled={ocupado} className="mt-1 min-h-13! w-full text-base! lg:min-h-12!">{ocupado ? 'Entrando…' : 'Entrar'}</Boton>
      <SinCuenta />
      <CrearCuenta />
    </form>
  )
}
const SinCuenta = () => <Link to="/invitado" className={`${claseBoton('accion')} mt-2 min-h-12! w-full`}>Pedir sin cuenta</Link>
const CrearCuenta = () => <Link to="/registro" className="mt-1 flex min-h-11 items-center justify-center gap-1.5 text-sm text-suave">¿Aún no tienes cuenta?<span className="font-semibold text-azul">Crear una</span></Link>

function Perfiles() {
  const { db, entrar } = useSesion()
  const [rol, setRol] = useState<Rol>('emprendimiento')
  const nombre = (u: Usuario) => {
    const m = db.moviles.find((x) => x.id === u.id)
    if (m) return `Móvil ${m.codigo}`
    return u.subrol ? (u.nombre === SUBROLES[u.subrol] ? u.nombre : `${u.nombre} · ${SUBROLES[u.subrol]}`) : `${db.emprendimientos.find((e) => e.id === u.id)?.nombre ?? u.nombre}${u.invitado ? ' · invitado' : ''}`
  }
  return (
    <>
      <div className="flex items-center justify-between gap-3"><Titulo>Elige un perfil</Titulo><Insignia tono="naranja">Demostración</Insignia></div>
      <div className="mb-3 mt-3"><Segmentos etiqueta="Tipo de usuario" valor={rol} alCambiar={setRol} opciones={[{ v: 'emprendimiento', t: 'Negocio' }, { v: 'movil', t: 'Domiciliario' }, { v: 'central', t: 'Central' }]} /></div>
      <div className="flex h-42 flex-col">
        <Paginas items={db.usuarios.filter((u) => u.rol === rol)} alto={3.5} minimo={3} clave={rol} etiqueta="Perfiles" vacio="Sin perfiles." llave={(u) => u.id}>
          {(u) => <Fila alTocar={() => entrar(u.id)} antes={<Redondo icono={ICONO_ROL[u.rol]} />} titulo={nombre(u)} despues={u.estado !== 'aprobada' && <Insignia tono="ambar">Cuenta {u.estado}</Insignia>} />}
        </Paginas>
      </div>
      <div className="flex justify-between"><Link to="/seguimiento/demo-en-camino" className={`${claseBoton('texto')} -ml-3 px-3!`}>Ver como destinatario</Link>
        <Boton variante="texto" icono={RotateCcw} className="-mr-3 px-3!" onClick={async () => { if (confirm('Se borrarán los cambios de esta demo y volverán los datos iniciales. ¿Continuar?')) await restablecerDemo() }}>Restablecer</Boton></div>
      <SinCuenta />
      <CrearCuenta />
    </>
  )
}
