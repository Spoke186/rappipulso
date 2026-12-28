import { useMemo, useState, type PointerEvent } from 'react';
import type { Episodio } from '../dominio/anomalias';
import { FRANJA } from '../dominio/indicadores';
import { diaTipico, ritmo } from '../dominio/patrones';
import type { Filtro, Serie } from '../dominio/serie';
import { cifra, compacto, diaConSemana, fechaDe, hhmm, numero, porcentaje } from '../dominio/tiempo';
import { useAncho } from './useAncho';

const ALTO = 300;
const M = { arriba: 12, derecha: 8, abajo: 28, izquierda: 42 };
const EJE_RITMO = 66;
const K0 = (6 * 3600) / FRANJA, K1 = 86_400 / FRANJA; // de 06:00 a 24:00

export function DiaTipico({ serie, filtro, perfil, episodios }: { serie: Serie; filtro: Filtro; perfil: Map<string, Float64Array>; episodios: Episodio[] }) {
  const [caja, ancho] = useAncho<HTMLDivElement>(540);
  const [k, setK] = useState<number | null>(null);
  const tipico = useMemo(() => diaTipico(perfil), [perfil]);
  const dia = filtro.desde === filtro.hasta ? filtro.desde : episodios[0] ? fechaDe(episodios[0].t0) : serie.dias[serie.dias.length - 2];
  const propio = perfil.get(dia)!;

  const w = ancho - M.izquierda - M.derecha, h = ALTO - M.arriba - M.abajo;
  const max = 6.4e6;
  const x = (i: number) => M.izquierda + ((i - K0) / (K1 - K0)) * w;
  const y = (v: number) => M.arriba + h - (v / max) * h;
  const trazo = (p: Float64Array) => {
    let d = '', sigue = false;
    for (let i = K0; i < K1; i++) {
      if (Number.isNaN(p[i])) { sigue = false; continue; }
      d += `${sigue ? 'L' : 'M'}${x(i + 0.5).toFixed(1)},${y(p[i]).toFixed(1)}`;
      sigue = true;
    }
    return d;
  };
  const leer = (e: PointerEvent<SVGSVGElement>) => {
    const i = Math.floor(K0 + ((e.clientX - e.currentTarget.getBoundingClientRect().left - M.izquierda) / w) * (K1 - K0));
    setK(i >= K0 && i < K1 ? i : null);
  };
  const v = k !== null ? propio[k] : NaN, t = k !== null ? tipico[k] : NaN;

  return (
    <section className="seccion" aria-labelledby="t-tipico">
      <h2 id="t-tipico">Un día típico y el {diaConSemana(dia)}</h2>
      <p className="lectura">
        {k === null ? 'Suben desde la mañana, tocan techo cerca de las 16:00 y caen de noche.'
          : <><b>{hhmm((k * FRANJA) / 60)}</b> {Number.isNaN(v) ? 'sin lecturas ese día' : `${cifra(v)} ese día`}{!Number.isNaN(t) && `; ${cifra(t)} en un día típico`}{!Number.isNaN(v) && t > 0 && ` (${porcentaje(v / t - 1)})`}</>}
      </p>
      <div ref={caja}>
        <svg width={ancho} height={ALTO} role="img" aria-label={`Curva de los 11 días de 6 a 24 horas, con el ${diaConSemana(dia)} destacado frente a la mediana.`}
          onPointerMove={leer} onPointerDown={leer} onPointerLeave={() => setK(null)}>
          {[0, 2e6, 4e6, 6e6].map((q) => <g key={q}><line className="reticula" x1={M.izquierda} x2={ancho - M.derecha} y1={y(q)} y2={y(q)} /><text className="eje" x={M.izquierda - 8} y={y(q) + 4} textAnchor="end">{compacto(q)}</text></g>)}
          {[6, 9, 12, 15, 18, 21, 24].map((q) => <text key={q} className="eje" x={x((q * 3600) / FRANJA)} y={ALTO - 6} textAnchor={q === 6 ? 'start' : q === 24 ? 'end' : 'middle'}>{q} h</text>)}
          {serie.dias.filter((d) => d !== dia).map((d) => <path key={d} className="hilo" d={trazo(perfil.get(d)!)} />)}
          <path className="tipico" d={trazo(tipico)} />
          <path className="elegido" d={trazo(propio)} />
          {k !== null && <line className="guia-oscura" x1={x(k + 0.5)} x2={x(k + 0.5)} y1={M.arriba} y2={M.arriba + h} />}
          {k !== null && !Number.isNaN(v) && <circle className="punto-elegido" cx={x(k + 0.5)} cy={y(v)} r={5} />}
        </svg>
      </div>
      <ul className="leyenda">
        <li><i className="k-elegido" />{diaConSemana(dia)}</li>
        <li><i className="k-tipico" />Día típico (mediana)</li>
        <li><i className="k-hilo" />Los demás días</li>
      </ul>
    </section>
  );
}

