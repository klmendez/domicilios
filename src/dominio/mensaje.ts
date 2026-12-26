// Entiende un pedido dictado o pegado de WhatsApp y propone los datos. Nada se envía solo:
// la persona siempre revisa. Todo ocurre en el equipo, sin servicios externos.
import { escribir, interpretar, normal } from '../mapa/direcciones'
import { buscarEnlace } from '../mapa/enlaces'
import type { Medio, QuienPaga } from './tipos'

export interface ClienteConocido { nombre: string; telefono: string }
export interface PedidoEntendido {
  nombre?: string
  telefono?: string
  direccion?: string
  producto?: string
  /** Cero significa que ya está pagado. */
  valor?: number
  /** Lo que el cliente ya adelantó del producto. */
  abono?: { importe: number; medio?: Medio }
  quienPaga?: QuienPaga
  indicaciones?: string
}

const UNIDADES = ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve',
  'veinte', 'veintiuno', 'veintidos', 'veintitres', 'veinticuatro', 'veinticinco', 'veintiseis', 'veintisiete', 'veintiocho', 'veintinueve']
const DECENAS: Record<string, number> = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 }
const CENTENAS: Record<string, number> = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500 }
const ORDINALES: Record<string, number> = { primera: 1, segunda: 2, tercera: 3, cuarta: 4, quinta: 5, sexta: 6, septima: 7, octava: 8, novena: 9, decima: 10 }
const NUMERO = [...Object.keys(CENTENAS), ...Object.keys(DECENAS), ...[...UNIDADES].reverse(), 'un', 'veintiun'].join('|')
const enLetras = new RegExp(`\\b(?:${NUMERO})(?:\\s+(?:y\\s+)?(?:${NUMERO}))*(?=\\s+mil\\b)`, 'g')
const valorDe = (p: string) => CENTENAS[p] ?? DECENAS[p] ?? (p === 'un' ? 1 : p === 'veintiun' ? 21 : Math.max(0, UNIDADES.indexOf(p)))

const VIAS = 'calle|cll|cl|carrera|cra|cr|kra|kr|transversal|tv|diagonal|dg'
/** Deja los números y signos como se escriben: "calle quinta numeral 6 guion 20" → "calle 5 # 6-20". */
function aclarar(texto: string) {
  let t = texto.normalize('NFC').replace(/\r/g, '').replace(/(^|\s)[*_~]+(?=\S)/g, '$1').replace(/([\p{L}\d:.,])[*_~]+(?=\s|$)/gu, '$1').replace(/[\u200e\u200f\u202a-\u202e\ufe0f]/g, '')
  const cambiar = (re: RegExp, f: (...m: string[]) => string) => {
    // Se busca sin tildes ni mayúsculas, pero se conserva el texto original alrededor.
    const n = normal(t)
    if (n.length !== t.length) return
    let r = '', i = 0
    for (const m of n.matchAll(re)) { r += t.slice(i, m.index) + f(...m); i = m.index + m[0].length }
    t = r + t.slice(i)
  }
  cambiar(new RegExp(`\\b(${VIAS})\\s+(${Object.keys(ORDINALES).join('|')})\\b`, 'g'), (_, v, o) => `${v} ${ORDINALES[o]}`)
  cambiar(/\s*\bnumeral\b\s*/g, () => ' # ')
  cambiar(/(\d[a-z]?)\s+(?:guion|raya)\s+(?=\d)/g, (_, a) => `${a}-`)
  cambiar(enLetras, (m) => String(m.split(/\s+(?:y\s+)?/).reduce((s, p) => s + valorDe(p), 0)))
  return t
}

const LIMITE = '(?=\\s*(?:[,.;\\n!?]|$))'
/** Con estas palabras empieza un sitio. "Camilo Torres" también es un colegio, pero casi siempre es una persona. */
const SITIO = /^(?:centro|cc|hospital|clinica|colegio|escuela|universidad|unicauca|parque|hotel|terminal|aeropuerto|iglesia|banco|almacen|edificio|conjunto|barrio|supermercado|restaurante|museo|teatro|plaza|galeria|estadio|sena)\b/
const NO_ES_NOMBRE = new Set(('a al con cel celular tel telefono en el la los las un una unos unas de del que y e o es por para calle carrera cra cl cll kr kra transversal diagonal avenida barrio numero su mi me le lo se ' +
  'cobrar cobra cobrale vale valor cuesta precio son total domicilio envio pedido llevar enviar entregar mandar recoger hoy manana ya hola buenas buenos favor porfa gracias direccion apto apartamento casa torre edificio conjunto ' +
  'paga pago pagado whatsapp quien quiere necesita tambien vive esta queda cliente producto envia lleva entrega').split(' '))
