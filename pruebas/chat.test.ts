import { describe, expect, it } from 'vitest';
import { serie } from './datos';
import { validarConsulta, type Consulta, type Contexto } from '../compartido/consulta';
import { detectarAnomalias } from '../src/dominio/anomalias';
import { clasificar } from '../src/dominio/clasificador';
import { ejecutar } from '../src/dominio/ejecutor';
import { filtroCompleto } from '../src/dominio/serie';

const todo = filtroCompleto(serie);
const anomalias = detectarAnomalias(serie);
const libre: Contexto = { filtro: todo, anterior: null, instanteAnterior: null };
const F = (d: number) => `2026-02-${String(d).padStart(2, '0')}`;

/** Conversación completa: arrastra filtro, consulta e instante como la interfaz. */
function hablar(...preguntas: string[]) {
  let ctx = libre;
  let ultimo!: { c: Consulta; r: ReturnType<typeof ejecutar> };
  for (const p of preguntas) {
    const c = clasificar(p, ctx, serie.dias);
    expect(validarConsulta(c), `contrato: ${p}`).not.toBeNull();
    const r = ejecutar(c, serie, ctx.filtro, anomalias);
    ctx = {
      filtro: r.filtro ?? ctx.filtro,
      anterior: r.estado === 'rechazo' ? ctx.anterior : c,
      instanteAnterior: r.instante !== null ? new Date(r.instante * 1000).toISOString().slice(0, 19) : ctx.instanteAnterior,
    };
    ultimo = { c, r };
  }
  return ultimo;
}

describe('clasificador local', () => {
  const casos: [string, Partial<Consulta>][] = [
    ['¿Cuál fue el máximo?', { intencion: 'maximo', desde: null }],
    ['cual fue el pico historico', { intencion: 'maximo', desde: F(1), hasta: F(11) }],
    ['¿Cuándo hubo más tiendas visibles?', { intencion: 'maximo' }],
    ['¿Cuál fue el punto más bajo el 7 de febrero?', { intencion: 'minimo', desde: F(7), hasta: F(7) }],
    ['promedio del 3 al 5 de febrero', { intencion: 'promedio', desde: F(3), hasta: F(5) }],
    ['promedio entre el 3 y el 5', { intencion: 'promedio', desde: F(3), hasta: F(5) }],
    ['promedio del 6 de febrero entre las 8 y las 10 am', { intencion: 'promedio', desde: F(6), horaDesde: '08:00', horaHasta: '10:00' }],
    ['máximo el 6 feb de 3 a 5 pm', { intencion: 'maximo', desde: F(6), horaDesde: '15:00', horaHasta: '17:00' }],
    ['promedio el viernes por la tarde', { intencion: 'promedio', desde: F(6), hasta: F(6), horaDesde: '12:00', horaHasta: '18:59' }],
    ['¿Cuáles fueron las 5 mayores caídas?', { intencion: 'caidas', cantidad: 5 }],
    ['top 3 caídas del 9 de febrero', { intencion: 'caidas', cantidad: 3, desde: F(9), hasta: F(9) }],
    ['¿Cuándo se desplomó más?', { intencion: 'caidas', cantidad: 1 }],
    ['mayor subida del 10/02', { intencion: 'subidas', desde: F(10) }],
    ['¿Qué huecos hay en los datos?', { intencion: 'cobertura' }],
    ['¿Cuántas muestras hay el 8 de febrero?', { intencion: 'cobertura', desde: F(8) }],
    ['Compara el 6 y el 7 de febrero', { intencion: 'comparar', fechas: [F(6), F(7)], metrica: 'promedio' }],
    ['máximo del 6 vs 9 de febrero', { intencion: 'comparar', fechas: [F(6), F(9)], metrica: 'maximo' }],
    ['diferencia entre el 2 y el 9', { intencion: 'comparar', fechas: [F(2), F(9)] }],
    ['compara los lunes', { intencion: 'comparar', fechas: [F(2), F(9)] }],
    ['¿Qué día tuvo mejor promedio?', { intencion: 'comparar', fechas: [], metrica: 'promedio' }],
    ['¿Cómo estuvo el 10 de febrero?', { intencion: 'resumen', desde: F(10), hasta: F(10) }],
    ['¿Qué pasó el martes 10?', { intencion: 'resumen', desde: F(10) }],
    ['¿Cuántas tiendas había el 6 de febrero a las 16:01:10?', { intencion: 'valor', instante: `${F(6)}T16:01:10` }],
    ['cuántas tiendas había el 6 a las 4 de la tarde', { intencion: 'valor', instante: `${F(6)}T16:00:00` }],
    ['¿Cuántas tiendas visibles hay en Cali?', { motivo: 'dimension' }],
    ['máximo por ciudad', { motivo: 'dimension' }],
    ['¿Qué tiendas se cayeron?', { motivo: 'dimension' }],
    ['¿Por qué cayó el 10 de febrero?', { motivo: 'causa' }],
    ['¿Cuál fue el porcentaje de disponibilidad?', { motivo: 'porcentaje' }],
    ['suma todas las tiendas del día 6', { motivo: 'suma' }],
    ['¿Cuántas habrá mañana?', { motivo: 'pronostico' }],
    ['¿Cuántos pedidos hubo?', { motivo: 'otra_metrica' }],
    ['¿Cómo vamos hoy?', { motivo: 'fecha_relativa' }],
    ['¿Cómo estuvo el lunes?', { motivo: 'fecha_ambigua' }],
    ['¿Cuántas había a las 16:01?', { motivo: 'falta_momento' }],
    ['promedio de la primera semana', { motivo: 'periodo_no_claro' }],
    ['compara fin de semana con entre semana', { motivo: 'periodo_no_claro' }],
    ['promedio de los últimos 3 días', { motivo: 'periodo_no_claro' }],
    ['máximo del 31 de febrero', { motivo: 'periodo_no_claro' }],
    ['máximo y mínimo del 7', { intencion: 'resumen', desde: F(7), hasta: F(7) }],
    ['variación entre el 3 y el 4', { intencion: 'comparar', fechas: [F(3), F(4)] }],
    ['¿Desde cuándo hay datos?', { intencion: 'cobertura' }],
    ['¿Qué día fue el peor?', { intencion: 'comparar', fechas: [] }],
    ['¿Qué episodios debo investigar?', { intencion: 'episodios', cantidad: 5 }],
    ['¿Cuánto tardó en recuperarse el 10 de febrero?', { intencion: 'episodios', cantidad: 1, desde: F(10) }],
    ['¿En qué porcentaje bajó el 10 de febrero?', { intencion: 'desviacion', desde: F(10) }],
    ['¿Cómo estuvo el 2 frente a lo habitual?', { intencion: 'desviacion', desde: F(2) }],
    ['¿A qué hora se conectan más tiendas?', { intencion: 'ritmo' }],
    ['¿Cuál es la hora pico?', { intencion: 'ritmo' }],
    ['¿A qué hora fue el máximo?', { intencion: 'maximo' }],
    ['¿Qué significa «habitual»?', { intencion: 'explicar', concepto: 'habitual' }],
    ['¿Cómo se calcula la cobertura?', { intencion: 'explicar', concepto: 'cobertura' }],
    ['asdf', { motivo: 'no_entendida' }],
  ];
  it.each(casos)('%s', (p, esperado) => {
    const c = clasificar(p, libre, serie.dias);
    expect(validarConsulta(c)).not.toBeNull();
    for (const [k, v] of Object.entries(esperado)) if (v !== undefined) expect(c[k as keyof Consulta], k).toEqual(v);
  });
});

