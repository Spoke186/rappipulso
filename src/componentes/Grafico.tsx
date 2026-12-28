import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { anomaliasEn, filtroDeAnomalia, type Anomalia } from '../dominio/anomalias';
import { agrupar, habitual, perfilPorDia, tamanoCubeta, type Cubeta } from '../dominio/indicadores';
import { errorDeFiltro, filtroAlrededor, sinDatos, type Filtro, type Rango, type Serie } from '../dominio/serie';
import { DIA, cifra, compacto, diaConSemana, diaCorto, duracion, fechaDe, hora, inicioDia, minutos, momento, numero, porcentaje, segundoDelDia } from '../dominio/tiempo';
import { Vidrio } from './Vidrio';

interface Props {
  serie: Serie; filtro: Filtro; anomalias: Anomalia[];
  onCambio: (f: Filtro) => void;
}

const M = { arriba: 26, derecha: 4, abajo: 28, izquierda: 44 };
type Lectura = { x: number; cubeta: Cubeta } | { x: number; hueco: Rango };

function pasoLindo(rango: number, n: number) {
  const bruto = rango / n;
  const p = 10 ** Math.floor(Math.log10(bruto));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= bruto) ?? 10) * p;
}

export function Grafico({ serie, filtro, anomalias, onCambio }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const [{ ancho, alto }, setTam] = useState({ ancho: 800, alto: 280 });
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [arrastre, setArrastre] = useState<{ a: number; b: number } | null>(null);

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setTam({ ancho: Math.max(280, Math.round(e.contentRect.width)), alto: Math.max(200, Math.round(e.contentRect.height)) }));
    o.observe(caja.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => { setLectura(null); setArrastre(null); }, [filtro]);

  const valido = !errorDeFiltro(filtro);
  const unDia = filtro.desde === filtro.hasta;

  const g = useMemo(() => {
    if (!valido) return null;
    // Eje "comprimido": si hay franja horaria, las horas excluidas no ocupan espacio.
    const d0 = inicioDia(filtro.desde);
    const h0 = minutos(filtro.horaDesde) * 60;
    const largo = (minutos(filtro.horaHasta) + 1) * 60 - h0;
    const nDias = (inicioDia(filtro.hasta) - d0) / DIA + 1;
    const pos = (t: number) => Math.floor((t - d0) / DIA) * largo + (segundoDelDia(t) - h0);
    const posFin = (t: number) => pos(t - 1) + 1;

    // Mismo dominio que la cobertura: todo el periodo pedido, incluidos los extremos sin lecturas.
    const p0 = 0, p1 = nDias * largo;
    const w = ancho - M.izquierda - M.derecha;
    const h = alto - M.arriba - M.abajo;
    const x = (t: number) => M.izquierda + ((pos(t) - p0) / (p1 - p0)) * w;
    const xFin = (t: number) => M.izquierda + ((posFin(t) - p0) / (p1 - p0)) * w;
    const tDe = (px: number) => {
      const p = Math.min(p1 - 1, Math.max(p0, p0 + ((px - M.izquierda) / w) * (p1 - p0)));
      return d0 + Math.floor(p / largo) * DIA + h0 + (p % largo);
    };

    const tam = tamanoCubeta(p1 - p0, Math.max(600, w));
    const cubetas = agrupar(serie, filtro, tam);
    const huecos = sinDatos(serie, filtro)
      .map((r) => ({ r, a: Math.max(M.izquierda, x(r.t0)), b: Math.min(M.izquierda + w, xFin(r.t1)) }))
      .filter((q) => q.b > q.a);

    let ref: { t: number; v: number }[] = [];
    if (unDia) {
      const tr = Math.max(60, tam);
      const perfil = habitual(perfilPorDia(serie, tr), filtro.desde);
      ref = [...perfil].map((v, i) => ({ t: d0 + i * tr + tr / 2, v }))
        .filter((q) => segundoDelDia(q.t) >= h0 && segundoDelDia(q.t) < h0 + largo && !Number.isNaN(q.v));
    }

    let min = Infinity, max = -Infinity;
    for (const c of cubetas) { min = Math.min(min, c.min); max = Math.max(max, c.max); }
    for (const q of ref) { min = Math.min(min, q.v); max = Math.max(max, q.v); }
    if (min === Infinity) { min = 0; max = 1; }
    const desdeCero = min < max * 0.45;
    if (desdeCero) min = 0;
    const paso = pasoLindo(Math.max(max - min, 10), 4);
    const y0 = desdeCero ? 0 : Math.floor(min / paso) * paso;
    const y1 = Math.max(y0 + paso, Math.ceil(max / paso) * paso);
    const y = (v: number) => M.arriba + h - ((v - y0) / (y1 - y0)) * h;
    const marcasY: number[] = [];
    for (let v = y0; v <= y1 + paso / 2; v += paso) marcasY.push(v);

    // Marcas del eje X
    const marcasX: { x: number; texto: string; linea: boolean }[] = [];
    if (nDias > 1) {
      const pxDia = (w * largo) / (p1 - p0);
      const cada = Math.ceil((pxDia > 74 ? 60 : 44) / pxDia);
      for (let i = 0; i < nDias; i++) {
        const a = Math.max(p0, i * largo), b = Math.min(p1, (i + 1) * largo);
        const fecha = fechaDe(d0 + i * DIA);
        const px = (p: number) => M.izquierda + ((p - p0) / (p1 - p0)) * w;
        if (i > 0) marcasX.push({ x: px(a), texto: '', linea: true });
        if (i % cada === 0 && px(b) - px(a) > Math.min(30, pxDia / 2)) marcasX.push({ x: (px(a) + px(b)) / 2, texto: pxDia > 74 ? diaConSemana(fecha) : diaCorto(fecha), linea: false });
      }
    } else {
      const opciones = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 14400];
      const cada = opciones.find((s) => (w * s) / largo >= 58) ?? 21600;
      for (let s = Math.ceil(h0 / cada) * cada; s < h0 + largo; s += cada) marcasX.push({ x: x(d0 + s), texto: hora(d0 + s, false), linea: false });
    }

    const trazo = (pts: { x: number; y: number; corte: boolean }[]) =>
      pts.map((p) => `${p.corte ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
    const grupos: Cubeta[][] = [];
    cubetas.forEach((c, i) => {
      const saltaDia = i > 0 && largo < DIA && fechaDe(c.t0) !== fechaDe(cubetas[i - 1].t0);
      if (c.corte || saltaDia || !grupos.length) grupos.push([]);
      grupos[grupos.length - 1].push(c);
    });
    const linea = grupos.map((gr) => trazo(gr.map((c, i) => ({ x: x(c.tMedio), y: y(c.media), corte: i === 0 })))).join('');
    const cerrada = (arriba: (c: Cubeta) => number, abajo: (c: Cubeta) => number) => grupos.filter((gr) => gr.length > 1).map((gr) =>
      `${gr.map((c, i) => `${i ? 'L' : 'M'}${x(c.tMedio).toFixed(1)},${arriba(c).toFixed(1)}`).join('')}${[...gr].reverse().map((c) => `L${x(c.tMedio).toFixed(1)},${abajo(c).toFixed(1)}`).join('')}Z`).join('');
    const area = desdeCero ? cerrada((c) => y(c.media), () => y(0)) : '';
    const lineaRef = trazo(ref.map((q, i) => ({ x: x(q.t), y: y(q.v), corte: i === 0 || q.t - ref[i - 1].t > Math.max(60, tam) * 1.5 })));

    const marcas = anomaliasEn(anomalias, filtro).map((a) => {
      if (a.tipo === 'bajo') {
        // Los tramos bajos nunca cruzan la medianoche: basta recortar a la franja de su día.
        const dia = inicioDia(fechaDe(a.t0));
        const ini = Math.max(a.t0, dia + h0), fin = Math.min(a.t1, dia + h0 + largo);
        if (fin <= ini) return { a, x: 0, x2: 0, y: 0 };
        return { a, x: Math.max(M.izquierda, x(ini)), x2: Math.min(M.izquierda + w, xFin(fin)), y: 0 };
      }
      const dentro = segundoDelDia(a.peor.t0) >= h0 && segundoDelDia(a.peor.t0) < h0 + largo;
      return { a, x: dentro ? x(a.peor.t0) : -100, x2: 0, y: y(a.peor.de) };
    });
    return { w, h, x, y, tDe, tam, cubetas, huecos, ref, desdeCero, y0, marcasY, marcasX, linea, area, lineaRef, marcas, cerca: p1 - p0 <= 3 * 3600 };
  }, [serie, filtro, ancho, alto, anomalias, valido, unDia]);

  const leer = (px: number): Lectura | null => {
    if (!g || px < M.izquierda || px > M.izquierda + g.w) return null;
    const hueco = g.huecos.find((q) => px >= q.a && px <= q.b && q.b - q.a >= 3);
    if (hueco) return { x: px, hueco: hueco.r };
    let mejor: Lectura | null = null, dist = Infinity;
    for (const c of g.cubetas) {
      const cx = g.x(c.tMedio), d = Math.abs(cx - px);
      if (d < dist) { dist = d; mejor = { x: cx, cubeta: c }; }
    }
    return mejor;
  };
  const px = (e: PointerEvent<SVGSVGElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left;

  const soltar = (e: PointerEvent<SVGSVGElement>) => {
    if (!g || !arrastre) return;
    const a = Math.min(arrastre.a, px(e)), b = Math.max(arrastre.a, px(e));
    setArrastre(null);
    if (b - a < 10) return;
    const t0 = g.tDe(a), t1 = g.tDe(b);
    onCambio(fechaDe(t0) === fechaDe(t1) ? filtroAlrededor(t0, t1, 0) : { ...filtro, desde: fechaDe(t0), hasta: fechaDe(t1) });
  };

  const teclas = (e: KeyboardEvent) => {
    if (!g?.cubetas.length) return;
    if (e.key === 'Escape') return setLectura(null);
    const actual = lectura && 'cubeta' in lectura ? g.cubetas.indexOf(lectura.cubeta) : -1;
    const n = g.cubetas.length;
    const salto = e.shiftKey ? 10 : 1;
    const i = e.key === 'ArrowRight' ? Math.min(n - 1, actual + salto) : e.key === 'ArrowLeft' ? Math.max(0, actual - salto)
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null;
    if (i === null) return;
    e.preventDefault();
    setLectura({ x: g.x(g.cubetas[i].tMedio), cubeta: g.cubetas[i] });
  };

  const refEn = (t: number) => {
    if (!g?.ref.length) return null;
    const q = g.ref.reduce((m, r) => (Math.abs(r.t - t) < Math.abs(m.t - t) ? r : m));
    return Math.abs(q.t - t) <= Math.max(60, g.tam) ? q.v : null;
  };

  return (
    <section className="grafico" aria-labelledby="titulo-grafico">
      <div className="grafico-cabeza">
        <div>
          <h2 id="titulo-grafico">Tiendas visibles</h2>
          <p>
            {g && g.tam > 10 ? `Promedio cada ${duracion(g.tam)}` : 'Lecturas cada 10 s'}
            {g && !g.desdeCero && g.cubetas.length > 0 && '. El eje no empieza en cero'}
          </p>
        </div>
        <ul className="leyenda">
          {unDia && <li><i className="k-linea" />Este día</li>}
          {unDia && g && g.ref.length > 0 && <li><i className="k-ref" />Lo habitual</li>}
          {g && g.marcas.some((m) => m.a.tipo === 'bajo' && m.x2 > m.x) && <li><i className="k-bajo" />Bajo lo habitual</li>}
          {g?.cerca && g.marcas.some((m) => m.a.tipo === 'caida' && m.x > 0) && <li><i className="k-caida" />Caída en 10 s</li>}
          {g && g.huecos.length > 0 && <li><i className="k-hueco" />Sin datos</li>}
        </ul>
      </div>

      <div className="lienzo" ref={caja}>
        {g && (
          <svg
            width={ancho} height={alto} tabIndex={0} role="img"
            aria-label={`Serie de tiendas visibles. ${g.cubetas.length} puntos y ${g.huecos.length} tramos sin datos. Usa las flechas para recorrerla; las cifras están en la vista Días.`}
            onKeyDown={teclas}
            onPointerDown={(e) => { if (e.button === 0 && e.pointerType === 'mouse') { e.currentTarget.setPointerCapture(e.pointerId); setArrastre({ a: px(e), b: px(e) }); } else setLectura(leer(px(e))); }}
            onPointerMove={(e) => { if (arrastre) setArrastre({ ...arrastre, b: px(e) }); setLectura(leer(px(e))); }}
            onPointerUp={soltar}
            onPointerCancel={() => setArrastre(null)}
            onPointerLeave={() => { if (!arrastre) setLectura(null); }}
            onBlur={() => setLectura(null)}
          >
            <defs>
              <clipPath id="tramos-bajos">{g.marcas.map(({ a, x, x2 }) => a.tipo === 'bajo' && x2 > x && <rect key={a.id} x={x} width={x2 - x} y={0} height={alto} />)}</clipPath>
            </defs>
            {g.cubetas.length > 0 && g.marcasY.map((v) => (
              <g key={v}>
                <line className="reticula" x1={M.izquierda} x2={M.izquierda + g.w} y1={g.y(v)} y2={g.y(v)} />
                <text className="eje" x={M.izquierda - 8} y={g.y(v) + 4} textAnchor="end">{compacto(v)}</text>
              </g>
            ))}
            {g.marcasX.map((m, i) => (m.linea
              ? <line key={i} className="reticula" x1={m.x} x2={m.x} y1={M.arriba} y2={M.arriba + g.h} />
              : <text key={i} className="eje" x={Math.min(m.x, ancho - 20)} y={alto - 8} textAnchor="middle">{m.texto}</text>))}
            {g.huecos.map(({ r, a, b }) => (
              <g key={r.t0}>
                <rect x={a} width={Math.max(2, b - a)} y={M.arriba} height={g.h} className="hueco" />
                {b - a > 70 && g.cubetas.length > 0 && <text className="eje" x={(a + b) / 2} y={M.arriba + g.h / 2} textAnchor="middle">Sin datos</text>}
              </g>
            ))}
            {g.marcas.map(({ a, x, x2 }) => a.tipo === 'bajo' && x2 > x && (
              <rect key={a.id} className="franja-baja" x={x} width={x2 - x} y={M.arriba} height={g.h} />
            ))}
            <path d={g.area} className="area" />
            {g.lineaRef && <path d={g.lineaRef} className="linea-ref" />}
            <path d={g.linea} className="linea" />
            <path d={g.linea} className="linea-baja" clipPath="url(#tramos-bajos)" />
            {g.cubetas.length === 1 && <circle className="punto" cx={g.x(g.cubetas[0].tMedio)} cy={g.y(g.cubetas[0].media)} r={5} />}

            {arrastre && Math.abs(arrastre.b - arrastre.a) > 3 && (
              <rect className="seleccion" x={Math.max(M.izquierda, Math.min(arrastre.a, arrastre.b))} y={M.arriba} height={g.h}
                width={Math.min(M.izquierda + g.w, Math.max(arrastre.a, arrastre.b)) - Math.max(M.izquierda, Math.min(arrastre.a, arrastre.b))} />
            )}
            {lectura && (
              <g pointerEvents="none">
                <line className="guia" x1={lectura.x} x2={lectura.x} y1={M.arriba} y2={M.arriba + g.h} />
                {'cubeta' in lectura && <circle className="punto" cx={lectura.x} cy={g.y(lectura.cubeta.media)} r={6} />}
              </g>
            )}
            {/* La vista Episodios ofrece lo mismo por teclado. */}
            {g.marcas.map(({ a, x, x2, y }) => {
              if (a.tipo === 'bajo') {
                if (x2 <= x) return null;
                const principal = a === g.marcas.find((m) => m.a.tipo === 'bajo')?.a;
                const cx = Math.min(M.izquierda + g.w - 24, Math.max(M.izquierda + 24, (x + x2) / 2));
                return (
                  <g key={a.id} className="marca-anomalia" aria-hidden="true" onPointerDown={(e) => e.stopPropagation()} onClick={() => onCambio(filtroDeAnomalia(a))}>
                    <title>{`${porcentaje(a.desviacion)} frente a lo habitual, desde ${momento(a.t0)}`}</title>
                    <rect x={Math.min(x, cx - 12)} width={Math.max(24, x2 - x)} y={0} height={M.arriba + 6} fill="transparent" />
                    <rect className="tapa" x={x} width={Math.max(4, x2 - x)} y={M.arriba - 4} height={4} rx={2} />
                    {principal && <text className="etiqueta-episodio" x={cx} y={M.arriba - 10} textAnchor="middle">{porcentaje(a.desviacion, 0)}</text>}
                  </g>
                );
              }
              if (!g.cerca || x < 0) return null;
              const cy = Math.max(M.arriba + 8, y - 12);
              return (
                <g key={a.id} className="marca-anomalia" aria-hidden="true" onPointerDown={(e) => e.stopPropagation()} onClick={() => onCambio(filtroDeAnomalia(a))}>
                  <title>{`Caída de ${numero(-a.peor.delta)} en 10 s, ${momento(a.peor.t0)}`}</title>
                  <rect x={x - 12} y={cy - 12} width={24} height={24} fill="transparent" />
                  <path className="flecha" d={`M${x - 6},${cy - 5}h12l-6,9z`} />
                </g>
              );
            })}
          </svg>
        )}
        {g && lectura && <Globo lectura={lectura} ancho={ancho} tam={g.tam} habitual={'cubeta' in lectura ? refEn(lectura.cubeta.tMedio) : null} />}
        {(!g || !g.cubetas.length) && (
          <p className="sin-muestras"><b>{g ? 'Sin muestras en este periodo' : 'El periodo no es válido'}</b>{g ? 'No equivale a cero tiendas. Prueba otra franja u otro día.' : 'Revisa las fechas y las horas.'}</p>
        )}
      </div>
    </section>
  );
}

function Globo({ lectura, ancho, tam, habitual }: { lectura: Lectura; ancho: number; tam: number; habitual: number | null }) {
  const lado = lectura.x > ancho / 2 ? { right: ancho - lectura.x + 14 } : { left: lectura.x + 14 };
  if ('hueco' in lectura) {
    const { t0, t1 } = lectura.hueco;
    return <Vidrio className="globo" radio={16} borde={14} style={lado}><b>Sin datos</b><span>{momento(t0)}</span><span>hasta {momento(t1)}</span></Vidrio>;
  }
  const c = lectura.cubeta;
  return (
    <Vidrio className="globo" radio={16} borde={14} style={lado}>
      <b>{numero(c.media)}</b>
      <span>{tam > 10 ? `${diaCorto(fechaDe(c.t0))}, ${hora(c.t0, tam < 60)} a ${hora(c.t1, tam < 60)}` : momento(c.t0)}</span>
      {habitual !== null && <span>{porcentaje(c.media / habitual - 1)} frente a {cifra(habitual)} habituales</span>}
    </Vidrio>
  );
}
