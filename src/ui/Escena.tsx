// Ilustración de la marca: un domiciliario cruza el puente con Popayán y el volcán detrás.
// El dibujo ocupa el ancho disponible y se apoya abajo; el cielo es el fondo de quien la contiene.
const Arcos = ({ x, y, n, paso = 34, alto = 44, color = '#2a5fc0' }: { x: number; y: number; n: number; paso?: number; alto?: number; color?: string }) => (
  <path fill={color} d={Array.from({ length: n }, (_, i) => `M${x + i * paso} ${y}v-${alto - 10}a10 10 0 0 1 20 0v${alto - 10}z`).join('')} />
)
const Casa = ({ x, y, w, h, n }: { x: number; y: number; w: number; h: number; n: number }) => (
  <g>
    <path d={`M${x} ${y - h}h${w}v${h}h-${w}z`} fill="#fff" /><path d={`M${x} ${y - h}h${w}v9h-${w}z`} fill="#c9dbf8" />
    <path d={`M${x - 9} ${y - h}l20-24h${w - 22}l20 24z`} fill="#ff8a1f" /><path d={`M${x + w * 0.62} ${y - h - 24}h${w * 0.38 - 11}l20 24h-${w * 0.38}z`} fill="#e8730c" />
    <Arcos x={x + (w - (n * 34 - 14)) / 2} y={y} n={n} />
  </g>
)

/** `clara`: carrocería blanca, para ponerla sobre azul. */
export function Moto({ x = 0, y = 0, escala = 1, clara }: { x?: number; y?: number; escala?: number; clara?: boolean }) {
  const [cuerpo, sombra, camisa, pliegue] = clara ? ['#fff', '#c9dbf8', '#8fb6f8', '#6f9cec'] : ['#2563eb', '#1a49b8', '#fff', '#c9dbf8']
  return (
    <g transform={`translate(${x} ${y}) scale(${escala})`}>
      <ellipse cx="54" cy="1" rx="86" ry="5" fill="#0e2450" opacity=".22" />
      {[4, 112].map((c) => <g key={c}><circle cx={c} cy="-20" r="20" fill="#0e2450" /><circle cx={c} cy="-20" r="10.500" fill="#dfe9fb" /><circle cx={c} cy="-20" r="4" fill="#0e2450" /></g>)}
      <path d="M-20-30C-18-52-4-62 18-62H50c4 14 8 24 16 24h14l10-44h13l7 30c10 0 18 4 22 12l-3 5c-14-6-26-2-32 13H29C27-34 10-44-6-36Z" fill={cuerpo} />
      <path d="M-20-30C-19-40-15-48-8-53c10-2 24-1 32 6 6 6 8 14 9 25h-4C27-34 10-44-6-36Z" fill={sombra} />
      <path d="M90-82 84-98M76-101h15" stroke="#0e2450" strokeWidth="6" strokeLinecap="round" fill="none" />
      <circle cx="104" cy="-74" r="6" fill="#ffd9ae" />
      <rect x="12" y="-70" width="46" height="9" rx="4.500" fill="#0e2450" />
      {/* Caja */}
      <rect x="-28" y="-116" width="46" height="46" rx="6" fill="#ff8a1f" /><path d="M6-116h6a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6H6z" fill="#e8730c" />
      <path d="M-8-81c-7-8-11-13-11-19a11 11 0 0 1 22 0c0 6-4 11-11 19Z" fill="#fff" /><circle cx="-8" cy="-100" r="4" fill="#ff8a1f" />
      {/* Persona */}
      <path d="M34-72c-2 10 8 12 20 11l12-1-2 32" stroke="#0e2450" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M59-29h16" stroke="#fff" strokeWidth="8" strokeLinecap="round" />
      <path d="M24-68c-2-24 2-44 14-50 12-4 20 4 20 14l-4 38Z" fill={camisa} /><path d="M24-68c-1-16 0-30 5-40l8 42Z" fill={pliegue} />
      <path d="M46-108c6 12 12 18 34 11" stroke={camisa} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" fill="none" /><circle cx="82" cy="-98" r="5.500" fill="#d99a6c" />
      <path d="M40-122h14v8H42z" fill="#d99a6c" />
      <path d="M31-136a19 19 0 0 1 38-1v8c0 4-2 6-6 6H42c-7 0-11-6-11-13Z" fill="#ff8a1f" /><path d="M54-141h15v9H58c-3 0-5-2-5-5 0-2 0-4 1-4Z" fill="#0e2450" />
    </g>
  )
}

