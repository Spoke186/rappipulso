import { useMemo, useState, type PointerEvent } from 'react';
import type { Dibujo } from '../dominio/ejecutor';
import { FRANJA, agrupar, habitual, perfilPorDia, tamanoCubeta } from '../dominio/indicadores';
import { describirFiltro, sinDatos, type Filtro, type Serie } from '../dominio/serie';
import { DIA, cifra, compacto, diaConSemana, duracion, fechaDe, hhmm, hora, inicioDia, minutos, momento, numero, segundoDelDia } from '../dominio/tiempo';
import { useAncho } from './useAncho';

interface Props<T extends Dibujo['tipo']> { serie: Serie; dibujo: Extract<Dibujo, { tipo: T }>; mini?: boolean }

/** La prueba visual de una respuesta: sale de la misma serie con la que se calculó la cifra. */
export function Evidencia({ serie, dibujo, mini }: { serie: Serie; dibujo: Dibujo; mini?: boolean }) {
  if (dibujo.tipo === 'curva') return <Curva serie={serie} dibujo={dibujo} mini={mini} />;
  if (dibujo.tipo === 'horas') return <Horas serie={serie} dibujo={dibujo} mini={mini} />;
  return <Tiras serie={serie} dibujo={dibujo} mini={mini} />;
}

const CLASES = ['c-uno', 'c-dos', 'c-tres'];

