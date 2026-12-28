import type { Concepto, Consulta, Metrica, Motivo } from '../../compartido/consulta';
import { anomaliasEn, filtroDeAnomalia, REGLAS, type Anomalia, type Episodio } from './anomalias';
import { FRANJA, cobertura, desviacion, indicadores, perfilPorDia, mayoresCambios, promedioEnHorasComunes, type Indicadores } from './indicadores';
import { describirFiltro, errorDeFiltro, esDiaCompleto, seleccion, filtroAlrededor, indiceDesde, mismoFiltro, type Filtro, type Serie } from './serie';
import { horaDelPico, ritmo, type Paso } from './patrones';
import { diaConSemana, diaCorto, duracion, fechaDe, hhmm, hora, inicioDia, minutos, momento, numero, porcentaje } from './tiempo';

/** Qué dibujar junto a la respuesta. Son referencias a la serie, no cifras nuevas. */
export type Dibujo =
  | { tipo: 'curva'; filtros: Filtro[]; punto?: { t: number; v: number }; tramo?: [number, number]; habitual?: boolean }
  | { tipo: 'horas'; pasos: Paso[] }
  | { tipo: 'cobertura'; filtro: Filtro };

export interface Respuesta {
  estado: 'ok' | 'vacio' | 'rechazo';
  titulo: string;
  texto: string;
  filas?: { etiqueta: string; valor: string; detalle?: string; filtro?: Filtro; /** 0 a 1: largo de la barra. */ peso?: number }[];
  dibujo?: Dibujo;
  notas: string[];
  periodo: string | null;
  /** Botón que lleva el tablero a un momento concreto. */
  accion?: { texto: string; filtro: Filtro };
  /** Filtro que la consulta deja activo en el tablero. */
  filtro: Filtro | null;
  /** Momento citado, para seguir preguntando por "ese día". */
  instante: number | null;
  sugerencias: string[];
}

const EJEMPLOS = ['¿Cuál fue el máximo?', '¿Cuáles fueron las 5 mayores caídas?', 'Compara el 6 y el 7 de febrero', '¿Qué huecos hay en los datos?'];

const base = (r: Partial<Respuesta> & Pick<Respuesta, 'titulo' | 'texto'>): Respuesta => ({
  estado: 'ok', notas: [], periodo: null, filtro: null, instante: null, sugerencias: [], ...r,
});

function rechazar(motivo: Motivo, s: Serie): Respuesta {
  const rango = `${diaCorto(s.dias[0])} al ${diaCorto(s.dias[s.dias.length - 1])} de ${s.dias[0].slice(0, 4)}`;
  const textos: Record<Motivo, [string, string, string[]]> = {
    dimension: ['No hay ese detalle en los datos', 'El histórico trae un solo número cada 10 segundos: el conteo agregado de tiendas visibles. No distingue ciudad, país, categoría ni tienda, así que no puedo repartir la cifra.', ['¿Cómo estuvo el 10 de febrero?', '¿Cuál fue el máximo?']],
    causa: ['Los datos no explican causas', 'Puedo decir cuándo y cuánto cambió la cifra, pero el histórico no registra incidentes ni motivos.', ['¿Cuáles fueron las 5 mayores caídas?', '¿Cómo estuvo el 10 de febrero?']],
    porcentaje: ['No puedo calcular ese porcentaje', 'Haría falta saber cuántas tiendas debían estar visibles, y ese total no está en los datos. Sí puedo darte el conteo observado.', ['¿Cuál fue el promedio?', '¿Qué huecos hay en los datos?']],
    suma: ['Estas lecturas no se suman', 'Cada muestra es una foto del mismo conteo. Sumarlas contaría las mismas tiendas muchas veces. El promedio o el máximo sí tienen sentido.', ['¿Cuál fue el promedio?', '¿Cuál fue el máximo?']],
    pronostico: ['No hago pronósticos', `Solo respondo con lo observado: ${rango}.`, ['¿Qué día tuvo mejor promedio?']],
    otra_metrica: ['Esa métrica no está en los datos', 'El histórico solo contiene el conteo de tiendas visibles. No trae pedidos, ventas, usuarios ni entregas.', EJEMPLOS.slice(0, 2)],
    fecha_relativa: ['Necesito una fecha del histórico', `Los datos van del ${rango}. No incluyen hoy ni ayer.`, [`¿Cómo estuvo el ${diaCorto(s.dias[s.dias.length - 1])}?`, '¿Qué día tuvo mejor promedio?']],
    fecha_ambigua: ['Hay más de una fecha con ese día', `El histórico cubre del ${rango} y ese día de la semana aparece dos veces. Dime la fecha.`, ['¿Cómo estuvo el 2 de febrero?', '¿Cómo estuvo el 9 de febrero?']],
    periodo_no_claro: ['No reconocí ese periodo', `Escribe las fechas, por ejemplo «del 3 al 5 de febrero». Los datos van del ${rango}.`, ['Compara el 7 y el 8 de febrero', '¿Cuál fue el promedio del 2 al 6 de febrero?']],
    falta_momento: ['¿De qué fecha?', 'Me falta el día para responder. Escríbelo, por ejemplo «6 de febrero a las 16:01».', ['¿Cuántas había el 6 de febrero a las 16:01?']],
    no_entendida: ['No entendí la pregunta', 'Puedo responder sobre máximo, mínimo, promedio, episodios, caídas, cambios por hora, cobertura y comparaciones entre fechas.', EJEMPLOS],
  };
  const [titulo, texto, sugerencias] = textos[motivo];
  return base({ estado: 'rechazo', titulo, texto, sugerencias });
}

