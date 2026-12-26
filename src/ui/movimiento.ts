const CLAVE = 'domi-movimiento'
const elegido = () => localStorage.getItem(CLAVE) === 'reducido'
export const movimientoReducido = () => elegido() || matchMedia('(prefers-reduced-motion: reduce)').matches
export function aplicarMovimiento(reducir = elegido()) {
  localStorage.setItem(CLAVE, reducir ? 'reducido' : 'completo')
  document.documentElement.dataset.movimiento = reducir ? 'reducido' : 'completo'
}
export const movimientoElegido = elegido
