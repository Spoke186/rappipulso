import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, POST } from '../api/interpretar';
import { vacia, validarConsulta } from '../compartido/consulta';

const contexto = { filtro: { desde: '2026-02-01', hasta: '2026-02-11', horaDesde: '00:00', horaHasta: '23:59' }, anterior: null, instanteAnterior: null };
let ip = 0;
const pedir = (cuerpo: unknown, desde = `10.0.0.${++ip}`) => POST(new Request('http://x/api/interpretar', { method: 'POST', headers: { 'x-forwarded-for': desde }, body: JSON.stringify(cuerpo) }));
const modeloDice = (contenido: string, status = 200) =>
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: contenido } }] }), { status })));

beforeEach(() => { vi.stubEnv('DEEPSEEK_API_KEY', 'clave-de-prueba'); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('función interpretar', () => {
  it('informa el modo y no expone la clave', async () => {
    expect(await GET().json()).toEqual({ modo: 'modelo' });
    vi.stubEnv('DEEPSEEK_API_KEY', '');
    expect(await GET().json()).toEqual({ modo: 'local' });
    expect((await pedir({ pregunta: 'máximo', contexto })).status).toBe(503);
  });
  it('acepta una consulta válida y manda la clave solo al proveedor', async () => {
    modeloDice(JSON.stringify(vacia('maximo')));
    const r = await pedir({ pregunta: '¿máximo?', contexto });
    const cuerpo = await r.text();
    expect(JSON.parse(cuerpo)).toEqual({ consulta: vacia('maximo') });
    expect(cuerpo).not.toContain('clave-de-prueba');
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://api.deepseek.com/chat/completions');
    expect((init!.headers as Record<string, string>).authorization).toBe('Bearer clave-de-prueba');
  });
  it.each([
    ['intención desconocida', JSON.stringify({ ...vacia('maximo'), intencion: 'borrar' })],
    ['campo extra con una cifra', JSON.stringify({ ...vacia('maximo'), respuesta: 123 })],
    ['fecha imposible', JSON.stringify({ ...vacia('maximo'), desde: '2026-02-31', hasta: '2026-02-31' })],
    ['texto libre', 'El máximo fue 9 millones'],
  ])('descarta %s', async (_n, contenido) => {
    modeloDice(contenido);
    expect((await pedir({ pregunta: '¿máximo?', contexto })).status).toBe(502);
  });
  it('completa campos ausentes, pero no una intención ausente', async () => {
    modeloDice('{"intencion":"maximo"}');
    expect(await (await pedir({ pregunta: '¿máximo?', contexto })).json()).toEqual({ consulta: vacia('maximo') });
    modeloDice('{"desde":null}');
    expect((await pedir({ pregunta: '¿máximo?', contexto })).status).toBe(502);
  });
  it('reintenta una vez si la respuesta llega vacía', async () => {
    const f = vi.fn().mockImplementationOnce(async () => new Response(JSON.stringify({ choices: [{ message: { content: '  ' } }] })))
      .mockImplementationOnce(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(vacia('promedio')) } }] })));
    vi.stubGlobal('fetch', f);
    expect((await pedir({ pregunta: '¿promedio?', contexto })).status).toBe(200);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('frena las ráfagas de una misma dirección', async () => {
    modeloDice(JSON.stringify(vacia('maximo')));
    const estados = [];
    for (let i = 0; i < 21; i++) estados.push((await pedir({ pregunta: '¿máximo?', contexto }, '10.9.9.9')).status);
    expect(estados.slice(0, 20).every((e) => e === 200)).toBe(true);
    expect(estados[20]).toBe(429);
  });
  it('responde 502 si el proveedor falla', async () => {
    modeloDice('{}', 500);
    expect((await pedir({ pregunta: '¿máximo?', contexto })).status).toBe(502);
  });
  it('rechaza peticiones inválidas sin llamar al modelo', async () => {
    modeloDice('{}');
    for (const c of [null, {}, { pregunta: 'x'.repeat(301), contexto }, { pregunta: 'máximo' }]) expect((await pedir(c)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
});

it('el contrato exige coherencia entre campos', () => {
  expect(validarConsulta({ ...vacia('valor') })).toBeNull();
  expect(validarConsulta({ ...vacia('maximo'), desde: '2026-02-01' })).toBeNull();
  expect(validarConsulta({ ...vacia('caidas'), cantidad: 50 })).toBeNull();
  expect(validarConsulta({ ...vacia('comparar'), fechas: ['2026-02-01'] })).toBeNull();
  expect(validarConsulta({ ...vacia('no_soportada') })).toBeNull();
});
