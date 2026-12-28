import { DIA, desdeISO, diaConSemana, diaCorto, fechaDe, inicioDia, minutos, segundoDelDia } from './tiempo';

export const PASO = 10;

export interface ArchivoSerie {
  metrica: string;
  paso: number;
  archivos: number;
  muestras: number;
  unicas: number;
  tramos: { inicio: string; d: number[] }[];
}

export interface Serie {
  t: Float64Array;
  v: Float64Array;
  dias: string[];
  metrica: string;
  archivos: number;
  muestras: number;
}

/** Fechas inclusivas. La hora final incluye su minuto completo (23:59 = hasta 23:59:59). */
export interface Filtro {
  desde: string;
  hasta: string;
  horaDesde: string;
  horaHasta: string;
}

/** Rango semiabierto [t0, t1). */
export interface Rango { t0: number; t1: number }

export function decodificar(a: ArchivoSerie): Serie {
  const n = a.tramos.reduce((s, x) => s + x.d.length, 0);
  if (n !== a.unicas) throw new Error(`El archivo declara ${a.unicas} instantes y trae ${n}`);
  const t = new Float64Array(n);
  const v = new Float64Array(n);
  let i = 0;
  for (const tramo of a.tramos) {
    const inicio = desdeISO(tramo.inicio);
    let valor = 0;
    tramo.d.forEach((d, k) => {
      valor += d;
      t[i] = inicio + k * a.paso;
      v[i++] = valor;
    });
  }
  const dias: string[] = [];
  for (let d = inicioDia(fechaDe(t[0])); d <= t[n - 1]; d += DIA) dias.push(fechaDe(d));
  return { t, v, dias, metrica: a.metrica, archivos: a.archivos, muestras: a.muestras };
}

export const filtroCompleto = (s: Serie): Filtro => ({
  desde: s.dias[0], hasta: s.dias[s.dias.length - 1], horaDesde: '00:00', horaHasta: '23:59',
});
export const esDiaCompleto = (f: Filtro) => f.horaDesde === '00:00' && f.horaHasta === '23:59';
export const esCompleto = (f: Filtro, s: Serie) =>
  esDiaCompleto(f) && f.desde === s.dias[0] && f.hasta === s.dias[s.dias.length - 1];
export const mismoFiltro = (a: Filtro, b: Filtro) =>
  a.desde === b.desde && a.hasta === b.hasta && a.horaDesde === b.horaDesde && a.horaHasta === b.horaHasta;

export function errorDeFiltro(f: Filtro): string | null {
  if (f.desde > f.hasta) return 'La fecha inicial debe ser anterior o igual a la final.';
  if (f.horaDesde > f.horaHasta) return 'La hora inicial debe ser anterior o igual a la final.';
  return null;
}

/** Ventanas horarias del filtro, una por día. */
export function ventanas(f: Filtro): Rango[] {
  if (errorDeFiltro(f)) return [];
  const salida: Rango[] = [];
  const a = minutos(f.horaDesde) * 60;
  const b = (minutos(f.horaHasta) + 1) * 60;
  for (let d = inicioDia(f.desde); d <= inicioDia(f.hasta); d += DIA) {
    const previa = salida[salida.length - 1];
    if (previa && previa.t1 === d + a) previa.t1 = d + b;
    else salida.push({ t0: d + a, t1: d + b });
  }
  return salida;
}

/** Primer índice con t[i] >= x. */
export function indiceDesde(t: Float64Array, x: number): number {
  let a = 0, b = t.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (t[m] < x) a = m + 1; else b = m;
  }
  return a;
}

/** Tramos de índices [i0, i1) que cumplen el filtro. */
export const seleccion = (s: Serie, f: Filtro): [number, number][] =>
  ventanas(f)
    .map(({ t0, t1 }): [number, number] => [indiceDesde(s.t, t0), indiceDesde(s.t, t1)])
    .filter(([a, b]) => b > a);

/** Todo lo que el filtro pide y el histórico no tiene, incluidos los extremos. */
export function sinDatos(s: Serie, f: Filtro): Rango[] {
  const salida: Rango[] = [];
  for (const { t0, t1 } of ventanas(f)) {
    let esperado = t0;
    for (let i = indiceDesde(s.t, t0); i < s.t.length && s.t[i] < t1; i++) {
      if (s.t[i] > esperado) salida.push({ t0: esperado, t1: s.t[i] });
      esperado = s.t[i] + PASO;
    }
    if (esperado < t1) salida.push({ t0: esperado, t1 });
  }
  return salida;
}

export function describirFiltro(f: Filtro, conAnio = true): string {
  const dias = f.desde === f.hasta ? diaConSemana(f.desde) : `${diaCorto(f.desde)} a ${diaCorto(f.hasta)}`;
  return `${dias}${conAnio ? ` de ${f.hasta.slice(0, 4)}` : ''}, ${esDiaCompleto(f) ? 'todo el día' : `${f.horaDesde} a ${f.horaHasta}`}`;
}

/** Filtro que cubre un rango corto dentro de un mismo día, con margen en minutos. */
export function filtroAlrededor(t0: number, t1: number, margen: number): Filtro {
  const fecha = fechaDe(t0);
  const fin = fechaDe(t1) === fecha ? segundoDelDia(t1) / 60 : 1439;
  const a = Math.max(0, Math.floor(segundoDelDia(t0) / 60) - margen);
  const b = Math.min(1439, Math.floor(fin) + margen);
  const h = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return { desde: fecha, hasta: fecha, horaDesde: h(a), horaHasta: h(b) };
}
