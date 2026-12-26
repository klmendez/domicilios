import { LogIn, RotateCcw, UserPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import type { Rol, Usuario } from '../dominio/tipos'
import { restablecerDemo } from '../datos/almacen'
import { conServidor, iniciarSesion } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import { marcaMovil, type Marca as MarcaMapa } from '../mapa/tipos'
import { Boton, Insignia, Nota, Segmentos, Texto, claseBoton, useEscritorio } from '../ui/base'
import { SUBROLES } from '../ui/formato'
import { ConCabecera } from '../ui/cabecera'
import { ICONO, ICONO_ROL } from '../ui/iconos'
import { Acciones, Fila, Filas, Paginas, Pantalla, Redondo } from '../ui/pantalla'

const TITULO = 'Domicilios en Popayán, a un toque'
export function Ingreso() {
  const { db, ahora } = useSesion()
  const escritorio = useEscritorio()
  const mapa = <Mapa className="absolute! inset-0" sinControles={!escritorio} etiqueta="Mapa de Popayán" marcas={db.moviles.map((m) => marcaMovil(db, m, ahora)).filter((x): x is MarcaMapa => !!x)} />
  const rutas = (
    <Routes>
      <Route index element={escritorio ? <Entrar /> : (
        <Pantalla titulo="DOMI" pie={<div className="grid gap-2"><Link to="/entrar" className={`${claseBoton()} min-h-13 text-base`}><LogIn size={20} aria-hidden />{conServidor ? 'Entrar' : 'Ver la demostración'}</Link><Link to="/registro" className={`${claseBoton('secundario')} min-h-12`}><UserPlus size={18} aria-hidden />Crear una cuenta</Link></div>}>
          <div className="relative -mx-4 -mt-3 min-h-40 grow basis-0">{mapa}</div>
          <h2 className="pt-1 text-2xl font-bold leading-8 tracking-tight">{TITULO}</h2>
          <p className="pb-1 text-suave">Pide, asigna y sigue cada entrega, con las cuentas claras.</p>
        </Pantalla>
      )} />
      <Route path="entrar" element={<Entrar />} />
      <Route path="ayuda-clave" element={(
        <Pantalla titulo="Recuperar el acceso" volver="/entrar" encabezado="Pide una contraseña nueva a la central" ancho="forma">
          <Filas>
            <Fila antes={<Redondo icono={ICONO_ROL.central} />} titulo="Llama o visita la central" detalle="Dile tu nombre de usuario" />
            <Fila antes={<Redondo icono={ICONO.configuracion} />} titulo="Te pone una contraseña nueva" detalle="Se cierran tus sesiones abiertas" />
            <Fila antes={<Redondo icono={ICONO.perfil} />} titulo="Entra y cámbiala" detalle="En Mi cuenta, Cambiar mi contraseña" />
          </Filas>
          <p className="text-sm text-suave">Por seguridad, la central nunca te pide tu contraseña.</p>
        </Pantalla>)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
  return (
    <main className="h-dvh pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:flex">
      {escritorio && <div className="relative min-w-0 flex-1">{mapa}</div>}
      <div className="h-full lg:w-[32rem] lg:shrink-0 lg:border-l lg:border-borde lg:bg-white"><div className="flex h-full flex-col"><ConCabecera>{escritorio && <p className="px-8 pt-6 text-lg font-semibold">{TITULO}</p>}<div className="min-h-0 flex-1">{rutas}</div></ConCabecera></div></div>
    </main>
  )
}

function Entrar() { return conServidor ? <ConClave /> : <Perfiles /> }
const volver = (escritorio: boolean) => (escritorio ? undefined : '/')

function ConClave() {
  const { intentar } = useSesion()
  const escritorio = useEscritorio()
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function enviar() {
    setOcupado(true)
    if (!(await intentar(() => iniciarSesion(usuario, clave)))) { setClave(''); setOcupado(false) }
  }
  return (
    <Pantalla titulo="Entrar" volver={volver(escritorio)} ancho="forma" alEnviar={enviar} pie={<Acciones><Boton type="submit" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</Boton></Acciones>}>
      <Texto etiqueta="Usuario o correo" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required valor={usuario} alCambiar={setUsuario} />
      <Texto etiqueta="Contraseña" name="password" type="password" autoComplete="current-password" required valor={clave} alCambiar={setClave} />
      <div className="grid justify-items-start"><Link to="/ayuda-clave" className={`${claseBoton('texto')} -ml-4`}>Olvidé mi contraseña</Link><Link to="/registro" className={`${claseBoton('texto')} -ml-4`}>Registrar mi negocio o mi moto</Link></div>
    </Pantalla>
  )
}

function Perfiles() {
  const { db, entrar } = useSesion()
  const escritorio = useEscritorio()
  const [rol, setRol] = useState<Rol>('emprendimiento')
  const nombre = (u: Usuario) => {
    const m = db.moviles.find((x) => x.id === u.id)
    if (m) return `Móvil ${m.codigo}`
    return u.subrol ? (u.nombre === SUBROLES[u.subrol] ? u.nombre : `${u.nombre} · ${SUBROLES[u.subrol]}`) : (db.emprendimientos.find((e) => e.id === u.id)?.nombre ?? u.nombre)
  }
  return (
    <Pantalla titulo="Elige un perfil" volver={volver(escritorio)} ancho="forma" pestanas={<Segmentos etiqueta="Tipo de usuario" valor={rol} alCambiar={setRol} opciones={[{ v: 'emprendimiento', t: 'Negocio' }, { v: 'movil', t: 'Domiciliario' }, { v: 'central', t: 'Central' }]} />}>
      <Paginas items={db.usuarios.filter((u) => u.rol === rol)} alto={3.75} minimo={3} clave={rol} etiqueta="Perfiles" vacio="Sin perfiles." llave={(u) => u.id}>
        {(u) => <Fila alTocar={() => entrar(u.id)} antes={<Redondo icono={ICONO_ROL[u.rol]} />} titulo={nombre(u)} despues={u.estado !== 'aprobada' && <Insignia tono="ambar">Cuenta {u.estado}</Insignia>} />}
      </Paginas>
      <Filas etiqueta="Más">
        <Fila a="/seguimiento/demo-en-camino" icono={ICONO.ubicacion} titulo="Ver como destinatario" />
        {escritorio && <Fila a="/registro" icono={UserPlus} titulo="Registrar una cuenta" />}
        <Fila icono={RotateCcw} titulo="Restablecer la demo" alTocar={async () => { if (confirm('Se borrarán los cambios de esta demo y volverán los datos iniciales. ¿Continuar?')) await restablecerDemo() }} />
      </Filas>
      <Nota>Datos ficticios, guardados solo en este navegador.</Nota>
    </Pantalla>
  )
}
