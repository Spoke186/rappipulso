import { PASO, seleccion, sinDatos, ventanas, type Filtro, type Rango, type Serie } from './serie';
import { DIA, fechaDe, minutos, segundoDelDia } from './tiempo';

export interface Punto { t: number; v: number }
/** Cambio entre dos muestras separadas exactamente 10 s. */
export interface Cambio { t0: number; t1: number; de: number; a: number; delta: number }

export interface Indicadores {
  muestras: number;
  promedio: number;
  maximo: Punto & { veces: number };
  minimo: Punto & { veces: number };
  caida: Cambio | null;
}

/** null cuando el filtro no tiene muestras. */
export function indicadores(s: Serie, f: Filtro): Indicadores | null {
  let n = 0, suma = 0, caida: Cambio | null = null;
  let max = { t: 0, v: -Infinity, veces: 0 };
  let min = { t: 0, v: Infinity, veces: 0 };
  for (const [a, b] of seleccion(s, f)) {
    for (let i = a; i < b; i++) {
      const t = s.t[i], v = s.v[i];
      n++;
      suma += v;
      if (v > max.v) max = { t, v, veces: 1 }; else if (v === max.v) max.veces++;
      if (v < min.v) min = { t, v, veces: 1 }; else if (v === min.v) min.veces++;
      if (i > a && t - s.t[i - 1] === PASO) {
        const delta = v - s.v[i - 1];
        if (delta < 0 && (!caida || delta < caida.delta)) {
          caida = { t0: s.t[i - 1], t1: t, de: s.v[i - 1], a: v, delta };
        }
      }
    }
  }
  return n ? { muestras: n, promedio: suma / n, maximo: max, minimo: min, caida } : null;
}

/** Los mayores cambios entre muestras consecutivas. signo -1 = caídas, 1 = subidas. */
export function mayoresCambios(s: Serie, f: Filtro, signo: 1 | -1, cantidad: number): Cambio[] {
  const todos: Cambio[] = [];
  for (const [a, b] of seleccion(s, f)) {
    for (let i = a + 1; i < b; i++) {
      const delta = s.v[i] - s.v[i - 1];
      if (s.t[i] - s.t[i - 1] === PASO && delta * signo > 0) {
        todos.push({ t0: s.t[i - 1], t1: s.t[i], de: s.v[i - 1], a: s.v[i], delta });
      }
    }
  }
  return todos.sort((x, y) => (y.delta - x.delta) * signo || x.t0 - y.t0).slice(0, cantidad);
}

export interface Cobertura {
  muestras: number;
  observado: number; // segundos con muestra
  pedido: number;    // segundos que abarca el filtro
  faltantes: Rango[];
}
export function cobertura(s: Serie, f: Filtro): Cobertura {
  const muestras = seleccion(s, f).reduce((n, [a, b]) => n + b - a, 0);
  const pedido = ventanas(f).reduce((n, r) => n + r.t1 - r.t0, 0);
  return { muestras, observado: muestras * PASO, pedido, faltantes: sinDatos(s, f) };
}

/** Promedio de cada fecha usando solo los instantes del día que todas tienen. null si no comparten ninguno. */
export function promedioEnHorasComunes(s: Serie, filtros: Filtro[]) {
  const veces = new Map<number, number>();
  for (const f of filtros) {
    for (const [a, b] of seleccion(s, f)) {
      for (let i = a; i < b; i++) {
        const k = segundoDelDia(s.t[i]);
        veces.set(k, (veces.get(k) ?? 0) + 1);
      }
    }
  }
  const comunes = [...veces.values()].filter((n) => n === filtros.length).length;
  if (!comunes) return null;
  const promedios = filtros.map((f) => {
    let suma = 0;
    for (const [a, b] of seleccion(s, f)) {
      for (let i = a; i < b; i++) if (veces.get(segundoDelDia(s.t[i])) === filtros.length) suma += s.v[i];
    }
    return suma / comunes;
  });
  return { promedios, segundos: comunes * PASO };
}

// ---------- Agregación para el gráfico ----------

export interface Cubeta { t0: number; t1: number; tMedio: number; media: number; min: number; max: number; n: number; corte: boolean }

