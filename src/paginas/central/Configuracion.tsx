import { Plus } from 'lucide-react'
import { useState } from 'react'
import type { Subrol, Usuario, Zona } from '../../dominio/tipos'
import { conServidor } from '../../datos/servidor'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { Boton, Casilla, Dialogo, Dinero, Insignia, Lista, Pagina, Superficie, Texto } from '../../ui/base'
import { NuevaCuentaCentral, RestablecerClave } from '../../ui/Acceso'
import { SUBROLES, pesos } from '../../ui/formato'

export function Configuracion() {
  const { db, usuario, hacer } = useCuenta()
  const [c, setC] = useState(db.configuracion)
  const [zona, setZona] = useState<Zona | 'nueva' | null>(null)
  const [persona, setPersona] = useState<Usuario | 'nueva' | null>(null)
  const numero = (k: 'limitePorMovil' | 'vigenciaCotizacionMin' | 'vigenciaEnlaceHoras') => ({ type: 'number', min: 1, required: true, valor: String(c[k] || ''), alCambiar: (v: string) => setC({ ...c, [k]: Number(v) }) })
  return (
    <Pagina titulo="Configuración" detalle="Valores de ejemplo: la empresa debe confirmar los definitivos.">
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-5 xl:grid-cols-[1fr_1.4fr_1fr]">
        <Superficie titulo="Operación">
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void hacer('guardarConfiguracion', c, 'Configuración guardada.') }}>
            <Texto etiqueta="Servicios simultáneos por móvil" {...numero('limitePorMovil')} />
            <Texto etiqueta="Vigencia de la cotización (minutos)" {...numero('vigenciaCotizacionMin')} />
            <Texto etiqueta="Vigencia del enlace público (horas)" {...numero('vigenciaEnlaceHoras')} />
            <div className="grid grid-cols-2 gap-3">
              <Texto etiqueta="Abre" type="time" required valor={c.abre} alCambiar={(abre) => setC({ ...c, abre })} />
              <Texto etiqueta="Cierra" type="time" required valor={c.cierra} alCambiar={(cierra) => setC({ ...c, cierra })} />
            </div>
            <Boton type="submit">Guardar</Boton>
          </form>
        </Superficie>
        <Superficie titulo="Zonas y tarifas sugeridas" accion={<Boton variante="texto" icono={Plus} className="-mr-2" onClick={() => setZona('nueva')}>Agregar zona</Boton>}>
          <Mapa className="h-72 rounded-md" incrustado etiqueta="Zonas de cobertura" circulos={db.zonas.filter((z) => z.activa)} />
          <ul className="mt-2 divide-y divide-borde">
            {db.zonas.map((z) => (
              <li key={z.id} className="flex items-center justify-between gap-3 py-2">
                <span><span className="font-semibold">{z.nombre}</span> <span className="text-sm text-suave tabular-nums">{pesos(z.tarifa)} · {z.radioKm} km</span> {!z.activa && <Insignia>Inactiva</Insignia>}</span>
                <Boton variante="secundario" onClick={() => setZona(z)} aria-label={`Editar ${z.nombre}`}>Editar</Boton>
              </li>
            ))}
          </ul>
        </Superficie>
        <Superficie titulo="Permisos del equipo" accion={conServidor && <Boton variante="texto" icono={Plus} className="-mr-2" onClick={() => setPersona('nueva')}>Agregar persona</Boton>}>
          <div className="grid gap-4">
            {db.usuarios.filter((u) => u.rol === 'central').map((u) => (
              <div key={u.id}><Lista etiqueta={u.usuario ? `${u.nombre} (${u.usuario})` : u.nombre} valor={u.subrol!} disabled={u.id === usuario.id} ayuda={u.id === usuario.id ? 'No puedes cambiar tus propios permisos.' : undefined}
                alCambiar={(subrol: Subrol) => void hacer('cambiarSubrol', { usuarioId: u.id, subrol }, 'Permisos actualizados.')} opciones={SUBROLES} />
                {conServidor && u.id !== usuario.id && <Boton variante="texto" className="-ml-2" onClick={() => setPersona(u)} aria-label={`Cambiar la contraseña de ${u.nombre}`}>Cambiar contraseña</Boton>}</div>
            ))}
          </div>
        </Superficie>
      </div>
      {persona === 'nueva' ? <NuevaCuentaCentral alCerrar={() => setPersona(null)} /> : persona && <RestablecerClave u={persona} alCerrar={() => setPersona(null)} />}
      {zona && <FormZona z={zona === 'nueva' ? null : zona} alCerrar={() => setZona(null)} />}
    </Pagina>
  )
}

function FormZona({ z, alCerrar }: { z: Zona | null; alCerrar: () => void }) {
  const { hacer } = useCuenta()
  const [nombre, setNombre] = useState(z?.nombre ?? '')
  const [tarifa, setTarifa] = useState<number | null>(z?.tarifa ?? null)
  const [radio, setRadio] = useState(String(z?.radioKm ?? 1.5))
  const [centro, setCentro] = useState(z ? { lat: z.lat, lng: z.lng } : null)
  const [activa, setActiva] = useState(z?.activa ?? true)
  return (
    <Dialogo titulo={z ? `Editar ${z.nombre}` : 'Agregar zona'} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (centro && tarifa !== null && (await hacer('guardarZona', { zonaId: z?.id ?? null, zona: { nombre, tarifa, radioKm: Number(radio), activa, ...centro } }, 'Zona guardada.'))) alCerrar() }}>
        <Texto etiqueta="Nombre" required valor={nombre} alCambiar={setNombre} />
        <div className="grid grid-cols-2 gap-3">
          <Dinero etiqueta="Tarifa sugerida" required valor={tarifa} alCambiar={setTarifa} />
          <Texto etiqueta="Radio (km)" type="number" min={0.1} max={50} step="0.1" required valor={radio} alCambiar={setRadio} />
        </div>
        <div><p className="mb-1.5 text-sm font-medium">Toca el mapa para mover el centro</p>
          <Mapa className="h-64 rounded-md ring-1 ring-borde" incrustado etiqueta="Centro de la zona" circulos={centro ? [{ ...centro, radioKm: Number(radio) || 0.1 }] : []} alTocar={setCentro} /></div>
        <Casilla etiqueta="Zona con cobertura" valor={activa} alCambiar={setActiva} />
        <Boton type="submit" disabled={!centro || tarifa === null}>Guardar zona</Boton>
      </form>
    </Dialogo>
  )
}
