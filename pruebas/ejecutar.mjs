// En Windows, Vitest falla si la terminal está en "d:\" en vez de "D:\" (carga sus
// módulos dos veces). Se normaliza la carpeta antes de arrancarlo.
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

process.chdir(realpathSync.native('.'))
process.argv.splice(2, 0, 'run')
await import(pathToFileURL(resolve('node_modules/vitest/vitest.mjs')).href)