function fueraDeRango(fechas: string[], s: Serie): Respuesta | null {
  const ini = s.dias[0], fin = s.dias[s.dias.length - 1];
  const fuera = fechas.filter((d) => d < ini || d > fin);
  if (!fuera.length) return null;
  return base({
    estado: 'vacio', titulo: 'Esa fecha no está en el histórico',
    texto: `Los datos van del ${momento(s.t[0])} al ${momento(s.t[s.t.length - 1])} de ${ini.slice(0, 4)}.`,
    sugerencias: ['¿Cuál fue el máximo histórico?', '¿Qué día tuvo mejor promedio?'],
  });
}

/** Aviso cuando el mínimo solo refleja el arranque o el cierre diario de la serie. */
function notaDeBorde(s: Serie, t: number): string[] {
  const i = indiceDesde(s.t, t);
  const cerca = 300, largo = 3600;
  for (let k = i; k > 0 && t - s.t[k] <= cerca; k--) {
    if (s.t[k] - s.t[k - 1] > largo) return [`Ese valor está al inicio de un tramo: antes hubo ${duracion(s.t[k] - s.t[k - 1])} sin datos y la serie arranca cerca de cero.`];
  }
  if (t - s.t[0] <= cerca) return ['Ese valor está al inicio del histórico, donde la serie arranca cerca de cero.'];
  for (let k = i; k < s.t.length - 1 && s.t[k] - t <= cerca; k++) {
    if (s.t[k + 1] - s.t[k] > largo) return [`Ese valor está al final de un tramo: después hay ${duracion(s.t[k + 1] - s.t[k])} sin datos.`];
  }
  return [];
}

function notaDeCobertura(s: Serie, f: Filtro): string[] {
  const c = cobertura(s, f);
  const falta = c.pedido - c.observado;
  return falta > 0 ? [`Hay datos para ${duracion(c.observado)} de las ${duracion(c.pedido)} del periodo.`] : [];
}

/** En una franja de un solo día, "cuánto bajó" también puede ser de principio a fin. */
function cambioNeto(s: Serie, f: Filtro): string[] {
  if (f.desde !== f.hasta || esDiaCompleto(f)) return [];
  const tramos = seleccion(s, f);
  const a = tramos[0][0], b = tramos[tramos.length - 1][1] - 1;
  return [`En toda la franja pasó de ${numero(s.v[a])} (${hora(s.t[a])}) a ${numero(s.v[b])} (${hora(s.t[b])}).`];
}

