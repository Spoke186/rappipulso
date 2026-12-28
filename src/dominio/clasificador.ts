import { vacia, type Concepto, type Consulta, type Contexto, type Intencion, type Metrica, type Motivo } from '../../compartido/consulta';
import { diaSemana, hhmm, minutos } from './tiempo';

/** Clasificador de intenciones por reglas y sinónimos. No calcula cifras. */
export function clasificar(pregunta: string, ctx: Contexto, dias: string[]): Consulta {
  let q = ` ${normalizar(pregunta)} `;
  const no = (motivo: Motivo): Consulta => ({ ...vacia('no_soportada'), motivo });

  const cant = extraerCantidad(q);
  q = cant.resto;
  const horas = extraerHoras(q);
  q = horas.resto;
  const fechas = extraerFechas(q, dias, ctx.instanteAnterior);
  q = fechas.resto;

  let intencion = detectarIntencion(q);
  const metrica = detectarMetrica(q);
  // "máximo y mínimo del 7": el resumen trae ambas cifras.
  const pedidas = REGLAS.filter(([i, r]) => ['maximo', 'minimo', 'promedio'].includes(i) && r.test(q)).length;
  if (pedidas > 1 && intencion !== 'comparar') intencion = 'resumen';
  const rechazo = detectarRechazo(q, intencion);
  if (rechazo) return no(rechazo);
  const concepto = detectarConcepto(q);
  if (concepto && !fechas.lista.length) return { ...vacia('explicar'), concepto };
  if (fechas.problema) return no(fechas.problema);

  const hayPeriodo = fechas.lista.length > 0 || fechas.todo || horas.ventana !== null || horas.punto !== null;
  const seguimiento = /^ (y|ahora|entonces|tambien|pero)\b/.test(q);
  const previa = ctx.anterior && ctx.anterior.intencion !== 'no_soportada' ? ctx.anterior : null;

  // "¿y el mínimo?" después de comparar: mismas fechas, otra métrica.
  if (seguimiento && previa?.intencion === 'comparar' && metrica && !hayPeriodo) {
    return { ...previa, metrica };
  }

  // Varias fechas sueltas ("el 6 y el 7", "lunes") piden una comparación.
  const sueltas = fechas.lista.length >= 2 && !fechas.rango;
  if (sueltas && (!intencion || ['promedio', 'maximo', 'minimo', 'resumen', 'valor'].includes(intencion))) intencion = 'comparar';

  // "¿cuántas había a las 16:01?"
  if (horas.punto && (!intencion || intencion === 'valor' || (seguimiento && previa?.intencion === 'valor'))) {
    const unDia = fechas.lista.length === 1 ? fechas.lista[0]
      : ctx.filtro.desde === ctx.filtro.hasta ? ctx.filtro.desde
      : seguimiento && previa?.instante ? previa.instante.slice(0, 10) : null;
    return unDia ? { ...vacia('valor'), instante: `${unDia}T${horas.punto}` } : no('falta_momento');
  }

  if (!intencion && (hayPeriodo || seguimiento) && previa) {
    if (previa.intencion === 'valor' && fechas.lista.length === 1) {
      return { ...previa, instante: `${fechas.lista[0]}${previa.instante!.slice(10)}` };
    }
    if (previa.intencion === 'comparar' && fechas.lista.length === 1 && previa.fechas.length) {
      const juntas = [...new Set([...previa.fechas, fechas.lista[0]])].sort();
      return { ...previa, fechas: juntas };
    }
    if (hayPeriodo) intencion = previa.intencion === 'valor' ? 'resumen' : previa.intencion;
  }
  if (!intencion && hayPeriodo) intencion = 'resumen';
  if (!intencion) return no('no_entendida');
  if (intencion === 'valor') intencion = 'resumen';

  const c = vacia(intencion);
  if (intencion === 'comparar') {
    c.metrica = metrica ?? 'promedio';
    if (fechas.rango && fechas.lista.length >= 2) {
      c.desde = fechas.lista[0];
      c.hasta = fechas.lista[fechas.lista.length - 1];
    } else if (fechas.lista.length >= 2) {
      c.fechas = fechas.lista;
    } else if (fechas.lista.length === 1) {
      // "compáralo con el 7": la otra fecha sale del contexto.
      const base = previa?.instante?.slice(0, 10) ?? ctx.instanteAnterior?.slice(0, 10)
        ?? (ctx.filtro.desde === ctx.filtro.hasta ? ctx.filtro.desde : null);
      if (ctx.filtro.desde === ctx.filtro.hasta && ctx.filtro.desde !== fechas.lista[0]) c.fechas = [ctx.filtro.desde, fechas.lista[0]].sort();
      else if (base && base !== fechas.lista[0]) c.fechas = [base, fechas.lista[0]].sort();
      else return no('falta_momento');
    } else if (fechas.todo || ctx.filtro.desde === ctx.filtro.hasta) {
      c.desde = dias[0];
      c.hasta = dias[dias.length - 1];
    }
  } else {
    if (fechas.todo) {
      c.desde = dias[0];
      c.hasta = dias[dias.length - 1];
    } else if (fechas.lista.length) {
      c.desde = fechas.lista[0];
      c.hasta = fechas.lista[fechas.lista.length - 1];
    }
    if (intencion === 'episodios') c.cantidad = cant.valor ?? (/\b(recuper\w*|tardo|duro|cuanto tiempo|(mayor|peor|principal) (episodio|anomalia))\b/.test(q) ? 1 : 5);
    if (intencion === 'caidas' || intencion === 'subidas') {
      const plural = /(caidas|bajadas|bajones|descensos|subidas|aumentos|alzas)/.test(q);
      c.cantidad = cant.valor ?? (plural ? 5 : 1);
    }
  }

  const ventana = horas.ventana ?? (horas.punto ? ventanaDePunto(horas.punto, horas.precision) : null);
  if (ventana) [c.horaDesde, c.horaHasta] = ventana;
  else if (fechas.todo || (c.desde && !seguimiento)) {
    // Una pregunta nueva con fecha propia no hereda en silencio la franja horaria del tablero.
    c.horaDesde = '00:00';
    c.horaHasta = '23:59';
  }
  return c;
}

