import { useMemo } from 'react';
import { filtroDeAnomalia, tiempoBajo, type Episodio } from '../dominio/anomalias';
import { cobertura, desviacion, indicadores } from '../dominio/indicadores';
import { esCompleto, filtroCompleto, mismoFiltro, type Filtro, type Serie } from '../dominio/serie';
import { cifra, diaConSemana, diaLargo, duracion, fechaDe, hora, numero, porcentaje } from '../dominio/tiempo';
import { Vidrio } from './Vidrio';

interface Props {
  serie: Serie; filtro: Filtro; perfil: Map<string, Float64Array>; episodios: Episodio[];
  onCambio: (f: Filtro) => void; onPreguntar: (t: string) => void;
}

/** La frase que resume el periodo. Cambia con el filtro. */
export function Titular({ serie, filtro, perfil, episodios, onCambio, onPreguntar }: Props) {
  const d = useMemo(() => desviacion(perfil, filtro), [perfil, filtro]);
  const e = episodios[0];
  const todo = !esCompleto(filtro, serie) && <button className="boton linea-clara" onClick={() => onCambio(filtroCompleto(serie))}>Ver todo el histórico</button>;
  if (!e) {
    return (
      <div className="titular">
        <h1>{d ? 'Sin caídas prolongadas en este periodo' : 'No hay lecturas para comparar este periodo'}</h1>
        <p>{d ? `La visibilidad estuvo ${porcentaje(d.proporcion)} frente a lo habitual, sin tramos largos por debajo.` : 'Que falten lecturas no significa que hubiera cero tiendas. Prueba otro día u otra franja.'}</p>
        <div className="acciones">{todo}</div>
      </div>
    );
  }
  const enfocado = mismoFiltro(filtroDeAnomalia(e), filtro);
  return (
    <div className="titular">
      <h1>El {diaLargo(fechaDe(e.t0))} las tiendas visibles cayeron {porcentaje(e.desviacion, 1, false)} durante {e.cortado && 'al menos '}{duracion(e.t1 - e.t0)}</h1>
      <p>De {hora(e.t0, false)} a {hora(e.t1, false)} hubo {cifra(e.media)} en promedio. Lo habitual a esa hora es {cifra(e.habitual)}.</p>
      <div className="acciones">
        {enfocado
          ? <button className="boton oscuro" onClick={() => onPreguntar('¿Cuánto duró el episodio y cuánto tardó en recuperarse?')}>Preguntar por la recuperación</button>
          : <button className="boton oscuro" onClick={() => onCambio(filtroDeAnomalia(e))}>Ver ese momento</button>}
        {todo}
      </div>
    </div>
  );
}

export function Metricas({ serie, filtro, episodios }: Pick<Props, 'serie' | 'filtro' | 'episodios'>) {
  const k = useMemo(() => indicadores(serie, filtro), [serie, filtro]);
  const c = useMemo(() => cobertura(serie, filtro), [serie, filtro]);
  const bajo = tiempoBajo(episodios, filtro);
  const nada = 'Sin datos';
  return (
    <Vidrio className="losa" radio={24} borde={22} fuerza={80} desenfoque={6}>
    <dl className="metricas" aria-label="Métricas del periodo">
      <Metrica nombre="Promedio visible" valor={k ? cifra(k.promedio) : nada} exacto={k ? numero(k.promedio) : ''} detalle={k ? 'tiendas a la vez' : 'no hay lecturas'} />
      <Metrica nombre="Pico" valor={k ? cifra(k.maximo.v) : nada} exacto={k ? numero(k.maximo.v) : ''} detalle={k ? `${diaConSemana(fechaDe(k.maximo.t))}, ${hora(k.maximo.t, false)}` : 'no hay lecturas'} />
      <Metrica nombre="Tiempo bajo lo habitual" valor={!k ? nada : bajo ? duracion(bajo) : '0 min'} detalle={!k ? 'no hay lecturas' : episodios.length === 1 ? 'en 1 episodio' : `en ${episodios.length} episodios`} />
      <Metrica nombre="Cobertura de datos" valor={c.pedido ? porcentaje(c.observado / c.pedido, 1, false) : nada} detalle={c.pedido ? `${duracion(c.observado, true)} de ${duracion(c.pedido, true)} con lecturas` : 'periodo no válido'} />
    </dl>
    </Vidrio>
  );
}

const Metrica = ({ nombre, valor, exacto, detalle }: { nombre: string; valor: string; exacto?: string; detalle: string }) => (
  <div title={exacto ? `${nombre}: ${exacto}` : undefined}>
    <dt>{nombre}</dt>
    <dd><b>{valor}{exacto && <span className="solo-lector"> ({exacto})</span>}</b><span>{detalle}</span></dd>
  </div>
);
