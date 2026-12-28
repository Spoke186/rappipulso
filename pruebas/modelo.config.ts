import { defineConfig, loadEnv } from 'vite';
// Llama a DeepSeek de verdad: npm run test:modelo. Consume saldo (menos de un centavo de dólar).
const env = { ...loadEnv('test', '..', 'DEEPSEEK_'), ...loadEnv('test', '.', 'DEEPSEEK_') };
export default defineConfig({ test: { include: ['pruebas/modelo.vivo.ts'], env, testTimeout: 20_000, maxConcurrency: 6 } } as never);