export function Ritmo({ serie, filtro }: { serie: Serie; filtro: Filtro }) {
  const [caja, ancho] = useAncho<HTMLDivElement>(540);
  const [mirada, setMirada] = useState<number | null>(null);
  const pasos = useMemo(() => ritmo(serie, { ...filtro, horaDesde: '00:00', horaHasta: '23:59' }), [serie, filtro]);
  if (!pasos.length) {
    return <section className="seccion"><h2>A qué hora suben y bajan</h2><p className="lectura" ref={caja}>No hay lecturas suficientes en este periodo.</p></section>;
  }
  const w = ancho - EJE_RITMO - M.derecha, h = ALTO - M.arriba - M.abajo;
  const orden = [...pasos].sort((a, b) => b.neto - a.neto);
  const sube = orden[0], baja = orden[orden.length - 1];
  const paso = Math.max(sube.neto, -baja.neto) > 2.4e6 ? 1e6 : 5e5;
  const alto = Math.ceil(Math.max(sube.neto, 0) / paso) * paso, bajo = Math.floor(Math.min(baja.neto, 0) / paso) * paso;
  const y = (v: number) => M.arriba + ((alto - v) / (alto - bajo)) * h;
  const banda = w / pasos.length, grosor = Math.min(24, banda - 4);
  const marcas: number[] = [];
  for (let v = bajo; v <= alto; v += paso) marcas.push(v);
  const p = mirada === null ? null : pasos.find((q) => q.hora === mirada) ?? null;
  const signo = (n: number) => `${n > 0 ? '+' : ''}${numero(n)}`;
  const columna = (cx: number, v: number) => {
    const a = y(0), b = y(v), r = Math.min(4, Math.abs(b - a)), s = v > 0 ? 1 : -1, i = cx - grosor / 2, d = cx + grosor / 2;
    return `M${i},${a}V${b + s * r}Q${i},${b} ${i + r},${b}H${d - r}Q${d},${b} ${d},${b + s * r}V${a}Z`;
  };
  return (
    <section className="seccion" aria-labelledby="t-ritmo">
      <h2 id="t-ritmo">A qué hora suben y bajan</h2>
      <p className="lectura">
        {p ? <><b>{p.hora === 6 ? '06:11' : hhmm(p.hora * 60)} a {hhmm(((p.hora + 1) % 24) * 60)}</b> {signo(p.neto)} tiendas visibles, en neto</>
          : <>La mayor subida empieza a las {sube.hora}:00 y la mayor bajada, a las {baja.hora}:00.</>}
      </p>
      <div ref={caja}>
        <svg width={ancho} height={ALTO} role="group" aria-label="Cambio neto de tiendas visibles en cada hora" onPointerLeave={() => setMirada(null)}>
          {marcas.map((v) => <g key={v}><line className={v === 0 ? 'base' : 'reticula'} x1={EJE_RITMO} x2={ancho - M.derecha} y1={y(v)} y2={y(v)} /><text className="eje" x={EJE_RITMO - 8} y={y(v) + 4} textAnchor="end">{v === 0 ? '0' : `${v > 0 ? '+' : ''}${compacto(v, 1).replace('-', '−')}`}</text></g>)}
          {pasos.map((q, i) => {
            const cx = EJE_RITMO + banda * (i + 0.5);
            return (
              <g key={q.hora} tabIndex={0} role="img" aria-label={`${q.hora} h: ${signo(q.neto)}`} className={`columna${mirada === q.hora ? ' activa' : ''}`}
                onPointerEnter={() => setMirada(q.hora)} onPointerDown={() => setMirada(q.hora)} onFocus={() => setMirada(q.hora)} onBlur={() => setMirada(null)}>
                <rect x={cx - banda / 2} y={M.arriba} width={banda} height={h} fill="transparent" />
                <path d={columna(cx, q.neto)} className={q.neto >= 0 ? 'entra' : 'sale'} />
                {(banda > 24 || i % 3 === 0) && <text className="eje" x={cx} y={ALTO - 6} textAnchor="middle">{q.hora}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      <ul className="leyenda"><li><i className="k-entra" />Más tiendas visibles que al empezar la hora</li><li><i className="k-sale" />Menos</li></ul>
    </section>
  );
}
