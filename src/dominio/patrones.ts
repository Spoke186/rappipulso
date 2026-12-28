import { FRANJA, habitual } from './indicadores';
import { errorDeFiltro, indiceDesde, type Filtro, type Serie } from './serie';
import { DIA, inicioDia, minutos } from './tiempo';

/** Horas con captura, en el orden en que transcurre la jornada: de las 06:11 a las 00:06. */
export const HORAS = Array.from({ length: 18 }, (_, i) => i + 6);
const POR_HORA = 3600 / FRANJA;

export interface Celda { dia: string; hora: number; proporcion: number; media: number; habitual: number; franjas: number }

/** Desviación frente a lo habitual para cada día y hora. null si la hora no tiene franjas completas comparables. */
export function matriz(perfil: Map<string, Float64Array>): Map<string, (Celda | null)[]> {
  const salida = new Map<string, (Celda | null)[]>();
  for (const [dia, propio] of perfil) {
    const ref = habitual(perfil, dia);
    salida.set(dia, HORAS.map((hora) => {
      let suma = 0, base = 0, n = 0;
      for (let k = hora * POR_HORA; k < (hora + 1) * POR_HORA; k++) {
        if (Number.isNaN(propio[k]) || Number.isNaN(ref[k])) continue;
        suma += propio[k];
        base += ref[k];
        n++;
      }
      return n && base > 0 ? { dia, hora, proporcion: suma / base - 1, media: suma / n, habitual: base / n, franjas: n } : null;
    }));
  }
  return salida;
}

export const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b), m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

export interface Paso { hora: number; neto: number; dias: number }

/**
 * Cambio neto de tiendas visibles entre el inicio y el final de cada hora: mediana de los días del filtro.
 * Es la diferencia entre dos lecturas, no un conteo de tiendas que abren o cierran.
 */
export function ritmo(s: Serie, f: Filtro): Paso[] {
  if (errorDeFiltro(f)) return [];
  const dias = s.dias.filter((d) => d >= f.desde && d <= f.hasta);
  const desde = minutos(f.horaDesde), hasta = minutos(f.horaHasta);
  const leer = (t: number) => { const i = indiceDesde(s.t, t); return s.t[i] === t ? i : -1; };
  return HORAS.filter((h) => desde <= h * 60 && hasta >= h * 60 + 59).flatMap((hora) => {
    const netos: number[] = [];
    for (const d of dias) {
      const t0 = inicioDia(d) + hora * 3600, t1 = t0 + 3600;
      // La captura empieza a las 06:11: esa hora usa la primera lectura. Los minutos tras la
      // medianoche se omiten, porque 6 minutos no se comparan con horas completas.
      const a = hora === 6 ? indiceDesde(s.t, t0) : leer(t0);
      const b = leer(t1);
      if (a < 0 || b < 0 || s.t[a] >= t1 || s.t[b] <= s.t[a]) continue;
      netos.push(s.v[b] - s.v[a]);
    }
    return netos.length ? [{ hora, neto: mediana(netos), dias: netos.length }] : [];
  });
}

/**
 * A qué hora suele caer el pico diario, en segundos del día. Usa el pico de cada día completo:
 * promediar por hora mezclaría días distintos, porque el último termina a las 15:00.
 */
export function horaDelPico(s: Serie): { tipica: number; desde: number; hasta: number } {
  const horas = s.dias.flatMap((d) => {
    const t0 = inicioDia(d), a = indiceDesde(s.t, t0), b = indiceDesde(s.t, t0 + DIA);
    if (b <= a || s.t[b - 1] - t0 < 20 * 3600) return [];
    let m = a;
    for (let i = a; i < b; i++) if (s.v[i] > s.v[m]) m = i;
    return [s.t[m] - t0];
  });
  return { tipica: mediana(horas), desde: Math.min(...horas), hasta: Math.max(...horas) };
}

/** Mediana de todos los días por franja; NaN con menos de 3 días. */
export function diaTipico(perfil: Map<string, Float64Array>): Float64Array {
  const todos = [...perfil.values()];
  return Float64Array.from({ length: DIA / FRANJA }, (_, k) => {
    const xs = todos.map((p) => p[k]).filter((x) => !Number.isNaN(x));
    return xs.length >= 3 ? mediana(xs) : NaN;
  });
}

