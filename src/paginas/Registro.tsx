import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { conServidor, registrarEnServidor } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import type { Comandos } from '../dominio/tipos'
import { CamposAcceso } from '../ui/Acceso'
import { Boton, Nota, Opciones, Pagina, Superficie, Texto } from '../ui/base'
import { diaLocal, finDia } from '../ui/formato'
import { ICONO } from '../ui/iconos'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto } from '../ui/SelectorPunto'

export function Registro() {
  const { db, hacer, intentar, entrar, ahora } = useSesion()
  const navegar = useNavigate()
  const [rol, setRol] = useState<'emprendimiento' | 'movil'>('emprendimiento')
  const [f, setF] = useState({ nombre: '', correo: '', telefono: '', negocio: '', identificacion: '', placa: '', licencia: '', licenciaVence: '', soat: '', soatVence: '' })
  const [acceso, setAcceso] = useState({ usuario: '', clave: '' })
  const [punto, setPunto] = useState(PUNTO_VACIO)
  const campo = (k: keyof typeof f) => ({ valor: f[k], alCambiar: (v: string) => setF({ ...f, [k]: v }), required: true })

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const base = { nombre: f.nombre, correo: f.correo, telefono: f.telefono }
    if (rol === 'emprendimiento' && !puntoCompleto(punto)) return
    const datos: Comandos['registrarCuenta'] = rol === 'emprendimiento'
      ? { rol, ...base, negocio: f.negocio, punto: punto as Parameters<typeof puntoCompleto>[0] & { lat: number; lng: number } }
      : { rol, ...base, identificacion: f.identificacion, placa: f.placa, licencia: { numero: f.licencia, vence: finDia(f.licenciaVence) }, soat: { numero: f.soat, vence: finDia(f.soatVence) } }
    if (conServidor) { if (await intentar(() => registrarEnServidor(acceso.usuario, acceso.clave, datos), 'Solicitud enviada a la central.')) navegar('/'); return }
    const r = await hacer('registrarCuenta', datos, 'Solicitud enviada a la central.')
    if (r?.resultado) { entrar(r.resultado); navegar('/') }
  }
  const correo = (v: string) => !/^\S+@\S+\.\S+$/.test(v) && 'Escribe un correo como nombre@dominio.com.'
  const telefono = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'
  return (
    <main className="h-dvh bg-fondo">
      <Pagina estrecha volver="/" titulo="Registrar una cuenta" detalle="La central revisará los datos antes de activarla.">
        <Superficie className="max-w-2xl">
          <form onSubmit={enviar} className="grid gap-4">
            {!conServidor && <Nota>Es una demostración: usa datos inventados. No pide contraseña ni archivos.</Nota>}
            <Opciones etiqueta="Tipo de cuenta" columnas valor={rol} alCambiar={setRol} opciones={[{ v: 'emprendimiento', t: 'Emprendimiento', icono: ICONO.emprendimientos }, { v: 'movil', t: 'Domiciliario', icono: ICONO.moviles }]} />
            <Texto etiqueta="Nombre de la persona" autoComplete="off" {...campo('nombre')} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Texto etiqueta="Correo" type="email" autoComplete="off" validar={correo} {...campo('correo')} />
              <Texto etiqueta="Teléfono" type="tel" autoComplete="off" validar={telefono} {...campo('telefono')} />
            </div>
            {rol === 'emprendimiento' ? (
              <>
                <Texto etiqueta="Nombre del negocio" {...campo('negocio')} />
                <SelectorPunto etiqueta="Dirección de recogida" tipo="recogida" valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <Texto etiqueta="Identificación" inputMode="numeric" {...campo('identificacion')} />
                <Texto etiqueta="Placa" {...campo('placa')} />
                <Texto etiqueta="Número de licencia" {...campo('licencia')} />
                <Texto etiqueta="La licencia vence el" type="date" min={diaLocal(ahora)} {...campo('licenciaVence')} />
                <Texto etiqueta="Número de SOAT" {...campo('soat')} />
                <Texto etiqueta="El SOAT vence el" type="date" min={diaLocal(ahora)} {...campo('soatVence')} />
              </div>
            )}
            {conServidor && <CamposAcceso {...acceso} alCambiar={setAcceso} />}
            <Boton type="submit" className="lg:min-h-11" disabled={rol === 'emprendimiento' && !puntoCompleto(punto)}>Enviar solicitud</Boton>
          </form>
        </Superficie>
      </Pagina>
    </main>
  )
}
