import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';

// Vidrio líquido: el borde del elemento desvía lo que hay detrás, como una lente.
// Un mapa de desplazamiento (R = eje x, G = eje y) se calcula con la distancia al borde.
// Solo Chromium admite filtros SVG en backdrop-filter; en los demás queda vidrio esmerilado.
const REFRACTA = typeof navigator !== 'undefined' && /Chrom(e|ium)\//.test(navigator.userAgent)
  && !matchMedia('(prefers-reduced-transparency: reduce)').matches;

function mapa(w: number, h: number, radio: number, borde: number): string {
  const lienzo = document.createElement('canvas');
  lienzo.width = w;
  lienzo.height = h;
  const c = lienzo.getContext('2d')!;
  const img = c.createImageData(w, h);
  const r = Math.min(radio, w / 2, h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2;
      const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
      const fuera = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const dentro = -(fuera + Math.min(Math.max(qx, qy), 0) - r);
      let nx = 0, ny = 0;
      if (qx > 0 && qy > 0) { nx = (qx / fuera) * Math.sign(px); ny = (qy / fuera) * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);
      const k = Math.max(0, 1 - Math.max(0, dentro) / borde) ** 2.2;
      const i = (y * w + x) * 4;
      img.data[i] = 128 - nx * k * 127;
      img.data[i + 1] = 128 - ny * k * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return lienzo.toDataURL();
}

interface Props { children?: ReactNode; className?: string; radio?: number; borde?: number; fuerza?: number; desenfoque?: number; style?: CSSProperties }

export function Vidrio({ children, className = '', radio = 24, borde = 18, fuerza = 46, desenfoque = 3, style }: Props) {
  const id = `lente${useId().replace(/[^\w]/g, '')}`;
  const caja = useRef<HTMLDivElement>(null);
  const [lente, setLente] = useState<{ w: number; h: number; url: string } | null>(null);

  useEffect(() => {
    if (!REFRACTA) return;
    const medir = () => {
      const e = caja.current;
      if (!e) return;
      const w = Math.round(e.offsetWidth), h = Math.round(e.offsetHeight);
      if (w && h) setLente((a) => (a && a.w === w && a.h === h ? a : { w, h, url: mapa(w, h, radio, borde) }));
    };
    const o = new ResizeObserver(medir);
    o.observe(caja.current!);
    return () => o.disconnect();
  }, [radio, borde]);

  const filtro = lente ? { backdropFilter: `url(#${id}) blur(${desenfoque}px) saturate(1.5)` } : {};
  return (
    <div ref={caja} className={`vidrio ${className}`} style={{ borderRadius: radio, ...filtro, ...style }}>
      {lente && (
        <svg className="lente" width="0" height="0" aria-hidden="true">
          <filter id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={lente.w} height={lente.h} colorInterpolationFilters="sRGB">
            <feImage href={lente.url} x="0" y="0" width={lente.w} height={lente.h} result="mapa" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="mapa" scale={fuerza} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
}
