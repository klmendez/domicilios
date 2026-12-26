import { MapPin, Plus, Trash2, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { clientesFrecuentes, zonaDe } from '../../dominio/consultas'
import { useCuenta } from '../../datos/sesion'
import { Boton, BotonIcono, Nota, Segmentos, Texto, claseBoton } from '../../ui/base'
import { Buscar } from '../../ui/ListaDomicilios'
import { Acciones, Avatar, Fila, Paginas, Pantalla, Redondo } from '../../ui/pantalla'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto } from '../../ui/SelectorPunto'

export const Lugares = () => <Routes><Route index element={<Guardados />} /><Route path="agregar" element={<Agregar />} /></Routes>

function Guardados() {
  const { db, usuario, hacer } = useCuenta()
  const [parametros, setParametros] = useSearchParams()
  const ver = parametros.get('ver') === 'clientes' ? 'clientes' : 'lugares'
  const [q, setQ] = useState('')
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const clientes = clientesFrecuentes(db, usuario.id)
  return (
    <Pantalla titulo="Lugares" pestanas={<Segmentos etiqueta="Qué ver" valor={ver} alCambiar={(v) => setParametros(v === 'clientes' ? { ver: v } : {}, { replace: true })} opciones={[{ v: 'lugares', t: 'Direcciones', n: e.direcciones.length }, { v: 'clientes', t: 'Clientes', n: clientes.length }]} />}
      pie={ver === 'lugares' && <Acciones><Link to="/lugares/agregar" className={claseBoton('accion')}><Plus size={20} aria-hidden />Agregar una dirección</Link></Acciones>}>
      {ver === 'lugares' ? (
        <Paginas items={e.direcciones} etiqueta="Direcciones" icono={MapPin} vacio="Guarda las direcciones que más usas para pedir en pocos pasos." llave={(d) => d.id}>
          {(d) => <div className="flex items-center gap-1"><Fila a="/nuevo/destinatario" estado={{ direccionId: d.id }} antes={<Redondo icono={MapPin} />} titulo={d.etiqueta} detalle={d.direccion} etiqueta={`Enviar a ${d.etiqueta}`} />
            <BotonIcono icono={Trash2} texto={`Borrar ${d.etiqueta}`} className="text-rojo-texto" onClick={() => { if (confirm(`¿Borrar «${d.etiqueta}»?`)) void hacer('borrarDireccion', { direccionId: d.id }, 'Dirección borrada.') }} /></div>}
        </Paginas>
      ) : <>
        {clientes.length > 6 && <Buscar etiqueta="Buscar un cliente" valor={q} alCambiar={setQ} />}
        <Paginas items={clientes.filter((c) => `${c.nombre} ${c.telefono}`.toLowerCase().includes(q.trim().toLowerCase()))} clave={q} etiqueta="Clientes" icono={Users} vacio="Aquí aparecerán las personas a las que les envías." llave={(c) => c.telefono}>
          {(c) => <Fila a="/nuevo/producto" estado={{ telefono: c.telefono }} antes={<Avatar nombre={c.nombre} />} titulo={c.nombre} detalle={c.entrega.direccion} etiqueta={`Enviar de nuevo a ${c.nombre}`} />}
        </Paginas>
      </>}
    </Pantalla>
  )
}
function Agregar() {
  const { db, hacer } = useCuenta()
  const navegar = useNavigate()
  const [etiqueta, setEtiqueta] = useState('')
  const [punto, setPunto] = useState(PUNTO_VACIO)
  const fuera = puntoCompleto(punto) && !zonaDe(db, punto)
  return (
    <Pantalla titulo="Agregar una dirección" volver="/lugares" ancho="forma" alEnviar={async () => { if (puntoCompleto(punto) && (await hacer('guardarDireccion', { etiqueta, punto }, 'Dirección guardada.'))) navegar('/lugares', { replace: true }) }}
      pie={<Acciones><Boton type="submit" disabled={!puntoCompleto(punto) || !etiqueta.trim()}>Guardar dirección</Boton></Acciones>}>
      <Texto etiqueta="Nombre para reconocerla" required placeholder="Bodega, oficina" valor={etiqueta} alCambiar={setEtiqueta} />
      <SelectorPunto flexible etiqueta="Dirección" tipo="entrega" valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
      {fuera && <Nota tono="ambar">Ese punto está fuera de la zona de cobertura.</Nota>}
    </Pantalla>
  )
}