describe('respuestas', () => {
  it('cita cifra, momento y periodo del máximo', () => {
    const { r } = hablar('¿Cuál fue el máximo?');
    expect(r.titulo).toBe('6.198.472');
    expect(r.texto).toContain('6 feb, 16:01:10');
    expect(r.periodo).toContain('1 feb a 11 feb de 2026');
  });
  it('cita la mayor caída', () => {
    const { r } = hablar('¿Cuál fue la mayor caída?');
    expect(r.titulo).toBe('−186.481');
    expect(r.texto).toContain('4.552.738 a 4.366.257');
    expect(r.texto).toContain('20:45:40');
  });
  it('explica la limitación por ciudad sin dar cifras', () => {
    const { r } = hablar('¿Qué ciudad tuvo más tiendas visibles?');
    expect(r.estado).toBe('rechazo');
    expect(r.texto).toContain('No distingue ciudad');
    expect(r.periodo).toBeNull();
  });
  it('distingue sin muestras de cero', () => {
    expect(hablar('promedio del 5 de febrero entre las 2:00 y las 3:00').r.estado).toBe('vacio');
    expect(hablar('¿Cuántas había el 8 de febrero a las 19:30?').r.titulo).toBe('No hay lectura en ese momento');
  });
  it('rechaza fechas fuera del histórico', () => {
    expect(hablar('máximo del 20 de febrero').r.titulo).toBe('Esa fecha no está en el histórico');
    expect(hablar('promedio de marzo').r.estado).toBe('vacio');
  });
  it('iguala las horas al comparar con un día parcial', () => {
    const { r } = hablar('compara el 6 y el 11 de febrero');
    expect(r.notas[0]).toContain('Comparo solo');
  });
  it('distingue la desviación de la disponibilidad', () => {
    const { r } = hablar('¿Qué pasó el 10 de febrero?', '¿Cuánto tardó en recuperarse y en qué porcentaje bajó?');
    expect(r.titulo).toBe('−59,7 % durante 1 h 15 min');
    expect(r.accion!.filtro).toMatchObject({ desde: F(10), horaDesde: '14:25' });
    expect(hablar('¿Cuál fue el porcentaje de disponibilidad?').r.estado).toBe('rechazo');
  });
  it('cada respuesta con cifras trae su gráfico, y las barras van de 0 a 1', () => {
    const casos: [string, string][] = [
      ['¿Cuál fue el máximo?', 'curva'], ['¿Cuál fue el promedio?', 'curva'], ['¿Cuáles fueron las 5 mayores caídas?', 'curva'],
      ['¿Qué episodios debo investigar?', 'curva'], ['¿Qué pasó el 10 de febrero?', 'curva'], ['Compara el 6 y el 10 de febrero', 'curva'],
      ['¿A qué hora se conectan más tiendas?', 'horas'], ['¿Qué huecos hay en los datos?', 'cobertura'],
    ];
    for (const [q, tipo] of casos) {
      const { r } = hablar(q);
      expect(r.dibujo?.tipo, q).toBe(tipo);
      for (const f of r.filas ?? []) if (f.peso !== undefined) { expect(f.peso, q).toBeGreaterThan(0); expect(f.peso, q).toBeLessThanOrEqual(1); }
    }
    expect(hablar('¿Por qué cayó el 10?').r.dibujo).toBeUndefined();
  });
  it('el tramo marcado en el gráfico es el del episodio', () => {
    const d = hablar('¿Qué pasó el 10 de febrero?').r.dibujo!;
    expect(d.tipo === 'curva' && d.tramo!.map((t) => new Date(t * 1000).toISOString().slice(11, 16))).toEqual(['15:25', '16:40']);
  });
  it('en una franja corta añade el cambio de principio a fin', () => {
    expect(hablar('cuánto bajó el 10 de febrero entre 15:20 y 15:40').r.notas[0]).toMatch(/^En toda la franja pasó de .*15:20:00.* a .*15:40:50/);
  });
  it('señala el tramo bajo del 10 de febrero sin atribuir causa', () => {
    const { r } = hablar('¿Qué pasó el 10 de febrero?');
    expect(r.texto).toContain('entre las 15:25 y las 16:40');
    expect(r.titulo).toContain('59,7 %');
    expect(r.notas[0]).toContain('no dicen la causa');
  });
});

