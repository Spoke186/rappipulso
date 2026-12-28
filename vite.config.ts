import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Sirve api/interpretar.ts en `dev` y `preview` igual que lo hará Vercel. */
function funcionesLocales(): Plugin {
  const montar = (uso: Connect.Server, cargar: () => Promise<{ GET: () => Response; POST: (r: Request) => Promise<Response> }>) => {
    uso.use('/api/interpretar', async (req, res) => {
      try {
        const mod = await cargar();
        let r: Response;
        if (req.method === 'GET') r = mod.GET();
        else if (req.method === 'POST') {
          const partes: Buffer[] = [];
          for await (const p of req) partes.push(p as Buffer);
          r = await mod.POST(new Request('http://localhost/api/interpretar', { method: 'POST', body: Buffer.concat(partes) }));
        } else r = new Response(null, { status: 405 });
        res.statusCode = r.status;
        r.headers.forEach((v, k) => res.setHeader(k, v));
        res.end(await r.text());
      } catch (e) {
        console.error(e);
        res.statusCode = 500;
        res.end();
      }
    });
  };
  return {
    name: 'funciones-locales',
    configureServer(s) {
      montar(s.middlewares, () => s.ssrLoadModule('/api/interpretar.ts') as never);
    },
    async configurePreviewServer(s) {
      const { createServer } = await import('vite');
      const aux = await createServer({ configFile: false, server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'error' });
      s.httpServer.on('close', () => void aux.close());
      montar(s.middlewares, () => aux.ssrLoadModule('/api/interpretar.ts') as never);
    },
  };
}

export default defineConfig(({ mode }) => {
  // La clave queda en el proceso de Node; nunca llega al navegador.
  const env = { ...loadEnv(mode, '..', 'DEEPSEEK_'), ...loadEnv(mode, process.cwd(), 'DEEPSEEK_') };
  for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
  return { plugins: [react(), funcionesLocales()] };
});