const mayusculas = (t: string) => t.toLowerCase().replace(/(^|\s)\p{L}/gu, (l) => l.toUpperCase())
const frase = (t: string) => { const x = t.trim().replace(/\s+/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1) }

/** Etiquetas de los mensajes que ya vienen ordenados: "Nombre: Ana". */
const ETIQUETAS: [keyof PedidoEntendido, RegExp][] = [
  ['nombre', /^(?:nombre(?: completo| del? cliente)?|cliente|destinatari[oa]|recibe|quien recibe|para)$/], ['telefono', /^(?:tel|telefono|cel|celular|whatsapp|contacto|numero|numero de contacto)$/],
  ['direccion', /^(?:direccion(?: de entrega)?|dir|entrega|lugar|ubicacion)$/], ['producto', /^(?:producto|pedido|articulo|que es|descripcion|detalle)$/],
  ['valor', /^(?:valor(?: del producto)?|total|precio|cobrar|valor a cobrar|cobro)$/], ['indicaciones', /^(?:indicaciones|observaciones|nota|notas|referencia|barrio)$/],
]

function leerValor(t: string): { valor: number; desde: number; hasta: number } | null {
  const montos: { valor: number; desde: number; hasta: number; peso: number }[] = []
  for (const m of t.matchAll(/(\$\s*)?(?<![\d#-]|[\d]\.)(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)(?![\d-])\s*(mil\b(?:\s+(\d{3})\b(?!\s*\d))?|k\b|lucas\b|pesos\b)?/g)) {
    const antes = t.slice(Math.max(0, m.index - 34), m.index)
    // Lo que cuesta el domicilio lo define la central: no es el valor del producto.
    if (/(?:domicilio|envio)\s*(?:es|de|vale|por|son|cuesta|:|a|en|sale en|\s)*$/.test(antes)) continue
    const miles = /^(mil|k|lucas)/.test(m[3] ?? ''), agrupado = /[.,]\d{3}/.test(m[2])
    let valor = agrupado ? Number(m[2].replace(/[.,]/g, '')) : Number(m[2].replace(',', '.'))
    if (miles) valor = agrupado ? valor : valor * 1000 + Number(m[4] ?? 0)
    const pide = /(?:cobr\w*|vale|valen|valor|cuestan?|precio|son|total(?: de| a pagar)?|pagar?|recaudar|recibir)\s*(?:es|de|son|le|la|un total de|a|:|\$|\s)*$/.test(antes)
    // "Cobrar 45" son 45 mil: aquí nadie cobra 45 pesos. Pero "son 3 empanadas" no es un precio.
    if (pide && !miles && !agrupado && valor > 0 && valor < 1000) {
      if (!/^\s*(?:$|[|,.;\n!?]|(?:pesos|mas|en|por|y|el|para|domicilio)\b)/.test(t.slice(m.index + m[0].length))) continue
      valor *= 1000
    }
    if (!m[1] && !miles && !agrupado && m[3] !== 'pesos' && !pide) continue
    if (valor < 500 || valor > 50_000_000) continue
    montos.push({ valor: Math.round(valor), desde: m.index, hasta: m.index + m[0].length, peso: (pide ? 4 : 0) + (m[1] ? 2 : 0) + (miles ? 1 : 0) })
  }
  return montos.sort((a, b) => b.peso - a.peso || a.desde - b.desde)[0] ?? null
}

function leerTelefono(t: string) {
  const movil = /(?<!\d)(?:\+?57[\s.-]*)?(3(?:[\s.()-]*\d){9})(?!\d)/.exec(t)
  const fijo = movil ? null : /(?:\b(?:tel(?:efono)?|cel(?:ular)?|whatsapp|contacto)\b(?:\s+es)?|(?<!\d)(?=60\d))[\s:.]*((?:\d[\s.-]*){6,9}\d)(?!\d)/.exec(t)
  const m = movil ?? fijo
  if (!m) return null
  const d = m[1].replace(/\D/g, '')
  return { telefono: d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d, desde: m.index, hasta: m.index + m[0].length }
}

export function entenderPedido(mensaje: string, clientes: ClienteConocido[] = [], esLugar: (t: string) => boolean | string = () => false): PedidoEntendido {
  const r: PedidoEntendido = {}
  let texto = aclarar(mensaje)

  // 1. Líneas con etiqueta: lo que dicen manda sobre todo lo demás.
  const rotulado: Partial<Record<keyof PedidoEntendido, string>> = {}
  texto = texto.split('\n').filter((linea) => {
    const m = /^\s*[-•]?\s*([^:]{2,24}):\s*(\S.*)$/.exec(linea)
    const campo = m && !/^https?$/i.test(m[1].trim()) ? ETIQUETAS.find(([, re]) => re.test(normal(m[1].trim()))) : undefined
    if (!campo || rotulado[campo[0]]) return true
    rotulado[campo[0]] = m![2].trim()
    return false
  }).join('\n')

  // Cada dato encontrado se tapa para que no se confunda con el siguiente.
  let t = normal(texto)
  const tapar = (desde: number, hasta: number) => { texto = texto.slice(0, desde) + '|' + ' '.repeat(Math.max(0, hasta - desde - 1)) + texto.slice(hasta); t = normal(texto) }

  const enlace = buscarEnlace(texto)
  if (enlace) { const i = texto.indexOf(enlace.replace(/^https:\/\//, '')); const desde = texto.slice(Math.max(0, i - 8), i) === 'https://' ? i - 8 : i; tapar(desde, i + enlace.replace(/^https:\/\//, '').length) }

  const tel = rotulado.telefono ? leerTelefono(`tel ${normal(rotulado.telefono)}`) : leerTelefono(t)
  if (tel) { r.telefono = tel.telefono; if (!rotulado.telefono) tapar(tel.desde, tel.hasta) }

  // 2. Dirección: la primera que nombre dos vías.
  for (const m of t.matchAll(new RegExp(`\\b(?:av(?:enida)?\\.?\\s*)?(?:${VIAS}|k|c)\\b\\.?\\s*\\d`, 'g'))) {
    const resto = texto.slice(m.index).split(/[\n|]/)[0]
    const d = interpretar(resto)
    if (!d?.cruce) continue
    const largo = d.resto ? resto.length - d.resto.length : resto.length
    r.direccion = escribir(d)
    tapar(m.index, m.index + largo)
    break
  }
  if (rotulado.direccion) r.direccion = frase(rotulado.direccion)
  if (enlace && !rotulado.direccion) {
    if (r.direccion) r.indicaciones = r.direccion // el enlace es más exacto; lo escrito se conserva
    r.direccion = enlace
  }

  // 3. Señas para llegar.
  const senas: string[] = r.indicaciones ? [r.indicaciones] : []
  const barrio = new RegExp(`\\bbarrio\\s+((?!de\\b)[\\p{L}\\d ]{2,28}?)(?=\\s*(?:[,.;\\n|!?]|$|\\s(?:para|cobr|vale|son|a nombre|recibe|tel(?:efono)?|cel(?:ular)?|numero|el domicilio|es|y|con|apto|casa|torre|en|al)\\b))`, 'u').exec(t)
  if (barrio) { senas.push(`Barrio ${mayusculas(texto.slice(barrio.index + barrio[0].length - barrio[1].length, barrio.index + barrio[0].length))}`); tapar(barrio.index, barrio.index + barrio[0].length) }
  for (;;) {
    const m = /\b(?:apto|apartamento|torre|bloque|interior|casa|piso|local|oficina|manzana|conjunto|edificio)\.?\s+(?:numero\s+)?(?:[a-z]?\d+[a-z]?\b|(?:de\s+)?(?:color\s+)?(?:azul|blanc[ao]|verde|roj[ao]|amarill[ao]|gris|esquinera)|(?<=(?:conjunto|edificio)\.?\s+)[\p{L}]+(?:\s+(?:de\s+)?[\p{L}]+)?(?=\s*[,.;\n|]|\s+(?:torre|apto|casa|bloque)|\s*$))/u.exec(t)
      ?? /\b(?:frente a|frente al|al lado de|al lado del|diagonal a|cerca de|cerca del|al fondo|segundo piso|tercer piso|porteria|timbrar|llamar al llegar|dejar en)\b[^,.;\n|]*/.exec(t)
    if (!m) break
    senas.push(frase(texto.slice(m.index, m.index + m[0].length)))
    tapar(m.index, m.index + m[0].length)
  }
  if (rotulado.indicaciones) senas.push(frase(rotulado.indicaciones))

  // 4. Quién paga el domicilio.
  const pagos: [QuienPaga, RegExp][] = [
    ['mixto', /\b(?:el\s+)?(?:domicilio|envio)\b[^,.;\n|]*\b(?:mitad y mitad|a medias|entre los dos|por mitades)\b|\b(?:mitad y mitad|a medias)\b[^,.;\n|]*\b(?:domicilio|envio)\b/],
    ['emprendimiento', /\b(?:el\s+)?(?:domicilio|envio)\s+(?:(?:lo\s+)?(?:pago yo|pagamos nosotros|asumo yo|asumimos)|(?:lo\s+)?(?:paga|asume)\s+(?:el negocio|la tienda|nosotros)|(?:va\s+|es\s+|esta\s+)?(?:gratis|incluido|por mi cuenta|por nuestra cuenta|por cuenta nuestra))\b|\b(?:yo pago|nosotros pagamos|pago yo|incluye)\s+el\s+(?:domicilio|envio)\b/],
    ['destinatario', /\b(?:el\s+)?(?:domicilio|envio)\s+(?:lo\s+)?(?:paga|cancela|asume)\s+(?:el cliente|la clienta|ella|el\b|quien recibe|al recibir|el que recibe|la que recibe|la persona)|\b(?:ella|el cliente|la clienta|el|quien recibe)\s+(?:paga|cancela|asume)\s+el\s+(?:domicilio|envio)\b|\bmas\s+(?:el\s+)?(?:domicilio|envio)\b/],
  ]
  for (const [quien, re] of pagos) { const m = re.exec(t); if (m) { r.quienPaga = quien; tapar(m.index, m.index + m[0].length); break } }

  // 5. Lo que ya adelantó, antes que el valor: "cuesta 50.000 y ya abonó 20.000".
  const monto = '\\$?\\s*\\d[\\d.,]*(?:\\s*(?:mil|k|lucas|pesos)\\b)?'
  const adelanto = '(?:abon(?:o|a|aron|ado|e)|adelant(?:o|a|aron|ado)|anticip(?:o|a|aron|ado))'
  const ab = new RegExp(`\\b(?:ya\\s+)?(?:me\\s+|nos\\s+)?(?:hizo un\\s+|dio un\\s+|con un\\s+|tiene un\\s+)?${adelanto}\\b(?:\\s+(?:de|por|es|ya|con|:))*[\\s:]*(${monto})`).exec(t)
    ?? new RegExp(`\\b(?:ya\\s+)?(?:me\\s+|nos\\s+)?(?:dio|pago|transfirio|consigno)\\s+(${monto})\\s+(?:de|como)\\s+(?:abono|adelanto|anticipo)\\b`).exec(t)
  const importe = ab && leerValor(`cobrar ${ab[1]}`)?.valor
  if (ab && importe) {
    const medio = /^\s*(?:de|pesos)?\s*(?:por|en|a|con)\s+(?:el\s+|la\s+)?(nequi|daviplata|transferencia|efectivo)\b/.exec(t.slice(ab.index + ab[0].length))
    r.abono = { importe, ...(medio && { medio: medio[1] as Medio }) }
    tapar(ab.index, ab.index + ab[0].length + (medio?.[0].length ?? 0))
  }

  // 6. Valor del producto.
  if (rotulado.valor) r.valor = leerValor(`cobrar ${normal(aclarar(rotulado.valor))}`)?.valor ?? (/pag|cancelad|cero|^\s*\$?\s*0/.test(normal(rotulado.valor)) ? 0 : undefined)
  const v = leerValor(t)
  const pagado = /\b(?:ya\s+(?:esta|estan|lo|la|me|nos|le|te)?\s*(?:pago|pague|pagamos|pagado|pagada|pagos|pagaron|pagó|cancelo|cancelado|cancelada|transfirio|consigno)|ya pago|(?:esta|estan)\s+(?:pago|paga|pagado|pagada|pagos|cancelad[oa])|no (?:hay que |se le |le )?(?:cobrar|cobra|cobres|cobren)(?:le)?(?: nada)?|nada (?:que|por) cobrar|cobrar cero)\b/.exec(t)
  if (v) {
    r.valor ??= pagado ? 0 : v.valor
    const cola = /(?:cobr\w*|vale|valen|valor|cuestan?|precio|son|total|recaudar|a pagar|pagar)?(?:\s+(?:de|a|es|son|en total|un total de|le|la))*[\s:$]*$/.exec(t.slice(0, v.desde))!
    tapar(cola.index, v.hasta)
  } else if (pagado) r.valor ??= 0
  if (pagado) { const i = t.indexOf(pagado[0]); if (i >= 0) tapar(i, i + pagado[0].length) }
  if (r.valor === undefined) delete r.valor

  // 7. Quién recibe: primero un cliente conocido, luego lo que sigue a "para", "a nombre de"...
  const digitos = (x: string) => x.replace(/\D/g, '').slice(-10)
  let conocido = r.telefono ? clientes.find((c) => digitos(c.telefono) === digitos(r.telefono!)) : undefined
  const verbo = '(?:enviar?|llevar?|mandar?|entregar?|envia|lleva|manda|entrega)(?:le|les|me)?'
  const marcas = [/\b(?:a nombre de|se llama|nombre|clienta?|recibe|destinatari[oa]|preguntar por)\s*:?\s+(?:es\s+)?/g, /\b(?:para\s*:?|entregar(?:le|sel[oa])?\s+a|llevar(?:le|sel[oa])?\s+a|enviar(?:le|sel[oa])?\s+a|mandar(?:le|sel[oa])?\s+a|envia(?:le|sel[oa])?\s+a|lleva(?:le|sel[oa])?\s+a|manda(?:le|sel[oa])?\s+a|donde|(?=\b(?:don|dona|senora?|sra?)\b))\s*/g,
    new RegExp(`(?<=\\b${verbo}\\b[^|,.;\\n]*)\\ba\\s+`, 'g')]
  if (rotulado.nombre) r.nombre = mayusculas(rotulado.nombre)
  else for (const re of marcas) {
    for (const m of t.matchAll(re)) {
      let i = m.index + m[0].length
      const trato = /^(?:(?:la|el)\s+)?(?:senora?|sra?|don|dona|sr|srta|senorita|cliente|clienta|doctora?|dra?|profe)\b\.?\s*/.exec(t.slice(i))
      if (trato) i += trato[0].length
      const nombre: string[] = []
      let fin = i
      for (const w of t.slice(i).matchAll(/([\p{L}'’]+)(\s*)/gu)) {
        if (i + w.index !== fin || NO_ES_NOMBRE.has(w[1]) || (w[1].length < 2) || nombre.length === 4) break
        nombre.push(w[1]); fin = i + w.index + w[0].length
        if (w[2].includes('\n')) break
      }
      if (!nombre.length) continue
      const escrito = texto.slice(i, fin).trim()
      if (SITIO.test(normal(escrito))) continue
      r.nombre = mayusculas(escrito)
      tapar(m.index, fin)
      break
    }
    if (r.nombre) break
  }
  if (!conocido) {
    const n = r.nombre && normal(r.nombre)
    const iguales = clientes.filter((c) => { const x = normal(c.nombre); return n ? x === n || x.startsWith(`${n} `) : x.length > 3 && new RegExp(`(^|[^\\p{L}])${x.replace(/[^\p{L}\d ]/gu, '.')}(?![\\p{L}])`, 'u').test(t) })
    // Con dos clientas llamadas Ana no se adivina cuál es.
    if (iguales.length === 1 && !r.telefono) {
      conocido = iguales[0]
      const i = t.indexOf(normal(conocido.nombre)); if (!r.nombre && i >= 0) tapar(i, i + conocido.nombre.length)
    }
  }
  if (conocido) { r.nombre = !r.nombre || normal(conocido.nombre).startsWith(normal(r.nombre)) ? conocido.nombre : r.nombre; r.telefono ??= conocido.telefono }

  // 8. Un sitio conocido, si no hubo dirección: "llevar al centro comercial Campanario".
  if (!r.direccion) for (const m of t.matchAll(new RegExp(`\\b(?:en|al|a la|a el|a|hasta|direccion(?: es)?|para)\\s+(?:el\\s+|la\\s+)?([\\p{L}\\d][\\p{L}\\d ]{3,45}?)(?:${LIMITE}|(?=\\s*\\|)|(?=\\s(?:para|cobr|vale|a nombre|recibe|con|tel(?:efono)?|cel(?:ular)?|numero|son)\\b))`, 'gu'))) {
    const desde = m.index + m[0].length - m[1].length, sitio = texto.slice(desde, m.index + m[0].length).trim()
    const lugar = esLugar(sitio)
    if (!lugar) continue
    r.direccion = typeof lugar === 'string' ? lugar : frase(sitio)
    tapar(m.index, m.index + m[0].length)
    break
  }

  // 9. Lo que queda es el producto.
  if (rotulado.producto) r.producto = frase(rotulado.producto)
  else {
    const inicio = /^(?:\s|[-•:]|\b(?:hola|holi|amig[oa]|veci|vecin[oa]|buen[oa]s?|dias?|tardes|noches|como estan?|que tal|por favor|porfa(?:vor)?|necesito|necesitamos|quiero|quisiera|me|nos|puedes?|pueden|podrias?|colaboras?|ayudas?|regalas?|hacer|pedir|solicitar|enviar(?:le|me)?|envia(?:me|le)?|llevar(?:le|me)?|lleva(?:me|le)?|mandar(?:le|me)?|manda(?:me|le)?|entregar(?:le)?|recoger|es|son|que|se|lo|y|e|con|de|del|a|al|en|para|pedido|producto|domicilio|envio|un domicilio|un pedido|un envio|un servicio|servicio|hay que|tengo|va|van|le|ya|cobrar(?:le)?|vale|valor|total|direccion|telefono|tel|cel|celular|numero|barrio|gracias|urgente|hoy|ahora|la|el|su|mi)\b)+/
    const final = /(?:\s|\b(?:para|a|al|en|de|del|con|y|que|es|por|favor|porfa|gracias|el|la|lo|se|su|telefono|tel|cel|celular|numero|direccion|barrio|vale|valor|total|cobrar(?:le)?|hoy|ya)\b)+$/
    const trozos: { texto: string; cuenta: boolean; desde: number; hasta: number }[] = []
    for (const m of t.matchAll(/[^|,.;\n!?]+/g)) {
      const a = inicio.exec(m[0])?.[0].length ?? 0
      // "La torta a la casa de mi mamá", "flores mañana a las 3": sobra lo que ya no describe el producto.
      const cuerpo = m[0].slice(a).replace(/\s+(?:a la|al|a mi|a las|en la|en el|en mi|para|manana|hoy|y (?:llevar|entregar|enviar)\w*)\b.*$/, '').replace(final, '')
      if (cuerpo.replace(/[^\p{L}]/gu, '').length < 3) continue
      trozos.push({ texto: texto.slice(m.index + a, m.index + a + cuerpo.length).trim(), cuenta: /^(?:una?|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|docena|media|\d+)\b/.test(cuerpo), desde: m.index, hasta: m.index + m[0].length })
    }
    // "camila 3156667788 calle...": un nombre suelto justo antes del teléfono.
    if (!r.nombre && trozos.length > 1 && tel) {
      const i = trozos.findIndex((x) => !x.cuenta && x.hasta === tel.desde && /^[\p{L}'’]+(?:\s[\p{L}'’]+){0,3}$/u.test(x.texto))
      if (i >= 0) r.nombre = mayusculas(trozos.splice(i, 1)[0].texto)
    }
    const elegido = trozos.find((x) => x.cuenta) ?? trozos[0]
    if (elegido) r.producto = frase(elegido.texto)
  }
  // Un abono mayor que el valor se entendió mal: mejor preguntarlo.
  if (r.abono && r.valor !== undefined && r.abono.importe > r.valor) delete r.abono
  if (senas.length) r.indicaciones = [...new Set(senas)].join(', ')
  return r
}

/** Une los fragmentos que entrega el dictado. En Android cada resultado repite el anterior: se conserva el último. */
export function unirDictado(partes: string[]) {
  const r: string[] = []
  for (const p of partes.map((x) => x.trim()).filter(Boolean)) {
    const previo = r[r.length - 1]
    if (previo && normal(p).startsWith(normal(previo))) r[r.length - 1] = p
    else if (!previo || normal(p) !== normal(previo)) r.push(p)
  }
  return r.join(' ')
}
