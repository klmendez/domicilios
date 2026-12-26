import { useState } from 'react'
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { conServidor, registrarEnServidor } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import type { Comandos, Punto } from '../dominio/tipos'
import { CamposAcceso } from '../ui/Acceso'
import { Boton, Nota, Texto } from '../ui/base'
import { diaLocal, finDia } from '../ui/formato'
import { ConCabecera } from '../ui/cabecera'
import { ICONO } from '../ui/iconos'
import { Acciones, Exito, Fila, Filas, Pantalla, Redondo } from '../ui/pantalla'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto } from '../ui/SelectorPunto'

const PASOS = conServidor ? ['persona', 'datos', 'acceso'] : ['persona', 'datos']
const correo = (v: string) => !/^\S+@\S+\.\S+$/.test(v) && 'Escribe un correo como nombre@dominio.com.'
const telefono = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'

/** Se monta en `/registro/*`: los datos se conservan al ir y volver entre pasos. */
export function Registro() {
  const [f, setF] = useState({ nombre: '', correo: '', telefono: '', negocio: '', identificacion: '', placa: '', licencia: '', licenciaVence: '', soat: '', soatVence: '' })
  const [acceso, setAcceso] = useState({ usuario: '', clave: '' })
  const [punto, setPunto] = useState(PUNTO_VACIO)
  return (
    <main className="flex h-dvh flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]"><ConCabecera><div className="min-h-0 flex-1">
      <Routes>
        <Route index element={(
          <Pantalla titulo="Crear una cuenta" volver="/" encabezado="¿Qué quieres hacer en DOMI?" ancho="forma">
            <Filas><Fila a="/registro/negocio/persona" antes={<Redondo icono={ICONO.emprendimientos} />} titulo="Tengo un negocio" detalle="Quiero pedir domicilios" /><Fila a="/registro/domiciliario/persona" antes={<Redondo icono={ICONO.moviles} />} titulo="Soy domiciliario" detalle="Quiero recoger y entregar" /></Filas>
            <Nota>{conServidor ? 'La central revisa los datos antes de activar la cuenta.' : 'Es una demostración: usa datos inventados. No pide contraseña ni archivos.'}</Nota>
          </Pantalla>)} />
        <Route path="listo" element={<Pantalla titulo="Solicitud" volver="/" ancho="forma"><Exito titulo="¡Solicitud enviada!">La central revisará tus datos. Cuando la apruebe podrás entrar con tu usuario y contraseña.</Exito></Pantalla>} />
        <Route path=":tipo/:paso" element={<Paso {...{ f, setF, acceso, setAcceso, punto, setPunto }} />} />
        <Route path="*" element={<Navigate to="/registro" replace />} />
      </Routes>
    </div></ConCabecera></main>
  )
}
type Campos = { nombre: string; correo: string; telefono: string; negocio: string; identificacion: string; placa: string; licencia: string; licenciaVence: string; soat: string; soatVence: string }
interface P { f: Campos; setF: (f: Campos) => void; acceso: { usuario: string; clave: string }; setAcceso: (a: P['acceso']) => void; punto: typeof PUNTO_VACIO; setPunto: (p: typeof PUNTO_VACIO) => void }

function Paso({ f, setF, acceso, setAcceso, punto, setPunto }: P) {
  const { tipo, paso = '' } = useParams()
  const { db, hacer, intentar, entrar, ahora } = useSesion()
  const navegar = useNavigate()
  const negocio = tipo === 'negocio'
  const i = PASOS.indexOf(paso)
  const personaLista = !!f.nombre.trim() && !correo(f.correo) && !telefono(f.telefono) && (negocio || !!f.identificacion.trim())
  const datosListos = negocio ? !!f.negocio.trim() && puntoCompleto(punto) : !!f.placa.trim() && !!f.licencia.trim() && !!f.soat.trim() && !!f.licenciaVence && !!f.soatVence
  if (i < 0 || (!negocio && tipo !== 'domiciliario') || (i > 0 && !personaLista) || (i > 1 && !datosListos)) return <Navigate to="/registro" replace />
  const campo = (k: keyof Campos) => ({ valor: f[k], alCambiar: (v: string) => setF({ ...f, [k]: v }), required: true, autoComplete: 'off' })
  const ultimo = i === PASOS.length - 1

  async function enviar() {
    if (!ultimo) return navegar(`/registro/${tipo}/${PASOS[i + 1]}`)
    const base = { nombre: f.nombre, correo: f.correo, telefono: f.telefono }
    const datos: Comandos['registrarCuenta'] = negocio ? { rol: 'emprendimiento', ...base, negocio: f.negocio, punto: punto as Punto }
      : { rol: 'movil', ...base, identificacion: f.identificacion, placa: f.placa, licencia: { numero: f.licencia, vence: finDia(f.licenciaVence) }, soat: { numero: f.soat, vence: finDia(f.soatVence) } }
    if (conServidor) { if (await intentar(() => registrarEnServidor(acceso.usuario, acceso.clave, datos))) navegar('/registro/listo', { replace: true }); return }
    const r = await hacer('registrarCuenta', datos, 'Solicitud enviada a la central.')
    if (r?.resultado) { entrar(r.resultado); navegar('/') }
  }
  return (
    <Pantalla titulo={negocio ? 'Registrar negocio' : 'Ser domiciliario'} volver={i ? `/registro/${tipo}/${PASOS[i - 1]}` : '/registro'} progreso={{ paso: i + 1, de: PASOS.length }} ancho="forma"
      encabezado={{ persona: '¿Quién eres?', datos: negocio ? '¿Dónde está tu negocio?' : 'Tu moto y tus documentos', acceso: 'Elige cómo vas a entrar' }[paso]}
      alEnviar={enviar} pie={<Acciones><Boton type="submit" disabled={paso === 'datos' && negocio && !datosListos}>{ultimo ? 'Enviar solicitud' : 'Continuar'}</Boton></Acciones>}>
      {paso === 'persona' && <>
        <Texto etiqueta="Nombre completo" {...campo('nombre')} />
        {!negocio && <Texto etiqueta="Número de identificación" inputMode="numeric" {...campo('identificacion')} />}
        <Texto etiqueta="Correo" type="email" validar={correo} {...campo('correo')} />
        <Texto etiqueta="Celular" type="tel" validar={telefono} pattern="(\D*\d){7,}\D*" title="Escribe al menos 7 números." {...campo('telefono')} />
      </>}
      {paso === 'datos' && (negocio ? <>
        <Texto etiqueta="Nombre del negocio" {...campo('negocio')} />
        <SelectorPunto flexible etiqueta="Dirección de recogida" tipo="recogida" valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
      </> : <>
        <Texto etiqueta="Placa" {...campo('placa')} />
        <div className="grid grid-cols-2 gap-3">
          <Texto etiqueta="Licencia" {...campo('licencia')} /><Texto etiqueta="Vence el" type="date" min={diaLocal(ahora)} aria-label="La licencia vence el" {...campo('licenciaVence')} />
          <Texto etiqueta="SOAT" {...campo('soat')} /><Texto etiqueta="Vence el" type="date" min={diaLocal(ahora)} aria-label="El SOAT vence el" {...campo('soatVence')} />
        </div>
        <p className="text-sm text-suave">La central comprobará los documentos contigo antes de activarte.</p>
      </>)}
      {paso === 'acceso' && <CamposAcceso {...acceso} alCambiar={setAcceso} />}
    </Pantalla>
  )
}
