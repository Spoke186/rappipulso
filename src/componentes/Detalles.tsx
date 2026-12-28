import { useMemo, useState } from 'react';
import { REGLAS, anomaliasEn, filtroDeAnomalia, type Anomalia, type Caida, type Episodio } from '../dominio/anomalias';
import { DEFINICIONES } from '../dominio/ejecutor';
import { cobertura, desviacion, indicadores } from '../dominio/indicadores';
import { errorDeFiltro, filtroCompleto, type Filtro, type Serie } from '../dominio/serie';
import { cifra, diaConSemana, duracion, fechaDe, hora, momento, numero, porcentaje } from '../dominio/tiempo';

export function Episodios({ anomalias, filtro, onExplorar }: { anomalias: Anomalia[]; filtro: Filtro; onExplorar: (f: Filtro) => void }) {
  const [tipo, setTipo] = useState<Anomalia['tipo']>('bajo');
  const dentro = anomaliasEn(anomalias, filtro);
  const bajos = dentro.filter((a): a is Episodio => a.tipo === 'bajo');
  const caidas = dentro.filter((a): a is Caida => a.tipo === 'caida');
  const peor = Math.max(...bajos.map((e) => -e.desviacion), 0.01);
  return (
    <section className="vista" aria-labelledby="t-episodios">
      <div className="vista-cabeza">
        <h2 id="t-episodios">Episodios para investigar</h2>
        <div className="grupo" role="group" aria-label="Tipo de episodio">
          <button className="opcion" aria-pressed={tipo === 'bajo'} onClick={() => setTipo('bajo')}>Bajo lo habitual</button>
          <button className="opcion" aria-pressed={tipo === 'caida'} onClick={() => setTipo('caida')}>Caídas en 10 s</button>
        </div>
      </div>
      <p className="tenue">{tipo === 'bajo'
        ? `Tramos de ${REGLAS.duracionMinima / 60} minutos o más por debajo del 80 % de lo habitual, ordenados por cuántas tiendas visibles faltaron.`
        : `Bajadas de ${numero(REGLAS.caidaMinima)} o más entre dos lecturas seguidas. Las cercanas se agrupan.`}</p>
      {!(tipo === 'bajo' ? bajos : caidas).length ? <p className="vacio">Ninguno en este periodo.</p> : (
        <div className="desliza" tabIndex={0} role="region" aria-labelledby="t-episodios">
          <table>
            <thead><tr>{(tipo === 'bajo' ? ['Día', 'Horario', 'Duración', 'Visibles', 'Habitual', 'Desviación', ''] : ['Día', 'Hora', 'Antes', 'Después', 'Caída', 'Caídas seguidas', '']).map((t) => <th key={t} scope="col">{t || <span className="solo-lector">Acción</span>}</th>)}</tr></thead>
            <tbody>
              {tipo === 'bajo' ? bajos.map((e) => (
                <tr key={e.id}>
                  <th scope="row">{diaConSemana(fechaDe(e.t0))}</th>
                  <td>{hora(e.t0, false)} a {hora(e.t1, false)}</td>
                  <td>{duracion(e.t1 - e.t0)}{e.cortado && <small>o más: faltan lecturas</small>}</td>
                  <td title={numero(e.media)}>{cifra(e.media)}</td>
                  <td title={numero(e.habitual)}>{cifra(e.habitual)}</td>
                  <td><span className="medida"><i style={{ width: `${(-e.desviacion / peor) * 100}%` }} /></span><b>{porcentaje(e.desviacion)}</b></td>
                  <td><button className="boton" onClick={() => onExplorar(filtroDeAnomalia(e))}>Explorar</button></td>
                </tr>
              )) : caidas.map((c) => (
                <tr key={c.id}>
                  <th scope="row">{diaConSemana(fechaDe(c.peor.t0))}</th>
                  <td>{hora(c.peor.t0)}</td>
                  <td>{numero(c.peor.de)}</td>
                  <td>{numero(c.peor.a)}</td>
                  <td><b>{numero(c.peor.delta)}</b></td>
                  <td>{c.pasos}</td>
                  <td><button className="boton" onClick={() => onExplorar(filtroDeAnomalia(c))}>Explorar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function Dias({ serie, filtro, perfil, onExplorar }: { serie: Serie; filtro: Filtro; perfil: Map<string, Float64Array>; onExplorar: (f: Filtro) => void }) {
  const filas = useMemo(() => {
    if (errorDeFiltro(filtro)) return [];
    const todas = serie.dias.map((d) => {
      const f = { ...filtro, desde: d, hasta: d };
      return { d, f, k: indicadores(serie, f), c: cobertura(serie, f), x: desviacion(perfil, f) };
    });
    // "Parcial" se decide contra todos los días, no solo contra los visibles.
    const tipico = todas.map((q) => q.c.observado).sort((a, b) => a - b)[Math.floor(todas.length / 2)];
    return todas.filter((q) => q.d >= filtro.desde && q.d <= filtro.hasta).map((q) => ({ ...q, parcial: tipico - q.c.observado > 3 * 3600 }));
  }, [serie, filtro, perfil]);
  return (
    <section className="vista" aria-labelledby="t-dias">
      <h2 id="t-dias">Día por día</h2>
      <p className="tenue">Elige un día para verlo en el gráfico. «Frente a lo habitual» compara solo las horas con lecturas, así que también sirve para días parciales.</p>
      <div className="desliza" tabIndex={0} role="region" aria-labelledby="t-dias">
        <table>
          <thead><tr>{['Día', 'Promedio', 'Frente a lo habitual', 'Pico', 'Mayor caída en 10 s', 'Con datos'].map((t) => <th key={t} scope="col">{t}</th>)}</tr></thead>
          <tbody>
            {filas.map(({ d, f, k, c, x, parcial }) => (
              <tr key={d}>
                <th scope="row"><button className="enlace" onClick={() => onExplorar(f)}>{diaConSemana(d)}</button></th>
                {k ? <>
                  <td>{numero(k.promedio)}</td>
                  <td><b className={x && x.proporcion <= -0.2 ? 'alerta' : ''}>{x ? porcentaje(x.proporcion) : '—'}</b></td>
                  <td>{numero(k.maximo.v)}<small>{hora(k.maximo.t)}</small></td>
                  <td>{k.caida ? <>{numero(k.caida.delta)}<small>{hora(k.caida.t0)}</small></> : '—'}</td>
                </> : <td colSpan={4} className="tenue">Sin lecturas en esta franja</td>}
                <td>{duracion(c.observado)}{parcial && k && <small>hasta las {hora(serie.t[serie.t.length - 1], false)}</small>}</td>
              </tr>
            ))}
            {!filas.length && <tr><td colSpan={6} className="tenue">Corrige el periodo para ver los días.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Metodo({ serie }: { serie: Serie }) {
  const c = useMemo(() => cobertura(serie, filtroCompleto(serie)), [serie]);
  const cortos = c.faltantes.filter((r) => r.t1 - r.t0 < 2 * 3600);
  return (
    <section className="vista metodo" aria-labelledby="t-metodo">
      <h2 id="t-metodo">Qué nos dice cada métrica</h2>
      <dl>
        {(['promedio', 'pico', 'habitual', 'episodio', 'cobertura'] as const).map((k) => (
          <div key={k}><dt>{DEFINICIONES[k].nombre}</dt><dd>{DEFINICIONES[k].dice}<small>{DEFINICIONES[k].calculo}</small></dd></div>
        ))}
        <div><dt>Cambio por hora</dt><dd>A qué hora suben y bajan más las tiendas visibles.<small>Diferencia entre la lectura al empezar y al terminar cada hora; mediana de los días elegidos. Es un cambio neto: si entran 10 y salen 8, cuenta 2.</small></dd></div>
      </dl>
      <h2>Qué no pueden decir los datos</h2>
      <ul>
        <li>Qué porcentaje de las tiendas estuvo disponible: falta el total esperado.</li>
        <li>Qué ciudad, categoría o tienda cambió: solo hay un conteo agregado.</li>
        <li>Por qué ocurrió un episodio. Los datos señalan cuándo mirar, no la causa.</li>
      </ul>
      <h2>Lecturas que faltan</h2>
      <p>Cada noche se interrumpen entre las 00:06 y las 06:11, y la serie arranca y termina cerca de cero en esos bordes. Por eso el mínimo no aparece como métrica. Además hay {cortos.length} huecos más cortos:</p>
      <ul className="huecos">{cortos.map((r) => <li key={r.t0}>{momento(r.t0)}<small>{duracion(r.t1 - r.t0)}</small></li>)}</ul>
    </section>
  );
}
