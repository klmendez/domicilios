// Pantallas que comparten todos los perfiles: avisos, cuenta, instalación, privacidad y comprobantes.
import { Bell, CheckCheck, Download, FileText, KeyRound, LogOut, MapPinned, Mic, PlusSquare, Printer, Share, ShieldCheck, WifiOff, UserRound, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { bandeja, domiciliosVisibles, nombreContraparte, notasDeVoz, tienePermiso } from '../dominio/consultas'
import type { Liquidacion } from '../dominio/tipos'
import { simularCorte } from '../datos/almacen'
import { conServidor } from '../datos/servidor'
import { useCuenta } from '../datos/sesion'
import { CambiarMiClave } from '../ui/Acceso'
import { useIdentidad } from '../ui/Armazon'
import { Boton, Casilla, Datos, Dialogo, Nota, Segmentos, Tabla } from '../ui/base'
import { fecha, fechaHora, hace, pesos } from '../ui/formato'
import { activarSonido, sonidoActivo } from '../ui/sonido'
import { ICONO } from '../ui/iconos'
import { FilaNota } from '../ui/notas'
import { AccesoCircular } from '../ui/inicio'
import { aplicarMovimiento, movimientoElegido } from '../ui/movimiento'
import { Acciones, Avatar, Fila, Filas, Paginas, Pantalla, Redondo } from '../ui/pantalla'

export function Avisos() {
  const { db, usuario, ahora, hacer } = useCuenta()
  const [sonido, setSonido] = useState(sonidoActivo)
  const [ver, setVer] = useState<'todos' | 'nuevos' | 'domicilios' | 'notas'>('todos')
  const todos = db.notificaciones.filter((n) => n.para === bandeja(usuario)).reverse()
  const sinLeer = todos.filter((n) => !n.leida)
  const lista = ver === 'nuevos' ? sinLeer : ver === 'domicilios' ? todos.filter((n) => n.domicilioId) : todos
  const visibles = new Set(domiciliosVisibles(db, usuario).map((d) => d.id))
  const oye = tienePermiso(usuario, 'despacho')
  const notas = notasDeVoz(db, usuario)
  return (
    <Pantalla titulo="Avisos" volver="/perfil" pestanas={<Segmentos etiqueta="Qué avisos ver" valor={ver} alCambiar={setVer} opciones={[{ v: 'todos', t: 'Todos' }, { v: 'nuevos', t: 'Sin leer', n: sinLeer.length }, { v: 'domicilios', t: 'Domicilios' }, ...(oye ? [{ v: 'notas' as const, t: 'Notas', n: notas.filter((n) => !n.oida).length }] : [])]} />}
      pie={sinLeer.length > 0 && <Acciones><Boton variante="accion" icono={CheckCheck} onClick={() => hacer('marcarLeidas', {})}>Marcar como leídos</Boton></Acciones>}>
      {usuario.rol === 'movil' && <Filas><Fila a="/nota" icono={Mic} titulo="Nota de voz a la central" detalle="Graba hasta un minuto" /></Filas>}
      <Casilla etiqueta="Sonido y voz para los avisos en este dispositivo" valor={sonido} alCambiar={(si) => { activarSonido(si); setSonido(si) }} />
      {ver === 'notas' ? <Paginas items={notas} alto={4.25} clave="notas" etiqueta="Notas de voz" icono={Mic} vacio="Los domiciliarios aún no han enviado notas de voz." llave={(n) => n.id}>
        {(n) => <FilaNota nota={n} enlace={n.domicilioId && visibles.has(n.domicilioId) ? `/domicilio/${n.domicilioId}` : undefined} />}
      </Paginas> : <Paginas items={lista} alto={4.75} clave={ver} etiqueta="Avisos" icono={Bell} vacio="No tienes avisos aquí." llave={(n) => n.id}>
        {(n) => <Fila a={n.domicilioId && visibles.has(n.domicilioId) ? `/domicilio/${n.domicilioId}` : undefined}
          antes={<span aria-hidden className={`mx-1 size-2.5 shrink-0 rounded-full ${n.leida ? 'bg-borde' : 'bg-naranja'}`} />}
          titulo={<span className={`line-clamp-2 whitespace-normal text-sm leading-5 ${n.leida ? 'font-medium' : ''}`}>{n.texto}</span>} detalle={`${hace(n.fecha, ahora)}${n.leida ? '' : ' · sin leer'}`} />}
      </Paginas>}
    </Pantalla>
  )
}

/** `extras`: lo propio de cada perfil. */
export function Cuenta({ extras, volver }: { extras?: ReactNode; volver?: string }) {
  const { db, usuario, salir, enLinea } = useCuenta()
  const sinLeer = db.notificaciones.filter((n) => n.para === bandeja(usuario) && !n.leida).length
  const navegar = useNavigate()
  const [clave, setClave] = useState(false)
  const [saliendo, setSaliendo] = useState(false)
  const cerrar = () => { salir(); navegar('/') }
  const { nombre, rol } = useIdentidad()
  const instalada = matchMedia('(display-mode: standalone)').matches
  return (
    <Pantalla titulo="Mi cuenta" volver={volver} pie={<Acciones><Boton variante="secundario" icono={LogOut} onClick={() => (usuario.invitado && conServidor ? setSaliendo(true) : cerrar())}>{conServidor ? 'Cerrar sesión' : 'Cambiar de perfil'}</Boton></Acciones>}>
      <div className="grid shrink-0 justify-items-center gap-1 py-4 text-center">
        <Avatar nombre={nombre} className="size-18 text-2xl ring-8 ring-azul-claro/60" />
        <h2 className="mt-2 text-xl font-bold text-noche">{nombre}</h2>
        <p className="text-sm text-suave">{rol}</p>
      </div>
      <nav aria-label="Opciones de cuenta" className="grid grow grid-cols-3 content-center gap-x-2 gap-y-3 py-2 lg:grid-cols-4">
        <AccesoCircular a="/avisos" icono={Bell} titulo="Avisos" numero={sinLeer || undefined} aviso={sinLeer > 0} />
        <AccesoCircular a="/perfil/datos" icono={UserRound} titulo="Mis datos" />
        {extras}
        {conServidor && !usuario.invitado && <AccesoCircular alTocar={() => setClave(true)} icono={KeyRound} titulo="Cambiar contraseña" />}
        <AccesoCircular a="/perfil/privacidad" icono={ShieldCheck} titulo="Privacidad y animaciones" />
        {!instalada && <AccesoCircular a="/perfil/instalar" icono={Download} titulo="Instalar aplicación" />}
        {usuario.rol === 'movil' && enLinea && !conServidor && <AccesoCircular alTocar={() => simularCorte(true)} icono={WifiOff} titulo="Simular pérdida de señal" />}
      </nav>
      {clave && <CambiarMiClave alCerrar={() => setClave(false)} />}
      {saliendo && (
        <Dialogo titulo="¿Cerrar sesión?" alCerrar={() => setSaliendo(false)}>
          <div className="flex min-h-full flex-col gap-4">
            <p>Pediste sin cuenta: si sales, no podrás volver a ver tus pedidos desde aquí. La central los sigue atendiendo.</p>
            <div className="mt-auto flex gap-2 *:min-h-12 *:flex-1"><Boton variante="secundario" onClick={() => setSaliendo(false)}>Quedarme</Boton><Boton variante="peligro" onClick={cerrar}>Salir</Boton></div>
          </div>
        </Dialogo>
      )}
    </Pantalla>
  )
}
function MisDatos() {
  const { db, usuario } = useCuenta()
  const e = db.emprendimientos.find((x) => x.id === usuario.id), m = db.moviles.find((x) => x.id === usuario.id)
  return (
    <Pantalla titulo="Mis datos" volver="/perfil">
      <Datos filas={[
        ...(e ? [...(usuario.invitado ? [] : [['Negocio', e.nombre]]), ['Dirección', e.punto.direccion]] as [string, string][] : []),
        ...(m ? [['Móvil', m.codigo], ['Placa', m.placa], ['Identificación', m.identificacion]] as [string, string][] : []),
        ['Nombre', usuario.nombre], ...(usuario.usuario && !usuario.invitado ? [['Usuario', usuario.usuario] as [string, string]] : []), ['Teléfono', usuario.telefono], ...(usuario.invitado ? [] : [['Correo', usuario.correo] as [string, string]]), ['Desde', fecha(usuario.creado)],
      ]} />
      <Nota>Para corregir un dato, avisa a la central.</Nota>
    </Pantalla>
  )
}
export function Privacidad() {
  const { usuario } = useCuenta()
  const [reducido, setReducido] = useState(movimientoElegido)
  const punto = (Icono: LucideIcon, t: string, x: string) => <div key={t} className="flex gap-3 py-3"><Icono size={22} strokeWidth={1.8} className="mt-0.5 shrink-0 text-azul" aria-hidden /><p><b className="block font-semibold">{t}</b><span className="text-sm text-suave">{x}</span></p></div>
  return (
    <Pantalla titulo="Privacidad" volver="/perfil">
      <Filas>
        {punto(MapPinned, 'Ubicación', 'Solo se comparte la del domiciliario, cuando la activa y está disponible o en servicio.')}
        {punto(FileText, 'Datos del cliente', 'El domiciliario los ve únicamente mientras lleva el pedido.')}
        {usuario.rol === 'movil' ? punto(Mic, 'Notas de voz', 'Solo las oye la central. Se borran a los 30 días.') : punto(Mic, 'Dictado por voz', 'Tu navegador puede procesar el audio con su propio servicio. DOMI no guarda el audio.')}
      </Filas>
      <Casilla etiqueta="Reducir las animaciones" valor={reducido} alCambiar={(v) => { aplicarMovimiento(v); setReducido(v) }} />
    </Pantalla>
  )
}

interface Instalable extends Event { prompt(): Promise<unknown> }
let instalable: Instalable | null = null
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalable = e as Instalable })
export function Instalar() {
  const [lista, setLista] = useState(!!instalable)
  useEffect(() => { const f = () => setLista(true); addEventListener('beforeinstallprompt', f); return () => removeEventListener('beforeinstallprompt', f) }, [])
  const ios = /iphone|ipad/i.test(navigator.userAgent)
  const pasos: [LucideIcon, string][] = ios ? [[Share, 'Toca Compartir en Safari.'], [PlusSquare, 'Elige «Agregar a inicio».'], [ICONO.inicio, 'Abre DOMI desde su icono.']]
    : [[Download, 'Abre el menú del navegador.'], [PlusSquare, 'Elige «Instalar aplicación» o «Agregar a pantalla de inicio».'], [ICONO.inicio, 'Abre DOMI desde su icono.']]
  return (
    <Pantalla titulo="Instalar la aplicación" volver="/perfil" encabezado="Ten DOMI a un toque" pie={lista && <Acciones><Boton icono={Download} onClick={async () => { await instalable?.prompt(); instalable = null; setLista(false) }}>Instalar ahora</Boton></Acciones>}>
      <p className="text-suave">Abre en pantalla completa y sin buscar la página.</p>
      <ol className="lista">{pasos.map(([Icono, t], i) => <li key={t} className="flex min-h-14 items-center gap-3"><Redondo icono={Icono} /><span><b className="font-semibold">{i + 1}.</b> {t}</span></li>)}</ol>
    </Pantalla>
  )
}