const veces = (n: number) => (n > 1 ? [`Ese valor se repite en ${numero(n)} muestras; cito la primera.`] : []);

export function ejecutar(c: Consulta, s: Serie, activo: Filtro, anomalias: Anomalia[]): Respuesta {
  if (c.intencion === 'no_soportada') return rechazar(c.motivo ?? 'no_entendida', s);
  if (c.intencion === 'valor') return valor(c.instante!, s);
  if (c.intencion === 'explicar') return explicar(c.concepto!);

  const f: Filtro = {
    desde: c.desde ?? activo.desde, hasta: c.hasta ?? activo.hasta,
    horaDesde: c.horaDesde ?? activo.horaDesde, horaHasta: c.horaHasta ?? activo.horaHasta,
  };
  const error = errorDeFiltro(f);
  if (error) return base({ estado: 'vacio', titulo: 'El periodo no es válido', texto: error });
  const fuera = fueraDeRango(c.fechas.length ? c.fechas : [f.desde, f.hasta], s);
  if (fuera) return fuera;
  if (c.intencion === 'comparar') return comparar(c, f, s);

  const comun = { periodo: describirFiltro(f), filtro: mismoFiltro(f, activo) ? null : f };
  if (c.intencion === 'cobertura') return { ...respCobertura(f, s), ...comun };

  const k = indicadores(s, f);
  if (!k) {
    const notas = f.horaHasta < '06:12' && f.horaDesde > '00:06'
      ? ['Ninguna noche tiene datos entre las 00:07 y las 06:11. Si hablabas de la tarde, escribe la hora en formato de 24 horas o añade «pm».'] : [];
    return base({ estado: 'vacio', titulo: 'No hay muestras en ese periodo', texto: 'No es que la cifra fuera cero: el histórico no tiene lecturas ahí.', notas, ...comun, sugerencias: ['¿Qué huecos hay en los datos?'] });
  }

  switch (c.intencion) {
    case 'maximo':
      return base({
        titulo: numero(k.maximo.v), texto: `Fue el máximo de tiendas visibles, el ${momento(k.maximo.t)}.`,
        notas: [...veces(k.maximo.veces), ...notaDeCobertura(s, f)], instante: k.maximo.t, ...comun, dibujo: { tipo: 'curva', filtros: [f], punto: k.maximo },
        sugerencias: ['¿Y el mínimo?', '¿Cómo estuvo ese día?'],
      });
    case 'minimo':
      return base({
        titulo: numero(k.minimo.v), texto: `Fue el mínimo de tiendas visibles, el ${momento(k.minimo.t)}.`,
        notas: [...veces(k.minimo.veces), ...notaDeBorde(s, k.minimo.t), ...notaDeCobertura(s, f)], instante: k.minimo.t, ...comun, dibujo: { tipo: 'curva', filtros: [f], punto: k.minimo },
        sugerencias: ['¿Y entre las 10:00 y las 20:00?', '¿Y el promedio?'],
      });
    case 'promedio':
      return base({
        titulo: numero(k.promedio), texto: `Es el promedio de ${numero(k.muestras)} muestras de tiendas visibles.`,
        notas: notaDeCobertura(s, f), ...comun, dibujo: { tipo: 'curva', filtros: [f], habitual: true }, sugerencias: ['¿Y el máximo?', '¿Qué día tuvo mejor promedio?'],
      });
    case 'caidas':
    case 'subidas': {
      const caida = c.intencion === 'caidas';
      const xs = mayoresCambios(s, f, caida ? -1 : 1, c.cantidad ?? 1);
      if (!xs.length) return base({ estado: 'vacio', titulo: `No hubo ${caida ? 'caídas' : 'subidas'}`, texto: 'Ningún par de muestras consecutivas cambió en esa dirección.', ...comun });
      const x = xs[0];
      return base({
        titulo: `${x.delta > 0 ? '+' : ''}${numero(x.delta)}`,
        texto: `Es la mayor ${caida ? 'caída' : 'subida'} en 10 segundos: pasó de ${numero(x.de)} a ${numero(x.a)} el ${diaCorto(fechaDe(x.t0))}, entre las ${hora(x.t0)} y las ${hora(x.t1)}.`,
        filas: xs.length > 1 ? xs.map((y) => ({
          etiqueta: momento(y.t0), valor: `${y.delta > 0 ? '+' : ''}${numero(y.delta)}`, detalle: `${numero(y.de)} → ${numero(y.a)}`, filtro: filtroAlrededor(y.t0, y.t1, 15), peso: y.delta / x.delta,
        })) : undefined,
        notas: [...cambioNeto(s, f), 'Solo comparo muestras separadas por 10 segundos; los saltos a través de un hueco no cuentan.'],
        dibujo: { tipo: 'curva', filtros: [filtroAlrededor(x.t0, x.t1, 15)], punto: { t: x.t1, v: x.a } },
        instante: x.t0, ...comun, sugerencias: caida ? ['¿Cómo estuvo ese día?', ...(xs.length > 1 ? ['¿Y la mayor subida?'] : ['¿Cuáles fueron las 5 mayores caídas?'])] : ['¿Y la mayor caída?'],
      });
    }
    case 'episodios':
      return episodios(f, c.cantidad ?? 5, s, anomalias, comun);
    case 'desviacion':
      return respDesviacion(f, s, anomalias, comun);
    case 'ritmo':
      return respRitmo(f, s, comun);
    default:
      return resumen(f, k, s, anomalias, comun);
  }
}

