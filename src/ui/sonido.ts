// Avisos con sonido y vibración. Se generan aquí mismo, sin archivos. El navegador solo los permite después de que la persona toque la pantalla.
const CLAVE = 'domi-sonido'
let contexto: AudioContext | null = null
export const sonidoActivo = () => localStorage.getItem(CLAVE) !== 'no'
export function activarSonido(si: boolean) {
  localStorage.setItem(CLAVE, si ? 'si' : 'no')
  if (si) anunciar('Avisos hablados activados.')
  else detenerAvisos()
}

function preparar() {
  try { contexto ??= new AudioContext(); if (contexto.state === 'suspended') void contexto.resume().catch(() => {}) } catch { /* Sin audio en este dispositivo. */ }
}
addEventListener('pointerdown', preparar)
addEventListener('keydown', preparar)

const NOTAS = { nuevo: [660, 880, 1175], bien: [784, 1047], aviso: [523] }
const PULSOS = { nuevo: [180, 90, 180, 90, 260], bien: [120, 60, 120], aviso: [120] }
export function sonar(tipo: keyof typeof NOTAS) {
  if (!sonidoActivo()) return
  try { navigator.vibrate?.(PULSOS[tipo]) } catch { /* Sin vibración. */ }
  if (contexto?.state !== 'running') return
  NOTAS[tipo].forEach((hz, i) => {
    const o = contexto!.createOscillator(), g = contexto!.createGain(), t = contexto!.currentTime + i * 0.16
    o.type = 'triangle'
    o.frequency.value = hz
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.85, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    o.connect(g).connect(contexto!.destination)
    o.start(t)
    o.stop(t + 0.32)
  })
}

export function detenerAvisos() {
  pendientes.length = 0
  window.speechSynthesis?.cancel()
}

const pendientes: string[] = []
let interactuo = false
function leer(texto: string) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return
  const hablado = texto.replace(/\$\s*(\d+(?:\.\d{3})*)/g, (_, valor: string) => {
    const numero = valor.replaceAll('.', '')
    return numero === '1' ? 'un peso' : `${numero} pesos`
  }).replace(/\bDOM-(\d+)/g, 'Domi $1')
  const frase = new SpeechSynthesisUtterance(hablado)
  const voces = window.speechSynthesis.getVoices()
  const voz = voces.find((v) => /^es[-_]CO$/i.test(v.lang)) ?? voces.find((v) => /^es([-_]|$)/i.test(v.lang))
  if (voz) frase.voice = voz
  frase.lang = voz?.lang ?? 'es-CO'
  frase.volume = 1
  window.speechSynthesis.speak(frase)
}
function habilitarVoz() {
  interactuo = true
  if (!sonidoActivo() || !pendientes.length) return
  sonar('nuevo')
  pendientes.splice(0).forEach(leer)
}
addEventListener('click', habilitarVoz)
addEventListener('keydown', habilitarVoz)

export function anunciar(texto: string) {
  if (!sonidoActivo()) return
  if (!interactuo && !navigator.userActivation?.hasBeenActive) { pendientes.push(texto); return }
  const tono = /rechaz|cancel|novedad|vencid/i.test(texto) ? 'aviso'
    : /aceptad|te asignaron|entregado|verificad/i.test(texto) ? 'bien' : 'nuevo'
  sonar(tono)
  leer(texto)
}
