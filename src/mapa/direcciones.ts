// Busca direcciones y lugares de Popayán con datos propios: nada de lo que se escribe sale del equipo.
// Una dirección colombiana dice dónde queda: "Calle 5 # 6-20" está sobre la Calle 5, a 20 metros
// del cruce con la Carrera 6. El resultado es aproximado y la persona siempre puede corregirlo.
export interface Lugar { nombre: string; tipo: string; lat: number; lng: number; rango: number }
export interface Datos { vias: [nombre: string, alias: string, lineas: number[][]][]; lugares: [nombre: string, tipo: string, lat: number, lng: number, rango: number, otros?: string][] }
export interface Sugerencia {
  id: string
  clase: 'direccion' | 'via' | 'lugar' | 'barrio'
  titulo: string
  detalle: string
  lat: number
  lng: number
  /** Las dos vías se llaman tal como se escribió: se puede marcar sin preguntar. */
  segura?: boolean
}
type Clase = 'c' | 'k' | 't' | 'd' | 'p'
interface Numero { numero: number; sufijo: string }
export interface Direccion { clase: Clase; via: Numero; claseCruce?: Clase; cruce?: Numero; placa?: number; resto: string }

export const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const TITULO: Record<Clase, string> = { c: 'Calle', k: 'Carrera', t: 'Transversal', d: 'Diagonal', p: 'Pasaje' }
const VIA = /^(?:av(?:enida)?\.?\s*)?(calle|cll|cl|carrera|cra|crr|cr|kra|kr|transversal|transv|tv|diagonal|diag|dg|pasaje|pje|ac|ak|c|k)\.?\s*(?=\d)/
const claseDe = (t: string): Clase => (/^(cr|carr|k|ak)/.test(t) ? 'k' : t.startsWith('t') ? 't' : t.startsWith('d') ? 'd' : t.startsWith('p') ? 'p' : 'c')
const PALABRAS: Record<string, string> = { norte: 'N', sur: 'S', este: 'E', oeste: 'O' }

/** Lee "61n bis", "2 a", "1dn"... y devuelve lo que sobra. */
function leerNumero(t: string): [Numero, string] | null {
  const m = /^(\d{1,3})/.exec(t)
  if (!m) return null
  let resto = t.slice(m[0].length), sufijo = '', bis = ''
  for (;;) {
    let x
    if ((x = /^[ºª°]/.exec(resto))) { /* "5ª" es 5 */ }
    else if ((x = /^\s*bis(?![a-z])/.exec(resto))) bis = 'BIS'
    else if ((x = /^\s*(norte|sur|este|oeste)(?![a-z])/.exec(resto))) sufijo += PALABRAS[x[1]]
    else if ((x = /^([a-z])([nse])?(?![a-z])/.exec(resto)) || (x = /^([a-z])(?=bis(?![a-z]))/.exec(resto))) sufijo += (x[1] + (x[2] ?? '')).toUpperCase()
    // Una "N" suelta antes de un número es "número", no "norte": "Cra 9 N 4-24".
    else if ((x = /^\s+([a-wz])(?![a-z])/.exec(resto)) && !(x[1] === 'n' && /^\s+n[.°º]?\s*\d/.test(resto))) sufijo += x[1].toUpperCase()
    else break
    resto = resto.slice(x[0].length)
  }
  return [{ numero: Number(m[1]), sufijo: sufijo + bis }, resto]
}

