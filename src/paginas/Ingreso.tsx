import { ChevronRight, RotateCcw, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Usuario } from '../dominio/tipos'
import { restablecerDemo } from '../datos/almacen'
import { conServidor, iniciarSesion } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Mapa } from '../mapa/Mapa'
import { marcaMovil, type Marca } from '../mapa/tipos'
import { Boton, Insignia, Texto, useEscritorio } from '../ui/base'
import { SUBROLES } from '../ui/formato'
import { ICONO, Logo } from '../ui/iconos'

const GRUPOS = [
  { titulo: 'Central', texto: 'Cotiza, asigna y liquida', rol: 'central', icono: ICONO.inicio },
  { titulo: 'Emprendimiento', texto: 'Solicita domicilios', rol: 'emprendimiento', icono: ICONO.emprendimientos },
  { titulo: 'Domiciliario', texto: 'Recoge, entrega y recauda', rol: 'movil', icono: ICONO.moviles },
] as const

const ACCION = 'inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline underline-offset-4'

export function Ingreso() {
  const { db, ahora } = useSesion()
  const escritorio = useEscritorio()
  return (
    <div className="grid min-h-dvh bg-white max-lg:content-start lg:grid-cols-[minmax(0,1fr)_minmax(26rem,34rem)]">
      <Mapa tema="noche" className="h-[26dvh] lg:h-dvh" incrustado={!escritorio} etiqueta="Mapa de Popayán"
        marcas={db.moviles.map((m) => marcaMovil(db, m, ahora)).filter((x): x is Marca => !!x)} />
      <main className="flex flex-col px-4 py-5 sm:px-6 lg:h-dvh lg:overflow-y-auto lg:px-10 lg:py-10">
        <div className="flex items-center gap-3"><Logo className="size-10" /><p className="font-bold tracking-tight text-noche">DOMI <span className="block text-xs font-medium tracking-normal text-suave">por AKORA Digital Lab</span></p></div>
        <h1 className="mt-5 text-2xl font-semibold leading-8 lg:mt-10 lg:text-[2rem] lg:leading-10">Domicilios en Popayán, de la solicitud a la liquidación</h1>
        {conServidor ? <Entrar /> : <Perfiles />}
      </main>
    </div>
  )
}

function Entrar() {
  const { intentar } = useSesion()
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [ocupado, setOcupado] = useState(false)
  async function enviar(e: FormEvent) {
    e.preventDefault()
    setOcupado(true)
    if (!(await intentar(() => iniciarSesion(usuario, clave)))) { setClave(''); setOcupado(false) }
  }
  return (
    <>
      <form onSubmit={enviar} className="mt-6 grid gap-4 lg:mt-8">
        <Texto etiqueta="Usuario o correo" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required valor={usuario} alCambiar={setUsuario} />
        <Texto etiqueta="Contraseña" name="password" type="password" autoComplete="current-password" required valor={clave} alCambiar={setClave} />
        <Boton type="submit" className="min-h-12 text-base lg:min-h-11" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</Boton>
      </form>
      <p className="mt-4 text-sm text-suave">¿Olvidaste tu contraseña? Pide a la central que te ponga una nueva.</p>
      <Link to="/registro" className={`${ACCION} mt-2 self-start text-azul`}><UserPlus size={18} strokeWidth={1.9} aria-hidden />Registrar mi negocio o mi moto</Link>
    </>
  )
}

function Perfiles() {
  const { db, entrar } = useSesion()
  const nombre = (u: Usuario) => {
    const m = db.moviles.find((x) => x.id === u.id)
    if (m) return `Móvil ${m.codigo}`
    return u.subrol ? (u.nombre === SUBROLES[u.subrol] ? u.nombre : `${u.nombre} · ${SUBROLES[u.subrol]}`) : (db.emprendimientos.find((e) => e.id === u.id)?.nombre ?? u.nombre)
  }
  return (
    <>
        <p className="mt-2 text-suave">Elige un perfil para entrar. Abre una pestaña por perfil y verás los cambios de una en las demás.</p>
        <div className="mt-5 grid gap-5 lg:mt-8">
          {GRUPOS.map(({ titulo, texto, rol, icono: Icono }) => (
            <section key={rol}>
              <h2 className="flex items-center gap-2 pb-1 font-semibold"><Icono size={18} strokeWidth={1.9} className="text-azul" aria-hidden />{titulo}<span className="text-sm font-normal text-suave">{texto}</span></h2>
              <ul className="divide-y divide-borde border-y border-borde">
                {db.usuarios.filter((u) => u.rol === rol).map((u) => (
                  <li key={u.id}>
                    <button type="button" onClick={() => entrar(u.id)} className="group flex min-h-11 w-full items-center gap-2 text-left font-medium transition-colors hover:text-azul">
                      {nombre(u)}{u.estado !== 'aprobada' && <Insignia tono="ambar">Cuenta {u.estado}</Insignia>}<ChevronRight size={18} aria-hidden className="ml-auto text-control transition-transform group-hover:translate-x-0.5 group-hover:text-azul" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 lg:mt-6">
          <Link to="/seguimiento/demo-en-camino" className={`${ACCION} text-azul`}><ICONO.ubicacion size={18} strokeWidth={1.9} aria-hidden />Ver como destinatario</Link>
          <Link to="/registro" className={`${ACCION} text-azul`}><UserPlus size={18} strokeWidth={1.9} aria-hidden />Registrar una cuenta</Link>
          <button type="button" className={`${ACCION} text-suave`} onClick={async () => { if (confirm('Se borrarán los cambios de esta demo y volverán los datos iniciales. ¿Continuar?')) await restablecerDemo() }}><RotateCcw size={18} strokeWidth={1.9} aria-hidden />Restablecer la demo</button>
        </div>
        <p className="mt-3 border-t border-borde pt-4 text-sm text-suave">Demostración con datos ficticios, guardados solo en este navegador. No escribas contraseñas ni datos reales.</p>
    </>
  )
}
