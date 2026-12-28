import { FRANJA, habitual, mayoresCambios, perfilPorDia, type Cambio, type Punto } from './indicadores';
import { filtroAlrededor, filtroCompleto, indiceDesde, ventanas, type Filtro, type Serie } from './serie';
import { DIA, inicioDia } from './tiempo';

// Reglas fijas y explicadas en la vista Método. Señalan lecturas llamativas, no causas.
export const REGLAS = {
  caidaMinima: 80_000,   // bajada en 10 s que se considera brusca
  unirCaidas: 15 * 60,   // caídas más cercanas que esto son un mismo grupo
  proporcionBaja: 0.8,   // por debajo del 80 % de lo habitual
  recuperado: 0.95,      // vuelve al 95 % de lo habitual
  minimoHabitual: 1_000_000,
  duracionMinima: 30 * 60,
};

export interface Caida { tipo: 'caida'; id: string; t0: number; t1: number; peor: Cambio; pasos: number }
export interface Episodio {
  tipo: 'bajo'; id: string; t0: number; t1: number;
  media: number; habitual: number; desviacion: number;
  fondo: Punto;
  /** El episodio termina porque faltan lecturas, no porque la cifra se recuperara. */
  cortado: boolean;
  /** Inicio de la primera franja posterior con el 95 % de lo habitual, si hay lecturas continuas hasta ella. */
  recupera: number | null;
}
export type Anomalia = Caida | Episodio;

function detectarCaidas(s: Serie): Caida[] {
  const salida: Caida[] = [];
  const bruscas = mayoresCambios(s, filtroCompleto(s), -1, Infinity)
    .filter((c) => -c.delta >= REGLAS.caidaMinima)
    .sort((a, b) => a.t0 - b.t0);
  for (const c of bruscas) {
    const u = salida[salida.length - 1];
    if (u && c.t0 - u.t1 <= REGLAS.unirCaidas) {
      u.t1 = c.t1;
      u.pasos++;
      if (c.delta < u.peor.delta) u.peor = c;
    } else salida.push({ tipo: 'caida', id: `c${c.t0}`, t0: c.t0, t1: c.t1, peor: c, pasos: 1 });
  }
  return salida.sort((a, b) => a.peor.delta - b.peor.delta);
}

/** Tramos bajos sostenidos. Solo usa franjas con todas sus lecturas; un hueco interrumpe el episodio. */
function detectarEpisodios(s: Serie): Episodio[] {
  const salida: Episodio[] = [];
  const perfil = perfilPorDia(s, FRANJA);
  for (const dia of s.dias) {
    const propio = perfil.get(dia)!;
    const ref = habitual(perfil, dia);
    const d0 = inicioDia(dia);
    let ini = -1;
    for (let k = 0; k <= propio.length; k++) {
      // Con NaN (franja incompleta) la comparación es falsa y el tramo se corta.
      const bajo = k < propio.length && ref[k] >= REGLAS.minimoHabitual && propio[k] < ref[k] * REGLAS.proporcionBaja;
      if (bajo && ini < 0) ini = k;
      if (bajo || ini < 0) continue;
      if ((k - ini) * FRANJA >= REGLAS.duracionMinima) {
        const prom = (p: Float64Array) => p.slice(ini, k).reduce((a, b) => a + b, 0) / (k - ini);
        const media = prom(propio), base = prom(ref);
        const t0 = d0 + ini * FRANJA, t1 = d0 + k * FRANJA;
        let fondo: Punto = { t: t0, v: Infinity };
        for (let i = indiceDesde(s.t, t0); s.t[i] < t1; i++) if (s.v[i] < fondo.v) fondo = { t: s.t[i], v: s.v[i] };
        const cortado = k < DIA / FRANJA && Number.isNaN(propio[k]);
        let recupera: number | null = null;
        for (let j = k; j < propio.length && !Number.isNaN(propio[j]) && !Number.isNaN(ref[j]); j++) {
          if (propio[j] >= ref[j] * REGLAS.recuperado) { recupera = d0 + j * FRANJA; break; }
        }
        salida.push({ tipo: 'bajo', id: `b${t0}`, t0, t1, media, habitual: base, desviacion: media / base - 1, fondo, cortado, recupera });
      }
      ini = -1;
    }
  }
  // Primero la mayor brecha promedio en número de tiendas visibles.
  return salida.sort((a, b) => b.habitual - b.media - (a.habitual - a.media));
}

export const detectarAnomalias = (s: Serie): Anomalia[] => [...detectarEpisodios(s), ...detectarCaidas(s)];

export const anomaliasEn = (xs: Anomalia[], f: Filtro) => {
  const vs = ventanas(f);
  return xs.filter((a) => vs.some((r) => a.t0 < r.t1 && a.t1 > r.t0));
};

/** Segundos de los episodios que caen dentro del filtro. */
export const tiempoBajo = (xs: Episodio[], f: Filtro) =>
  xs.reduce((n, e) => n + ventanas(f).reduce((m, r) => m + Math.max(0, Math.min(e.t1, r.t1) - Math.max(e.t0, r.t0)), 0), 0);

export const filtroDeAnomalia = (a: Anomalia): Filtro =>
  filtroAlrededor(a.t0, a.t1 - 1, a.tipo === 'caida' ? 15 : 60);
