/* eslint-disable @typescript-eslint/no-explicit-any -- respostas cruas da API, em código de teste */
import { test, expect, type Locator, type Page } from '@playwright/test';
import path from 'node:path';
import { DEG_PER_PX, installFakeGoogle } from '../mocked/fakeGoogle';
import {
  API, COURIER, NEW_STORE, STORE, STORE_POINT,
  apiCompletedDelivery, apiCreateDelivery, businessModel, call, courierAccept, courierArrived, courierCompleteStop,
  courierNotDelivered, courierPickup, courierSkipStop, deliveryRow, lastDeliveryId, login, payStorePix, purgeActivity,
  resetCourier, resetNewStore, rows, sql, stopRows, userId, waitBackend,
} from './fixtures';

/**
 * Painel da loja contra o backend real local. Loja = sempre pela tela; motoboy = pela API.
 * Cada teste começa com a loja sem entregas (purgeActivity) e confere o que a tela mostra
 * contra o banco. Qualquer resposta 5xx da API durante um teste derruba o teste.
 */

const SHOTS = process.env.STOREREAL_SHOTS || path.resolve('e2e/store-real/shots');

interface Watch { serverErrors: string[]; clientErrors: string[]; pageErrors: string[] }
const watches = new WeakMap<Page, Watch>();

async function openAs(page: Page, username: string, route: string): Promise<Watch> {
  const session = await login(username);
  const theme = (test.info().project.metadata as { theme?: string }).theme || 'dark';
  await page.addInitScript(([token, user, mode]) => {
    const u = user as Record<string, unknown>;
    localStorage.setItem('authToken', token as string);
    if (u.userId) localStorage.setItem('userId', String(u.userId));
    if (u.name) localStorage.setItem('userName', String(u.name));
    if (u.username) localStorage.setItem('userEmail', String(u.username));
    if (u.role) localStorage.setItem('userRole', String(u.role));
    localStorage.setItem('sidebarCollapsed', 'true');
    localStorage.setItem('themeMode', mode as string);
  }, [session.token, session.user, theme] as const);
  await installFakeGoogle(page);
  let watch = watches.get(page);
  if (!watch) {
    const created: Watch = { serverErrors: [], clientErrors: [], pageErrors: [] };
    watch = created;
    watches.set(page, created);
    page.on('response', (res) => {
      if (!res.url().startsWith(API)) return;
      const line = `${res.request().method()} ${res.url().replace(API, '')} -> ${res.status()}`;
      if (res.status() >= 500) created.serverErrors.push(line);
      else if (res.status() >= 400) created.clientErrors.push(line);
    });
    page.on('pageerror', (err) => created.pageErrors.push(String(err).slice(0, 300)));
  }
  await page.goto(route);
  return watch;
}

async function shot(page: Page, name: string) {
  const style = await page.addStyleTag({ content: '.serra-footer{position:static !important}' });
  await page.screenshot({ path: path.join(SHOTS, `${test.info().project.name}-${name}.png`), fullPage: true, animations: 'disabled' });
  await style.evaluate((el) => el.remove());
}

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'a página não deve rolar na horizontal').toBeLessThanOrEqual(1);
}

