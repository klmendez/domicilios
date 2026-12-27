// Avisos con sonido y vibración. Se generan aquí mismo, sin archivos. El navegador solo los permite después de que la persona toque la pantalla.
const CLAVE = 'domi-sonido'
let contexto: AudioContext | null = null
export const sonidoActivo = () => localStorage.getItem(CLAVE) !== 'no'
export function activarSonido(si: boolean) { localStorage.setItem(CLAVE, si ? 'si' : 'no'); if (si) sonar('nuevo') }

function preparar() {
  try { contexto ??= new AudioContext(); void contexto.resume() } catch { /* Sin audio en este dispositivo. */ }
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
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    o.connect(g).connect(contexto!.destination)
    o.start(t)
    o.stop(t + 0.32)
  })
}
