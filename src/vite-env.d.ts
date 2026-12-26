/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_CLAVE_PUBLICA?: string
  readonly VITE_MAPA_TESELAS?: string
  readonly VITE_MAPA_LETRAS?: string
  readonly VITE_RUTAS_URL?: string
}
