import { expect, it } from 'vitest'
import { comparar } from './paridad'

it('servidor y demo dan lo mismo (secuencia 2026)', { timeout: 60_000 }, async () => {
  const vistos = await comparar(2026)
  // La secuencia debe llegar a los casos importantes, no solo a los fáciles.
  for (const x of ['pedirMovil✓', 'pedirMovil✗', 'completarEntrega✓', 'completarEntrega✗', 'entregar✓', 'entregar✗', 'pagarAlNegocio✓', 'revisarRendicion✓', 'pagarCuota✓', 'habilitarMovil✓', 'recoger✓', 'asignar✓', 'asignar✗', 'resolverNovedad✓', 'cancelar✓', 'registrarPago✓']) expect(vistos).toContain(x)
  if (process.env.VER) console.log(vistos.join(' '))
})