export function interpretar(texto: string): Direccion | null {
  // Se conserva "º": al quitar tildes no debe confundirse con letras.
  const t = normal(texto).trimStart()
  const v = VIA.exec(t)
  const via = v && leerNumero(t.slice(v[0].length))
  if (!v || !via) return null
  const d: Direccion = { clase: claseDe(v[1]), via: via[0], resto: '' }
  let resto = via[1]
  const separador = /^\s*,?\s*(?:#|numero|num\.?|no\.?|n[°º.]?(?=\s*\d)|con|esquina(?:\s+con)?|y|x|-|–)?\s*/.exec(resto)![0]
  if (separador) {
    const despues = resto.slice(separador.length)
    const v2 = VIA.exec(despues)
    const cruce = leerNumero(v2 ? despues.slice(v2[0].length) : despues)
    if (cruce) {
      d.cruce = cruce[0]
      if (v2) d.claseCruce = claseDe(v2[1])
      resto = cruce[1]
      const placa = /^\s*(?:-|–|\s)\s*(\d{1,3})(?:\s?[a-z](?![a-z]))?(?!\d)/.exec(resto)
      if (placa) { d.placa = Number(placa[1]); resto = resto.slice(placa[0].length) }
    }
  }
  const sobra = resto.replace(/^[\s,.#-]+/, '')
  d.resto = sobra ? texto.trimStart().slice(-sobra.length) : ''
  return d
}
const numeroTexto = (n: Numero) => `${n.numero}${n.sufijo.replace(/BIS$/, ' Bis')}`
export const escribir = (d: Direccion) => `${TITULO[d.clase]} ${numeroTexto(d.via)}` + (!d.cruce ? '' : d.placa === undefined
  ? ` con ${TITULO[d.claseCruce ?? (d.clase === 'k' ? 'c' : 'k')]} ${numeroTexto(d.cruce)}` : ` # ${numeroTexto(d.cruce)}-${String(d.placa).padStart(2, '0')}`)

// --------------------------------------------------------------- Geometría, en metros
type P = [x: number, y: number]
const ORIGEN = { lat: 2.445, lng: -76.605 }
const MX = 111_320 * Math.cos((ORIGEN.lat * Math.PI) / 180), MY = 110_574
const aMetros = (lat: number, lng: number): P => [(lng - ORIGEN.lng) * MX, (lat - ORIGEN.lat) * MY]
const aGrados = ([x, y]: P) => ({ lat: Math.round((ORIGEN.lat + y / MY) * 1e6) / 1e6, lng: Math.round((ORIGEN.lng + x / MX) * 1e6) / 1e6 })
const entre = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1])
function enTramo(p: P, a: P, b: P): P {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0
  return [a[0] + t * dx, a[1] + t * dy]
}
function corte(a: P, b: P, c: P, d: P): P | null {
  const r: P = [b[0] - a[0], b[1] - a[1]], s: P = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]
  if (!den) return null
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null
}
interface Via { nombre: string; lineas: P[][]; caja: [number, number, number, number] }

const VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'popayan', 'colombia'])
/** Como la gente lo dice y como aparece en el mapa. */
const palabras = (t: string) => normal(t).replace(/\bunicauca\b/g, 'universidad del cauca').replace(/\bcc\b/g, 'centro comercial').split(/[^a-z0-9]+/).filter(Boolean)
/** Admite una letra cambiada, sobrante o faltante. */
function casi(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, fallos = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++fallos > 1) return false
    if (a.length >= b.length) i++
    if (b.length >= a.length) j++
  }
  return true
}

