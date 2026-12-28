import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { HORAS, matriz, type Celda } from '../dominio/patrones';
import { desviacion } from '../dominio/indicadores';
import { errorDeFiltro, type Filtro, type Serie } from '../dominio/serie';
import { cifra, diaConSemana, hhmm, minutos, porcentaje } from '../dominio/tiempo';
import { Vidrio } from './Vidrio';

// Escala divergente: naranja por debajo, azul por encima, neutro en cero. Mismos cortes a ambos lados: 3, 10, 20 y 30 %.
const TOPE = 0.3;
const PASOS_BAJO = ['#f3efed', '#ffd9cf', '#ffa48d', '#ff441f', '#b82405'];
const PASOS_ALTO = ['#f3efed', '#d3e3f7', '#a3c5ee', '#6ba1e0', '#1466c9'];
function color(p: number) {
  const pasos = p < 0 ? PASOS_BAJO : PASOS_ALTO;
  const k = Math.abs(p) < 0.03 ? 0 : 1 + Math.min(3, Math.floor(Math.abs(p) * 10));
  return pasos[k];
}

interface Props { serie: Serie; filtro: Filtro; perfil: Map<string, Float64Array>; onCambio: (f: Filtro) => void }

export function Mapa({ serie, filtro, perfil, onCambio }: Props) {
  const celdas = useMemo(() => matriz(perfil), [perfil]);
  const totales = useMemo(() => new Map(serie.dias.map((d) => [d, desviacion(perfil, { desde: d, hasta: d, horaDesde: '00:00', horaHasta: '23:59' })])), [serie, perfil]);
  const [foco, setFoco] = useState<{ f: number; c: number }>({ f: 9, c: 9 });
  const [mirada, setMirada] = useState<{ dia: string; hora: number; celda: Celda | null; x: number; y: number; arriba: boolean } | null>(null);
  const tabla = useRef<HTMLDivElement>(null);
  const valido = !errorDeFiltro(filtro);
  const dentro = (dia: string, h?: number) => valido && dia >= filtro.desde && dia <= filtro.hasta
    && (h === undefined || (minutos(filtro.horaHasta) >= h * 60 && minutos(filtro.horaDesde) < (h + 1) * 60));

  const mover = (e: KeyboardEvent) => {
    const paso = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key];
    if (!paso) return;
    e.preventDefault();
    const f = Math.min(serie.dias.length - 1, Math.max(0, foco.f + paso[0]));
    const c = Math.min(HORAS.length - 1, Math.max(0, foco.c + paso[1]));
    setFoco({ f, c });
    tabla.current?.querySelector<HTMLElement>(`[data-celda="${f}-${c}"]`)?.focus();
  };

  return (
    <section className="seccion" aria-labelledby="t-mapa">
      <div className="seccion-cabeza">
        <div>
          <h2 id="t-mapa">Cada día y hora frente a lo habitual</h2>
          <p className="lectura">Pasa por una celda para leerla; elígela para verla en el gráfico.</p>
        </div>
        <div className="escala" aria-hidden="true">
          <span>−30 % o menos</span>
          {[...PASOS_BAJO.slice(1)].reverse().concat(PASOS_ALTO).map((c) => <i key={c} style={{ background: c }} />)}
          <span>+30 % o más</span>
        </div>
      </div>
      <div className="mapa" ref={tabla} role="grid" aria-labelledby="t-mapa" onKeyDown={mover} onPointerLeave={() => setMirada(null)}>
        <div role="row" className="mapa-horas">
          <span role="columnheader"><span className="solo-lector">Día</span></span>
          {HORAS.map((h) => <span role="columnheader" key={h}>{h}</span>)}
          <span role="columnheader" className="total">Día</span>
        </div>
        {serie.dias.map((dia, f) => {
          const total = totales.get(dia);
          return (
            <div role="row" key={dia} className={dentro(dia) ? '' : 'fuera'}>
              <button role="rowheader" className="mapa-dia" onClick={() => onCambio({ desde: dia, hasta: dia, horaDesde: '00:00', horaHasta: '23:59' })}>{diaConSemana(dia).replace(' feb', '')}<span className="mes"> feb</span></button>
              {celdas.get(dia)!.map((x, c) => {
                const h = HORAS[c];
                const leer = (e: { currentTarget: HTMLElement }) => {
                  const b = e.currentTarget, m = tabla.current!.offsetWidth;
                  setMirada({ dia, hora: h, celda: x, x: Math.min(m - 140, Math.max(140, b.offsetLeft + b.offsetWidth / 2)), y: b.offsetTop, arriba: f > 3 });
                };
                return (
                  <button key={h} role="gridcell" data-celda={`${f}-${c}`} tabIndex={foco.f === f && foco.c === c ? 0 : -1}
                    className={`celda${x ? '' : ' nula'}${dentro(dia, h) ? '' : ' apagada'}`} style={x ? { background: color(x.proporcion) } : undefined}
                    aria-label={`${diaConSemana(dia)}, ${h} h: ${x ? porcentaje(x.proporcion) : 'sin lecturas comparables'}`}
                    onPointerEnter={leer} onFocus={(e) => { setFoco({ f, c }); leer(e); }} onBlur={() => setMirada(null)}
                    onClick={() => onCambio({ desde: dia, hasta: dia, horaDesde: hhmm(Math.max(0, h - 1) * 60), horaHasta: hhmm(Math.min(1439, (h + 2) * 60 - 1)) })}>
                    {x && x.proporcion <= -TOPE ? porcentaje(x.proporcion, 0).replace(' %', '') : ''}
                  </button>
                );
              })}
              <span role="gridcell" className="total">{total ? porcentaje(total.proporcion) : 'n. d.'}</span>
            </div>
          );
        })}
        {mirada && (
          <Vidrio className={`lupa${mirada.arriba ? '' : ' abajo'}`} radio={20} borde={20} fuerza={70} desenfoque={5} style={{ left: mirada.x, top: mirada.y }}>
            <b>{mirada.celda ? porcentaje(mirada.celda.proporcion) : 'Sin comparar'}</b>
            <span>{diaConSemana(mirada.dia)}, {hhmm(mirada.hora * 60)}</span>
            <span>{mirada.celda ? `${cifra(mirada.celda.media)} visibles, ${cifra(mirada.celda.habitual)} habituales` : 'Faltan lecturas a esa hora'}</span>
          </Vidrio>
        )}
      </div>
    </section>
  );
}
