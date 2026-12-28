// Contrato entre quien interpreta la pregunta (modelo o clasificador local) y
// quien calcula. El intérprete solo puede producir esto: nunca cifras ni texto libre.

export const INTENCIONES = [
  'maximo', 'minimo', 'promedio', 'caidas', 'subidas', 'cobertura',
  'comparar', 'resumen', 'valor', 'episodios', 'desviacion', 'ritmo', 'explicar', 'no_soportada',
] as const;
export const METRICAS = ['promedio', 'maximo', 'minimo'] as const;
export const MOTIVOS = [
  'dimension', 'causa', 'porcentaje', 'suma', 'pronostico', 'otra_metrica',
  'fecha_relativa', 'fecha_ambigua', 'periodo_no_claro', 'falta_momento', 'no_entendida',
] as const;

export const CONCEPTOS = ['promedio', 'pico', 'habitual', 'episodio', 'cobertura', 'caida', 'datos'] as const;

export type Concepto = (typeof CONCEPTOS)[number];
export type Intencion = (typeof INTENCIONES)[number];
export type Metrica = (typeof METRICAS)[number];
export type Motivo = (typeof MOTIVOS)[number];

export interface Consulta {
  intencion: Intencion;
  /** null = conservar lo que hay en los filtros activos. */
  desde: string | null;
  hasta: string | null;
  horaDesde: string | null;
  horaHasta: string | null;
  /** Solo comparar. Vacío = todos los días del periodo. */
  fechas: string[];
  metrica: Metrica | null;
  /** Solo valor: 'AAAA-MM-DDTHH:MM:SS' en hora Colombia. */
  instante: string | null;
  /** Solo caidas, subidas y episodios: cuántos listar (1 a 10). */
  cantidad: number | null;
  motivo: Motivo | null;
  /** Solo explicar: qué término del tablero hay que definir. */
  concepto: Concepto | null;
}

export interface Contexto {
  filtro: { desde: string; hasta: string; horaDesde: string; horaHasta: string };
  anterior: Consulta | null;
  /** Momento citado en la respuesta anterior, para "ese día" o "esa hora". */
  instanteAnterior: string | null;
}

export const vacia = (intencion: Intencion): Consulta => ({
  intencion, desde: null, hasta: null, horaDesde: null, horaHasta: null,
  fechas: [], metrica: null, instante: null, cantidad: null, motivo: null, concepto: null,
});

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

export const esFecha = (x: unknown): x is string => {
  if (typeof x !== 'string' || !FECHA.test(x)) return false;
  const d = new Date(`${x}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x;
};
const esHora = (x: unknown): x is string => typeof x === 'string' && HORA.test(x);
const esInstante = (x: unknown): x is string =>
  typeof x === 'string' && INSTANTE.test(x) && esFecha(x.slice(0, 10));
const nuloO = (x: unknown, f: (x: unknown) => boolean) => x === null || f(x);
const uno = (lista: readonly string[]) => (x: unknown) => typeof x === 'string' && lista.includes(x);

/** Devuelve la consulta si cumple el contrato completo; si no, null. */
export function validarConsulta(x: unknown): Consulta | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null;
  const c = x as Record<string, unknown>;
  const claves = Object.keys(vacia('maximo'));
  if (Object.keys(c).length !== claves.length || !claves.every((k) => k in c)) return null;

  const tipos =
    uno(INTENCIONES)(c.intencion) &&
    nuloO(c.desde, esFecha) && nuloO(c.hasta, esFecha) &&
    nuloO(c.horaDesde, esHora) && nuloO(c.horaHasta, esHora) &&
    Array.isArray(c.fechas) && c.fechas.length <= 31 && c.fechas.every(esFecha) &&
    nuloO(c.metrica, uno(METRICAS)) && nuloO(c.instante, esInstante) &&
    nuloO(c.cantidad, (n) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10) &&
    nuloO(c.motivo, uno(MOTIVOS)) && nuloO(c.concepto, uno(CONCEPTOS));
  if (!tipos) return null;

  const q = c as unknown as Consulta;
  // Coherencia entre campos.
  if ((q.desde === null) !== (q.hasta === null)) return null;
  if ((q.horaDesde === null) !== (q.horaHasta === null)) return null;
  if (q.desde && q.hasta && q.desde > q.hasta) return null;
  if (q.horaDesde && q.horaHasta && q.horaDesde > q.horaHasta) return null;
  if ((q.intencion === 'valor') !== (q.instante !== null)) return null;
  if ((q.intencion === 'no_soportada') !== (q.motivo !== null)) return null;
  if ((q.intencion === 'explicar') !== (q.concepto !== null)) return null;
  if (q.intencion !== 'comparar' && q.fechas.length) return null;
  if (q.fechas.length === 1 || new Set(q.fechas).size !== q.fechas.length) return null;
  return q;
}
