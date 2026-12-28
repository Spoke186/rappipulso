import { describe, expect, it } from 'vitest';
import { serie } from './datos';
import { leerHora } from '../src/componentes/Periodo';
import { detectarAnomalias, tiempoBajo, type Episodio } from '../src/dominio/anomalias';
import { FRANJA, agrupar, cobertura, desviacion, indicadores, perfilPorDia, promedioEnHorasComunes } from '../src/dominio/indicadores';
import { filtroCompleto, sinDatos, type Filtro } from '../src/dominio/serie';
import { HORAS, horaDelPico, matriz, ritmo } from '../src/dominio/patrones';
import { hhmm, inicioDia, momento, porcentaje } from '../src/dominio/tiempo';

const todo = filtroCompleto(serie);
const dia = (d: string, a = '00:00', b = '23:59'): Filtro => ({ desde: d, hasta: d, horaDesde: a, horaHasta: b });

describe('histórico completo', () => {
  it('conserva los conteos verificados', () => {
    expect([serie.archivos, serie.muestras, serie.t.length]).toEqual([201, 69128, 67141]);
    expect(momento(serie.t[0])).toBe('1 feb, 06:11:20');
    expect(momento(serie.t[serie.t.length - 1])).toBe('11 feb, 15:00:00');
  });
  it('máximo de 6.198.472 el 6 feb a las 16:01:10', () => {
    const k = indicadores(serie, todo)!;
    expect(k.maximo).toMatchObject({ v: 6198472, veces: 1 });
    expect(momento(k.maximo.t)).toBe('6 feb, 16:01:10');
  });
  it('mayor bajada de 4.552.738 a 4.366.257 el 9 feb 20:45:40–50', () => {
    const c = indicadores(serie, todo)!.caida!;
    expect([c.de, c.a, c.delta]).toEqual([4552738, 4366257, -186481]);
    expect([momento(c.t0), momento(c.t1)]).toEqual(['9 feb, 20:45:40', '9 feb, 20:45:50']);
  });
});

describe('filtros y huecos', () => {
  it('sin muestras devuelve null, no cero', () => {
    expect(indicadores(serie, dia('2026-02-05', '02:00', '03:00'))).toBeNull();
    expect(indicadores(serie, { ...todo, desde: '2026-02-09', hasta: '2026-02-03' })).toBeNull();
  });
  it('la hora final incluye su minuto completo', () => {
    expect(indicadores(serie, dia('2026-02-06', '16:01', '16:01'))!.muestras).toBe(6);
  });
  it('localiza el hueco del 8 de febrero', () => {
    const [h, ...resto] = sinDatos(serie, dia('2026-02-08', '18:00', '20:59'));
    expect(resto).toHaveLength(0);
    expect([momento(h.t0), momento(h.t1)]).toEqual(['8 feb, 19:00:10', '8 feb, 19:59:40']);
  });
  it('lo observado más lo faltante cubre todo el periodo', () => {
    const c = cobertura(serie, todo);
    expect(c.pedido).toBe(11 * 86400);
    expect(c.observado + c.faltantes.reduce((n, r) => n + r.t1 - r.t0, 0)).toBe(c.pedido);
    // 17 huecos internos más los dos extremos del histórico.
    expect(c.faltantes).toHaveLength(19);
  });
  it('no calcula una caída a través de un hueco', () => {
    const c = indicadores(serie, dia('2026-02-02', '00:00', '06:12'))!.caida!;
    expect(c.t1 - c.t0).toBe(10);
  });
  it('la agregación no pierde muestras, conserva extremos y corta en los huecos', () => {
    const cs = agrupar(serie, todo, 1200);
    expect(cs.reduce((n, c) => n + c.n, 0)).toBe(67141);
    expect(Math.max(...cs.map((c) => c.max))).toBe(6198472);
    expect(cs.filter((c) => c.corte)).toHaveLength(18);
  });
});

it('detecta el tramo bajo del 10 de febrero y la caída del 9', () => {
  const xs = detectarAnomalias(serie);
  const bajo = xs.find((a) => a.tipo === 'bajo')!;
  expect([momento(bajo.t0), momento(bajo.t1)]).toEqual(['10 feb, 15:25:00', '10 feb, 16:40:00']);
  const caida = xs.find((a) => a.tipo === 'caida')!;
  expect(caida.tipo === 'caida' && caida.peor.delta).toBe(-186481);
});

