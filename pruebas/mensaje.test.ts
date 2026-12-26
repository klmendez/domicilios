// Pedidos dictados o pegados: qué se entiende y, sobre todo, qué no se inventa.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { entenderPedido, unirDictado, type PedidoEntendido } from '../src/dominio/mensaje'
import { crearCiudad } from '../src/mapa/direcciones'

const ciudad = crearCiudad(JSON.parse(readFileSync('src/mapa/popayan.json', 'utf8')))
const clientes = [{ nombre: 'Marta Ruiz', telefono: '311 222 3344' }, { nombre: 'Ana Gómez', telefono: '310 000 0001' }, { nombre: 'Ana Peña', telefono: '310 000 0002' }]
const leer = (t: string) => entenderPedido(t, clientes, ciudad.esLugar)

describe('entender un pedido', () => {
  it.each<[string, PedidoEntendido]>([
    ['Una torta para Laura, entregar en La Esmeralda. El producto cuesta $50.000 y ya abonó $20.000.',
      { producto: 'Una torta', nombre: 'Laura', direccion: 'La Esmeralda', valor: 50000, abono: { importe: 20000 } }],
    ['flores para Ana Mora 3105551234 calle 5 # 6-20 vale 80 mil, me adelantó 30 mil por nequi',
      { producto: 'Flores', nombre: 'Ana Mora', telefono: '310 555 1234', direccion: 'Calle 5 # 6-20', valor: 80000, abono: { importe: 30000, medio: 'nequi' } }],
    ['Un ramo para Sofía Mera 3105551234 calle 5 # 6-20 total 60.000 con abono de 25 mil',
      { producto: 'Un ramo', nombre: 'Sofía Mera', telefono: '310 555 1234', direccion: 'Calle 5 # 6-20', valor: 60000, abono: { importe: 25000 } }],
    ['Una torta de chocolate para Laura Díaz, 310 555 1234, Calle 5 # 6-20, cobrar 45 mil',
      { producto: 'Una torta de chocolate', nombre: 'Laura Díaz', telefono: '310 555 1234', direccion: 'Calle 5 # 6-20', valor: 45000 }],
    // Como lo entrega el dictado: sin signos ni mayúsculas.
    ['necesito enviar dos brownies para laura díaz en la calle quinta número 6 20 barrio centro teléfono 3105551234 cobrar cuarenta y cinco mil pesos el domicilio lo paga ella',
      { producto: 'Dos brownies', nombre: 'Laura Díaz', telefono: '310 555 1234', direccion: 'Calle 5 # 6-20', indicaciones: 'Barrio Centro', valor: 45000, quienPaga: 'destinatario' }],
    ['Hola, buenas tardes. Por favor llevar un bolso tejido a la señora Carmen, carrera 9 # 60n-15 apto 301, cel 320-111-2233. Ya está pago, el domicilio lo pago yo',
      { producto: 'Un bolso tejido', nombre: 'Carmen', telefono: '320 111 2233', direccion: 'Carrera 9 # 60N-15', indicaciones: 'Apto 301', valor: 0, quienPaga: 'emprendimiento' }],
    ['*Nombre:* Juan Pérez\n*Celular:* +57 315 4445566\n*Dirección:* Cra 6 # 13N-08\n*Producto:* 2 camisetas talla M\n*Valor:* $80.000\n*Observaciones:* timbrar dos veces',
      { nombre: 'Juan Pérez', telefono: '315 444 5566', direccion: 'Cra 6 # 13N-08', producto: '2 camisetas talla M', valor: 80000, indicaciones: 'Timbrar dos veces' }],
    ['Ramo de rosas a nombre de Sofía Mera\nhttps://maps.app.goo.gl/pspJw8tJZS9N6thW8?g_st=aw\n3001234567\nTotal 60.000 más domicilio',
      { producto: 'Ramo de rosas', nombre: 'Sofía Mera', direccion: 'https://maps.app.goo.gl/pspJw8tJZS9N6thW8?g_st=aw', telefono: '300 123 4567', valor: 60000, quienPaga: 'destinatario' }],
  ])('%s', (t, esperado) => { expect(leer(t)).toEqual(esperado) })

  // Frases que no se usaron al escribir las reglas y que al principio fallaron.
  it.each<[string, PedidoEntendido]>([
    ['Buenas, me colaboras con un domicilio para Camilo Torres en la cra 17 # 5-32 barrio valencia, es una pizza familiar, son 38 mil, tel 3114567890', { nombre: 'Camilo Torres', producto: 'Una pizza familiar', direccion: 'Carrera 17 # 5-32', valor: 38000, telefono: '311 456 7890', indicaciones: 'Barrio Valencia' }],
    ['amiga porfa mandame la torta a la casa de mi mamá calle 4 # 10-22 casa azul, ella se llama Rosalba 3201234567 ya le pagué', { nombre: 'Rosalba', producto: 'Torta', direccion: 'Calle 4 # 10-22', valor: 0, telefono: '320 123 4567', indicaciones: 'Casa azul' }],
    ['un domicilio con dos hamburguesas y una gaseosa para el señor pedro en el hospital susana lopez cobrar 32500', { nombre: 'Pedro', producto: 'Dos hamburguesas y una gaseosa', direccion: 'Hospital susana lopez', valor: 32500 }],
    ['hola necesito un domicilio de la tienda para andrés muñoz carrera 6 número 13 norte 08 celular 312 555 8899 lleva un pastel y vale sesenta mil', { nombre: 'Andrés Muñoz', producto: 'Un pastel', direccion: 'Carrera 6 # 13N-08', valor: 60000, telefono: '312 555 8899' }],
    ['Recoger un paquete y llevarlo a la Calle 25N # 6-14 apto 502, recibe Diana. 301 222 3344. Valor 120.000. Domicilio incluido', { nombre: 'Diana', producto: 'Un paquete', direccion: 'Calle 25N # 6-14', valor: 120000, telefono: '301 222 3344', indicaciones: 'Apto 502', quienPaga: 'emprendimiento' }],
    ['Para: Luisa Fernanda Ortiz\nDir: Calle 13 # 17-42\nTel: 3165550000\nCaja de chocolates\n$ 27.900', { nombre: 'Luisa Fernanda Ortiz', producto: 'Caja de chocolates', direccion: 'Calle 13 # 17-42', valor: 27900, telefono: '316 555 0000' }],
    ['camila 3156667788 calle 60 norte 9 20 torta fría 40 mil', { nombre: 'Camila', producto: 'Torta fría', direccion: 'Calle 60N # 9-20', valor: 40000, telefono: '315 666 7788' }],
    ['son 3 empanadas y 2 jugos, valor 18.000, para Julián, Calle 18N con Carrera 6, 3009998877', { nombre: 'Julián', producto: '3 empanadas y 2 jugos', direccion: 'Calle 18N con Carrera 6', valor: 18000, telefono: '300 999 8877' }],
    ['enviar flores a maría josé mañana a las 3 de la tarde calle 8 # 9-10 cobrar 50000 pesos', { nombre: 'María José', producto: 'Flores', direccion: 'Calle 8 # 9-10', valor: 50000 }],
    ['Lleva 12 cupcakes a Valentina Rengifo, cl 15n # 2-30, 3187776655, cobra 54, domicilio a medias', { nombre: 'Valentina Rengifo', producto: '12 cupcakes', direccion: 'Calle 15N # 2-30', valor: 54000, telefono: '318 777 6655', quienPaga: 'mixto' }],
  ])('frase nueva: %s', (t, esperado) => { expect(leer(t)).toEqual(esperado) })

  it('completa a un cliente conocido', () => {
    expect(leer('tres galletas para Marta Ruiz, vale 12 mil')).toEqual({ producto: 'Tres galletas', nombre: 'Marta Ruiz', telefono: '311 222 3344', valor: 12000 })
    expect(leer('galletas, 311 222 33 44')).toMatchObject({ nombre: 'Marta Ruiz' })
  })
  it('entre dos clientas con el mismo nombre no adivina', () => {
    expect(leer('una torta para Ana')).toEqual({ producto: 'Una torta', nombre: 'Ana' })
  })
  it('reconoce un sitio de la ciudad', () => {
    expect(leer('llevar unas flores al centro comercial campanario para Laura')).toMatchObject({ direccion: 'Centro comercial campanario', nombre: 'Laura', producto: 'Unas flores' })
  })
  it.each([
    ['cobrar $45.000', 45000], ['cobrar 45', 45000], ['vale 45k', 45000], ['son 45 mil 500', 45500], ['cobrarle ciento veinte mil', 120000], ['total: $1.250.000', 1250000], ['no hay que cobrarle nada', 0], ['ya me pagó', 0],
  ])('valor: %s', (t, v) => { expect(leer(`una torta, ${t}`).valor).toBe(v) })
  it.each(['una torta para Laura', 'torta de 20 porciones', 'Calle 5 # 6-20', '310 555 1234', 'el domicilio vale 7 mil', '2 camisetas', 'Carrera 45 # 12-30'])('no inventa un valor en "%s"', (t) => { expect(leer(t).valor).toBeUndefined() })
  it('no confunde la dirección con el teléfono ni con el nombre', () => {
    expect(leer('para la calle 5 # 6-20')).toEqual({ direccion: 'Calle 5 # 6-20' })
    expect(leer('carrera 3 # 20-31 3105551234')).toMatchObject({ direccion: 'Carrera 3 # 20-31', telefono: '310 555 1234' })
    expect(leer('para llevar hoy una torta').nombre).toBeUndefined()
  })
  it('un mensaje sin datos no llena nada importante', () => {
    for (const t of ['', '   ', 'hola', 'Hola, buenas tardes', 'gracias!!', '👍']) expect(leer(t), t).toEqual({})
  })
  it('aguanta textos raros o enormes', () => {
    const t0 = performance.now()
    for (const t of ['a '.repeat(5000), '9'.repeat(5000), 'para '.repeat(2000), 'calle 5 '.repeat(1500), '(((((([[[', 'İstanbul para Ana cobrar 20 mil']) expect(() => leer(t.slice(0, 4000))).not.toThrow()
    expect(performance.now() - t0).toBeLessThan(4000)
  })
})

describe('dictado', () => {
  it('une frases y descarta las repetidas de Android', () => {
    expect(unirDictado(['una torta', 'para Laura'])).toBe('una torta para Laura')
    expect(unirDictado(['una', 'una torta', 'una torta para Laura'])).toBe('una torta para Laura')
    expect(unirDictado(['', 'una torta ', 'Una torta'])).toBe('Una torta')
  })
})
