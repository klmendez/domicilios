export type Celda = string | number
/** Descarga un .xlsx. La librería se carga solo cuando se usa. */
export async function descargarExcel(nombre: string, columnas: string[], filas: Celda[][]) {
  const { default: escribir } = await import('write-excel-file/browser')
  await escribir(
    [columnas.map((value) => ({ value, fontWeight: 'bold' as const })), ...filas.map((f) => f.map((value) => ({ value })))],
    { columns: columnas.map((c, i) => ({ width: Math.min(40, Math.max(c.length, ...filas.map((f) => String(f[i]).length)) + 2) })) },
  ).toFile(`${nombre}.xlsx`)
}
