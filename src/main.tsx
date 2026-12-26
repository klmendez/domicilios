import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { registerSW } from 'virtual:pwa-register'
import { App } from './App'
import { iniciar } from './datos/almacen'
import { ProveedorSesion } from './datos/sesion'
import { Contencion } from './ui/Armazon'
import { aplicarMovimiento } from './ui/movimiento'
import './estilos.css'

registerSW({ immediate: true })
aplicarMovimiento()
void iniciar()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Contencion><ProveedorSesion><App /></ProveedorSesion></Contencion>
    </HashRouter>
  </StrictMode>,
)
