import { test, expect } from '@playwright/test';
import { API, authFile, monitor, tokenOf } from './helpers';

/**
 * Lista de estabelecimentos do ADMIN: cada opção de "Tipo de estabelecimento" (e "Grupo") manda o
 * filtro ao backend, que responde com o mesmo total da consulta direta à API.
 */
test.use({ storageState: authFile('ADMIN') });

test('filtro por tipo de estabelecimento', async ({ page, request }) => {
  const net = monitor(page);
  await page.goto('/estabelecimentos');
  const type = page.getByTestId('filter-store-type');
  await expect(type.locator('option')).toHaveCount(14); // Todos + 12 tipos + Não informado

  const total = async (query: string) => {
    const r = await request.get(`${API}/api/users?role=CLIENT&size=1${query}`, {
      headers: { Authorization: `Bearer ${tokenOf('ADMIN')}` },
    });
    expect(r.status()).toBe(200);
    const d = await r.json();
    return d.totalElements ?? d.page?.totalElements;
  };

  const values = await type.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  for (const value of values.filter(Boolean)) {
    const wait = page.waitForResponse((r) => r.url().includes('/api/users?') && r.url().includes(`storeType=${value}`));
    await type.selectOption(value);
    const res = await wait;
    expect(res.status()).toBe(200);
    const d = await res.json();
    expect(d.totalElements ?? d.page?.totalElements, value).toBe(await total(`&storeType=${value}`));
  }

  // Combina com "Sem grupo" e volta para "Todos" sem o filtro na chamada.
  const both = page.waitForResponse((r) => r.url().includes('storeType=NONE') && r.url().includes('withoutGroup=true'));
  await page.getByTestId('filter-without-group').selectOption('true');
  expect((await both).status()).toBe(200);
  const clean = page.waitForResponse((r) => r.url().includes('/api/users?') && !r.url().includes('storeType'));
  await type.selectOption('');
  expect((await clean).status()).toBe(200);

  expect(net.failures).toEqual([]);
  await page.screenshot({ path: process.env.SHOT || 'test-results/store-type.png' });
});