export const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/([ap])\s*\.\s*m\b\.?/g, '$1m')
    .replace(/[¿?¡!,;"“”()]/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- Intención ----------

const RELATIVO = /\b(habitual\w*|normal|referencia|desvi\w+|otros dias|de costumbre)\b/;
const REGLAS: [Intencion, RegExp][] = [
  ['episodios', /\b(episodi\w+|anomal\w+|investig\w+|recuper\w*|tardo|duro|cuanto tiempo|incidentes?|inusual\w*|rar[oa]s?|extran\w+)\b/],
  ['cobertura', /\b(cobertura|huecos?|faltan?|faltantes?|sin datos|muestras|vacios?|interrupci\w+|lagunas?|(desde|hasta) cuando|hay (datos|informacion)|cuantos dias)\b/],
  ['comparar', /\b(compar\w+|versus|vs|diferencias?|variacion|frente a|contra|respecto)\b/],
  ['minimo', /\b(minim[oa]s?|mas baj[oa]s?|men(or|os) (cantidad|numero|valor|cifra|tiendas|nivel)|piso|peor momento)\b/],
  ['maximo', /\b(maxim[oa]s?|picos?|mas alt[oa]s?|tope|record|mayor (cantidad|numero|valor|cifra|nivel)|mas tiendas|mejor momento)\b/],
  ['caidas', /\b(caidas?|cayo|cayeron|caer|cae|baj(o|a|on|ones|aron|adas?|ar)|descen\w+|desplom\w+|disminu\w+|perdi\w+)\b/],
  ['subidas', /\b(subi\w*|sube|aument\w+|crec\w+|repunt\w+|alzas?|increment\w+)\b/],
  ['promedio', /\b(promedi\w+|media|en general|normalmente|usualmente|tipic\w+)\b/],
  ['resumen', /\b(resum\w+|que paso|que ocurrio|que sucedio|como (estuvo|estuvieron|fue|fueron|le fue|va|van|se comporto)|cuentame|panorama|comporta\w+)\b/],
  ['valor', /\b(cuant[oa]s?|valor|habia|hubo|cifra|dato)\b/],
];

// "¿A qué hora se conectan más?" describe un hábito; "¿a qué hora fue el máximo?", un momento.
const RITMO = /\b(hora pico|horas pico|por hora|cada hora|hora a hora|hora del dia|(que|cual) horas? .*(conectan|desconectan|aparecen|desaparecen|entran|salen|abren|cierran|encienden|prenden|apagan|suben|bajan|crecen|aumentan|suelen?|normalmente))\b/;

function detectarIntencion(q: string): Intencion | null {
  const porDia = /\b((que|cual|cuales) (fue |es |fueron )?(el |los )?(\w+ )?dias?|por dia|cada dia|dia a dia|ranking|(mejor|peor) dia|entre dias)\b/.test(q);
  if (porDia && !/\b(maxim|minim|pico|record|mas alt|mas baj|caid|cayo|baja|subi|hueco|falta)/.test(q)) return 'comparar';
  if (RITMO.test(q)) return 'ritmo';
  if (REGLAS[0][1].test(q)) return 'episodios';
  // "¿en qué porcentaje bajó?" es una diferencia con otros días, no la disponibilidad total.
  if (RELATIVO.test(q) || (/(%|\bporcentaje\b)/.test(q) && /\b(bajo|cayo|subio|cambio|disminuyo)\b/.test(q))) return 'desviacion';
  return REGLAS.find(([, r]) => r.test(q))?.[0] ?? null;
}

function detectarMetrica(q: string): Metrica | null {
  if (REGLAS.find(([i]) => i === 'minimo')![1].test(q)) return 'minimo';
  if (REGLAS.find(([i]) => i === 'maximo')![1].test(q)) return 'maximo';
  if (/\b(promedi\w+|media)\b/.test(q)) return 'promedio';
  return null;
}

function detectarRechazo(q: string, i: Intencion | null): Motivo | null {
  if (/\b(por ?que|causas?|causo|motivos?|razon(es)?|debido|culpa|provoc\w+|origino)\b/.test(q)) return 'causa';
  if (/\b(ciudad(es)?|pais(es)?|municipios?|barrios?|zonas?|region(es)?|localidad(es)?|departamentos?|bogota|medellin|cali|barranquilla|cartagena|bucaramanga|pereira|manizales|mexico|brasil|argentina|chile|peru|restaurantes?|farmacias?|supermercados?|turbo|marcas?|categorias?|verticales?|aliados?|sucursal(es)?|(que|cuales|cual) tiendas?( \w+)? (se|estuv\w+|fall\w+|cay\w+|baj\w+|son|es|fue\w*|no|tuv\w+|desaparec\w+|tiene\w*)|tienda (con|llamada|numero|id))\b/.test(q)) return 'dimension';
  if (i !== 'desviacion' && i !== 'episodios' && /%|\b(porcentajes?|porcentual\w*|uptime|sla|tasa|proporcion)\b/.test(q)) return 'porcentaje';
  if (/\bdisponibilidad\b/.test(q) && (!i || i === 'valor')) return 'porcentaje';
  if (/\b(pronostic\w+|predi\w+|proyec\w+|proxim[oa]s?|futuro|habra|sera|seran|va a|van a)\b/.test(q)) return 'pronostico';
  if (/\b(pedidos?|ventas?|ingresos?|ordenes|repartidor\w*|usuarios?|clientes?|entregas?|cancel\w+|facturacion)\b/.test(q)) return 'otra_metrica';
  if (/\b(suma\w*|acumulad\w+)\b/.test(q) || (/\b(en total|total de tiendas)\b/.test(q) && (!i || i === 'valor'))) return 'suma';
  return null;
}

function detectarConcepto(q: string): Concepto | null {
  if (!/\b(que (significa\w*|es|son|quiere decir)|como (se )?(calcula\w*|mide\w*|define\w*)|explica\w*|definicion)\b/.test(q)) return null;
  const temas: [Concepto, RegExp][] = [
    ['cobertura', /cobertura|huecos?/], ['habitual', /habitual|referencia|desviacion|normal/], ['episodio', /episodio|anomalia/],
    ['caida', /caida/], ['pico', /pico|maximo/], ['promedio', /promedio|media\b/], ['datos', /datos|muestras?|lecturas?|metrica|tiendas? visibles?|visibilidad/],
  ];
  return temas.find(([, r]) => r.test(q))?.[0] ?? null;
}

// ---------- Cantidades, horas y fechas ----------

const NUM: Record<string, number> = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 };
const num = (s: string) => NUM[s] ?? Number(s);

function extraerCantidad(q: string): { valor: number | null; resto: string } {
  const n = `(\\d{1,2}|${Object.keys(NUM).join('|')})`;
  const m = q.match(new RegExp(`\\b(?:top ${n}|(?:las |los )?${n} (?=(?:mayores|peores|principales|mas grandes|caidas|bajadas|bajones|descensos|subidas|aumentos|episodios|anomalias)\\b))`));
  if (!m) return { valor: null, resto: q };
  const v = Math.min(10, Math.max(1, num(m[1] ?? m[2])));
  return { valor: v, resto: q.replace(m[0], ' ') };
}

interface Horas { ventana: [string, string] | null; punto: string | null; precision: 'hora' | 'minuto' | 'segundo'; resto: string }

const H = '(\\d{1,2})(?::(\\d{2}))?(?::(\\d{2}))?(?: ?(am|pm|hrs|hs|h|horas)\\b)?';
const FRANJA = '(?: (?:de|en|por) la (manana|tarde|noche))?';

function aHora(h: string, m: string | undefined, sufijo: string | undefined, franja: string | undefined) {
  let n = Number(h);
  const mm = Number(m ?? 0);
  const tarde = sufijo === 'pm' || ((franja === 'tarde' || franja === 'noche') && sufijo !== 'am');
  if (tarde && n < 12) n += 12;
  if (sufijo === 'am' && n === 12) n = 0;
  return n <= 23 && mm <= 59 ? n * 60 + mm : null;
}

function extraerHoras(q0: string): Horas {
  const q = q0.replace(/\b(al )?medio ?dia\b/, ' a las 12:00 ').replace(/\b(a )?media ?noche\b/, ' a las 00:00 ');
  const base: Horas = { ventana: null, punto: null, precision: 'hora', resto: q };
  const quitar = (m: RegExpMatchArray) => q.replace(m[0], ' ').replace(/\s+/g, ' ');

  const r = q.match(new RegExp(`\\b(?:entre|de|desde) (las? )?${H} (?:y|a|hasta) (las? )?${H}${FRANJA}`));
  if (r) {
    const [, l1, h1, m1, , s1, l2, h2, m2, , s2, fr] = r;
    if (l1 || l2 || m1 || m2 || s1 || s2 || fr) {
      const ampm = (s?: string) => (s === 'am' || s === 'pm' ? s : undefined);
      let a = aHora(h1, m1, ampm(s1) ?? ampm(s2), fr);
      const b = aHora(h2, m2, ampm(s2), fr);
      // "de 11 a 2 pm": heredar pm daría 23:00, así que se toma la mañana.
      if (a !== null && b !== null && a > b && !ampm(s1)) a = aHora(h1, m1, undefined, undefined);
      if (a !== null && b !== null && a <= b) return { ...base, ventana: [hhmm(a), hhmm(b)], resto: quitar(r) };
    }
  }
  const lado = q.match(new RegExp(`\\b(despues de|desde|a partir de|antes de|hasta) las? ${H}${FRANJA}`));
  if (lado) {
    const x = aHora(lado[2], lado[3], lado[5], lado[6]);
    if (x !== null) {
      const antes = /antes|hasta/.test(lado[1]);
      return { ...base, ventana: antes ? ['00:00', hhmm(Math.max(0, lado[1] === 'antes de' ? x - 1 : x))] : [hhmm(x), '23:59'], resto: quitar(lado) };
    }
  }
  const punto = q.match(new RegExp(`\\b(?:a|sobre|hacia) las? ${H}${FRANJA}`))
    ?? q.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?(?: ?(am|pm|hrs|hs|h|horas)\b)?/)
    ?? q.match(/\b(\d{1,2})()() ?(am|pm|hrs|hs|h)\b/);
  if (punto) {
    const x = aHora(punto[1], punto[2] || undefined, punto[4], punto[5]);
    if (x !== null) {
      return {
        ...base, punto: `${hhmm(x)}:${punto[3] || '00'}`,
        precision: punto[3] ? 'segundo' : punto[2] ? 'minuto' : 'hora', resto: quitar(punto),
      };
    }
  }
  const franja = q.match(/\b(?:en|por|de|durante) la (manana|tarde|noche)\b/);
  if (franja) {
    const v = { manana: ['06:00', '11:59'], tarde: ['12:00', '18:59'], noche: ['19:00', '23:59'] }[franja[1]] as [string, string];
    return { ...base, ventana: v, resto: quitar(franja) };
  }
  return base;
}

