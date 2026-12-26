import { useState } from 'react'
import type { DocumentoMovil } from '../../dominio/tipos'
import { useCuenta } from '../../datos/sesion'
import { Boton, Dialogo, Insignia, Nota, Texto } from '../../ui/base'
import { diaLocal, fecha, finDia } from '../../ui/formato'
import { ICONO } from '../../ui/iconos'
import { Fila, Filas, Pantalla } from '../../ui/pantalla'

export function Documentos() {
  const { db, usuario, ahora } = useCuenta()
  const [doc, setDoc] = useState<DocumentoMovil | null>(null)
  const m = db.moviles.find((x) => x.id === usuario.id)!
  return (
    <Pantalla titulo="Documentos" volver="/perfil">
      <Filas etiqueta="Documentos">
        {m.documentos.map((d) => <Fila key={d.tipo} alTocar={() => setDoc(d)} etiqueta={`Actualizar ${d.tipo === 'soat' ? 'SOAT' : 'licencia'}`} icono={ICONO.liquidaciones} titulo={`${d.tipo === 'soat' ? 'SOAT' : 'Licencia'} ${d.numero}`} detalle={`Vence ${fecha(d.vence)}`}
          despues={d.vence < ahora ? <Insignia tono="rojo">Vencido</Insignia> : <Insignia tono={d.estado === 'aprobado' ? 'verde' : d.estado === 'rechazado' ? 'rojo' : 'ambar'}>{{ aprobado: 'Vigente', rechazado: 'Rechazado', en_revision: 'En revisión' }[d.estado]}</Insignia>} />)}
      </Filas>
      <Nota>Toca un documento para actualizarlo. La central lo aprueba antes de asignarte servicios nuevos.</Nota>
      {doc && <Actualizar d={doc} alCerrar={() => setDoc(null)} />}
    </Pantalla>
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