const TAMANOS = [10, 30, 60, 120, 300, 600, 1200, 1800, 3600];
export function tamanoCubeta(segundos: number, maxPuntos = 800): number {
  return TAMANOS.find((x) => segundos / x <= maxPuntos) ?? 3600;
}

/** Agrupa muestras. 'corte' indica que antes de esta cubeta faltan datos y la línea se interrumpe. */
export function agrupar(s: Serie, f: Filtro, tam: number): Cubeta[] {
  const salida: Cubeta[] = [];
  for (const [a, b] of seleccion(s, f)) {
    let actual: Cubeta | null = null;
    let sumaT = 0;
    let sumaV = 0;
    const cerrar = () => {
      if (!actual) return;
      actual.media = sumaV / actual.n;
      actual.tMedio = sumaT / actual.n;
      salida.push(actual);
    };
    for (let i = a; i < b; i++) {
      const t = s.t[i], v = s.v[i], ini = Math.floor(t / tam) * tam;
      const hueco = i === a || t - s.t[i - 1] !== PASO;
      if (!actual || actual.t0 !== ini || hueco) {
        cerrar();
        actual = { t0: ini, t1: ini + tam, tMedio: t, media: v, min: v, max: v, n: 0, corte: hueco };
        sumaT = sumaV = 0;
      }
      actual.n++;
      sumaT += t;
      sumaV += v;
      if (v < actual.min) actual.min = v;
      if (v > actual.max) actual.max = v;
    }
    cerrar();
  }
  return salida;
}

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
};

/** Media por día y franja horaria: base común para "lo habitual". Una franja con lecturas faltantes no cuenta. */
export function perfilPorDia(s: Serie, tam: number): Map<string, Float64Array> {
  const nf = DIA / tam;
  const perfil = new Map<string, Float64Array>();
  const cuentas = new Map<string, Float64Array>();
  for (const d of s.dias) { perfil.set(d, new Float64Array(nf)); cuentas.set(d, new Float64Array(nf)); }
  for (let i = 0; i < s.t.length; i++) {
    const d = fechaDe(s.t[i]);
    const k = Math.floor(segundoDelDia(s.t[i]) / tam);
    perfil.get(d)![k] += s.v[i];
    cuentas.get(d)![k]++;
  }
  for (const d of s.dias) {
    const c = cuentas.get(d)!;
    const p = perfil.get(d)!;
    for (let k = 0; k < nf; k++) p[k] = c[k] === tam / PASO ? p[k] / c[k] : NaN;
  }
  return perfil;
}

/** Mediana de los otros días en la misma franja. NaN si hay menos de 3 días comparables. */
export function habitual(perfil: Map<string, Float64Array>, fecha: string): Float64Array {
  const otros = [...perfil].filter(([d]) => d !== fecha).map(([, p]) => p);
  return Float64Array.from({ length: otros[0]?.length ?? 0 }, (_, k) => {
    const xs = otros.map((p) => p[k]).filter((x) => !Number.isNaN(x));
    return xs.length >= 3 ? mediana(xs) : NaN;
  });
}

export const FRANJA = 300; // franjas de 5 min para comparar con otros días

export interface Desviacion { proporcion: number; media: number; habitual: number; segundos: number }

/** Diferencia relativa entre lo observado y lo habitual, en las franjas completas del filtro. */
export function desviacion(perfil: Map<string, Float64Array>, f: Filtro): Desviacion | null {
  let suma = 0, ref = 0, n = 0;
  for (const [dia, propio] of perfil) {
    if (dia < f.desde || dia > f.hasta) continue;
    const h = habitual(perfil, dia);
    const a = Math.ceil((minutos(f.horaDesde) * 60) / FRANJA);
    const b = Math.floor(((minutos(f.horaHasta) + 1) * 60) / FRANJA);
    for (let k = a; k < b; k++) {
      if (Number.isNaN(propio[k]) || Number.isNaN(h[k])) continue;
      suma += propio[k];
      ref += h[k];
      n++;
    }
  }
  return n && ref > 0 ? { proporcion: suma / ref - 1, media: suma / n, habitual: ref / n, segundos: n * FRANJA } : null;
}