function Curva({ serie, dibujo, mini }: Props<'curva'>) {
  const [caja, ancho] = useAncho<HTMLDivElement>(mini ? 150 : 330);
  const [cursor, setCursor] = useState<number | null>(null);
  const alto = mini ? 58 : 148, arriba = 8, abajo = mini ? 4 : 22;
  const { filtros, punto, tramo } = dibujo;

  const g = useMemo(() => {
    const f0 = filtros[0];
    const h0 = minutos(f0.horaDesde) * 60, largo = (minutos(f0.horaHasta) + 1) * 60 - h0;
    const total = Math.max(...filtros.map((f) => (inicioDia(f.hasta) - inicioDia(f.desde)) / DIA + 1)) * largo;
    const pos = (f: Filtro, t: number) => (Math.floor((t - inicioDia(f.desde)) / DIA) * largo + segundoDelDia(t) - h0) / total;
    const lineas = filtros.map((f) => {
      const cs = agrupar(serie, f, tamanoCubeta(total, 260));
      return cs.map((c, i) => ({ x: pos(f, c.tMedio), v: c.media, t: c.tMedio, corte: c.corte || i === 0 || (largo < DIA && fechaDe(c.t0) !== fechaDe(cs[i - 1].t0)) }));
    });
    // La referencia solo tiene sentido con un único día.
    const ref = dibujo.habitual && f0.desde === f0.hasta
      ? [...habitual(perfilPorDia(serie, FRANJA), f0.desde)].flatMap((v, i) => {
        const s = i * FRANJA + FRANJA / 2;
        return s >= h0 && s < h0 + largo && !Number.isNaN(v) ? [{ x: (s - h0) / total, v, corte: false }] : [];
      }).map((q, i, xs) => ({ ...q, corte: i === 0 || q.x - xs[i - 1].x > (FRANJA * 1.5) / total })) : [];
    const vs = [...lineas.flat(), ...ref].map((q) => q.v).concat(punto ? [punto.v] : []);
    const max = Math.max(...vs, 1), min = Math.min(...vs);
    const cero = !vs.length || min < max * 0.45;
    const margen = (max - min) * 0.12 || 1;
    return { lineas, ref, y0: cero ? 0 : min - margen, y1: cero ? max * 1.04 : max + margen, cero, pos: (t: number) => pos(f0, t), h0, largo, total };
  }, [serie, filtros, punto, dibujo.habitual]);

  const x = (p: number) => 4 + p * (ancho - 8);
  const y = (v: number) => arriba + (1 - (v - g.y0) / (g.y1 - g.y0)) * (alto - arriba - abajo);
  const trazo = (ps: { x: number; v: number; corte: boolean }[]) => ps.map((p) => `${p.corte ? 'M' : 'L'}${x(p.x).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const leido = cursor === null ? [] : g.lineas.map((l) => l.reduce<(typeof l)[number] | null>((m, q) => (!m || Math.abs(q.x - cursor) < Math.abs(m.x - cursor) ? q : m), null));
  const mover = (e: PointerEvent<SVGSVGElement>) => setCursor(Math.min(1, Math.max(0, (e.clientX - e.currentTarget.getBoundingClientRect().left - 4) / (ancho - 8))));
  const eventos = mini ? {} : { onPointerMove: mover, onPointerDown: mover, onPointerLeave: () => setCursor(null) };
  const varios = filtros.length > 1;
  const reloj = (p: number) => hhmm(Math.floor((g.h0 + p * g.largo) / 60));

  return (
    <figure className="evidencia" ref={caja}>
      <svg width={ancho} height={alto} role="img" aria-label={`Curva de tiendas visibles, ${filtros.map((f) => describirFiltro(f)).join(' y ')}`} {...eventos}>
        {tramo && <rect className="e-tramo" x={x(g.pos(tramo[0]))} width={Math.max(3, x(g.pos(tramo[1] - 1)) - x(g.pos(tramo[0])))} y={arriba} height={alto - arriba - abajo} rx={3} />}
        {!mini && <line className="base" x1={4} x2={ancho - 4} y1={alto - abajo} y2={alto - abajo} />}
        {g.ref.length > 0 && <path className="e-ref" d={trazo(g.ref)} />}
        {g.lineas.map((l, i) => <path key={i} className={`e-linea ${CLASES[i]}`} d={trazo(l)} pathLength={1} />)}
        {punto && <circle className="e-punto" cx={x(g.pos(punto.t))} cy={y(punto.v)} r={mini ? 4 : 6} />}
        {cursor !== null && leido[0] && <line className="guia-oscura" x1={x(leido[0].x)} x2={x(leido[0].x)} y1={arriba} y2={alto - abajo} />}
        {leido.map((q, i) => q && <circle key={i} className={`e-lectura ${CLASES[i]}`} cx={x(q.x)} cy={y(q.v)} r={4.5} />)}
        {!mini && <>
          <text className="eje" x={4} y={alto - 5}>{g.total > g.largo ? diaConSemana(filtros[0].desde) : reloj(0)}</text>
          <text className="eje" x={ancho - 4} y={alto - 5} textAnchor="end">{g.total > g.largo ? diaConSemana(filtros[0].hasta) : filtros[0].horaHasta === '23:59' ? '24:00' : filtros[0].horaHasta}</text>
        </>}
      </svg>
      {!mini && (
        <figcaption>
          {varios ? filtros.map((f, i) => <span key={f.desde}><i className={CLASES[i]} />{diaConSemana(f.desde)}{leido[i] && ` ${cifra(leido[i]!.v)}`}</span>)
            : leido[0] ? <span><b>{numero(leido[0].v)}</b> {momento(Math.floor(leido[0].t / 10) * 10)}</span>
              : <><span><i className="c-uno" />Visibles</span>{g.ref.length > 0 && <span><i className="c-ref" />Lo habitual</span>}</>}
          {varios && leido[0] && <span>{hora(leido[0].t, false)}</span>}
          {!g.cero && <span>El eje empieza en {compacto(g.y0, 1)}</span>}
        </figcaption>
      )}
    </figure>
  );
}

function Horas({ dibujo, mini }: Props<'horas'>) {
  const [caja, ancho] = useAncho<HTMLDivElement>(mini ? 150 : 330);
  const [i, setI] = useState<number | null>(null);
  const { pasos } = dibujo;
  const alto = mini ? 58 : 148, abajo = mini ? 2 : 20;
  const sube = Math.max(0, ...pasos.map((p) => p.neto)), baja = Math.min(0, ...pasos.map((p) => p.neto));
  const y = (v: number) => 6 + ((sube - v) / (sube - baja || 1)) * (alto - abajo - 8);
  const banda = ancho / pasos.length;
  const p = i === null ? null : pasos[i];
  return (
    <figure className="evidencia" ref={caja}>
      <svg width={ancho} height={alto} role="img" aria-label="Cambio neto de tiendas visibles por hora" onPointerLeave={() => setI(null)}>
        {pasos.map((q, k) => (
          <g key={q.hora} onPointerEnter={() => !mini && setI(k)} onPointerDown={() => !mini && setI(k)}>
            <rect x={k * banda} width={banda} y={0} height={alto} fill="transparent" />
            <rect className={q.neto >= 0 ? 'entra' : 'sale'} opacity={i === null || i === k ? 1 : 0.45} x={k * banda + banda * 0.14} width={banda * 0.72} rx={2}
              y={Math.min(y(0), y(q.neto))} height={Math.max(1.5, Math.abs(y(q.neto) - y(0)))} />
            {!mini && (k % 3 === 0 || pasos.length < 7) && <text className="eje" x={(k + 0.5) * banda} y={alto - 3} textAnchor="middle">{q.hora}</text>}
          </g>
        ))}
        <line className="base" x1={0} x2={ancho} y1={y(0)} y2={y(0)} />
      </svg>
      {!mini && <figcaption>{p ? <span><b>{p.neto > 0 ? '+' : ''}{numero(p.neto)}</b> desde las {p.hora}:00</span> : <><span><i className="c-dos" />Suben</span><span><i className="c-uno" />Bajan</span></>}</figcaption>}
    </figure>
  );
}

/** Un renglón por día: lleno donde hay lecturas, vacío donde faltan. */
function Tiras({ serie, dibujo, mini }: Props<'cobertura'>) {
  const [caja, ancho] = useAncho<HTMLDivElement>(mini ? 150 : 330);
  const { filtro } = dibujo;
  const dias = serie.dias.filter((d) => d >= filtro.desde && d <= filtro.hasta);
  const huecos = useMemo(() => sinDatos(serie, filtro), [serie, filtro]);
  const h0 = minutos(filtro.horaDesde) * 60, largo = (minutos(filtro.horaHasta) + 1) * 60 - h0;
  const izq = mini ? 0 : 76, paso = mini ? 58 / dias.length : 15, alto = dias.length * paso + (mini ? 0 : 20);
  const x = (s: number) => izq + (Math.min(largo, Math.max(0, s)) / largo) * (ancho - izq);
  return (
    <figure className="evidencia" ref={caja}>
      <svg width={ancho} height={alto} role="img" aria-label={`Lecturas por día. Faltan ${huecos.length} tramos.`}>
        {dias.map((d, i) => {
          const t0 = inicioDia(d) + h0;
          return (
            <g key={d}>
              {!mini && <text className="eje" x={0} y={i * paso + 11}>{diaConSemana(d)}</text>}
              <rect className="e-lleno" x={izq} width={ancho - izq} y={i * paso + 2} height={paso - 4} rx={2} />
              {huecos.filter((r) => r.t1 > t0 && r.t0 < t0 + largo).map((r) => (
                <rect key={r.t0} className="e-vacio" x={x(r.t0 - t0)} width={Math.max(1.5, x(r.t1 - t0) - x(r.t0 - t0))} y={i * paso + 1.5} height={paso - 3}>
                  <title>{`Sin lecturas desde ${momento(r.t0)}, ${duracion(r.t1 - r.t0)}`}</title>
                </rect>
              ))}
            </g>
          );
        })}
        {!mini && <><text className="eje" x={izq} y={alto - 3}>{filtro.horaDesde}</text><text className="eje" x={ancho} y={alto - 3} textAnchor="end">{filtro.horaHasta === '23:59' ? '24:00' : filtro.horaHasta}</text></>}
      </svg>
      {!mini && <figcaption><span><i className="c-uno" />Con lecturas</span><span><i className="c-vacio" />Sin lecturas</span></figcaption>}
    </figure>
  );
}