type Comun = { periodo: string; filtro: Filtro | null };
const NOTA_HABITUAL = '«Habitual» es la mediana de los otros días a la misma hora. Los datos no dicen la causa.';
const sostenidos = (xs: Anomalia[], f: Filtro) => anomaliasEn(xs, f).filter((a): a is Episodio => a.tipo === 'bajo');
const explorar = (e: Episodio) => ({ texto: 'Explorar en el gráfico', filtro: filtroDeAnomalia(e) });
const ver = (e: Episodio, f = filtroDeAnomalia(e)): Dibujo => ({ tipo: 'curva', filtros: [f], tramo: [Math.max(e.t0, inicioDia(f.desde) + minutos(f.horaDesde) * 60), Math.min(e.t1, inicioDia(f.hasta) + minutos(f.horaHasta) * 60 + 60)], habitual: true });
const tramo = (e: Episodio) => `entre las ${hora(e.t0, false)} y las ${hora(e.t1, false)}`;
const cuanto = (e: Episodio) => `${e.cortado ? 'al menos ' : ''}${duracion(e.t1 - e.t0)}`;
const contar = (e: Episodio) =>
  `El ${diaCorto(fechaDe(e.t0))}, ${tramo(e)}, el promedio fue de ${numero(e.media)} tiendas visibles frente a ${numero(e.habitual)} habituales: ${porcentaje(e.desviacion)} durante ${cuanto(e)}.`;

function resumen(f: Filtro, k: Indicadores, s: Serie, anomalias: Anomalia[], comun: Comun): Respuesta {
  const xs = sostenidos(anomalias, f);
  const d = desviacion(perfilPorDia(s, FRANJA), f);
  return base({
    titulo: xs.length ? `Bajó ${porcentaje(xs[0].desviacion, 1, false)} frente a lo habitual` : 'Sin episodios fuera de lo habitual',
    texto: xs.length ? `${contar(xs[0])} Conviene revisar los registros de monitoreo de ese intervalo.` : 'No hubo tramos de 30 minutos o más muy por debajo de los otros días.',
    filas: [
      { etiqueta: 'Promedio visible', valor: numero(k.promedio) },
      { etiqueta: 'Pico', valor: numero(k.maximo.v), detalle: momento(k.maximo.t) },
      ...(d ? [{ etiqueta: 'Periodo frente a lo habitual', valor: porcentaje(d.proporcion) }] : []),
    ],
    notas: [NOTA_HABITUAL, ...notaDeCobertura(s, f)],
    instante: xs[0]?.t0 ?? k.maximo.t, ...comun,
    dibujo: xs[0] ? ver(xs[0], f.desde === f.hasta ? f : undefined) : { tipo: 'curva', filtros: [f], punto: k.maximo, habitual: true }, accion: xs[0] && explorar(xs[0]),
    sugerencias: xs.length ? ['¿Cuánto tardó en recuperarse?', '¿Cuál fue la mayor caída?'] : ['¿Cuál fue la mayor caída?', '¿Qué episodios debo investigar?'],
  });
}

