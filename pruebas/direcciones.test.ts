// Búsqueda de direcciones de Popayán y lectura de enlaces de Google Maps.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { distanciaKm } from '../src/dominio/consultas'
import { crearCiudad, escribir, interpretar } from '../src/mapa/direcciones'
import { buscarEnlace, enlaceCorto, esDeGoogle, leerCoordenadas, leerEnlace } from '../src/mapa/enlaces'

const ciudad = crearCiudad(JSON.parse(readFileSync('src/mapa/popayan.json', 'utf8')))
const metros = (a: { lat: number; lng: number }, lat: number, lng: number) => distanciaKm(a, { lat, lng }) * 1000

describe('interpretar una dirección', () => {
  it.each([
    ['Calle 5 # 6-20', 'Calle 5 # 6-20'], ['cl 5 No. 6 - 20', 'Calle 5 # 6-20'], ['CRA 9 #60N-15', 'Carrera 9 # 60N-15'], ['Kr. 9 # 60 norte - 5', 'Carrera 9 # 60N-05'],
    ['Cra 9 N 4-24', 'Carrera 9 # 4-24'], ['Calle 5N 6-20', 'Calle 5N # 6-20'], ['Calle 71 A N # 5-20', 'Calle 71AN # 5-20'], ['calle 17 bis # 3-2', 'Calle 17 Bis # 3-02'],
    ['Carrera 6 con Calle 8', 'Carrera 6 con Calle 8'], ['calle 5 6 20', 'Calle 5 # 6-20'], ['Tv 9 # 57N-3', 'Transversal 9 # 57N-03'], ['Av. Carrera 9 # 10-11', 'Carrera 9 # 10-11'],
  ])('%s', (texto, esperado) => { expect(escribir(interpretar(texto)!)).toBe(esperado) })
  it('conserva lo que sigue a la dirección', () => {
    expect(interpretar('Calle 5 # 6-20, barrio Centro, piso 2')).toMatchObject({ placa: 20, resto: 'barrio Centro, piso 2' })
    expect(interpretar('Calle 5 # 6-20 apto 301')!.resto).toBe('apto 301')
  })
  it.each(['Campanario', 'casa azul', '5 # 6-20', 'calle', 'cafe 5', ''])('"%s" no es una dirección', (t) => { expect(interpretar(t)).toBeNull() })
})

describe('buscar en la ciudad', () => {
  it('ubica direcciones reales a menos de una cuadra', () => {
    // Coordenada publicada por Google para "Cl 5 #8-58".
    const [r, ...mas] = ciudad.buscar('Calle 5 # 8-58')
    expect(mas).toEqual([])
    expect(r.segura).toBe(true)
    expect(metros(r, 2.4421165, -76.6082009)).toBeLessThan(80)
  })
  it('una vía del norte que falta nunca acaba en el sur', () => {
    for (const t of ['Carrera 10 # 15N-59', 'Calle 14N # 15N-46', 'Carrera 15 # 8N-188']) for (const r of ciudad.buscar(t).filter((x) => x.clase === 'direccion')) {
      expect(r.segura).toBe(false)
      expect(r.lat + 0.75 * (r.lng + 76.605)).toBeGreaterThan(2.44)
    }
  })
  it('un cruce inexistente no inventa un punto', () => { expect(ciudad.buscar('Calle 5 # 199-20').some((r) => r.clase === 'direccion')).toBe(false) })
  it('mientras se escribe ofrece las vías', () => { expect(ciudad.buscar('calle 5')[0]).toMatchObject({ clase: 'via', titulo: 'Calle 5' }) })
  it('encuentra lugares sin tildes, por tipo y con un error de tecleo', () => {
    const [c] = ciudad.buscar('campanario')
    expect(metros(c, 2.459386, -76.5937826)).toBeLessThan(150)
    expect(ciudad.buscar('campanrio')[0].titulo).toBe(c.titulo)
    expect(ciudad.buscar('hospital susana')[0].titulo).toMatch(/susana/i)
    expect(ciudad.buscar('unicauca')[0].titulo).toMatch(/universidad del cauca/i)
    expect(ciudad.buscar('farmacia').every((x) => /farmacia/i.test(x.detalle))).toBe(true)
    expect(ciudad.buscar('zzzzzz')).toEqual([])
  })
  it('describe un punto por su cruce', () => {
    expect(ciudad.describir(2.4418, -76.6063)).toBe('Calle 5 con Carrera 6')
    expect(ciudad.describir(4.6, -74.08)).toBe('')
  })
})