function ventanaDePunto(p: string, precision: Horas['precision']): [string, string] {
  const m = minutos(p);
  return precision === 'hora' ? [hhmm(m), hhmm(Math.min(1439, m + 59))] : [hhmm(m), hhmm(m)];
}

const MES: Record<string, number> = {
  enero: 1, ene: 1, febrero: 2, feb: 2, marzo: 3, mar: 3, abril: 4, abr: 4, mayo: 5, may: 5, junio: 6, jun: 6,
  julio: 7, jul: 7, agosto: 8, ago: 8, septiembre: 9, setiembre: 9, sep: 9, octubre: 10, oct: 10,
  noviembre: 11, nov: 11, diciembre: 12, dic: 12,
};
const MESRE = Object.keys(MES).sort((a, b) => b.length - a.length).join('|');
const SEMANA: Record<string, number> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };

interface Fechas { lista: string[]; rango: boolean; todo: boolean; problema: Motivo | null; resto: string }

function extraerFechas(q: string, dias: string[], instante: string | null): Fechas {
  const anio = dias[0].slice(0, 4);
  const mesBase = Number(dias[0].slice(5, 7));
  const res: Fechas = { lista: [], rango: false, todo: false, problema: null, resto: q };
  const f = (d: string | number, m: number, a = anio) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const valida = (x: string) => { const d = new Date(`${x}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(x); };
  const terminar = (lista: string[], rango: boolean, resto: string): Fechas => {
    const ok = [...new Set(lista)].sort();
    if (!ok.every(valida)) return { ...res, problema: 'periodo_no_claro' };
    return { ...res, lista: ok, rango: rango && ok.length > 1, resto };
  };

  if (/\b(ese|mismo|aquel) (mismo )?dia\b|\besa fecha\b/.test(q) && instante) {
    return terminar([instante.slice(0, 10)], false, q.replace(/\b(en |de )?(ese|el mismo|mismo|aquel) (mismo )?dia\b|\besa fecha\b/, ' '));
  }
  if (/\b(historico|todo el periodo|todos los dias|todo el tiempo|todos los datos|desde siempre|periodo completo)\b/.test(q)) {
    return { ...res, todo: true };
  }
  if (/\b(hoy|ayer|anteayer|esta semana|semana pasada|este mes|mes pasado)\b/.test(q)) return { ...res, problema: 'fecha_relativa' };
  if (/\bmanana\b/.test(q)) return { ...res, problema: 'pronostico' };
  // Mejor pedir fechas que ignorar el periodo y calcular sobre otro.
  if (/\b(semanas?|quincenas?|laborables?|habiles|festivos?|feriados?|(primer|ultim|siguient|anterior)\w* (\w+ )?dias?|dias? (anterior|siguiente)\w*)\b/.test(q)) return { ...res, problema: 'periodo_no_claro' };

  const mes = `(?: (?:de |del )?(${MESRE}))?(?: (?:de |del )?(20\\d\\d))?`;
  let m = q.match(new RegExp(`\\b(?:del?|desde el|desde|entre el|entre) (\\d{1,2})${mes} (?:al|a|hasta el|hasta|y el|y) (\\d{1,2})${mes}\\b`));
  // "diferencia entre el 6 y el 7" compara dos fechas; no es un rango.
  const comparando = /\b(compar\w+|diferencias?|variacion|versus|vs)\b/.test(q);
  if (m && !(comparando && /entre/.test(m[0]))) {
    const mes2 = m[5] ? MES[m[5]] : m[2] ? MES[m[2]] : mesBase;
    const mes1 = m[2] ? MES[m[2]] : mes2;
    const a = f(m[1], mes1, m[3] ?? m[6] ?? anio);
    const b = f(m[4], mes2, m[6] ?? m[3] ?? anio);
    if (!valida(a) || !valida(b) || a > b) return { ...res, problema: 'periodo_no_claro' };
    const lista: string[] = [a];
    for (let t = Date.parse(`${a}T00:00:00Z`) + 864e5; t <= Date.parse(`${b}T00:00:00Z`) && lista.length < 400; t += 864e5) {
      lista.push(new Date(t).toISOString().slice(0, 10));
    }
    return terminar(lista, true, q.replace(m[0], ' '));
  }

  const lista: string[] = [];
  let resto = q;
  const tomar = (re: RegExp, fn: (m: RegExpMatchArray) => string) => {
    resto = resto.replace(re, (...a) => { lista.push(fn(a as unknown as RegExpMatchArray)); return ' '; });
  };
  tomar(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, (x) => f(x[3], Number(x[2]), x[1]));
  tomar(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g, (x) => f(x[1], Number(x[2]), x[3] ?? anio));
  tomar(new RegExp(`\\b(${MESRE}) (\\d{1,2})\\b(?! (?:de )?(?:${MESRE}))`, 'g'), (x) => f(x[2], MES[x[1]]));
  // El mes escrito una sola vez vale para toda la lista: "6, 7 y 8 de febrero".
  const mesDicho = resto.match(new RegExp(`\\b\\d{1,2} (?:de )?(${MESRE})\\b`));
  const mesLista = mesDicho ? MES[mesDicho[1]] : mesBase;
  tomar(new RegExp(`\\b(?:(?:el|dia|del|al) )*(\\d{1,2}) (?:de )?(${MESRE})(?: (?:de |del )?(20\\d\\d))?\\b`, 'g'), (x) => f(x[1], MES[x[2]], x[3] ?? anio));
  const hayFechas = lista.length > 0;
  tomar(/\b(?:el|dia|dias|del|al|los|domingo|lunes|martes|miercoles|jueves|viernes|sabado) (\d{1,2})\b/g, (x) => f(x[1], mesLista));
  if (hayFechas || lista.length || comparando) tomar(/(?<=\s)(\d{1,2})(?=\s)/g, (x) => f(x[1], mesLista));
  if (lista.length) {
    // "viernes 6 de febrero": el nombre del día ya está resuelto por el número.
    return terminar(lista, false, resto);
  }

  const mesSolo = q.match(new RegExp(`\\b(?:en|de|durante) (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\\b`));
  if (mesSolo) {
    if (MES[mesSolo[1]] === mesBase) return { ...res, todo: true, resto: q.replace(mesSolo[0], ' ') };
    return terminar([f(1, MES[mesSolo[1]])], false, q.replace(mesSolo[0], ' '));
  }

  const nombres = [...q.matchAll(/\b(domingo|lunes|martes|miercoles|jueves|viernes|sabado)s?\b/g)].map((x) => x[1]);
  if (nombres.length) {
    const porNombre = nombres.map((n) => dias.filter((d) => diaSemana(d) === SEMANA[n]));
    const limpio = q.replace(/\b(el |los )?(domingo|lunes|martes|miercoles|jueves|viernes|sabado)s?\b/g, ' ');
    const plural = /\blos (domingo|lunes|martes|miercoles|jueves|viernes|sabado)/.test(q);
    if (nombres.length === 1 && porNombre[0].length > 1 && !plural && !comparando) return { ...res, problema: 'fecha_ambigua' };
    return terminar(porNombre.flat(), false, limpio);
  }
  return res;
}