function episodios(f: Filtro, cantidad: number, s: Serie, anomalias: Anomalia[], comun: Comun): Respuesta {
  const xs = sostenidos(anomalias, f);
  if (!xs.length) {
    return base({ titulo: 'Sin episodios en ese periodo', texto: `No hubo tramos de ${REGLAS.duracionMinima / 60} minutos o más por debajo del 80 % de lo habitual.`, notas: notaDeCobertura(s, f), ...comun, sugerencias: ['¿Cuál fue la mayor caída?'] });
  }
  const e = xs[0];
  const comunes = { ...comun, instante: e.t0, accion: explorar(e), dibujo: ver(e) };
  if (cantidad === 1 || xs.length === 1) {
    return base({
      titulo: `${porcentaje(e.desviacion)} durante ${cuanto(e)}`, texto: contar(e),
      filas: [
        { etiqueta: 'Punto más bajo', valor: numero(e.fondo.v), detalle: momento(e.fondo.t) },
        { etiqueta: 'Volvió al 95 % de lo habitual', valor: e.recupera === null ? 'Sin confirmar' : hora(e.recupera, false), detalle: e.recupera === null ? 'faltan lecturas o terminó el día' : `${duracion(e.recupera - e.t0)} después del inicio` },
      ],
      notas: [
        ...(xs.length > 1 ? [`Es el mayor de ${xs.length} episodios del periodo.`] : []),
        ...(e.cortado ? [`Las lecturas se interrumpen a las ${hora(e.t1, false)}; pudo durar más.`] : []), NOTA_HABITUAL,
      ],
      ...comunes, sugerencias: ['¿Cuál fue la mayor caída?', '¿Qué significa «habitual»?'],
    });
  }
  return base({
    titulo: `${xs.length} episodios para investigar`, texto: `El mayor: ${contar(e).replace(/^El/, 'el')}`,
    filas: xs.slice(0, cantidad).map((x) => ({
      etiqueta: `${diaCorto(fechaDe(x.t0))}, ${hora(x.t0, false)} a ${hora(x.t1, false)}`, valor: porcentaje(x.desviacion), peso: x.desviacion / Math.min(...xs.map((y) => y.desviacion)), detalle: cuanto(x), filtro: filtroDeAnomalia(x),
    })),
    notas: [NOTA_HABITUAL], ...comunes, sugerencias: ['¿Qué pasó el 10 de febrero?', '¿Qué significa «habitual»?'],
  });
}