async function touch(page: Page, target: Locator) {
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

const money = (v: number) => `R$ ${v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const addressField = (page: Page) => page.getByRole('combobox', { name: 'Para onde vai?' });
const suggestion = (page: Page, name: string | RegExp) => page.getByRole('option', { name });
const submitReady = (page: Page) => page.getByRole('button', { name: /Chamar motoboy — R\$/ });
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Entregas da loja' }).getByRole('button', { name });
/** "Flores, 250" / "Dom José, 300": o que identifica o endereço, seja qual for a abreviação. */
const streetKey = (text: string) => (text.match(/(Flores|Dom José|Mapa), ?(\w+)/) || [text])[0];

/** Valor que o botão "Chamar motoboy — R$ X" mostra. */
async function quotedFee(page: Page): Promise<number> {
  const text = (await submitReady(page).innerText()).replace(/\s+/g, ' ');
  return Number(text.match(/R\$ ([\d.,]+)/)![1].replace(/\./g, '').replace(',', '.'));
}

/** Escolhe um endereço na busca indicada. */
async function pick(page: Page, field: Locator, typed: string, option: RegExp) {
  await field.pressSequentially(typed, { delay: 15 });
  await touch(page, suggestion(page, option));
}

async function dragPin(page: Page, dx: number, dy: number) {
  const pin = page.locator('.sp-map [data-pin]').first();
  // no meio da tela: na borda de baixo o pino fica atrás do rodapé fixo do site
  await pin.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  // espera o mapa parar de se ajeitar (no celular ele ainda muda de tamanho logo depois de abrir)
  let box = (await pin.boundingBox())!;
  for (let i = 0; i < 20; i += 1) {
    await page.waitForTimeout(200);
    const again = (await pin.boundingBox())!;
    const still = Math.abs(again.x - box.x) < 0.5 && Math.abs(again.y - box.y) < 0.5;
    box = again;
    if (still) break;
  }
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 6 });
  await page.mouse.up();
}

let cfg: Record<string, any> = {};

test.beforeAll(async () => {
  await waitBackend();
  cfg = await businessModel();
});

test.beforeEach(async () => {
  await waitBackend();
  purgeActivity();
  resetCourier();
});

test.afterEach(async ({ page }) => {
  const watch = watches.get(page);
  if (!watch) return;
  expect(watch.serverErrors, 'a API não pode responder 5xx').toEqual([]);
  expect(watch.pageErrors, 'a página não pode quebrar').toEqual([]);
});

// ---------------------------------------------------------------------------
// Loja nova, endereço
// ---------------------------------------------------------------------------

test('loja nova sem endereço: CTA leva ao cadastro; cadastra pela busca (POST), corrige o número sem mover o pino e arrasta o pino (PUT)', async ({ page }) => {
  resetNewStore();
  const id = userId(NEW_STORE);
  const saved = () => rows(`select street, number, neighborhood, latitude, longitude, is_default, city_id, coalesce(complement,''), coalesce(reference_point,'') from addresses where user_id='${id}'`);
  await openAs(page, NEW_STORE, '/');
  await expect(page.getByText('Cadastre o endereço da loja')).toBeVisible();
  await shot(page, 'r01-loja-nova-inicio');

  // "Pedir entrega" também manda cadastrar
  await page.goto('/loja/pedir-entrega');
  await page.getByRole('button', { name: 'Cadastrar endereço' }).click();
  await expect(page).toHaveURL(/\/loja\/endereco$/);
  const field = page.getByRole('combobox', { name: 'Onde fica a loja?' });
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page.getByText('Falta dizer onde fica a loja.')).toBeVisible();
  expect(saved()).toHaveLength(0);

  await pick(page, field, 'Diogo Gomes', /Rua Coronel Diogo Gomes/);
  await expect(page.getByText('Loja marcada no mapa')).toBeVisible();
  await page.getByLabel('Número').fill('45');
  await page.getByLabel(/Complemento/).fill('loja 2');
  await page.getByLabel(/Ponto de referência/).fill('ao lado da farmácia');
  await expect(page.getByText('Cidade: Sobral - CE')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, 'r02-endereco-novo');
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/Saindo de: Rua Coronel Diogo Gomes, 45/)).toBeVisible();
  // banco: número digitado, ponto da busca (não mexeu), padrão, cidade Sobral
  let [a] = saved();
  expect(saved()).toHaveLength(1);
  expect([a[0], a[1], a[2], a[5], a[6], a[7], a[8]]).toEqual(['Rua Coronel Diogo Gomes', '45', 'Centro', 't', '1058', 'loja 2', 'ao lado da farmácia']);
  expect([Number(a[3]), Number(a[4])]).toEqual([-3.69, -40.352]);

  // trocar: corrige só o número (o ponto fica) e salva (PUT)
  await page.goto('/loja/pedir-entrega');
  await page.getByRole('button', { name: 'Alterar endereço da loja' }).click();
  await expect(page.getByText('Loja marcada no mapa')).toBeVisible();
  await expect(page.getByLabel('Número')).toHaveValue('45');
  await page.getByLabel('Número').fill('47A');
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/Saindo de: Rua Coronel Diogo Gomes, 47A/)).toBeVisible();
  [a] = saved();
  expect([a[1], Number(a[3]), Number(a[4])]).toEqual(['47A', -3.69, -40.352]);

  // arrastar o pino: muda o ponto e reescreve rua, número e bairro pelo do novo lugar
  await page.goto('/loja/endereco');
  await expect(page.getByText('Loja marcada no mapa')).toBeVisible();
  await dragPin(page, 40, 30);
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(page.getByLabel('Número')).toHaveValue('77');
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText(/Saindo de: Rua do Mapa, 77/)).toBeVisible();
  expect(saved(), 'continua um endereço só (PUT, não outro POST)').toHaveLength(1);
  [a] = saved();
  expect([a[0], a[1], a[2]]).toEqual(['Rua do Mapa', '77', 'Derby']);
  expect(Number(a[3])).toBeCloseTo(-3.69 - 30 * DEG_PER_PX, 4);
  expect(Number(a[4])).toBeCloseTo(-40.352 + 40 * DEG_PER_PX, 4);
  resetNewStore();
});

// ---------------------------------------------------------------------------
// Pedir
// ---------------------------------------------------------------------------

test('pedir 1 parada: busca, número editado sem mover o pino, detalhes; frete da tela = banco; cancelar antes do aceite', async ({ page }) => {
  await openAs(page, STORE, '/loja/pedir-entrega');
  await expect(page.locator('.sp-map [data-store]')).toBeVisible();
  await pick(page, addressField(page), 'Rua das Flo', /Rua das Flores, 10/);
  await expect(submitReady(page)).toBeVisible();
  await page.getByLabel('Número').fill('10B');
  await page.getByRole('button', { name: /detalhes/ }).click();
  await page.getByLabel('Ponto de referência').fill('ao lado da farmácia');
  await page.getByLabel(/Quem recebe/).fill('Maria PW');
  await page.getByLabel(/Telefone/).fill('88999991234');
  const fee = await quotedFee(page);
  await expectNoSidewaysScroll(page);
  await shot(page, 'r03-pedir-uma-parada');
  await submitReady(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  await expect(page.getByText('Procurando motoboy…')).toBeVisible();

  const id = lastDeliveryId(STORE);
  const d = deliveryRow(id);
  const [stop] = stopRows(id);
  expect(d.status).toBe('PENDING');
  expect(stop.address).toContain('Rua das Flores, 10B');
  expect([stop.lat, stop.lng], 'número editado não moveu o ponto').toEqual([-3.695, -40.358]);
  expect(d.shippingFee, 'frete do banco = frete que a tela mostrou').toBeCloseTo(fee, 2);
  const [extra] = rows(`select coalesce(reference_point,''), coalesce(recipient_name,''), coalesce(recipient_phone,''), coalesce(neighborhood,'') from delivery_stops where id=${stop.id}`);
  expect(extra).toEqual(['ao lado da farmácia', 'Maria PW', '88999991234', 'Centro']);
  const card = page.getByRole('article', { name: `Entrega ${id}` });
  await expect(card.getByText(money(d.shippingFee)).first()).toBeVisible();

  // cancelar antes do aceite, com motivo
  await card.getByRole('button', { name: /Cancelar entrega/ }).click();
  await page.getByLabel('Por que está cancelando?').selectOption({ label: 'Pedi por engano' });
  await page.locator('.sp-modal-body').getByRole('button', { name: 'Cancelar entrega' }).click();
  await expect(page.getByText('Nenhuma entrega em andamento')).toBeVisible();
  const [c] = rows(`select status, coalesce(cancellation_reason,'') from deliveries where id=${id}`);
  expect(c[0]).toBe('CANCELLED');
  expect(c[1]).toContain('Pedi por engano');
});

test('pedir arrastando o pino: o endereço é reescrito pelo mapa e vai o ponto novo; recarregar mantém o rascunho; pedir limpa', async ({ page }) => {
  await openAs(page, STORE, '/loja/pedir-entrega');
  await pick(page, addressField(page), 'Rua das Flo', /Rua das Flores, 10/);
  await expect(submitReady(page)).toBeVisible();
  await dragPin(page, 50, -20);
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(submitReady(page)).toBeVisible();
  // recarregar não perde o pedido montado
  await page.reload();
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(submitReady(page)).toBeVisible();
  await submitReady(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  const id = lastDeliveryId(STORE);
  const [stop] = stopRows(id);
  expect(stop.address).toContain('Rua do Mapa, 77');
  expect(stop.lat).toBeCloseTo(-3.695 + 20 * DEG_PER_PX, 4);
  expect(stop.lng).toBeCloseTo(-40.358 + 50 * DEG_PER_PX, 4);
  // pedido feito: a tela de pedir volta vazia
  await tab(page, 'Pedir').click();
  await expect(addressField(page)).toHaveValue('');
});

test('pedir 3 paradas fora de ordem: cartões, pinos, frete e pedido na ordem da rota; o banco grava a mesma ordem; remover parada', async ({ page }) => {
  await openAs(page, STORE, '/loja/pedir-entrega');
  // digita da mais longe para a mais perto: Flores 250 (Junco), Dom José 2000, Dom José 300
  await pick(page, addressField(page), 'Rua das Flo', /Rua das Flores, 250/);
  await expect(submitReady(page)).toBeVisible();
  let marked = 1;
  for (const option of [/Dom José, 2000/, /Dom José, 300/]) {
    await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
    await pick(page, page.getByRole('region', { name: 'Nova entrega' }).getByRole('combobox', { name: 'Endereço' }), 'Dom Jos', option);
    marked += 1;
    await expect(page.getByText('Endereço marcado')).toHaveCount(marked);
    await expect(submitReady(page)).toBeVisible();
  }
  // uma quarta, só para remover
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  await expect(page.locator('.sp-stop')).toHaveCount(4);
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('button', { name: /Remover/ }).click();
  await expect(page.locator('.sp-stop')).toHaveCount(3);
  await expect(submitReady(page)).toBeVisible();

  // ordem na tela (cartão = pino)
  const screenOrder = (await page.locator('.sp-stop .sp-marked-address').allInnerTexts()).map(streetKey);
  expect(screenOrder[0], 'a mais perto da loja vem primeiro').toBe('Dom José, 300');
  expect([...screenOrder].sort()).toEqual(['Dom José, 2000', 'Dom José, 300', 'Flores, 250']);
  for (const n of [1, 2, 3]) await expect(page.getByRole('region', { name: `Entrega ${n}` }).locator('.sp-pin-badge')).toHaveText(String(n));
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(3);
  const fee = await quotedFee(page);
  await expectNoSidewaysScroll(page);
  await shot(page, 'r04-tres-paradas');
  await submitReady(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);

  const id = lastDeliveryId(STORE);
  const d = deliveryRow(id);
  const stops = stopRows(id);
  expect(stops).toHaveLength(3);
  expect(stops.map((s) => streetKey(s.address)), 'banco: paradas 1..3 na mesma ordem dos cartões').toEqual(screenOrder);
  expect(d.shippingFee, 'frete do banco = frete da tela').toBeCloseTo(fee, 2);
  // 2 paradas extras cobradas
  expect(d.shippingFee).toBeGreaterThanOrEqual(Number(cfg.minimumShippingFee ?? 0) + 2 * Number(cfg.additionalStopFee ?? 0) - 0.001);
  // cartão em Entregas lista as três, na mesma ordem
  const card = page.getByRole('article', { name: `Entrega ${id}` });
  await expect(card.locator('.sp-destinations > li')).toHaveCount(3);
  const listed = (await card.locator('.sp-destinations > li').allInnerTexts()).map(streetKey);
  expect(listed).toEqual(screenOrder);
  await expectNoSidewaysScroll(page);
  await shot(page, 'r05-tres-paradas-em-entregas');
});

// ---------------------------------------------------------------------------
// Acompanhar
// ---------------------------------------------------------------------------

test('acompanhar: aceite, chegou na loja, coletou e concluída; código no cartão com WhatsApp; Ver no mapa; some da lista e aparece no Histórico', async ({ page }) => {
  const created = await apiCreateDelivery(['centro']);
  const id = created.id as number;
  await openAs(page, STORE, '/loja/entregas');
  const card = page.getByRole('article', { name: `Entrega ${id}` });
  await expect(card.getByText('Procurando motoboy…')).toBeVisible();

  await courierAccept(id);
  await expect(card.getByText(/está indo buscar na loja/)).toBeVisible({ timeout: 30_000 });
  await expect(card.locator('.sp-badge').first()).toHaveText('Motoboy a caminho da loja');
  await expect(card.getByText(/Motoboy PW/).first()).toBeVisible();
  // código do destinatário + WhatsApp para o telefone de quem recebe
  const seenByStore = (await call('GET', `/deliveries/${id}`, (await login(STORE)).token)).data;
  if (seenByStore.deliveryCodeRequired !== false && seenByStore.deliveryCode) {
    const code = seenByStore.deliveryCode as string;
    await expect(card.getByText(code, { exact: true })).toBeVisible();
    const wa = card.getByRole('link', { name: /WhatsApp/ }).first();
    await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/5588999990000\?text=/);
    expect(decodeURIComponent((await wa.getAttribute('href')) || '')).toContain(`*${code}*`);
    // o motoboy nunca recebe o código
    const seenByCourier = (await call('GET', `/deliveries/${id}`, (await login(COURIER)).token)).data;
    expect(JSON.stringify(seenByCourier), 'o motoboy não pode ver o código').not.toContain(`"${code}"`);
  } else {
    expect(cfg.storeDeliveryCodeRequired, 'código exigido na configuração, mas a loja não recebeu').not.toBe(true);
  }
  await shot(page, 'r06-aceita');

  await courierArrived(id);
  await expect(card.getByText(/chegou na loja/).first()).toBeVisible({ timeout: 30_000 });
  await expect(card.locator('.sp-badge').first()).toHaveText('Motoboy chegou na loja'); // título e etiqueta iguais

  await courierPickup(id);
  await expect(card.getByText(/saiu para entregar/)).toBeVisible({ timeout: 30_000 });
  await expect(card.getByRole('button', { name: /Cancelar entrega/ })).toHaveCount(0); // depois da coleta não cancela

  // Ver no mapa (entrega ativa)
  await card.getByRole('button', { name: /Ver no mapa/ }).click();
  await expect(page.getByTitle('Fechar', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recarregar' })).toBeVisible();
  await expect(page.getByText('mapa de teste').last()).toBeVisible(); // o mapa da entrega abriu (o traçado real depende do Google de verdade)
  await shot(page, 'r07-ver-no-mapa-ativa');
  await page.reload(); // fecha a janela do mapa

  await courierCompleteStop(id, stopRows(id)[0].id);
  expect(deliveryRow(id).status).toBe('COMPLETED');
  await expect(page.getByText('Nenhuma entrega em andamento')).toBeVisible({ timeout: 30_000 });

  // Histórico: entregue, a pagar, valor do banco
  await tab(page, 'Histórico').click();
  const past = page.getByRole('article', { name: `Entrega ${id}` });
  await expect(past.locator('.sp-badge').first()).toHaveText('Entregue');
  await expect(past.getByText('A pagar')).toBeVisible();
  await expect(past.getByText(money(deliveryRow(id).shippingFee)).first()).toBeVisible();
  await expect(past.getByText(/Entregue às \d{2}:\d{2}/)).toBeVisible();
  await past.getByRole('button', { name: /Ver no mapa/ }).click();
  await expect(page.getByTitle('Fechar', { exact: true })).toBeVisible();
  await page.waitForTimeout(800);
  await shot(page, 'r08-ver-no-mapa-historico');
});

// ---------------------------------------------------------------------------
// Não entregas
// ---------------------------------------------------------------------------

const SKIP_REASONS = ['CLIENTE_AUSENTE', 'ENDERECO_NAO_ENCONTRADO', 'CLIENTE_RECUSOU', 'CODIGO_NAO_INFORMADO', 'LOCAL_INSEGURO', 'OUTRO'];
const SKIP_NOTE = 'portão trancado e cachorro solto';

test('parada não entregue com CADA motivo: a tela mostra o motivo em português (e a observação do "Outro"); parcial cobra taxa proporcional', async ({ page }) => {
  const ids: number[] = [];
  // três entregas de 3 paradas cobrem os 6 motivos: cada uma pula 2 e entrega 1 (parcial)
  for (const group of [SKIP_REASONS.slice(0, 2), SKIP_REASONS.slice(2, 4), SKIP_REASONS.slice(4, 6)]) {
    resetCourier();
    const d = await apiCreateDelivery(['centro', 'derby', 'junco']);
    ids.push(d.id);
    await courierAccept(d.id);
    await courierPickup(d.id);
    const stops = stopRows(d.id);
    // fora da ordem sugerida, de propósito: o motoboy é livre
    await courierSkipStop(d.id, stops[2].id, group[0], group[0] === 'OUTRO' ? SKIP_NOTE : undefined);
    await courierSkipStop(d.id, stops[0].id, group[1], group[1] === 'OUTRO' ? SKIP_NOTE : undefined);
    await courierCompleteStop(d.id, stops[1].id);
    expect(deliveryRow(d.id).status).toBe('COMPLETED');
  }
  await openAs(page, STORE, '/loja/historico');
  const pct = Number(cfg.storeUndeliveredReturnFeePercentage);
  for (const [i, id] of ids.entries()) {
    const card = page.getByRole('article', { name: `Entrega ${id}` });
    await expect(card.locator('.sp-badge').first()).toHaveText('Entregue em parte');
    await expect(card.getByText('1 de 3 entregues · 2 não entregues')).toBeVisible();
    const api = (await call('GET', `/deliveries/${id}`, (await login(STORE)).token)).data;
    for (const reason of SKIP_REASONS.slice(i * 2, i * 2 + 2)) {
      const label = api.stops.find((s: any) => s.skipReason === reason)?.skipReasonLabel as string | undefined;
      expect(label, `o backend manda o texto do motivo ${reason}`).toBeTruthy();
      await expect(card.getByText(new RegExp(`Não entregue.*: ${escapeRe(label || '')}`))).toBeVisible();
    }
    // taxa de devolução proporcional: frete × % × (não entregues ÷ total); o frete continua devido
    const [total, fee] = rows(`select shipping_fee, coalesce(return_fee,0) from deliveries where id=${id}`)[0].map(Number);
    if (pct > 0) {
      // proporcional; pelo contrato novo, nunca abaixo do valor de uma parada extra
      const proportional = ((total - fee) * pct) / 100 * (2 / 3);
      const floor = Number(cfg.additionalStopFee ?? 0);
      expect(Math.min(Math.abs(fee - proportional), Math.abs(fee - Math.max(proportional, floor))), `taxa proporcional (2 de 3): ${fee}`).toBeLessThan(0.06);
      await expect(card.getByText('Taxa de devolução')).toBeVisible();
      await expect(card.getByText(money(fee)).first()).toBeVisible();
    }
    await expect(card.getByText(money(total)).first()).toBeVisible();
  }
  await expect(page.getByText(new RegExp(SKIP_NOTE))).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, 'r09-motivos-de-nao-entrega');
});

test('entrega inteira não entregue (taxa cheia): etiqueta "Não entregue", taxa de devolução e total iguais ao banco; entra no que a loja deve', async ({ page }) => {
  const d = await apiCreateDelivery(['centro']);
  await courierAccept(d.id);
  await courierPickup(d.id);
  await courierNotDelivered(d.id, 'RECIPIENT_ABSENT');
  const row = rows(`select status, coalesce(delivery_outcome,''), shipping_fee, coalesce(return_fee,0) from deliveries where id=${d.id}`)[0];
  expect([row[0], row[1]]).toEqual(['COMPLETED', 'NOT_DELIVERED']);
  const total = Number(row[2]);
  const fee = Number(row[3]);
  const pct = Number(cfg.storeUndeliveredReturnFeePercentage);
  expect(Math.min(Math.abs(fee - ((total - fee) * pct) / 100), Math.abs(fee - Math.max(((total - fee) * pct) / 100, Number(cfg.additionalStopFee ?? 0)))), `taxa cheia: ${fee}`).toBeLessThan(0.06);
  await openAs(page, STORE, '/loja/historico');
  const card = page.getByRole('article', { name: `Entrega ${d.id}` });
  await expect(card.locator('.sp-badge').first()).toHaveText('Não entregue');
  if (pct > 0) {
    await expect(card.getByText('Taxa de devolução')).toBeVisible();
    await expect(card.getByText(money(fee)).first()).toBeVisible();
  }
  await expect(card.getByText(money(total)).first()).toBeVisible();
  await tab(page, 'Pagar').click();
  await expect(page.getByRole('region', { name: 'Total a pagar' }).getByText(money(total))).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, 'r10-nao-entregue-taxa-cheia');
});

// ---------------------------------------------------------------------------
// Histórico: todos os filtros
// ---------------------------------------------------------------------------

test('Histórico: período, situação, motoboy e bairro — cada filtro chega ao backend e devolve o que o banco diz', async ({ page }) => {
  const done = await apiCompletedDelivery(['centro']);
  const doneJunco = await apiCompletedDelivery(['junco']);
  const cancelled = (await apiCreateDelivery(['derby'])).id as number;
  const cancel = await call('PATCH', `/deliveries/${cancelled}/cancel?reason=teste`, (await login(STORE)).token);
  expect(cancel.status).toBeLessThan(300);
  const pending = (await apiCreateDelivery(['centro', 'junco'])).id as number;
  resetCourier();
  const accepted = (await apiCreateDelivery(['derby'])).id as number;
  await courierAccept(accepted);
  const storeId = userId(STORE);
  const courierId = userId(COURIER);
  const dbIds = (where: string) => rows(`select d.id from deliveries d where d.client_id='${storeId}' ${where} order by d.id desc`).map((r) => Number(r[0]));
  const shown = async () => {
    await expect(page.getByText('Carregando…')).toHaveCount(0);
    await page.waitForTimeout(400);
    const labels = await page.getByRole('article').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
    return labels.map((l) => Number(l.replace(/\D/g, ''))).sort((x, y) => y - x);
  };
  /** Espera a consulta ao backend com os parâmetros pedidos. */
  const filtered = (pred: (q: URLSearchParams) => boolean) =>
    page.waitForResponse((r) => r.url().startsWith(`${API}/api/deliveries?`) && r.request().method() === 'GET' && new URL(r.url()).searchParams.get('size') !== '200' && pred(new URL(r.url()).searchParams));

  const watch = await openAs(page, STORE, '/loja/historico');
  await expect.poll(shown).toEqual(dbIds(''));
  expect(dbIds('')).toEqual([accepted, pending, cancelled, doneJunco, done]);
  // nenhum filtro é texto livre: 2 datas, 1 select e 2 campos que só aceitam valor da lista
  expect(await page.locator('#sp-hist-status').evaluate((el) => el.tagName)).toBe('SELECT');
  await expect(page.locator('#sp-hist-courier')).toHaveAttribute('role', 'combobox');
  await expect(page.locator('#sp-hist-neighborhood')).toHaveAttribute('role', 'combobox');
  await expect(page.locator('#sp-hist-from')).toHaveAttribute('type', 'date');
  await expect(page.locator('#sp-hist-to')).toHaveAttribute('type', 'date');

  // situação: cada opção
  for (const [value, ids] of [['COMPLETED', [doneJunco, done]], ['CANCELLED', [cancelled]], ['PENDING', [pending]], ['ACCEPTED', [accepted]], ['IN_TRANSIT', []]] as Array<[string, number[]]>) {
    const wait = filtered((q) => q.get('status') === value);
    await page.locator('#sp-hist-status').selectOption(value);
    expect((await wait).status()).toBe(200);
    expect(await shown(), `situação ${value}: tela = banco`).toEqual(dbIds(`and d.status='${value}'`));
    expect(dbIds(`and d.status='${value}'`)).toEqual(ids);
  }
  const waitAll = filtered((q) => !q.get('status'));
  await page.locator('#sp-hist-status').selectOption('');
  await waitAll;

  // motoboy: lista só com quem já atendeu a loja; texto fora da lista não vira filtro
  const courier = page.locator('#sp-hist-courier');
  await courier.fill('zzz');
  await expect(page.getByText('Nenhum motoboy com esse nome')).toBeVisible();
  await courier.fill('moto');
  const waitCourier = filtered((q) => q.get('courier') === courierId);
  await touch(page, page.getByRole('option', { name: /Motoboy PW/ }));
  expect((await waitCourier).status()).toBe(200);
  expect(await shown(), 'motoboy: tela = banco').toEqual(dbIds(`and d.courier_id='${courierId}'`));
  expect(dbIds(`and d.courier_id='${courierId}'`)).toEqual([accepted, doneJunco, done]);
  const waitNoCourier = filtered((q) => !q.get('courier'));
  await page.getByRole('button', { name: 'Limpar Motoboy' }).click();
  await waitNoCourier;

  // bairro: lista dos bairros das entregas da loja
  const hood = page.locator('#sp-hist-neighborhood');
  await hood.fill('jun');
  const waitHood = filtered((q) => q.get('neighborhood') === 'Junco');
  await touch(page, page.getByRole('option', { name: 'Junco' }));
  expect((await waitHood).status()).toBe(200);
  const junco = dbIds(`and exists (select 1 from delivery_stops s where s.delivery_id=d.id and s.neighborhood='Junco')`);
  expect(await shown(), 'bairro: tela = banco').toEqual(junco);
  expect(junco).toEqual([pending, doneJunco]);
  // bairro + situação juntos
  const waitBoth = filtered((q) => q.get('neighborhood') === 'Junco' && q.get('status') === 'COMPLETED');
  await page.locator('#sp-hist-status').selectOption('COMPLETED');
  expect((await waitBoth).status()).toBe(200);
  expect(await shown(), 'bairro + situação').toEqual([doneJunco]);
  await expectNoSidewaysScroll(page);
  await shot(page, 'r11-historico-filtros');
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect.poll(shown).toEqual(dbIds(''));

  // período: joga uma entrega para 40 dias atrás e outra para 10
  sql(`update deliveries set created_at = now() - interval '40 days' where id=${done}; update deliveries set created_at = now() - interval '10 days' where id=${cancelled}`);
  const day = (offset: number) => {
    const d = new Date(Date.now() + offset * 86_400_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const waitOld = filtered((q) => (q.get('startDate') || '').startsWith(day(-45)));
  await page.locator('#sp-hist-from').fill(day(-45));
  expect((await waitOld).status()).toBe(200);
  expect(await shown(), 'de 45 dias atrás em diante').toEqual([accepted, pending, cancelled, doneJunco, done]);
  const waitRange = filtered((q) => (q.get('endDate') || '').startsWith(day(-5)));
  await page.locator('#sp-hist-to').fill(day(-5));
  expect((await waitRange).status()).toBe(200);
  expect(await shown(), 'de -45 a -5 dias').toEqual([cancelled, done]);
  const waitNarrow = filtered((q) => (q.get('startDate') || '').startsWith(day(-20)));
  await page.locator('#sp-hist-from').fill(day(-20));
  expect((await waitNarrow).status()).toBe(200);
  expect(await shown(), 'de -20 a -5 dias').toEqual([cancelled]);
  // período invertido não consulta
  await page.locator('#sp-hist-from').fill(day(-1));
  await expect(page.getByText('A data "De" precisa ser antes da data "Até".')).toBeVisible();
  expect(watch.clientErrors.filter((l) => l.includes('/api/deliveries?')), 'nenhum filtro devolveu 4xx').toEqual([]);
});

// ---------------------------------------------------------------------------
// Pagar
// ---------------------------------------------------------------------------

test('Pagar: total = banco, gera o Pix consolidado, QR e copia-e-cola; pago no Inter de mentira, a tela confirma sozinha; Histórico vira "Pago"', async ({ page }) => {
  const a = await apiCompletedDelivery(['centro']);
  const b = await apiCompletedDelivery(['junco']);
  const total = deliveryRow(a).shippingFee + deliveryRow(b).shippingFee;
  await openAs(page, STORE, '/');
  await expect(page.getByRole('region', { name: 'Pagamentos' }).getByText(money(total))).toBeVisible();
  await shot(page, 'r12-inicio-voce-deve');
  await tab(page, 'Pagar').click();
  await expect(page.getByRole('region', { name: 'Total a pagar' }).getByText(money(total))).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entregas incluídas' }).getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: `Pagar ${money(total)} com Pix` }).click();
  await expect(page.getByTestId('sp-pix-qr')).toBeVisible();
  await expect(page.getByText(/Vale por mais/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Copiar código Pix/ })).toBeVisible();
  const [pix] = rows(`select p.id, p.status, p.amount from payments p where p.payer_id='${userId(STORE)}' order by p.id desc limit 1`);
  expect(pix[1]).toBe('PENDING');
  expect(Number(pix[2])).toBeCloseTo(total, 2);
  await expectNoSidewaysScroll(page);
  await shot(page, 'r13-pagar-qr');
  // recarregar não gera outro Pix
  await page.reload();
  await expect(page.getByTestId('sp-pix-qr')).toBeVisible();
  expect(rows(`select count(*) from payments where payer_id='${userId(STORE)}'`)[0][0]).toBe('1');

  await payStorePix(STORE);
  await expect(page.getByText('Pagamento confirmado!')).toBeVisible({ timeout: 60_000 });
  expect(rows(`select status from payments where id=${pix[0]}`)[0][0]).toBe('PAID');
  await shot(page, 'r14-pagar-confirmado');
  await tab(page, 'Histórico').click();
  for (const id of [a, b]) await expect(page.getByRole('article', { name: `Entrega ${id}` }).getByText('Pago', { exact: true })).toBeVisible();
  await tab(page, 'Início').click();
  await expect(page.locator('.sp-debt.is-clear')).toBeVisible();
  // repasses nasceram (motoboy e gerente), no máximo um por tipo, favorecido e entrega
  const transfers = rows(`select delivery_id, coalesce(kind,''), recipient_user_id, count(*) from pagarme_transfers where delivery_id in (${a},${b}) and coalesce(status,'') <> 'CANCELLED' group by 1,2,3`);
  console.log(`REPASSES entregas ${a},${b}: ${JSON.stringify(transfers)}; razão: ${JSON.stringify(rows(`select origin_id, recipient_user_id, count(*) from recipient_ledger_entries where origin_type='DELIVERY' and origin_id in (${a},${b}) group by 1,2`))}`);
  expect(transfers.every((t) => t[3] === '1'), 'sem repasse duplicado').toBe(true);
});

test('bloqueio por dívida vencida: Início e Pedir avisam, o pedido não sai e o backend recusa; pagando, libera', async ({ page }) => {
  const hours = Number(cfg.storeUnpaidBlockHours);
  test.skip(!(hours > 0), 'bloqueio desligado na configuração');
  const id = await apiCompletedDelivery(['centro']);
  sql(`update deliveries set completed_at = now() - interval '${hours + 5} hours', created_at = now() - interval '${hours + 6} hours' where id=${id}`);
  const open = (await call('GET', '/payments/my-open', (await login(STORE)).token)).data;
  expect(open.blocked, 'backend marca a loja como bloqueada').toBe(true);
  await openAs(page, STORE, '/');
  await expect(page.locator('.sp-debt.is-blocked')).toBeVisible();
  await shot(page, 'r15-inicio-bloqueada');
  await page.goto('/loja/pedir-entrega');
  await expect(page.getByRole('button', { name: 'Pagar agora' })).toBeVisible();
  await pick(page, addressField(page), 'Rua das Flo', /Rua das Flores, 10/);
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  const before = lastDeliveryId(STORE);
  await page.getByRole('button', { name: /Chamar motoboy/ }).click();
  await page.waitForTimeout(1500);
  expect(lastDeliveryId(STORE), 'nenhuma entrega criada').toBe(before);
  // o backend também recusa direto
  const direct = await call('POST', '/deliveries', (await login(STORE)).token, {
    client: { id: userId(STORE) }, deliveryType: 'DELIVERY', fromAddress: 'Av. Dom José, 100', fromLatitude: STORE_POINT.lat, fromLongitude: STORE_POINT.lng,
    toAddress: 'Rua das Flores, 10', toLatitude: -3.695, toLongitude: -40.358, distanceKm: 3.2,
    stops: [{ address: 'Rua das Flores, 10', latitude: -3.695, longitude: -40.358 }],
  });
  expect(direct.status).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(direct.data)).toContain('STORE_BLOCKED_UNPAID');
  await expectNoSidewaysScroll(page);
  await shot(page, 'r16-pedir-bloqueada');

  // paga e libera
  await page.getByRole('button', { name: 'Pagar agora' }).click();
  await page.getByRole('button', { name: /com Pix/ }).click();
  await expect(page.getByTestId('sp-pix-qr')).toBeVisible();
  await payStorePix(STORE);
  await expect(page.getByText('Pagamento confirmado!')).toBeVisible({ timeout: 60_000 });
  expect((await call('GET', '/payments/my-open', (await login(STORE)).token)).data.blocked).toBe(false);
  // de volta ao pedido: o rascunho continua lá e agora o botão já traz o frete
  await tab(page, 'Pedir').click();
  await expect(submitReady(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pagar agora' })).toHaveCount(0);
  await submitReady(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  expect(lastDeliveryId(STORE), 'desbloqueada: a entrega sai').toBeGreaterThan(before);
});

test('destino colado na loja (1 parada): a tela avisa com o mínimo da configuração e nada chega ao backend', async ({ page }) => {
  const min = Number(sql(`select coalesce(min_order_distance_meters,0) from site_configurations where is_active order by id desc limit 1`));
  test.skip(!(min > 0), 'mínimo desligado na configuração');
  await openAs(page, STORE, '/loja/pedir-entrega');
  const map = page.locator('.sp-map-canvas');
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2 + 14, y: box.height / 2 + 14 } });
  await expect(page.getByText(new RegExp(`A entrega precisa ser a pelo menos ${min} m\\.`)).first()).toBeVisible();
  const before = lastDeliveryId(STORE);
  await page.getByRole('button', { name: 'Chamar motoboy', exact: true }).click();
  await page.waitForTimeout(1000);
  expect(lastDeliveryId(STORE)).toBe(before);
});
