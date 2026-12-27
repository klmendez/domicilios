// Pedir sin cuenta: nombre, celular y dirección. El acceso queda guardado en este equipo.
import { useState } from 'react'
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { zonaDe } from '../dominio/consultas'
import type { Punto } from '../dominio/tipos'
import { conServidor, registrarInvitadoEnServidor } from '../datos/servidor'
import { useSesion } from '../datos/sesion'
import { Boton, Nota, Texto } from '../ui/base'
import { Acciones, Pantalla } from '../ui/pantalla'
import { MarcoAcceso } from '../ui/Portada'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto } from '../ui/SelectorPunto'

const telefonoMalo = (v: string) => v.replace(/\D/g, '').length < 7 && 'Escribe al menos 7 números.'

/** Se monta en `/invitado/*`: los datos se conservan al ir y volver. */
export function Invitado() {
  const [f, setF] = useState({ nombre: '', telefono: '' })
  const [punto, setPunto] = useState(PUNTO_VACIO)
  const x = { f, setF, punto, setPunto }
  return <MarcoAcceso><Routes><Route index element={<Paso {...x} />} /><Route path=":paso" element={<Paso {...x} />} /></Routes></MarcoAcceso>
}

function Paso({ f, setF, punto, setPunto }: { f: { nombre: string; telefono: string }; setF: (f: { nombre: string; telefono: string }) => void; punto: typeof PUNTO_VACIO; setPunto: (p: typeof PUNTO_VACIO) => void }) {
  const { db, hacer, intentar, entrar } = useSesion()
  const { paso } = useParams()
  const navegar = useNavigate()
  const [ocupado, setOcupado] = useState(false)
  const lista = !!f.nombre.trim() && !telefonoMalo(f.telefono)
  const lugar = paso === 'direccion'
  if (paso && (!lugar || !lista)) return <Navigate to="/invitado" replace />
  const fuera = punto.lat !== null && !zonaDe(db, punto as Punto)
  async function enviar() {
    if (!lugar) return navegar('/invitado/direccion')
    if (!puntoCompleto(punto) || fuera || ocupado) return
    setOcupado(true)
    const datos = { ...f, punto }
    if (conServidor) { if (await intentar(() => registrarInvitadoEnServidor(datos))) return } else {
      const r = await hacer('registrarInvitado', datos)
      if (r?.resultado) return entrar(r.resultado)
    }
    setOcupado(false)
  }
  return (
    <Pantalla titulo="Pedir sin cuenta" volver={lugar ? '/invitado' : '/'} progreso={{ paso: lugar ? 2 : 1, de: 2 }} encabezado={lugar ? '¿Dónde estás?' : '¿Quién pide?'} ancho="forma" alEnviar={enviar}
      pie={<Acciones><Boton type="submit" disabled={ocupado || (lugar && (!puntoCompleto(punto) || fuera))}>{ocupado ? 'Entrando…' : 'Continuar'}</Boton></Acciones>}>
      {lugar ? <>
        <SelectorPunto flexible etiqueta="Tu dirección" tipo="recogida" valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
        {fuera && <Nota tono="rojo">Ese punto está fuera de la zona de cobertura.</Nota>}
      </> : <>
        <Texto etiqueta="Nombre completo" required autoComplete="name" valor={f.nombre} alCambiar={(nombre) => setF({ ...f, nombre })} />
        <Texto etiqueta="Celular" type="tel" required autoComplete="tel" validar={telefonoMalo} pattern="(\D*\d){7,}\D*" title="Escribe al menos 7 números." valor={f.telefono} alCambiar={(telefono) => setF({ ...f, telefono })} />
        <Nota>{conServidor ? 'No necesitas usuario ni contraseña. Tus pedidos quedan en este celular.' : 'Es una demostración: usa datos inventados.'}</Nota>
      </>}
    </Pantalla>
  )
}
