// Los instantes se guardan como segundos de "reloj de pared" en Colombia.
// Así ningún cálculo depende de la zona horaria del navegador.
export const DIA = 86_400;
const DESFASE_COLOMBIA = -5 * 3600;

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const p2 = (n: number) => String(n).padStart(2, '0');

export const desdeISO = (iso: string) => Date.parse(iso) / 1000 + DESFASE_COLOMBIA;
export const inicioDia = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`) / 1000;
export const fechaDe = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
export const segundoDelDia = (t: number) => ((t % DIA) + DIA) % DIA;
export const diaSemana = (fecha: string) => new Date(inicioDia(fecha) * 1000).getUTCDay();

/** Minutos desde medianoche. '16:01' -> 961 */
export const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
export const hhmm = (min: number) => `${p2(Math.floor(min / 60))}:${p2(Math.floor(min % 60))}`;

export function hora(t: number, segundos = true): string {
  const s = segundoDelDia(t);
  const base = `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}`;
  return segundos ? `${base}:${p2(s % 60)}` : base;
}

export function diaCorto(fecha: string): string {
  const d = new Date(inicioDia(fecha) * 1000);
  return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const diaLargo = (fecha: string) => `${Number(fecha.slice(8))} de ${MESES_LARGOS[Number(fecha.slice(5, 7)) - 1]}`;
export const diaConSemana = (fecha: string) =>
  `${DIAS[diaSemana(fecha)].slice(0, 3)} ${diaCorto(fecha)}`;
export const momento = (t: number) => `${diaCorto(fechaDe(t))}, ${hora(t)}`;

export function duracion(seg: number, soloHoras = false): string {
  if (soloHoras && seg >= 36_000) return `${Math.round(seg / 3600)} h`;
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = Math.round(seg % 60);
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  if (m) return s ? `${m} min ${s} s` : `${m} min`;
  return `${s} s`;
}

const entero = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export const numero = (n: number) => entero.format(Math.round(n)).replace('-', '\u2212');
/** -0.597 -> "−59,7 %" */
export const porcentaje = (p: number, decimales = 1, signo = true) => {
  const x = (Math.abs(p) * 100).toLocaleString('es-CO', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
  return `${signo && p < 0 ? '\u2212' : signo && p > 0 ? '+' : ''}${x} %`;
};
/** 6198472 -> "6,20 M": siempre dos decimales, para comparar cifras entre sí. */
export const cifra = (n: number) => (Math.abs(n) >= 1e6
  ? `${(n / 1e6).toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M` : compacto(n, 0));
export function compacto(n: number, decimales = 2): string {
  const f = (x: number) => x.toLocaleString('es-CO', { maximumFractionDigits: decimales });
  if (Math.abs(n) >= 1e6) return `${f(n / 1e6)} M`;
  if (Math.abs(n) >= 1e3) return `${f(n / 1e3)} mil`;
  return f(n);
}