export function crearCiudad(datos: Datos) {
  const vias = new Map<string, Via>()
  for (const [nombre, alias, lineas] of datos.vias) {
    const trazos = lineas.map((l) => { let a = 0, b = 0; const r: P[] = []; for (let i = 0; i < l.length; i += 2) { a += l[i]; b += l[i + 1]; r.push(aMetros(a / 1e5, b / 1e5)) } return r })
    const claves = new Set<string>()
    for (const t of [nombre, ...alias.split(';')]) {
      // "Avenida Carrera 9" y "Calle 17 - Avenida Primero de Mayo" también son la Carrera 9 y la Calle 17.
      const d = interpretar(t.trim())
      if (d) claves.add(`${d.clase}|${numeroTexto(d.via)}`)
    }
    if (!interpretar(nombre)) claves.add(`z|${normal(nombre)}`)
    for (const k of claves) {
      const v = vias.get(k) ?? { nombre: k[0] === 'z' ? nombre : `${TITULO[k[0] as Clase]} ${k.slice(2)}`, lineas: [], caja: [Infinity, Infinity, -Infinity, -Infinity] }
      v.lineas.push(...trazos)
      for (const [x, y] of trazos.flat()) v.caja = [Math.min(v.caja[0], x), Math.min(v.caja[1], y), Math.max(v.caja[2], x), Math.max(v.caja[3], y)]
      vias.set(k, v)
    }
  }
  const lugares: Lugar[] = datos.lugares.map(([nombre, tipo, lat, lng, rango]) => ({ nombre, tipo, lat: lat / 1e5, lng: lng / 1e5, rango }))
  const indice = lugares.map((l, i) => ({ l, nombre: palabras(l.nombre), tipo: palabras(`${l.tipo} ${datos.lugares[i][5] ?? ''}`), p: aMetros(l.lat, l.lng) }))
  // Las vías con nombre propio, como la Variante Sur, se buscan igual que un lugar.
  for (const [k, v] of vias) if (k[0] === 'z') {
    const linea = v.lineas.reduce((a, b) => (b.length > a.length ? b : a)), p = linea[linea.length >> 1]
    indice.push({ l: { nombre: v.nombre, tipo: 'Vía', ...aGrados(p), rango: 1 }, nombre: palabras(v.nombre), tipo: ['via'], p })
  }
  const barrios = indice.filter((x) => x.l.tipo === 'Barrio')

  const cerca = (v: Via, p: P): { p: P; d: number } => {
    let mejor = { p, d: Infinity }
    for (const l of v.lineas) for (let i = 0; i < l.length - 1; i++) { const q = enTramo(p, l[i], l[i + 1]), d = entre(p, q); if (d < mejor.d) mejor = { p: q, d } }
    return mejor
  }
  /** Puntos donde dos vías se cruzan. Si no se tocan, el más próximo dentro de la tolerancia. */
  function cruces(a: Via, b: Via, tolerancia: number): P[] {
    if (a === b || a.caja[0] - tolerancia > b.caja[2] || b.caja[0] - tolerancia > a.caja[2] || a.caja[1] - tolerancia > b.caja[3] || b.caja[1] - tolerancia > a.caja[3]) return []
    const hallados: { p: P; d: number }[] = []
    for (const l of a.lineas) for (let i = 0; i < l.length - 1; i++) for (const m of b.lineas) for (let j = 0; j < m.length - 1; j++) {
      const x = corte(l[i], l[i + 1], m[j], m[j + 1])
      if (x) { hallados.push({ p: x, d: 0 }); continue }
      for (const q of [m[j], m[j + 1]]) { const p = enTramo(q, l[i], l[i + 1]); const d = entre(p, q); if (d <= tolerancia) hallados.push({ p, d }) }
      for (const p of [l[i], l[i + 1]]) { const d = entre(p, enTramo(p, m[j], m[j + 1])); if (d <= tolerancia) hallados.push({ p, d }) }
    }
    const grupos: P[] = []
    for (const h of hallados.sort((x, y) => x.d - y.d)) if (h.d <= Math.max(35, hallados[0].d) && !grupos.some((g) => entre(g, h.p) < 150)) grupos.push(h.p)
    return grupos
  }

  const buscarVia = (c: Clase, n: Numero) => vias.get(`${c}|${numeroTexto(n)}`)
  /** El mapa llama a una misma vía "Calle 61", "Calle 61N" o no tiene la "61AN". De la más parecida a la menos. */
  function variantes(n: Numero): Numero[] {
    const norte = n.sufijo.includes('N')
    const lista = [n, { ...n, sufijo: norte ? n.sufijo.replace('N', '') : n.sufijo.replace(/(BIS)?$/, 'N$1') }]
    if (/[A-MO-Z]/.test(n.sufijo)) lista.push({ ...n, sufijo: norte ? 'N' : '' }, { ...n, sufijo: '' })
    return lista
  }
  const pideNorte = (d: Direccion) => [d.via, d.cruce].some((n) => n?.sufijo.includes('N'))
  /** Límite medido con las calles del mapa. Sin esto, una "15N" que falta acabaría en la 15 del sur, a 3 km. */
  const enNorte = (p: P) => { const g = aGrados(p); return g.lat + 0.75 * (g.lng + 76.605) > 2.446 }

  /** Hacia dónde crece la numeración sobre `a` desde el cruce `p` con la vía `n`. */
  function siguiente(a: Via, p: P, clase: Clase, n: Numero): { q: P; signo: number } | null {
    const norte = n.sufijo.includes('N')
    const orden = (x: Numero) => x.numero * 100 + (x.sufijo.replace(/N?(BIS)?$/, '').charCodeAt(0) || 64) - 64 + (x.sufijo.endsWith('BIS') ? 0.5 : 0)
    let mejor: { q: P; signo: number; d: number } | null = null
    for (const [k, v] of vias) {
      if (k[0] !== clase) continue
      const x = leerNumero(normal(k.slice(2)))![0]
      if (Math.abs(x.numero - n.numero) > 2 || x.sufijo.includes('N') !== norte || orden(x) === orden(n)) continue
      const signo = orden(x) > orden(n) ? 1 : -1
      for (const q of cruces(a, v, 25)) {
        const d = entre(p, q) + (signo < 0 ? 400 : 0) // solo se mira hacia atrás si no hay cruce adelante
        if (d > 15 && entre(p, q) < 400 && (!mejor || d < mejor.d)) mejor = { q, signo, d }
      }
    }
    return mejor
  }

  function barrioDe(p: P) {
    const [b] = barrios.map((x) => ({ x, d: entre(x.p, p) })).sort((a, b) => a.d - b.d)
    return b && b.d < 700 ? b.x.l.nombre.replace(/^barrio /i, '') : ''
  }

  /** Puntos posibles de una dirección completa. Más de uno si la nomenclatura se repite en la ciudad. */
  function ubicar(d: Direccion): (Sugerencia & { d: Direccion })[] {
    if (!d.cruce) return []
    const clases: Clase[] = d.claseCruce ? [d.claseCruce] : d.clase === 'k' ? ['c'] : d.clase === 'c' ? ['k'] : ['k', 'c']
    for (const via of variantes(d.via)) for (const cruce of variantes(d.cruce)) for (const clase of clases) for (const tolerancia of [35, 200]) {
      const a = buscarVia(d.clase, via), b = buscarVia(clase, cruce)
      if (!a || !b) continue
      const segura = via === d.via && cruce === d.cruce && tolerancia === 35
      const puntos = cruces(a, b, tolerancia).filter((p) => !pideNorte(d) || (via === d.via && cruce === d.cruce) || enNorte(p))
      if (!puntos.length) continue
      const vistos = new Set<string>()
      return puntos.slice(0, 4).map((p, i) => {
        let final = p
        const s = d.placa ? siguiente(a, p, clase, cruce) : null
        if (s && d.placa) {
          const largo = entre(p, s.q), avance = (Math.min(d.placa, s.signo > 0 ? largo * 0.9 : 100) / largo) * s.signo
          const q: P = [p[0] + (s.q[0] - p[0]) * avance, p[1] + (s.q[1] - p[1]) * avance]
          const sobre = cerca(a, q)
          final = sobre.d < 60 ? sobre.p : q
        }
        const barrio = barrioDe(final)
        return { id: `d${i}`, clase: 'direccion' as const, titulo: escribir(d), detalle: `${segura ? '' : 'Lo más parecido: '}${a.nombre} con ${b.nombre}${barrio ? `, cerca de ${barrio}` : ''}`, ...aGrados(final), segura, d }
      }).filter((x) => !vistos.has(x.detalle) && vistos.add(x.detalle))
    }
    return []
  }

  /** Nombre del cruce más próximo, para describir un punto marcado a mano. */
  function describir(lat: number, lng: number): string {
    const p = aMetros(lat, lng)
    const proximas: { v: Via; k: string; p: P; d: number }[] = []
    for (const [k, v] of vias) {
      if (k[0] === 'z' && !/^z\|(via|variante|avenida|carretera|troncal|antigua via) /.test(k)) continue // "HSLV" o "La Torre" no orientan a nadie
      if (p[0] < v.caja[0] - 200 || p[0] > v.caja[2] + 200 || p[1] < v.caja[1] - 200 || p[1] > v.caja[3] + 200) continue
      const c = cerca(v, p)
      if (c.d < 200) proximas.push({ v, k, ...c })
    }
    proximas.sort((a, b) => a.d - b.d)
    // Se prefiere una calle o carrera a una vía con nombre propio que pase al lado.
    const a = proximas.find((x) => x.k[0] !== 'z' && x.d < 60) ?? proximas[0]
    if (!a || a.d > 120) return ''
    let mejor: { v: Via; d: number } | null = null
    for (const b of proximas) if (b.k[0] !== a.k[0] && b.k[0] !== 'z') for (const q of cruces(a.v, b.v, 25)) if (entre(q, a.p) < (mejor?.d ?? 250)) mejor = { v: b.v, d: entre(q, a.p) }
    return mejor ? `${a.v.nombre} con ${mejor.v.nombre}` : a.v.nombre
  }

  const donde = new Map<Lugar, string>()
  const ubicacionDe = (l: Lugar) => { if (!donde.has(l)) donde.set(l, describir(l.lat, l.lng)); return donde.get(l)! }

  function buscarLugares(texto: string, max: number): Sugerencia[] {
    const todas = palabras(texto)
    const utiles = todas.filter((t) => !VACIAS.has(t))
    const q = utiles.length ? utiles : todas
    if (q.join('').length < 3) return []
    const junto = todas.join(' ')
    const puntuar = (coincide: (escrita: string, real: string) => boolean) => indice.flatMap((x) => {
      let puntos = x.l.rango * 2
      for (const t of q) {
        if (x.nombre.includes(t)) puntos += 12
        else if (x.nombre.some((n) => coincide(t, n))) puntos += 8
        else if (x.tipo.some((n) => coincide(t, n))) puntos += 2
        else return []
      }
      const nombre = x.nombre.join(' ')
      if (nombre === junto || nombre === q.join(' ')) puntos += 30
      else if (nombre.startsWith(junto) || nombre.startsWith(q.join(' '))) puntos += 12
      // A igual parecido, primero lo que queda más cerca del centro.
      return [{ x, puntos: puntos - x.nombre.length - entre(x.p, [0, 0]) / 1500 }]
    })
    let r = puntuar((t, n) => n.startsWith(t))
    if (!r.length) r = puntuar((t, n) => t.length > 4 && (casi(t, n) || casi(t, n.slice(0, t.length))))
    return r.sort((a, b) => b.puntos - a.puntos).slice(0, max).map(({ x: { l } }, i) => {
      const clase = l.tipo === 'Barrio' ? 'barrio' as const : l.tipo === 'Vía' ? 'via' as const : 'lugar' as const
      const cruce = clase === 'lugar' ? ubicacionDe(l) : ''
      return { id: `l${i}`, clase, titulo: l.nombre, detalle: l.tipo + (cruce && `, ${cruce}`), lat: l.lat, lng: l.lng }
    })
  }

  function buscar(texto: string, max = 6): Sugerencia[] {
    const d = interpretar(texto)
    if (!d) return buscarLugares(texto, max)
    const exactas = ubicar(d)
    if (exactas.length) {
      const [barrio] = d.resto ? buscarLugares(d.resto, 5).filter((x) => x.clase === 'barrio') : []
      if (barrio) { const b = aMetros(barrio.lat, barrio.lng); exactas.sort((x, y) => entre(aMetros(x.lat, x.lng), b) - entre(aMetros(y.lat, y.lng), b)) }
      return exactas
    }
    const clave = `${d.clase}|${numeroTexto(d.via)}`
    return [...vias].filter(([k]) => k === clave || (k.startsWith(clave) && !d.cruce && !/\d/.test(k[clave.length])))
      .sort(([a], [b]) => a.length - b.length || a.localeCompare(b)).slice(0, max).map(([k, v]) => {
        const puntos = v.lineas.reduce((a, b) => (b.length > a.length ? b : a))
        return { id: k, clase: 'via', titulo: v.nombre, detalle: d.cruce ? 'No encontramos ese cruce. Mira la vía en el mapa' : 'Escribe el número o mira la vía en el mapa', ...aGrados(cerca(v, puntos[puntos.length >> 1]).p) }
      })
  }
  /** Un nombre que de verdad es un sitio, no una palabra suelta que aparece en alguno. De un barrio devuelve su nombre. */
  function esLugar(texto: string): boolean | string {
    const q = palabras(texto).filter((t) => !VACIAS.has(t))
    if (!q.length || q.join('').length < 5) return false
    const barrio = indice.find((x) => x.l.tipo === 'Barrio' && x.nombre.filter((t) => !VACIAS.has(t)).join(' ') === q.join(' '))
    if (barrio) return barrio.l.nombre
    return indice.some((x) => x.l.rango > 1 && x.l.tipo !== 'Barrio' && q.every((t) => x.nombre.includes(t) || x.tipo.includes(t)) && q.filter((t) => x.nombre.includes(t)).length >= Math.min(2, x.nombre.filter((t) => !VACIAS.has(t)).length))
  }
  return { buscar, ubicar, describir, esLugar, lugares }
}
export type Ciudad = ReturnType<typeof crearCiudad>

let carga: Promise<Ciudad> | undefined
/** Pesa: se descarga solo cuando alguien va a escribir una dirección. */
export const cargarCiudad = () => (carga ??= import('./popayan.json').then((m) => crearCiudad(m.default as unknown as Datos)).catch((e) => { carga = undefined; throw e }))