describe('seguimiento', () => {
  it('mantiene la intención y cambia la fecha', () => {
    expect(hablar('¿Cuál fue el máximo el 6 de febrero?', '¿Y el 7?').c).toMatchObject({ intencion: 'maximo', desde: F(7), hasta: F(7) });
  });
  it('mantiene la fecha y cambia la intención', () => {
    const { r } = hablar('¿Cuál fue el máximo el 7 de febrero?', '¿Y el promedio?');
    expect(r.periodo).toContain('7 feb');
  });
  it('mantiene la franja horaria en el seguimiento y la suelta en una pregunta nueva', () => {
    expect(hablar('promedio del 6 de febrero entre las 8 y las 10', '¿y el 7?').r.periodo).toContain('08:00 a 10:00');
    expect(hablar('promedio del 6 de febrero entre las 8 y las 10', 'máximo del 7 de febrero').r.periodo).toContain('todo el día');
  });
  it('resuelve "ese día" con el momento citado', () => {
    expect(hablar('¿Cuál fue el máximo?', '¿Cómo estuvo ese día?').c).toMatchObject({ intencion: 'resumen', desde: F(6), hasta: F(6) });
  });
  it('cambia la métrica de una comparación', () => {
    expect(hablar('Compara el 6 y el 7 de febrero', '¿Y el máximo?').c).toMatchObject({ intencion: 'comparar', fechas: [F(6), F(7)], metrica: 'maximo' });
  });
  it('mantiene la hora al pedir el mismo momento de otro día', () => {
    expect(hablar('¿Cuántas había el 6 de febrero a las 16:01?', '¿y el 7?').c.instante).toBe(`${F(7)}T16:01:00`);
  });
  it('un rechazo no rompe el hilo', () => {
    expect(hablar('¿Cuál fue el máximo el 6 de febrero?', '¿por qué?', '¿y el 7?').c).toMatchObject({ intencion: 'maximo', desde: F(7) });
  });
});