describe('lo habitual', () => {
  const xs = detectarAnomalias(serie).filter((a): a is Episodio => a.tipo === 'bajo');
  it('mide la brecha del 10 de febrero: 2.258.177 frente a 5.598.959, −59,7 %', () => {
    expect([Math.round(xs[0].media), Math.round(xs[0].habitual)]).toEqual([2258177, 5598959]);
    expect(porcentaje(xs[0].desviacion)).toBe('−59,7 %');
    expect(momento(xs[0].recupera!)).toBe('10 feb, 16:40:00');
  });
  it('un hueco corta el episodio del 8 de febrero en vez de alargarlo', () => {
    const e = xs.find((x) => momento(x.t0) === '8 feb, 18:25:00')!;
    expect([momento(e.t1), e.cortado, e.recupera]).toEqual(['8 feb, 19:00:00', true, null]);
  });
  it('las franjas con lecturas faltantes no cuentan', () => {
    const p = perfilPorDia(serie, FRANJA).get('2026-02-08')!;
    expect(p[19 * 12]).toBeNaN(); // 19:00 a 19:05 tiene 1 lectura de 30
    expect(p[18 * 12]).toBeGreaterThan(0);
  });
  it('compara cada día con los demás', () => {
    const p = perfilPorDia(serie, FRANJA);
    expect(porcentaje(desviacion(p, dia('2026-02-02'))!.proporcion)).toBe('−23,7 %');
    expect(desviacion(p, dia('2026-02-05', '02:00', '03:00'))).toBeNull();
  });
  it('el tiempo bajo lo habitual se recorta al filtro', () => {
    expect(tiempoBajo(xs, dia('2026-02-10', '16:00', '16:09'))).toBe(600);
  });
});

it('compara solo los instantes que ambos días tienen', () => {
  const r = promedioEnHorasComunes(serie, [dia('2026-02-06'), dia('2026-02-11')])!;
  expect(r.segundos / 10).toBe(3190);
  expect(r.promedios.map(Math.round)).toEqual([2536102, 2479368]);
});

describe('patrones por hora', () => {
  const perfil = perfilPorDia(serie, FRANJA);
  const todo = { desde: '2026-02-01', hasta: '2026-02-11', horaDesde: '00:00', horaHasta: '23:59' };
  it('el mapa ubica el episodio del 10 y deja vacías las horas sin lecturas', () => {
    const m = matriz(perfil);
    expect(porcentaje(m.get('2026-02-10')![HORAS.indexOf(16)]!.proporcion, 0)).toBe('−40 %');
    expect(m.get('2026-02-08')![HORAS.indexOf(19)]).toBeNull();
    expect(m.get('2026-02-11')![HORAS.indexOf(15)]).toBeNull();
  });
  it('las mayores subida y bajada son a las 9 y a las 23', () => {
    const p = ritmo(serie, todo).sort((a, b) => b.neto - a.neto);
    expect([p[0].hora, p[p.length - 1].hora, p.length]).toEqual([9, 23, 18]);
  });
  it('el cambio de un día es la resta de dos lecturas', () => {
    const f = dia('2026-02-10');
    const p = ritmo(serie, f).find((x) => x.hora === 9)!;
    const leer = (h: number) => serie.v[serie.t.indexOf(inicioDia('2026-02-10') + h * 3600)];
    expect(p.neto).toBe(leer(10) - leer(9));
  });
  it('el pico diario suele caer cerca de las 16:00, sin contar el día incompleto', () => {
    const p = horaDelPico(serie);
    expect([p.tipica, p.desde, p.hasta].map((x) => hhmm(Math.floor(x / 60)))).toEqual(['15:47', '15:18', '17:01']);
  });
  it('solo cuenta horas completas dentro de la franja', () => {
    expect(ritmo(serie, dia('2026-02-10', '14:25', '17:39')).map((x) => x.hora)).toEqual([15, 16]);
  });
});

it('las horas escritas se leen en formato de 24 horas', () => {
  expect(['8', '8:30', '0830', '23:59', '24:00', '8:75', ''].map(leerHora)).toEqual(['08:00', '08:30', '08:30', '23:59', null, null, null]);
});
