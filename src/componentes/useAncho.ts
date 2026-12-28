import { useEffect, useRef, useState } from 'react';

export function useAncho<T extends HTMLElement>(inicial: number) {
  const caja = useRef<T>(null);
  const [ancho, setAncho] = useState(inicial);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setAncho(Math.max(90, Math.round(e.contentRect.width))));
    o.observe(caja.current!);
    return () => o.disconnect();
  }, []);
  return [caja, ancho] as const;
}