export function RutasCuenta({ extras, volver, children }: { extras?: ReactNode; volver?: string; children?: ReactNode }) {
  return (
    <Routes>
      <Route index element={<Cuenta extras={extras} volver={volver} />} />
      <Route path="datos" element={<MisDatos />} />
      <Route path="privacidad" element={<Privacidad />} />
      <Route path="instalar" element={<Instalar />} />
      {children}
      <Route path="*" element={<Navigate to="/perfil" replace />} />
    </Routes>
  )
}

// ----------------------------------------------------------- Comprobante
export function PantallaLiquidacion({ volver }: { volver: string }) {
  const { id } = useParams()
  const { db } = useCuenta()
  const l = db.liquidaciones.find((x) => x.id === id)
  return l ? <Comprobante l={l} volver={volver} /> : <Navigate to={volver} replace />
}
function Comprobante({ l, volver }: { l: Liquidacion; volver: string }) {
  const { db } = useCuenta()
  const [ver, setVer] = useState<'resumen' | 'movimientos'>('resumen')
  const movimientos = db.movimientos.filter((m) => m.liquidacionId === l.id)
  const fechas = movimientos.map((m) => m.fecha)
  const datos = (
    <Datos filas={[
      ['Contraparte', nombreContraparte(db, l.contraparte, l.contraparteId)], ['Emitido', fechaHora(l.fecha)],
      ['Período', fechas.length ? `${fecha(Math.min(...fechas))} a ${fecha(Math.max(...fechas))}` : `${fecha(l.desde)} a ${fecha(l.hasta)}`],
      [l.esperado >= 0 ? 'Debía entregar' : 'Debía recibir', pesos(Math.abs(l.esperado))],
      [l.esperado >= 0 ? 'Entregó' : 'Recibió', pesos(l.pagado)],
      ['Diferencia', l.diferencia ? `${pesos(l.diferencia)} · ${l.nota}` : 'Sin diferencia'],
    ]} />
  )
  return (
    <Pantalla titulo={`Comprobante ${l.codigo}`} volver={volver} ancho="medio" pestanas={<Segmentos etiqueta="Qué ver" valor={ver} alCambiar={setVer} opciones={[{ v: 'resumen', t: 'Resumen' }, { v: 'movimientos', t: 'Movimientos', n: movimientos.length }]} />}
      pie={<Acciones><Boton variante="secundario" icono={Printer} onClick={() => print()}>Imprimir o guardar en PDF</Boton></Acciones>}>
      {ver === 'resumen' ? <>
        <div><p className="text-sm text-suave">{l.esperado >= 0 ? 'Dinero entregado a la central' : 'Dinero pagado por la central'}</p><p className="importe text-[1.75rem] leading-9">{pesos(l.pagado)}</p></div>
        {datos}<p className="text-sm text-suave">Comprobante interno, sin validez contable.</p>
      </> : (
        <Paginas items={movimientos} alto={3.75} etiqueta="Movimientos" vacio="Sin movimientos." llave={(m) => m.id}>
          {(m) => <Fila titulo={<span className="font-medium">{m.concepto}</span>} detalle={fechaHora(m.fecha)} despues={<span className="font-semibold tabular-nums">{pesos(m.importe)}</span>} />}
        </Paginas>
      )}
      <div className="comprobante hidden">
        <h1 className="mb-4 text-xl font-bold">DOMI · Comprobante {l.codigo}</h1>{datos}
        <div className="my-5"><Tabla columnas={[{ t: 'Concepto' }, { t: 'Valor', num: true }]} filas={movimientos.map((m) => ({ id: m.id, celdas: [m.concepto, pesos(m.importe)] }))} /></div>
        <p>Comprobante interno, sin validez contable.</p>
      </div>
    </Pantalla>
  )
}
