import { Building2, MapPinned, Plus, Users } from 'lucide-react'
import { Fragment, useState } from 'react'
import type { Zona } from '../../dominio/tipos'
import { conServidor } from '../../datos/servidor'
import { useCuenta } from '../../datos/sesion'
import { Mapa } from '../../mapa/Mapa'
import { Boton, Casilla, Dialogo, Dinero, FormPasos, Insignia, Texto } from '../../ui/base'
import { Usuarios } from '../../ui/Acceso'
import { pesos } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Fila, Paginas, Secciones } from '../../ui/pantalla'

export function Configuracion({ volver }: { volver?: string }) {
  const { db } = useCuenta()
  return (
    <Secciones titulo="Configuración" base="/configuracion" volver={volver} partes={[
      { ruta: 'empresa', texto: 'Empresa', icono: Building2, detalle: 'Horario, límites y vigencias', ancho: 'forma', elemento: <Empresa /> },
      { ruta: 'tarifas', texto: 'Zonas y tarifas', icono: MapPinned, detalle: `${db.zonas.filter((z) => z.activa).length} zonas con cobertura`, elemento: <Zonas /> },
      { ruta: 'usuarios', texto: conServidor ? 'Usuarios y contraseñas' : 'Permisos del equipo', icono: Users, detalle: conServidor ? 'Todas las cuentas y sus permisos' : 'Qué puede hacer cada persona', elemento: <Usuarios /> },
    ]} />
  )
}

function Empresa() {
  const { db, hacer } = useCuenta()
  const { cuotaDiaria: _, ...inicial } = db.configuracion
  const [c, setC] = useState(inicial)
  const numero = (k: 'limitePorMovil' | 'vigenciaCotizacionMin' | 'vigenciaEnlaceHoras') => ({ type: 'number', min: 1, required: true, valor: String(c[k] || ''), alCambiar: (v: string) => setC({ ...c, [k]: Number(v) }) })
  return (
    <form className="flex grow flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void hacer('guardarConfiguracion', c, 'Configuración guardada.') }}>
      <div className="grid grid-cols-2 gap-3">
        <Texto etiqueta="Abre" type="time" required valor={c.abre} alCambiar={(abre) => setC({ ...c, abre })} />
        <Texto etiqueta="Cierra" type="time" required valor={c.cierra} alCambiar={(cierra) => setC({ ...c, cierra })} />
      </div>
      <Texto etiqueta="Servicios a la vez por móvil" {...numero('limitePorMovil')} />
      <Texto etiqueta="Vigencia de la cotización (minutos)" {...numero('vigenciaCotizacionMin')} />
      <Texto etiqueta="Vigencia del enlace del cliente (horas)" {...numero('vigenciaEnlaceHoras')} />
      <p className="text-sm text-suave">Son valores de ejemplo: la empresa debe confirmar los definitivos.</p>
      <Boton type="submit" className="mt-auto min-h-12 lg:mt-2 lg:min-h-11">Guardar</Boton>
    </form>
  )
}
function Zonas() {
  const { db } = useCuenta()
  const [zona, setZona] = useState<Zona | 'nueva' | null>(null)
  return (
    <>
      <div className="relative -mx-4 -mt-3 h-[30%] min-h-36 lg:mx-0 lg:mt-0 lg:h-80"><Mapa className="absolute! inset-0 lg:rounded-md" sinControles etiqueta="Zonas de cobertura" circulos={db.zonas.filter((z) => z.activa)} /></div>
      <Paginas items={db.zonas} alto={3.75} etiqueta="Zonas" icono={ICONO.ubicacion} vacio="Agrega la primera zona." llave={(z) => z.id}>
        {(z) => <Fila alTocar={() => setZona(z)} etiqueta={`Editar ${z.nombre}`} titulo={z.nombre} detalle={`${z.radioKm} km de radio`} despues={<span className="flex items-center gap-2">{!z.activa && <Insignia>Inactiva</Insignia>}<span className="font-semibold tabular-nums">{pesos(z.tarifa)}</span></span>} />}
      </Paginas>
      <Boton variante="accion" icono={Plus} className="lg:self-start" onClick={() => setZona('nueva')}>Agregar zona</Boton>
      {zona && <FormZona z={zona === 'nueva' ? null : zona} alCerrar={() => setZona(null)} />}
    </>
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
      <FormPasos enviar="Guardar zona" impedido={!centro || tarifa === null} alEnviar={async () => { if (centro && tarifa !== null && (await hacer('guardarZona', { zonaId: z?.id ?? null, zona: { nombre, tarifa, radioKm: Number(radio), activa, ...centro } }, 'Zona guardada.'))) alCerrar() }} pasos={[
        <Fragment key="1">
          <Texto etiqueta="Nombre" required valor={nombre} alCambiar={setNombre} />
          <div className="grid grid-cols-2 gap-3">
            <Dinero etiqueta="Tarifa sugerida" required valor={tarifa} alCambiar={setTarifa} />
            <Texto etiqueta="Radio (km)" type="number" min={0.1} max={50} step="0.1" required valor={radio} alCambiar={setRadio} />
          </div>
          <Casilla etiqueta="Zona con cobertura" valor={activa} alCambiar={setActiva} />
        </Fragment>,
        <div key="2"><p className="mb-1.5 text-sm font-medium">Toca el mapa para mover el centro</p>
          <Mapa className="h-72 rounded-md ring-1 ring-borde lg:h-64" incrustado etiqueta="Centro de la zona" circulos={centro ? [{ ...centro, radioKm: Number(radio) || 0.1 }] : []} alTocar={setCentro} /></div>,
      ]} />
    </Dialogo>
  )
}
