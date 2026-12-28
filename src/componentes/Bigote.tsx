import { useEffect, useRef } from 'react';

// Un bigote propio, en guiño a Rappi. No es su logo ni una copia de él.
const DERECHA = 'M32 13C35 7 42 5 47 9C52 13 54 19 62 14C61 26 50 32 42 30C37 29 34 26 32 22Z';
const IZQUIERDA = 'M32 13C29 7 22 5 17 9C12 13 10 19 2 14C3 26 14 32 22 30C27 29 30 26 32 22Z';

/** Logo: la línea de monitoreo late y dibuja un bigote; el punto es la última lectura. */
export const Logo = () => (
  <svg className="logo" viewBox="-17 3 98 31" aria-hidden="true">
    <path d="M-15 14H4M60 14H73" /><path d={IZQUIERDA} /><path d={DERECHA} /><circle cx="75" cy="14" r="4.2" />
  </svg>
);

export type Animo = 'quieto' | 'escucha' | 'piensa' | 'responde';

/** El asistente. Mira al puntero, baja la vista cuando escribes y mueve el bigote mientras interpreta. */
export function Rostro({ animo = 'quieto', sigue = false, className = '' }: { animo?: Animo; sigue?: boolean; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!sigue || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const mirar = (e: PointerEvent) => {
      const c = svg.current?.getBoundingClientRect();
      if (!c) return;
      const dx = e.clientX - (c.left + c.width / 2), dy = e.clientY - (c.top + c.height * 0.4);
      const k = 2.3 / Math.max(60, Math.hypot(dx, dy));
      svg.current!.style.setProperty('--ox', `${(dx * k).toFixed(2)}px`);
      svg.current!.style.setProperty('--oy', `${(dy * k).toFixed(2)}px`);
    };
    addEventListener('pointermove', mirar, { passive: true });
    return () => removeEventListener('pointermove', mirar);
  }, [sigue]);
  return (
    <svg ref={svg} className={`rostro ${animo} ${className}`} viewBox="0 0 72 64" aria-hidden="true">
      <circle className="cara" cx="36" cy="32" r="30" />
      <g className="ojos">
        <circle className="ojo" cx="27" cy="23" r="5.6" /><circle className="ojo" cx="45" cy="23" r="5.6" />
        <g className="pupilas"><circle cx="27" cy="23" r="2.9" /><circle cx="45" cy="23" r="2.9" /></g>
      </g>
      <g transform="translate(1.4 23.5) scale(1.08)"><path className="medio izq" d={IZQUIERDA} /><path className="medio der" d={DERECHA} /></g>
    </svg>
  );
}