describe('enlaces de Google Maps', () => {
  const lugar = 'https://www.google.com/maps/place/Campanario+Centro+Comercial/@2.4593914,-76.5963575,17z/data=!3m1!4b1!4m6!3m5!1s0x8e30039d7270d777:0xa749ba51fed22c24!8m2!3d2.459386!4d-76.5937826!16s%2Fg%2F1hm2_q6lc?entry=tts'
  it('usa el punto del lugar, no el centro de la vista', () => { expect(leerEnlace(lugar)).toEqual({ lat: 2.459386, lng: -76.5937826, nombre: 'Campanario Centro Comercial' }) })
  it('limpia la ciudad del nombre', () => {
    expect(leerEnlace('https://www.google.com/maps/place/Cl+5+%238-58,+san+jose,+Popay%C3%A1n,+Cauca/@2.4421165,-76.6130772,17z/data=!8m2!3d2.4421165!4d-76.6082009')).toEqual({ lat: 2.4421165, lng: -76.6082009, nombre: 'Cl 5 #8-58, san jose' })
  })
  it.each([
    'https://maps.google.com/?q=2.4418,-76.6063', 'https://www.google.com/maps/search/2.4418,+-76.6063?entry=tts', 'https://www.google.com/maps/@2.4418,-76.6063,17z', 'https://www.google.com.co/maps/search/?api=1&query=2.4418%2C-76.6063',
    'https://www.google.com/maps/dir/2.46,-76.59/2.4418,-76.6063/@2.45,-76.6,15z', 'https://www.google.com/maps/dir/Campanario/Parque/@2.45,-76.6,15z/data=!4m9!1m5!2m2!1d-76.5937!2d2.4593!1m2!2m2!1d-76.6063!2d2.4418',
  ])('lee %s', (u) => { expect(leerEnlace(u)).toMatchObject({ lat: 2.4418, lng: -76.6063 }) })
  it('si solo trae el nombre, no inventa un punto', () => {
    expect(leerEnlace('https://maps.google.com/?q=Campanario+Centro+Comercial,+Cra.+9+%2324AN-21,+Popay%C3%A1n,+Cauca&ftid=0x8e30039d7270d777:0xa749ba51fed22c24')).toEqual({ nombre: 'Campanario Centro Comercial, Cra. 9 #24AN-21' })
    expect(leerEnlace('https://www.google.com/maps')).toBeNull()
  })
  it('encuentra el enlace dentro de lo que comparte el celular', () => {
    const e = buscarEnlace('Campanario Centro Comercial\nhttps://maps.app.goo.gl/pspJw8tJZS9N6thW8?g_st=aw')!
    expect(enlaceCorto(e)).toBe('https://maps.app.goo.gl/pspJw8tJZS9N6thW8')
    expect(enlaceCorto(buscarEnlace('goo.gl/maps/GwM4x6bdxoXq6rxc6')!)).toBe('https://goo.gl/maps/GwM4x6bdxoXq6rxc6')
    expect(buscarEnlace('Calle 5 # 6-20')).toBeNull()
  })
  it('no acepta otros sitios', () => {
    for (const u of ['https://example.com/maps/@2.4,-76.6,17z', 'https://google.com.example.com/maps/@2.4,-76.6,17z', 'https://notgoogle.com/maps/@2.4,-76.6,17z', 'https://google.com@example.com/maps/@2.4,-76.6,17z']) { expect(esDeGoogle(u)).toBe(false); expect(leerEnlace(u)).toBeNull() }
  })
  it('lee coordenadas pegadas', () => {
    expect(leerCoordenadas('2.4418, -76.6063')).toEqual({ lat: 2.4418, lng: -76.6063 })
    expect(leerCoordenadas(`2°26'30.5"N 76°36'22.7"W`)!.lng).toBeCloseTo(-76.60631, 4)
    for (const t of ['Calle 5 # 6-20', '95.123, -76.6', '6-20', '320 555 1234']) expect(leerCoordenadas(t)).toBeNull()
  })
})
