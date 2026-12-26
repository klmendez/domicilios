import { useState } from 'react'
import type { DocumentoMovil } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Preferencias } from '../../ui/Armazon'
import { Boton, Dialogo, Insignia, Pagina, Superficie, Texto } from '../../ui/base'
import { diaLocal, fecha, finDia } from '../../ui/formato'
import { ControlGps } from './piezas'

export function Perfil() {
  const { db, usuario, ahora } = useCuenta()
  const [doc, setDoc] = useState<DocumentoMovil | null>(null)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  return (
    <Pagina estrecha titulo={usuario.nombre} detalle={`Móvil ${m.codigo} · placa ${m.placa} · ${usuario.telefono}`}>
      <div className="grid items-start gap-3 lg:grid-cols-2 lg:gap-5">
        <Superficie><ControlGps /></Superficie>
        <div className="grid gap-3 lg:gap-5">
          <Superficie titulo="Documentos">
            <ul className="divide-y divide-borde">
              {m.documentos.map((d) => (
                <li key={d.tipo} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-semibold">{d.tipo === 'soat' ? 'SOAT' : 'Licencia'}
                    {d.vence < ahora ? <Insignia tono="rojo">Vencido</Insignia> : <Insignia tono={d.estado === 'aprobado' ? 'verde' : d.estado === 'rechazado' ? 'rojo' : 'ambar'}>{{ aprobado: 'Vigente', rechazado: 'Rechazado', en_revision: 'En revisión' }[d.estado]}</Insignia>}</p>
                    <p className="text-sm text-suave">{d.numero} · vence {fecha(d.vence)}</p></div>
                  <Boton variante="secundario" onClick={() => setDoc(d)} aria-label={`Actualizar ${d.tipo === 'soat' ? 'SOAT' : 'licencia'}`}>Actualizar</Boton>
                </li>
              ))}
            </ul>
          </Superficie>
          <Superficie titulo="Aplicación"><Preferencias /></Superficie>
        </div>
      </div>
      {doc && <Actualizar d={doc} alCerrar={() => setDoc(null)} />}
    </Pagina>
  )
}

function Actualizar({ d, alCerrar }: { d: DocumentoMovil; alCerrar: () => void }) {
  const { hacer, ahora } = useCuenta()
  const [numero, setNumero] = useState(d.numero)
  const [vence, setVence] = useState('')
  return (
    <Dialogo titulo={`Actualizar ${d.tipo === 'soat' ? 'SOAT' : 'licencia'}`} alCerrar={alCerrar}>
      <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await hacer('actualizarDocumento', { tipo: d.tipo, numero, vence: finDia(vence) }, 'Enviado a revisión.')) alCerrar() }}>
        <Texto etiqueta="Número" required valor={numero} alCambiar={setNumero} />
        <Texto etiqueta="Fecha de vencimiento" type="date" min={diaLocal(ahora)} required valor={vence} alCambiar={setVence} />
        <p className="text-sm text-suave">No recibirás servicios nuevos hasta que la central lo apruebe.</p>
        <Boton type="submit">Enviar a revisión</Boton>
      </form>
    </Dialogo>
  )
}
