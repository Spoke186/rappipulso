import { useEffect, useId, useRef, useState } from 'react';
import { describirFiltro, errorDeFiltro, esCompleto, filtroCompleto, type Filtro, type Serie } from '../dominio/serie';
import { diaConSemana } from '../dominio/tiempo';
import { Vidrio } from './Vidrio';

interface Props { serie: Serie; filtro: Filtro; onCambio: (f: Filtro) => void }

export function Periodo({ serie, filtro, onCambio }: Props) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const error = errorDeFiltro(filtro);
  const completo = esCompleto(filtro, serie);
  const poner = (c: Partial<Filtro>) => onCambio({ ...filtro, ...c });

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  const fecha = (clave: 'desde' | 'hasta', etiqueta: string) => (
    <label>
      <span>{etiqueta}</span>
      <select value={filtro[clave]} onChange={(e) => poner({ [clave]: e.target.value })}>
        {serie.dias.map((d) => <option key={d} value={d}>{diaConSemana(d)}</option>)}
      </select>
    </label>
  );

  return (
    <div className="periodo-caja" ref={caja} onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { setAbierto(false); boton.current?.focus(); } }}>
      <button ref={boton} className="boton-periodo" aria-expanded={abierto} aria-label={`Periodo: ${error ?? describirFiltro(filtro)}. Cambiar`} onClick={() => setAbierto(!abierto)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h14v13H5zM5 10h14M9 4v3m6-3v3" /></svg>
        {error ? 'Periodo no válido' : describirFiltro(filtro, false)}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>
      {abierto && (
        <Vidrio className="panel-periodo" radio={18} borde={20} fuerza={60} desenfoque={12}>
          <div className="par">{fecha('desde', 'Desde')}{fecha('hasta', 'Hasta')}</div>
          <div className="par">
            <Hora etiqueta="Hora inicial" valor={filtro.horaDesde} onCambio={(h) => poner({ horaDesde: h })} />
            <Hora etiqueta="Hora final" valor={filtro.horaHasta} onCambio={(h) => poner({ horaHasta: h })} />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="tenue">Las horas se aplican a cada día.</p>
          <button className="boton" disabled={completo} onClick={() => { onCambio(filtroCompleto(serie)); setAbierto(false); boton.current?.focus(); }}>Ver todo el histórico</button>
        </Vidrio>
      )}
    </div>
  );
}

/** Acepta 8, 8:30, 0830 u 08:30. Siempre en 24 horas, sin depender del idioma del navegador. */
export function leerHora(texto: string): string | null {
  const m = texto.trim().match(/^(\d{1,2})(?::?([0-5]\d))?$/);
  return m && Number(m[1]) <= 23 ? `${m[1].padStart(2, '0')}:${m[2] ?? '00'}` : null;
}

function Hora({ etiqueta, valor, onCambio }: { etiqueta: string; valor: string; onCambio: (h: string) => void }) {
  const [texto, setTexto] = useState(valor);
  const [mal, setMal] = useState(false);
  const id = useId();
  useEffect(() => { setTexto(valor); setMal(false); }, [valor]);
  const confirmar = () => {
    const h = leerHora(texto);
    setMal(!h);
    if (h) { setTexto(h); onCambio(h); }
  };
  return (
    <label>
      <span>{etiqueta}</span>
      <input value={texto} maxLength={5} autoComplete="off" placeholder="HH:MM" aria-invalid={mal} aria-describedby={mal ? id : undefined}
        onChange={(e) => setTexto(e.target.value)} onBlur={confirmar} onKeyDown={(e) => e.key === 'Enter' && confirmar()} />
      {mal && <small id={id} role="alert">De 00:00 a 23:59</small>}
    </label>
  );
}
