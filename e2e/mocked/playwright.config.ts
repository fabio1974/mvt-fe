import { defineConfig } from '@playwright/test';

/**
 * Painel da loja (StorePanel) com o backend TODO simulado no navegador.
 *
 *   npx playwright test -c e2e/mocked/playwright.config.ts
 *
 * Não precisa de backend, banco nem internet: as chamadas a localhost:8080 e ao
 * Google Maps são respondidas pelo próprio teste (nada chega a um backend de verdade,
 * mesmo que haja um rodando na 8080). Sobe um Vite próprio numa porta separada e o
 * derruba ao fim. Só capturas de tela (sem trace nem vídeo).
 *
 *   STOREPANEL_SHOTS=/caminho   pasta das capturas (padrão: e2e/mocked/shots)
 *   STOREPANEL_PORT=5199        porta do Vite
 *   STOREPANEL_VITE_CONFIG=/caminho/vite.config.ts   outro arquivo de configuração do Vite (opcional)
 *   STOREPANEL_CHROMIUM=/caminho/do/executável   usa um Chromium já baixado (evita
 *                               `playwright install` quando a revisão em cache é outra)
 */
const PORT = Number(process.env.STOREPANEL_PORT || 5199);

export default defineConfig({
  testDir: '.',
  testMatch: /store-panel\.mocked\.ts/,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 3,
  retries: 0,
  reporter: [['list']],
  outputDir: process.env.STOREPANEL_TMP || './test-results',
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
  // Cada largura roda nos dois temas (o painel da loja abre no escuro por padrão).
  projects: (['escuro', 'claro'] as const).flatMap((tema) => {
    const metadata = { theme: tema === 'escuro' ? 'dark' : 'light' };
    return [
      {
        name: `celular-${tema}`,
        metadata,
        use: { browserName: 'chromium' as const, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
      },
      {
        name: `desktop-${tema}`,
        metadata,
        use: { browserName: 'chromium' as const, viewport: { width: 1366, height: 900 } },
      },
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
