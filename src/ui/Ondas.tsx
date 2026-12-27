const ALTOS = [10, 18, 30, 22, 40, 26, 14]
/** Se mueven solo cuando se reconoce voz, no como adorno. */
export const Ondas = ({ activa, pulso, espejo }: { activa: boolean; pulso: number; espejo?: boolean }) => (
  <span aria-hidden className={`flex h-12 items-center gap-1 ${espejo ? '-scale-x-100' : ''}`}>
    {ALTOS.map((h, i) => <span key={`${i}-${pulso}`} className={`w-1 rounded-full bg-vivo ${activa && pulso ? 'onda' : ''}`} style={{ height: h, opacity: activa ? 0.35 + i * 0.09 : 0.2, scale: '1 0.35', animationDelay: `${i * 35}ms` }} />)}
  </span>
)