export function Escena({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 780 600" aria-hidden className={`block w-full ${className}`}>
      <circle cx="598" cy="196" r="58" fill="#ffb066" />
      <path d="M0 372c86-20 150-48 214-86l104-92c14-12 40-12 54 0l112 104c96 44 196 40 296-8v310H0Z" fill="#4a86e6" />
      <path d="M318 194c14-12 40-12 54 0l34 32-22 14-18-12-22 16-20-16-34-2Z" fill="#dbe8fd" />
      <path d="M0 424c110-52 230-14 350-30s270 30 430-36v242H0Z" fill="#2f6bd4" />
      <path d="M420 120c-12 0-20 8-20 17h92c0-14-12-22-24-20-4-14-14-20-26-18-12 1-20 10-22 21ZM684 92c-9 0-15 6-15 13h70c0-11-9-17-18-15-3-11-11-15-20-14-9 1-15 8-17 16Z" fill="#fff" opacity=".9" />
      {/* Ciudad */}
      <Casa x={28} y={476} w={176} h={92} n={4} />
      <Casa x={616} y={476} w={210} h={104} n={5} />
      {/* Catedral */}
      <path d="M446 360a64 66 0 0 1 128 0z" fill="#eaf1fd" /><path d="M520 296c32 6 54 32 54 64h-34c2-26-6-48-20-64Z" fill="#c9dbf8" /><path d="M502 300v-24a8 8 0 0 1 16 0v24z" fill="#fff" /><path d="M510 268v-20M503 255h14" stroke="#fff" strokeWidth="4" />
      <path d="M430 360h160v116H430z" fill="#fff" /><path d="M430 360h160v10H430z" fill="#c9dbf8" /><Arcos x={448} y={476} n={4} paso={34} alto={64} />
      {/* Torre del Reloj */}
      <path d="M232 476V226h92v250z" fill="#fff" /><path d="M300 226h24v250h-24z" fill="#c9dbf8" />
      <path d="M224 214h108v14H224zM226 320h104v10H226z" fill="#eaf1fd" /><path d="M300 214h32v14h-32zM300 320h30v10h-30z" fill="#b4ccf4" />
      <path d="M238 214v-20h80v20z" fill="#fff" /><path d="M300 194h18v20h-18z" fill="#c9dbf8" /><path d="M232 194c12-26 28-40 46-46 18 6 34 20 46 46z" fill="#ff8a1f" /><path d="M278 148c18 6 34 20 46 46h-24c-2-20-10-36-22-46Z" fill="#e8730c" /><path d="M278 150v-20" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <circle cx="270" cy="272" r="25" fill="#0e2450" /><circle cx="270" cy="272" r="19.500" fill="#fff" /><path d="M270 260v12l9 6" stroke="#0e2450" strokeWidth="3.500" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M260 384v-22a10 10 0 0 1 20 0v22zM254 476v-40a16 16 0 0 1 32 0v40z" fill="#2a5fc0" />
      {/* Árboles */}
      <path d="M208 476v-26M602 476v-26" stroke="#0e2450" strokeWidth="5" /><path d="M208 412c14 0 20 12 20 24s-8 20-20 20-20-8-20-20 6-24 20-24ZM602 414c13 0 19 11 19 22s-8 20-19 20-19-9-19-20 6-22 19-22Z" fill="#1553b7" />
      {/* Puente */}
      <path d="M0 476h780v124H0z" fill="#123c8c" /><path d="M0 476h780v12H0z" fill="#ff8a1f" /><path d="M0 488h780v7H0z" fill="#0e2450" />
      <path d={Array.from({ length: 7 }, (_, i) => `M${-20 + i * 124} 600v-24a45 45 0 0 1 90 0v24z`).join('')} fill="#4a86e6" />
      <path d={Array.from({ length: 7 }, (_, i) => `M${-20 + i * 124} 600v-24a45 45 0 0 1 45-45c-18 10-28 26-28 45v24z`).join('')} fill="#0e2450" opacity=".55" />
      <Moto x={336} y={476} escala={1.32} />
    </svg>
  )
}
