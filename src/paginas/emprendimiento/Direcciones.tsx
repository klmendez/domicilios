import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useCuenta } from '../../datos/sesion'
import { Boton, Pagina, Superficie, Texto, Vacio } from '../../ui/base'
import { ICONO } from '../../ui/iconos'
import { PUNTO_VACIO, SelectorPunto, puntoCompleto } from '../../ui/SelectorPunto'

export function Direcciones() {
  const { db, usuario, hacer } = useCuenta()
  const e = db.emprendimientos.find((x) => x.id === usuario.id)!
  const [etiqueta, setEtiqueta] = useState('')
  const [punto, setPunto] = useState(PUNTO_VACIO)
  return (
    <Pagina estrecha titulo="Direcciones frecuentes" detalle="Úsalas para pedir un domicilio en pocos pasos.">
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-5">
        <Superficie titulo="Guardadas">
          {!e.direcciones.length && <Vacio icono={ICONO.ubicacion}>Aún no guardas direcciones.</Vacio>}
          <ul className="divide-y divide-borde">
            {e.direcciones.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0"><p className="font-semibold">{d.etiqueta}</p><p className="text-sm text-suave">{d.direccion}</p></div>
                <Boton variante="peligro" icono={Trash2} onClick={() => hacer('borrarDireccion', { direccionId: d.id }, 'Dirección borrada.')} aria-label={`Borrar ${d.etiqueta}`}>Borrar</Boton>
              </li>
            ))}
          </ul>
        </Superficie>
        <Superficie titulo="Agregar una dirección">
          <form className="grid gap-4" onSubmit={async (ev) => { ev.preventDefault(); if (puntoCompleto(punto) && (await hacer('guardarDireccion', { etiqueta, punto }, 'Dirección guardada.'))) { setEtiqueta(''); setPunto(PUNTO_VACIO) } }}>
            <Texto etiqueta="Nombre para reconocerla" required valor={etiqueta} alCambiar={setEtiqueta} />
            <SelectorPunto etiqueta="Dirección" tipo="entrega" valor={punto} alCambiar={setPunto} circulos={db.zonas.filter((z) => z.activa)} />
            <Boton type="submit" disabled={!puntoCompleto(punto)}>Guardar dirección</Boton>
          </form>
        </Superficie>
      </div>
    </Pagina>
  )
}