function respRitmo(f: Filtro, s: Serie, comun: Comun): Respuesta {
  const pasos = ritmo(s, f);
  if (!pasos.length) return base({ estado: 'vacio', titulo: 'Falta una hora completa', texto: 'Para ver el cambio por hora hace falta al menos una hora completa con lecturas.', ...comun });
  const orden = [...pasos].sort((a, b) => b.neto - a.neto);
  const sube = orden[0], baja = orden[orden.length - 1];
  const franja = (h: number) => `${hhmm(h * 60)} a ${hhmm(((h + 1) % 24) * 60)}`;
  const signo = (n: number) => `${n > 0 ? '+' : ''}${numero(n)}`;
  const pico = horaDelPico(s);
  const reloj = (x: number) => hhmm(Math.floor(x / 60));
  return base({
    titulo: sube.neto > 0 ? `Suben más de ${franja(sube.hora)}` : `Bajan más de ${franja(baja.hora)}`,
    texto: [
      sube.neto > 0 && `Entre esas horas aparecen ${numero(sube.neto)} tiendas visibles, en neto.`,
      baja.neto < 0 && `La mayor bajada es de ${franja(baja.hora)}: ${signo(baja.neto)}.`,
    ].filter(Boolean).join(' '),
    filas: [
      ...(sube.neto > 0 ? [{ etiqueta: 'Mayor subida', valor: signo(sube.neto), detalle: franja(sube.hora) }] : []),
      ...(baja.neto < 0 ? [{ etiqueta: 'Mayor bajada', valor: signo(baja.neto), detalle: franja(baja.hora) }] : []),
      { etiqueta: 'Hora habitual del pico', valor: reloj(pico.tipica), detalle: `en días completos, entre ${reloj(pico.desde)} y ${reloj(pico.hasta)}` },
    ],
    notas: [`${sube.dias === 1 ? 'Es el dato de un solo día' : 'Es la mediana de los días del periodo'}. Es un cambio neto: si entran 10 y salen 8, cuenta 2.`],
    ...comun, dibujo: { tipo: 'horas', pasos }, sugerencias: ['¿Cuál fue el máximo?', '¿Cuál fue la mayor caída?'],
  });
}

function respDesviacion(f: Filtro, s: Serie, anomalias: Anomalia[], comun: Comun): Respuesta {
  const d = desviacion(perfilPorDia(s, FRANJA), f);
  if (!d) return base({ estado: 'vacio', titulo: 'No hay referencia suficiente', texto: 'Hacen falta lecturas completas de ese periodo y de al menos otros tres días a la misma hora.', ...comun });
  const e = sostenidos(anomalias, f)[0];
  return base({
    titulo: `${porcentaje(d.proporcion)} frente a lo habitual`,
    texto: `En todo el periodo el promedio fue de ${numero(d.media)} frente a ${numero(d.habitual)} habituales.${e ? ` El tramo más bajo: ${contar(e)}` : ''}`,
    notas: ['Es la diferencia con otros días, no el porcentaje de tiendas disponibles: ese total no está en los datos.', NOTA_HABITUAL],
    instante: e?.t0 ?? null, ...comun,
    dibujo: f.desde === f.hasta || !e ? { tipo: 'curva', filtros: [f], habitual: true } : ver(e), accion: e && explorar(e), sugerencias: e ? ['¿Cuánto tardó en recuperarse?'] : ['¿Qué episodios debo investigar?'],
  });
}

export const DEFINICIONES: Record<Concepto, { nombre: string; dice: string; calculo: string }> = {
  promedio: { nombre: 'Promedio visible', dice: 'Cuántas tiendas estuvieron visibles a la vez, en un momento típico del periodo.', calculo: 'Media de todas las lecturas del periodo. No se suman: cada una es una foto del mismo conteo.' },
  pico: { nombre: 'Pico', dice: 'Hasta dónde llegó la visibilidad y a qué hora.', calculo: 'La lectura más alta del periodo.' },
  habitual: { nombre: 'Frente a lo habitual', dice: 'Si un día o un tramo estuvo mejor o peor que los demás a la misma hora.', calculo: 'Diferencia con la mediana de los otros días, en franjas de 5 minutos con todas sus lecturas. Pide al menos 3 días de referencia y no ajusta por día de la semana.' },
  episodio: { nombre: 'Tiempo bajo lo habitual', dice: 'Cuánto duraron los problemas que vale la pena investigar.', calculo: 'Suma de los episodios: tramos de 30 minutos o más por debajo del 80 % de lo habitual, cuando lo habitual supera 1 millón.' },
  cobertura: { nombre: 'Cobertura de datos', dice: 'Cuánto del periodo tiene lecturas y, por tanto, cuánto confiar en el resto de cifras.', calculo: 'Intervalos de 10 segundos con lectura entre todos los del periodo elegido. No es el porcentaje de tiendas disponibles.' },
  caida: { nombre: 'Caída en 10 segundos', dice: 'Cambios repentinos, aunque duren poco.', calculo: 'Diferencia entre dos lecturas separadas exactamente por 10 segundos, nunca a través de un hueco.' },
  datos: { nombre: 'Los datos', dice: 'Un único conteo agregado de tiendas visibles, leído cada 10 segundos del 1 al 11 de febrero de 2026.', calculo: '201 archivos CSV, 69.128 lecturas y 67.141 instantes únicos. No distinguen ciudad ni tienda, y no hay lecturas entre las 00:06 y las 06:11.' },
};
const explicar = (c: Concepto): Respuesta => base({
  titulo: DEFINICIONES[c].nombre, texto: DEFINICIONES[c].dice, notas: [`Cómo se calcula: ${DEFINICIONES[c].calculo}`],
  sugerencias: ['¿Qué episodios debo investigar?', '¿Cuál fue el promedio?'],
});

