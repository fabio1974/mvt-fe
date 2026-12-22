import { defineConfig } from '@playwright/test';

/**
 * Painel da loja contra o BACKEND REAL LOCAL (localhost:8080) e o banco do docker
 * zapi10-local-db. O Google Maps é de mentira (não gasta a chave); todo o resto é de verdade.
 *
 *   npx playwright test -c e2e/store-real/playwright.config.ts
 *
 * Cria os usuários pw.store1, pw.store2 e pw.courier (@mvt.com) no começo e apaga tudo o que
 * eles geraram no fim (global-setup/teardown). Uma entrega por vez: 1 worker, em série.
 * O lado do motoboy vai pela API; o da loja, sempre pela tela.
 * NUNCA rode com `--mode production` nem com E2E_API fora do localhost (fixtures.ts recusa).
 *
 *   STOREREAL_PORT=5197   porta do Vite próprio
 *   STOREREAL_SHOTS=...   pasta das capturas
 *   STOREPANEL_VITE_CONFIG=  outro arquivo de configuração do Vite (opcional)
 *   STOREPANEL_CHROMIUM=  executável do Chromium já baixado
 */
const PORT = Number(process.env.STOREREAL_PORT || 5197);

export default defineConfig({
  testDir: '.',
  testMatch: /store-panel\.real\.ts/,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: process.env.STOREPANEL_TMP || './test-results',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    video: 'off',
    screenshot: 'off',
    headless: true,
    launchOptions: process.env.STOREPANEL_CHROMIUM ? { executablePath: process.env.STOREPANEL_CHROMIUM } : {},
    locale: 'pt-BR',
    timezoneId: 'America/Fortaleza',
  },
  projects: (['escuro', 'claro'] as const).flatMap((tema) => {
    const metadata = { theme: tema === 'escuro' ? 'dark' : 'light' };
    return [
      { name: `celular-${tema}`, metadata, use: { browserName: 'chromium' as const, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } },
      { name: `desktop-${tema}`, metadata, use: { browserName: 'chromium' as const, viewport: { width: 1366, height: 900 } } },
    ];
  }),
  webServer: {
    command: `npx vite --port ${PORT} --strictPort${process.env.STOREPANEL_VITE_CONFIG ? ` --config ${process.env.STOREPANEL_VITE_CONFIG}` : ''}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
    cwd: '../..',
  },
});