function respCobertura(f: Filtro, s: Serie): Respuesta {
  const c = cobertura(s, f);
  const orden = [...c.faltantes].sort((a, b) => b.t1 - b.t0 - (a.t1 - a.t0));
  const n = orden.length;
  return base({
    estado: c.muestras ? 'ok' : 'vacio',
    titulo: `${duracion(c.observado)} con datos`,
    texto: n ? `El periodo abarca ${duracion(c.pedido)}. Hay ${numero(c.muestras)} muestras y ${n === 1 ? 'un tramo' : `${n} tramos`} sin lecturas.` : `El periodo está completo: ${numero(c.muestras)} muestras.`,
    filas: orden.slice(0, 6).map((r) => ({ etiqueta: `${momento(r.t0)}`, valor: duracion(r.t1 - r.t0), peso: (r.t1 - r.t0) / (orden[0].t1 - orden[0].t0), detalle: `hasta ${fechaDe(r.t1) === fechaDe(r.t0) ? hora(r.t1) : momento(r.t1)}` })),
    notas: [...(n > 6 ? [`Muestro los 6 más largos de ${n}.`] : []), `El histórico va del ${momento(s.t[0])} al ${momento(s.t[s.t.length - 1])}. Un tramo sin datos no significa que hubiera cero tiendas.`],
    dibujo: { tipo: 'cobertura', filtro: f }, sugerencias: ['¿Cuál fue el promedio?'],
  });
}

function valor(instante: string, s: Serie): Respuesta {
  const fuera = fueraDeRango([instante.slice(0, 10)], s);
  if (fuera) return fuera;
  const t = inicioDia(instante.slice(0, 10)) + Number(instante.slice(11, 13)) * 3600 + Number(instante.slice(14, 16)) * 60 + Number(instante.slice(17, 19));
  const i = indiceDesde(s.t, t);
  const cerca = [i - 1, i].filter((k) => k >= 0 && k < s.t.length).sort((a, b) => Math.abs(s.t[a] - t) - Math.abs(s.t[b] - t))[0];
  const dist = Math.abs(s.t[cerca] - t);
  const filtro = filtroAlrededor(t, t, 15);
  if (dist >= 10) {
    return base({ estado: 'vacio', titulo: 'No hay lectura en ese momento', texto: `La más cercana es del ${momento(s.t[cerca])}, con ${numero(s.v[cerca])}.`, periodo: momento(t), instante: t, sugerencias: ['¿Qué huecos hay en los datos?'] });
  }
  return base({
    titulo: numero(s.v[cerca]), texto: `Tiendas visibles el ${momento(s.t[cerca])}.`,
    notas: dist ? ['Las muestras son cada 10 segundos; tomé la más cercana.'] : [],
    periodo: describirFiltro(filtro), filtro, dibujo: { tipo: 'curva', filtros: [filtro], punto: { t: s.t[cerca], v: s.v[cerca] } }, instante: s.t[cerca], sugerencias: ['¿Cómo estuvo ese día?'],
  });
}

const NOMBRE: Record<Metrica, string> = { promedio: 'promedio', maximo: 'máximo', minimo: 'mínimo' };

function comparar(c: Consulta, f: Filtro, s: Serie): Respuesta {
  const metrica = c.metrica ?? 'promedio';
  const fechas = c.fechas.length ? c.fechas : s.dias.filter((d) => d >= f.desde && d <= f.hasta);
  const horas = { horaDesde: f.horaDesde, horaHasta: f.horaHasta };
  const dias = fechas.map((d) => {
    const filtro: Filtro = { desde: d, hasta: d, ...horas };
    return { d, filtro, k: indicadores(s, filtro), seg: cobertura(s, filtro).observado };
  });
  const franja = describirFiltro(dias[0].filtro).split(', ')[1];
  const periodo = `${fechas.length <= 4 ? fechas.map(diaCorto).join(', ').replace(/, ([^,]*)$/, ' y $1') : `${diaCorto(fechas[0])} a ${diaCorto(fechas[fechas.length - 1])}`} de ${fechas[0].slice(0, 4)}, ${franja}`;
  const con = dias.filter((x) => x.k !== null) as { d: string; filtro: Filtro; k: Indicadores; seg: number }[];
  if (con.length < 2) {
    return base({ estado: 'vacio', titulo: 'No hay con qué comparar', texto: 'Hacen falta muestras de al menos dos días en esa franja.', periodo, sugerencias: ['¿Qué día tuvo mejor promedio?'] });
  }

  // Dos días pueden tener igual cantidad de lecturas en horas distintas: se comparan siempre los mismos instantes.
  const iguales = promedioEnHorasComunes(s, con.map((x) => x.filtro));
  const dispar = !iguales || con.some((x) => x.seg !== iguales.segundos);
  if (metrica === 'promedio' && !iguales) {
    return base({ estado: 'vacio', titulo: 'Esos días no son comparables', texto: 'No tienen lecturas a las mismas horas dentro de la franja elegida.', periodo, sugerencias: ['¿Qué huecos hay en los datos?'] });
  }
  const comunes = metrica === 'promedio' && dispar ? iguales : null;
  const lista = con.map((x, i) => ({
    ...x, v: comunes ? comunes.promedios[i] : metrica === 'promedio' ? x.k.promedio : x.k[metrica].v,
  }));
  const orden = [...lista].sort((a, b) => b.v - a.v);
  const alto = orden[0], bajo = orden[orden.length - 1];
  const dif = alto.v - bajo.v;
  const sinMuestras = dias.filter((x) => !x.k).map((x) => diaCorto(x.d));
  return base({
    titulo: !dif ? 'Quedaron iguales' : con.length > 2 ? `Más alto: ${diaConSemana(alto.d)}. Más bajo: ${diaConSemana(bajo.d)}` : `El ${diaConSemana(alto.d)} fue el más alto`,
    texto: `El ${NOMBRE[metrica]} del ${diaCorto(alto.d)} fue ${numero(alto.v)}: ${numero(dif)} más que el del ${diaCorto(bajo.d)}, con ${numero(bajo.v)}.`,
    filas: (c.fechas.length ? lista : orden).map((x) => ({
      etiqueta: diaConSemana(x.d), valor: numero(x.v), filtro: x.filtro, peso: alto.v ? x.v / alto.v : 0,
      detalle: metrica === 'promedio' ? `${duracion(comunes ? comunes.segundos : x.seg)} con datos` : `a las ${hora(x.k[metrica].t)}`,
    })),
    notas: [
      ...(comunes ? [`Los días no tienen las mismas horas con datos. Comparo solo las ${duracion(comunes.segundos)} que todos comparten, por eso el promedio puede diferir del que ves en la vista Días.`] : []),
      ...(metrica !== 'promedio' && dispar ? ['Los días no tienen exactamente las mismas lecturas; un extremo real pudo quedar sin registrar.'] : []),
      ...(sinMuestras.length ? [`Sin muestras en esa franja: ${sinMuestras.join(', ')}.`] : []),
    ],
    dibujo: con.length <= 3 ? { tipo: 'curva', filtros: con.map((x) => x.filtro) } : undefined,
    periodo, instante: null, sugerencias: metrica === 'maximo' ? ['¿Y el promedio?'] : ['¿Y el máximo?'],
  });
}

