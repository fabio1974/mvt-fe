import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import path from 'node:path';
import { DEG_PER_PX, installFakeGoogle } from './fakeGoogle';

/**
 * Painel da loja de ponta a ponta no navegador, com backend e Google Maps simulados.
 * Roda em duas larguras (celular 390x844 e desktop) e nos dois temas (escuro e claro)
 * — ver playwright.config.ts ao lado. Cada tela é conferida também contra rolagem horizontal.
 */

const SHOTS = process.env.STOREPANEL_SHOTS || path.resolve('e2e/mocked/shots');
const API = 'http://localhost:8080';

// ---------------------------------------------------------------------------
// Sessão falsa
// ---------------------------------------------------------------------------

function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64(payload)}.sig`;
}

async function loginAs(page: Page, role: string) {
  const token = fakeJwt({ authorities: [role], userId: '11111111-1111-1111-1111-111111111111', name: 'Pizzaria do Zé', sub: 'loja@teste.com' });
  const theme = (test.info().project.metadata as { theme?: string }).theme || 'dark';
  await page.addInitScript(([t, mode]) => {
    localStorage.setItem('authToken', t);
    localStorage.setItem('sidebarCollapsed', 'true');
    localStorage.setItem('themeMode', mode);
  }, [token, theme]);
}

type Box = { north: number; south: number; east: number; west: number };
interface PlacesLog {
  predictions: Array<{ input: string; token?: string; country?: string; bias?: Box; restriction?: Box }>;
  geocodes: Array<{ address?: string; location?: { lat: number; lng: number } }>;
  details: Array<{ placeId: string; token?: string; fields: string[] }>;
}


// ---------------------------------------------------------------------------
// Backend de mentira
// ---------------------------------------------------------------------------

interface MockState {
  role: string;
  addresses: unknown[];
  active: Array<Record<string, unknown>>;
  history: Array<Record<string, unknown>>;
  open: Record<string, unknown> | 'missing';
  pixStatus: string;
  created: Array<Record<string, unknown>>;
  cancelled: string[];
  historyQueries: string[];
  addressSaves: Array<{ method: string; body: Record<string, unknown> }>;
  citySearches: string[];
  simulations: Array<Record<string, unknown>>;
  /** true = backend novo: a cotação devolve ordem, distância e traçado (e recusa parada colada na loja). */
  serverPlans: boolean;
  /** Entregas cuja devolução a loja confirmou. */
  returnsConfirmed: number[];
  unknown: string[];
}

const ADDRESS = {
  id: 1, street: 'Av. Dom José', number: '100', neighborhood: 'Centro',
  latitude: -3.6861, longitude: -40.3497, isDefault: true,
  city: { id: 9, name: 'Sobral', stateCode: 'CE' },
};

const inMinutes = (m: number) => new Date(Date.now() + m * 60_000).toISOString();

const OPEN_DELIVERIES = [
  { id: 4101, completedAt: inMinutes(-190), toAddress: 'Rua Cel. Mont’Alverne, 455', neighborhood: 'Centro', courierName: 'João Silva', shippingFee: 8.5 },
  { id: 4102, completedAt: inMinutes(-120), toAddress: 'Av. John Sanford, 1200', neighborhood: 'Junco', courierName: 'Ana Lima', shippingFee: 9 },
  { id: 4103, completedAt: inMinutes(-45), toAddress: 'Rua Padre Fialho, 78', neighborhood: 'Derby', courierName: 'João Silva', shippingFee: 8 },
];

const historyDelivery = (id: number, over: Record<string, unknown> = {}) => ({
  id, status: 'COMPLETED', deliveryType: 'DELIVERY',
  createdAt: inMinutes(-60 * 24 * (id % 7) - 30), completedAt: inMinutes(-60 * 24 * (id % 7)),
  fromAddress: 'Av. Dom José, 100', toAddress: 'Rua Cel. Mont’Alverne, 455 - Centro, Sobral - CE',
  shippingFee: 8.5, distanceKm: 3.2, paymentStatus: 'PAID',
  courier: { id: 'c-1', name: 'João Silva', phone: '88988887777' },
  stops: [{ id: id * 10, stopOrder: 1, address: 'Rua Cel. Mont’Alverne, 455', latitude: -3.6921, longitude: -40.3555, neighborhood: 'Centro', referencePoint: 'ao lado da farmácia', recipientName: 'Maria', recipientPhone: '88999991234', status: 'COMPLETED' }],
  ...over,
});

function newState(over: Partial<MockState> = {}): MockState {
  return {
    role: 'ROLE_CLIENT',
    addresses: [ADDRESS],
    active: [],
    history: [
      historyDelivery(4103, { paymentStatus: '', courier: { id: 'c-1', name: 'João Silva' } }),
      historyDelivery(4102, { paymentStatus: 'PENDING', courier: { id: 'c-2', name: 'Ana Lima' }, toAddress: 'Av. John Sanford, 1200 - Junco, Sobral - CE', stops: [{ id: 1, stopOrder: 1, address: 'Av. John Sanford, 1200', latitude: -3.6702, longitude: -40.3391, neighborhood: 'Junco', status: 'COMPLETED' }] }),
      historyDelivery(4090, { status: 'CANCELLED', paymentStatus: '', cancellationReason: 'O cliente desistiu do pedido', courier: null }),
      historyDelivery(4081),
    ],
    open: { totalAmount: 25.5, deliveryCount: 3, deliveries: OPEN_DELIVERIES, pendingPayment: null, blocked: false, blockedMessage: null },
    pixStatus: 'PENDING',
    created: [],
    cancelled: [],
    historyQueries: [],
    addressSaves: [],
    citySearches: [],
    simulations: [],
    serverPlans: false,
    returnsConfirmed: [],
    unknown: [],
    ...over,
  };
}

const PIX_CODE = '00020126580014BR.GOV.BCB.PIX0136a1b2c3d4-e5f6-7890-abcd-ef1234567890520400005303986540525.505802BR5913ZAPI10 LTDA6006SOBRAL62070503***6304ABCD';

async function mockBackend(page: Page, state: MockState) {
  // Nada sai para a internet: o que não for o Vite local é barrado.
  await installFakeGoogle(page);

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

  // Pega TUDO que iria para o backend local (mesmo que exista um de verdade na 8080).
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname.replace(/^\/api/, '');
    const method = req.method();
    const q = url.searchParams;

    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    if (p === '/metadata') return json(route, {});
    if (p === '/users/me/activation-status') return json(route, { enabled: true, role: 'CLIENT', missing: [], messages: {}, suggested: [] });
    if (/^\/users\/[^/]+$/.test(p)) return json(route, { name: 'Pizzaria do Zé', storeProfile: { tableOrdersEnabled: false } });
    if (p === '/store-profile/me') return json(route, { isOpen: true, slug: 'pizzaria-do-ze' });
    if (p === '/orders/restaurant/active') return json(route, []);
    if (p === '/support/my-unread-count') return json(route, { count: 0 });
    if (p === '/site-configuration/active') return json(route, { minOrderDistanceMeters: 200 });
    if (p === '/addresses/me') return json(route, state.addresses);
    if (p === '/addresses/me/default' && (method === 'PUT' || method === 'POST')) {
      const body = req.postDataJSON() as Record<string, unknown>;
      state.addressSaves.push({ method, body });
      const saved = { id: 1, ...body, isDefault: true, city: { id: body.cityId, name: 'Sobral', state: 'Ceará', stateCode: 'CE' } };
      state.addresses = [saved];
      return json(route, saved, method === 'POST' ? 201 : 200);
    }
    if (p === '/cities/search') {
      state.citySearches.push(q.get('q') || '');
      return json(route, [
        { id: 7, name: 'Sobral', state: 'Ceará', stateCode: 'PI' }, // homônima em outra UF: não pode ser escolhida
        { id: 9, name: 'Sobral', state: 'Ceará', stateCode: 'CE' },
      ]);
    }

    if (p === '/payments/my-open' && method === 'GET') {
      return state.open === 'missing' ? json(route, { error: 'Not Found' }, 404) : json(route, state.open);
    }
    if (p === '/payments/my-open/generate-pix' && method === 'POST') {
      if (state.open === 'missing') return json(route, { error: 'Not Found' }, 404);
      state.pixStatus = 'PENDING';
      state.open = { ...state.open, pendingPayment: { id: 900, amount: 25.5, status: 'PENDING', pixQrCode: PIX_CODE, expiresAt: inMinutes(30), expired: false } };
      return json(route, state.open);
    }
    if (p === '/payments/900/status') {
      if (state.pixStatus === 'PAID' && state.open !== 'missing') {
        state.open = { totalAmount: 0, deliveryCount: 0, deliveries: [], pendingPayment: null, blocked: false };
      }
      return json(route, { id: 900, amount: 25.5, status: state.pixStatus, expired: false });
    }

    if (p === '/deliveries/my-active') return json(route, state.active);
    if (p === '/deliveries/simulate-freight') {
      const body = req.postDataJSON() as { distanceKm?: number; fromLatitude: number; fromLongitude: number; stops?: Array<{ latitude: number; longitude: number }> };
      state.simulations.push(body as unknown as Record<string, unknown>);
      if (state.serverPlans && body.stops) {
        // backend novo: planeja (mais perto primeiro), mede (1,5 km por parada) e recusa parada a menos de ~200 m da loja
        const far = (s: { latitude: number; longitude: number }) => Math.hypot(s.latitude - body.fromLatitude, s.longitude - body.fromLongitude);
        const stopErrors: Array<{ index: number | null; code: string; message: string }> = body.stops.flatMap((s, index) => (far(s) < 0.0018 ? [{ index, code: 'STOP_TOO_CLOSE', message: 'Esta entrega fica muito perto da loja. O mínimo é 200 m.' }] : []));
        if (body.stops.length > 4) stopErrors.push({ index: null, code: 'TOO_MANY_STOPS', message: 'No máximo 4 paradas por entrega. Divida em duas entregas.' });
        const plannedOrder = body.stops.map((_, i) => i).sort((a, b) => far(body.stops![a]) - far(body.stops![b]));
        const km = 1.5 * body.stops.length + 0.9;
        return json(route, {
          distanceKm: km, durationMin: null, plannedOrder, zoneName: null, stopErrors,
          // como o backend local sem chave do Google: sem traçado, linha reta
          distanceSource: 'STRAIGHT_LINE', routePolyline: null,
          // com 2+ paradas o "servidor" aplica o teto: R$ 1,50 de ajuste, já fora do total
          motorcycle: { totalShippingFee: 7 + 2 * body.stops.length, multiStopCapDiscount: body.stops.length > 1 ? 1.5 : null },
        });
      }
      // backend antigo: sem distância não cota
      if (!body.distanceKm) return json(route, { error: 'distanceKm é obrigatório e deve ser maior que zero' }, 400);
      return json(route, { distanceKm: body.distanceKm, zoneName: null, motorcycle: { totalShippingFee: body.distanceKm > 4 ? 11.5 : 8.5 } });
    }
    if (p === '/deliveries' && method === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      state.created.push(body);
      const id = 4200 + state.created.length;
      state.active.unshift({
        id, status: 'PENDING', deliveryType: 'DELIVERY', createdAt: new Date().toISOString(),
        fromAddress: body.fromAddress, toAddress: body.toAddress, shippingFee: 8.5, distanceKm: body.distanceKm,
        stops: (body.stops as Array<Record<string, unknown>>).map((s, i) => ({ id: id * 10 + i, stopOrder: i + 1, status: 'PENDING', ...s })),
      });
      return json(route, { id }, 201);
    }
    const cancel = p.match(/^\/deliveries\/(\d+)\/cancel$/);
    if (cancel && method === 'PATCH') {
      state.cancelled.push(`${cancel[1]}:${q.get('reason')}`);
      state.active = state.active.filter((d) => String(d.id) !== cancel[1]);
      return json(route, { id: Number(cancel[1]), status: 'CANCELLED' });
    }
    if (p === '/deliveries' && method === 'GET') {
      if (q.get('size') === '20') state.historyQueries.push(url.search);
      let list = state.history;
      if (q.get('status')) list = list.filter((d) => d.status === q.get('status'));
      if (q.get('courier')) list = list.filter((d) => (d.courier as { id?: string } | null)?.id === q.get('courier'));
      return json(route, { content: list, number: 0, totalPages: 1, totalElements: list.length });
    }
    const back = p.match(/^\/deliveries\/(\d+)\/return\/confirm$/);
    if (back && method === 'PATCH') {
      const id = Number(back[1]);
      state.returnsConfirmed.push(id);
      state.active = state.active.filter((d) => d.id !== id);
      state.history = state.history.map((d) => (d.id === id ? { ...d, returnStatus: 'CONFIRMED_BY_STORE' } : d));
      return json(route, { id, returnStatus: 'CONFIRMED_BY_STORE' });
    }
    const one = p.match(/^\/deliveries\/(\d+)$/);
    if (one) return json(route, { id: Number(one[1]), status: 'CANCELLED' });

    state.unknown.push(`${method} ${p}`);
    return json(route, { error: 'Not Found' }, 404);
  });
}

// ---------------------------------------------------------------------------
// Apoio
// ---------------------------------------------------------------------------

async function shot(page: Page, name: string) {
  const project = test.info().project.name;
  // Na captura da página inteira o rodapé fixo do site cairia no meio do conteúdo: solta só para a foto.
  const style = await page.addStyleTag({ content: '.serra-footer{position:static !important}' });
  await page.screenshot({ path: path.join(SHOTS, `${project}-${name}.png`), fullPage: true, animations: 'disabled' });
  await style.evaluate((el) => el.remove());
}

/** A página não pode rolar para o lado (nada de tabela larga no celular). */
async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'a página não deve rolar na horizontal').toBeLessThanOrEqual(1);
}

/** Toque no celular, clique no desktop. */
async function touch(page: Page, target: Locator) {
  if (test.info().project.use.hasTouch) await target.tap();
  else await target.click();
}

const STORE_ID = '11111111-1111-1111-1111-111111111111';
const addressField = (page: Page) => page.getByRole('combobox', { name: 'Para onde vai?' });
const suggestion = (page: Page, name: string | RegExp) => page.getByRole('option', { name });
const ready = (page: Page) => page.getByRole('button', { name: 'Chamar motoboy — R$ 8,50' });

async function openRequest(page: Page, state: MockState) {
  await open(page, state, '/loja/pedir-entrega');
  await expect(addressField(page)).toBeVisible();
  // o mapa já abre com a página, na loja
  await expect(page.locator('.sp-map [data-store]')).toBeVisible();
}

/** Arrasta o pino do mini-mapa `dx`,`dy` pixels. */
async function dragPin(page: Page, dx: number, dy: number) {
  const pin = page.locator('.sp-map [data-pin]').first();
  await pin.scrollIntoViewIfNeeded();
  const box = (await pin.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

async function open(page: Page, state: MockState, route: string) {
  await loginAs(page, state.role);
  await mockBackend(page, state);
  await page.goto(route);
}

// ---------------------------------------------------------------------------
// Testes
// ---------------------------------------------------------------------------

test('fluxo completo: pedir, acompanhar, cancelar outra, pagar o Pix e ver o histórico', async ({ page }) => {
  const state = newState();
  await open(page, state, '/');

  // 1. Início
  await expect(page.getByRole('heading', { name: 'Olá, Pizzaria do Zé', exact: true })).toBeVisible();
  await expect(page.getByText('Saindo de: Av. Dom José, 100 - Centro, Sobral - CE')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Pagamentos' }).getByText('R$ 25,50')).toBeVisible();
  await expect(page.getByText('Nenhuma entrega em andamento agora.')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '01-inicio');

  // 2. Pedir entrega: digitar sem escolher não vale como endereço
  await page.getByRole('button', { name: /Pedir entrega/ }).first().click();
  await expect(page).toHaveURL(/\/loja\/pedir-entrega$/);
  const address = addressField(page);
  await expect(page.locator('.sp-map [data-store]')).toBeVisible(); // o mapa já abre na loja
  await address.pressSequentially('Rua das Flo', { delay: 15 });
  await expect(page.getByText('Procurando endereços…')).toBeVisible();
  await expect(suggestion(page, /Rua das Flores, 10/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '02-pedir-sugestoes');

  // escolhe a sugestão: marca, preenche o bairro sozinho e mostra o frete
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await expect(page.locator('.sp-marked-address')).toContainText('Rua das Flores, 10');
  await expect(page.locator('.sp-marked-address')).toContainText('Centro, Sobral - CE');
  await expect(page.getByLabel('Número')).toHaveValue('10'); // número sempre à vista e editável
  await expect(page.locator('.sp-map [data-pin]')).toBeVisible();
  await expect(ready(page)).toBeVisible();
  await expect(page.getByLabel('Ponto de referência')).toHaveCount(0); // opcionais recolhidos
  await expectNoSidewaysScroll(page);
  await shot(page, '03-pedir-endereco-marcado');

  await page.getByRole('button', { name: /(Adicionar|Editar) detalhes/ }).click();
  await expect(page.getByRole('combobox', { name: 'Bairro' })).toHaveValue('Centro');
  await page.getByLabel('Ponto de referência').fill('ao lado da farmácia');
  await page.getByLabel(/Quem recebe/).fill('Maria');
  await page.getByLabel(/Telefone/).fill('88999991234');
  await expect(page.getByLabel(/Telefone/)).toHaveValue('(88) 99999-1234');
  await expectNoSidewaysScroll(page);
  await shot(page, '04-pedir-detalhes-abertos');

  // segunda parada sem endereço: o botão continua clicável, explica e não envia
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  await page.getByRole('button', { name: 'Chamar motoboy', exact: true }).click();
  await expect(page.getByText('Falta o endereço da nova entrega.')).toBeVisible();
  expect(state.created).toHaveLength(0);
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('button', { name: /Remover/ }).click();
  await ready(page).click();

  // 3. Minhas entregas
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  await expect(page.getByText(/Pedido feito! Estamos chamando os motoboys/)).toBeVisible();
  await expect(page.getByText('Procurando motoboy…')).toBeVisible();
  expect(state.created).toHaveLength(1);
  expect(state.created[0]).toMatchObject({
    client: { id: '11111111-1111-1111-1111-111111111111' },
    fromLatitude: -3.6861, fromLongitude: -40.3497,
    toLatitude: -3.695, toLongitude: -40.358,
    distanceKm: 3.2, recipientName: 'Maria', recipientPhone: '88999991234',
    stops: [{ latitude: -3.695, longitude: -40.358, neighborhood: 'Centro', referencePoint: 'ao lado da farmácia', plannedOrder: 1 }],
  });
  await expectNoSidewaysScroll(page);
  await shot(page, '05-entregas-procurando-motoboy');

  // motoboy aceita (a tela atualiza sozinha) e o código do destinatário aparece
  state.active[0] = {
    ...state.active[0], status: 'ACCEPTED', acceptedAt: new Date().toISOString(), deliveryCode: '4821', trackingToken: 'tok123',
    courier: { id: 'c-1', name: 'João Silva', phone: '88988887777' }, vehicle: { model: 'Honda CG 160', color: 'Vermelha', plate: 'ABC1D23' },
  };
  await expect(page.getByText('João está indo buscar na loja')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('4821')).toBeVisible();
  const wa = page.getByRole('link', { name: /Enviar pelo WhatsApp/ });
  await expect(wa).toHaveAttribute('href', /^https:\/\/wa\.me\/5588999991234\?text=/);
  await expectNoSidewaysScroll(page);
  await shot(page, '06-entregas-aceita-com-codigo');

  // cancelar pede motivo (select)
  await page.getByRole('button', { name: /Cancelar entrega/ }).click();
  const reason = page.getByLabel('Por que está cancelando?');
  await expect(reason).toBeVisible();
  const confirm = page.locator('.sp-modal-body').getByRole('button', { name: 'Cancelar entrega' });
  await expect(confirm).toBeDisabled();
  await reason.selectOption('Endereço errado');
  await shot(page, '07-entregas-cancelar');
  await confirm.click();
  await expect(page.getByText('Nenhuma entrega em andamento')).toBeVisible();
  expect(state.cancelled).toEqual(['4201:Endereço errado']);

  // 4. Pagar
  await page.getByRole('navigation', { name: 'Entregas da loja' }).getByRole('button', { name: 'Pagar' }).click();
  await expect(page.getByRole('region', { name: 'Total a pagar' }).getByText('R$ 25,50')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entregas incluídas' }).getByRole('listitem')).toHaveCount(3);
  await expectNoSidewaysScroll(page);
  await shot(page, '08-pagar-em-aberto');
  await page.getByRole('button', { name: 'Pagar R$ 25,50 com Pix' }).click();
  await expect(page.getByTestId('sp-pix-qr')).toBeVisible();
  await expect(page.getByText(/Vale por mais/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Copiar código Pix/ })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '09-pagar-qr');

  // o banco confirma: a tela percebe sozinha
  state.pixStatus = 'PAID';
  await expect(page.getByText('Pagamento confirmado!')).toBeVisible({ timeout: 20_000 });
  await shot(page, '10-pagar-confirmado');

  // 5. Histórico
  await page.getByRole('navigation', { name: 'Entregas da loja' }).getByRole('button', { name: 'Histórico' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);
  await expectNoSidewaysScroll(page);
  await shot(page, '11-historico');

  await page.getByLabel('Situação').selectOption('COMPLETED');
  await expect(page.getByRole('article')).toHaveCount(3);
  expect(state.historyQueries.at(-1)).toContain('status=COMPLETED');
  expect(state.historyQueries.at(-1)).toMatch(/startDate=\d{4}-\d{2}-\d{2}T00:00:00/);
  expect(state.historyQueries.at(-1)).toMatch(/endDate=\d{4}-\d{2}-\d{2}T23:59:59/);

  await page.getByRole('combobox', { name: 'Motoboy' }).pressSequentially('an');
  await page.getByRole('option', { name: 'Ana Lima' }).getByRole('button').dispatchEvent('mousedown');
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(state.historyQueries.at(-1)).toContain('courier=c-2');

  await page.getByRole('combobox', { name: 'Bairro' }).pressSequentially('ju');
  await shot(page, '12-historico-typeahead');
  await page.getByRole('option', { name: 'Junco' }).getByRole('button').dispatchEvent('mousedown');
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(state.historyQueries.at(-1)).toContain('neighborhood=Junco');
  await expectNoSidewaysScroll(page);
  await shot(page, '13-historico-filtrado');

  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await expect(page.getByRole('article')).toHaveCount(4);

  // nenhuma chamada caiu fora do que o teste conhece
  expect(state.unknown.filter((u) => !u.includes('/stores/'))).toEqual([]);
});

const placesLog = (page: Page) => page.evaluate(() => (window as unknown as { __places: PlacesLog }).__places);
const hasStore = (box?: Box) => !!box && box.north > -3.6861 && box.south < -3.6861 && box.west < -40.3497 && box.east > -40.3497;

test('endereço pelo teclado: setas, Enter e Esc; uma sessão só do Google', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  const address = addressField(page);
  await address.pressSequentially('Rua das Flo', { delay: 15 });
  await expect(page.getByText('Procurando endereços…')).toBeVisible();
  await expect(suggestion(page, /Rua das Flores, 10/)).toBeVisible();

  await address.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await address.press('ArrowDown');
  await address.press('ArrowDown');
  await expect(suggestion(page, /Rua das Flores, 250/)).toHaveAttribute('aria-selected', 'true');
  await shot(page, '30-teclado-segunda-sugestao');

  await address.press('Enter');
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await expect(page.locator('.sp-marked-address')).toContainText('Rua das Flores, 250');
  expect(state.created).toHaveLength(0); // Enter marcou o endereço, não enviou o pedido

  // esperou parar de digitar (não uma consulta por letra), só Brasil, e a mesma sessão na escolha
  const log = await placesLog(page);
  expect(log.predictions.every((p) => p.input === 'Rua das Flo' && p.country === 'br')).toBe(true);
  const token = log.predictions[0].token;
  expect(token).toBeTruthy();
  expect(log.predictions.every((p) => p.token === token)).toBe(true);
  expect(log.details).toEqual([{ placeId: 'p2', token, fields: ['formatted_address', 'geometry', 'address_components'] }]);

  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  expect(state.created[0]).toMatchObject({ toAddress: 'Rua das Flores, 250 - Junco, Sobral - CE', toLatitude: -3.679, toLongitude: -40.337, stops: [{ neighborhood: 'Junco' }] });
});

test('busca: a região da loja vem primeiro; endereço de outra cidade só no fim da lista', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  // poucas na região: completa com o resto do país, mas DEPOIS (o Google sozinho traria Curitiba na frente)
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(page.getByRole('option').nth(0)).toContainText('Sobral - CE');
  await expect(page.getByRole('option').nth(1)).toContainText('Sobral - CE');
  await expect(page.getByRole('option').nth(2)).toContainText('Curitiba - PR');
  await shot(page, '39-busca-regiao-da-loja-primeiro');
  let log = await placesLog(page);
  expect(log.predictions).toHaveLength(2);
  expect(hasStore(log.predictions[0].restriction)).toBe(true); // 1ª consulta: só a região da loja
  expect(log.predictions[1].restriction).toBeFalsy(); // 2ª: país todo, com preferência pela região
  expect(hasStore(log.predictions[1].bias)).toBe(true);

  // bastante coisa na região: nem consulta o resto do país
  await addressField(page).fill('');
  await addressField(page).pressSequentially('Dom Jos', { delay: 15 });
  await expect(page.getByRole('option')).toHaveCount(3);
  for (const item of await page.getByRole('option').all()) await expect(item).toContainText('Sobral - CE');
  log = await placesLog(page);
  expect(log.predictions).toHaveLength(3);
  expect(hasStore(log.predictions[2].restriction)).toBe(true);
});

test('mapa já abre na loja e é grande: metade da tela no celular, coluna fixa à direita no desktop', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  const map = page.locator('.sp-map');
  await expect(map.locator('[data-store]')).toHaveText('L');
  await expect(map.locator('[data-pin]')).toHaveCount(0);
  await expect(page.getByRole('application', { name: /Mapa da entrega: sua loja e os destinos/ })).toBeVisible();
  await expect(page.getByText('Toque no mapa para marcar o destino')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __maps: Array<{ zoom: number }> }).__maps[0].zoom)).toBe(17);

  const sizes = test.info().project.use.isMobile ? [{ width: 390, height: 844 }] : [{ width: 1280, height: 800 }, { width: 1440, height: 900 }];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (size.width >= 1024) {
      // o mapa se ajusta à janela nova no quadro seguinte
      await expect.poll(async () => { const b = (await map.boundingBox())!; const gap = Math.round(size.height - (b.y + b.height)); return gap >= 0 && gap <= 40; }).toBe(true);
    }
    const box = (await map.boundingBox())!;
    const form = (await page.getByRole('region', { name: 'Destino' }).boundingBox())!;
    if (size.width < 1024) {
      expect(box.height).toBeGreaterThanOrEqual(300);
      expect(box.height).toBeGreaterThanOrEqual(size.height * 0.45);
      expect(box.y).toBeGreaterThan(form.y); // embaixo da busca
      expect(box.width).toBeGreaterThan(size.width * 0.85);
    } else {
      expect(box.height).toBeGreaterThanOrEqual(480);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height); // inteiro na janela…
      expect(box.y + box.height).toBeGreaterThanOrEqual(size.height - 40); // …e até o pé dela
      expect(box.x).toBeGreaterThan(form.x + form.width); // à direita do formulário
      expect(box.width).toBeGreaterThan(size.width * 0.4);
      // fixo: rolar a página não leva o mapa embora
      await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
      await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await expect.poll(async () => (await map.boundingBox())!.y).toBeGreaterThanOrEqual(0);
      const after = (await map.boundingBox())!;
      expect(after.y + after.height).toBeLessThanOrEqual(size.height + 1);
      expect(after.height).toBeGreaterThanOrEqual(box.height); // rolando, ganha a altura do cabeçalho que saiu
      await page.getByRole('region', { name: 'Nova entrega' }).last().getByRole('button', { name: /Remover/ }).click();
      await page.getByRole('region', { name: 'Nova entrega' }).last().getByRole('button', { name: /Remover/ }).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expect.poll(async () => (await map.boundingBox())!.height).toBe(box.height);
    }
    await expectNoSidewaysScroll(page);
    await page.screenshot({ path: path.join(SHOTS, `${test.info().project.name}-50-mapa-ao-abrir-${size.width}x${size.height}.png`), animations: 'disabled' });
  }
});

test('o mapa manda no formulário: arrastar o pino muda o ponto E reescreve o endereço', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  const option = suggestion(page, /Rua das Flores, 10/);
  await expect(option).toBeVisible();
  for (const item of await page.getByRole('option').all()) {
    expect((await item.boundingBox())!.height, 'alvo de toque').toBeGreaterThanOrEqual(44);
  }
  await touch(page, option);
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await expect(page.getByLabel('Número')).toHaveValue('10');
  await expect(ready(page)).toBeVisible();
  await expect(page.locator('.sp-map [data-pin]')).toHaveText('1');
  await expect(page.locator('.sp-map [data-store]')).toBeVisible(); // a loja continua no mapa

  await dragPin(page, 60, 40);
  // o endereço passa a ser o do ponto novo (geocodificação reversa no fim do arrasto)
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(page.locator('.sp-marked-address')).toContainText('Derby, Sobral - CE');
  await expect(page.getByLabel('Número')).toHaveValue('77');
  await shot(page, '31-pino-arrastado');
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);

  const sent = state.created[0] as { toLatitude: number; toLongitude: number; toAddress: string; stops: Array<{ latitude: number; longitude: number; neighborhood: string }> };
  expect(sent.toAddress).toBe('Rua do Mapa, 77 - Derby, Sobral - CE');
  expect(sent.toLatitude).toBeCloseTo(-3.695 - 40 * DEG_PER_PX, 4);
  expect(sent.toLongitude).toBeCloseTo(-40.358 + 60 * DEG_PER_PX, 4);
  expect(sent.stops[0]).toMatchObject({ latitude: sent.toLatitude, longitude: sent.toLongitude, neighborhood: 'Derby' });
});

test('o formulário não manda no mapa: corrigir o número não move o ponto; arrastar de novo sobrescreve o número', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  const number = page.getByLabel('Número');
  await expect(number).toHaveValue('10');
  await expect(ready(page)).toBeVisible();
  const pin = page.locator('.sp-map [data-pin]');
  const before = (await pin.boundingBox())!;

  // (b) número da casa é outro: muda só o texto
  await number.fill('118');
  await number.press('Enter'); // Enter no número não envia o pedido
  await expect(page.locator('.sp-marked-address')).toContainText('Rua das Flores, 118');
  expect(state.created).toHaveLength(0);
  const after = (await pin.boundingBox())!;
  expect(after.x).toBe(before.x);
  expect(after.y).toBe(before.y);
  expect((await placesLog(page)).geocodes).toEqual([]); // nenhuma geocodificação ao editar o texto
  await shot(page, '37-numero-corrigido');

  if (test.info().project.name === 'desktop-escuro') {
    // (c) arrastar de novo: o mapa manda, o número digitado é sobrescrito pelo do ponto novo
    await dragPin(page, 30, 30);
    await expect(number).toHaveValue('77');
    await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
    return;
  }
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  // vai o texto editado + o ponto original do pino
  expect(state.created[0]).toMatchObject({
    toAddress: 'Rua das Flores, 118 - Centro, Sobral - CE', toLatitude: -3.695, toLongitude: -40.358,
    stops: [{ address: 'Rua das Flores, 118 - Centro, Sobral - CE', latitude: -3.695, longitude: -40.358 }],
  });
});

test('endereço não encontrado: orienta e deixa marcar tocando no mapa (parte da loja)', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await addressField(page).pressSequentially('Sítio Boa Vista', { delay: 15 });
  await expect(page.getByText('Não achamos esse endereço. Tente incluir o bairro ou marque no mapa.')).toBeVisible();
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await shot(page, '32-nao-encontrado');

  const map = page.locator('.sp-map-canvas');
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  // toca 100 px à direita e 80 px abaixo do centro (o centro é a loja)
  await map.click({ position: { x: box.width / 2 + 100, y: box.height / 2 + 80 } });
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await expect(page.locator('.sp-marked-address')).toContainText('Sítio Boa Vista'); // vale o que a pessoa digitou
  await expect(page.locator('.sp-marked-address')).toContainText('Derby, Sobral - CE'); // bairro e cidade vêm do ponto
  await expect(page.getByLabel('Número')).toHaveValue('');
  await expectNoSidewaysScroll(page);
  await shot(page, '33-marcado-pelo-mapa');
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  const sent = state.created[0] as { toAddress: string; toLatitude: number; toLongitude: number; stops: Array<{ neighborhood: string }> };
  expect(sent.toAddress).toBe('Sítio Boa Vista - Derby, Sobral - CE');
  expect(sent.stops[0].neighborhood).toBe('Derby');
  expect(sent.toLatitude).toBeCloseTo(-3.6861 - 80 * DEG_PER_PX, 4);
  expect(sent.toLongitude).toBeCloseTo(-40.3497 + 100 * DEG_PER_PX, 4);
});

test('tocar no mapa sem digitar nada: o endereço vem do ponto; com tudo marcado, o toque não muda nada e destaca a dica', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  const map = page.locator('.sp-map-canvas');
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2 - 90, y: box.height / 2 - 70 } });
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(page.getByLabel('Número')).toHaveValue('77');
  await expect(ready(page)).toBeVisible();
  // já marcado: um toque sem querer no mapa não troca o destino (só arrastando o pino)
  await expect(page.locator('.sp-map-hint')).toHaveText('Arraste o pino para mudar o lugar. Para marcar outro ponto, adicione outra parada.');
  await expect(page.locator('.sp-map-hint.is-strong')).toHaveCount(0);
  await map.click({ position: { x: 30, y: 30 } });
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(1);
  await expect(page.locator('.sp-map-hint.is-strong')).toBeVisible();
  await expect(page.getByLabel('Número')).toHaveValue('77');
  await shot(page, '55-toque-com-tudo-marcado-dica');
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  const sent = state.created[0] as { toAddress: string; toLatitude: number };
  expect(sent.toAddress).toBe('Rua do Mapa, 77 - Derby, Sobral - CE');
  expect(sent.toLatitude).toBeCloseTo(-3.6861 + 70 * DEG_PER_PX, 4);
});

test('várias paradas: a ordem é a da melhor rota (mais perto primeiro), não a digitada; frete e pedido seguem essa ordem', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  // digita primeiro a mais LONGE (Junco) e depois a mais perto (Centro)
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 250/));
  await expect(ready(page)).toBeVisible();
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  // cartão ainda sem ponto no mapa: "Nova entrega", sem número
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('combobox', { name: 'Endereço' }).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  await expect(page.getByText('Endereço marcado')).toHaveCount(2);

  const submit = page.getByRole('button', { name: /Chamar motoboy — R\$/ });
  await expect(submit).toBeVisible();
  // os cartões mudam de lugar para seguir a rota, com aviso: a mais perto (digitada por último) vira a Entrega 1
  await expect(page.getByRole('status').filter({ hasText: 'Reordenamos as entregas pela melhor rota' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entrega 1' }).locator('.sp-marked-address')).toContainText('Rua das Flores, 10');
  await expect(page.getByRole('region', { name: 'Entrega 2' }).locator('.sp-marked-address')).toContainText('Rua das Flores, 250');
  await expect(page.getByText(/entrega da rota/)).toHaveCount(0);
  await expect(page.getByText(/Ordem das entregas: 1\. Rua das Flores → 2\. Rua das Flores\./)).toBeVisible();
  // pino com o mesmo número do cartão (no DOM o pino da Junco nasceu primeiro: agora é o 2) e rota desenhada
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(2);
  expect(await page.locator('.sp-map [data-pin]').allTextContents()).toEqual(['2', '1']);
  // a dica do cartão fala do mesmo pino
  await expect(page.getByRole('region', { name: 'Entrega 1' })).toContainText('arraste o pino 1 no mapa');
  // reordenar os cartões não gasta outra simulação de frete
  const simsAfterReorder = state.simulations.length;
  await page.waitForTimeout(600);
  expect(state.simulations.length).toBe(simsAfterReorder);
  expect(await page.evaluate(() => (window as unknown as { __routeLine: number }).__routeLine)).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole('button', { name: 'Ver tudo' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '51-varias-paradas-ordem-da-rota');

  await submit.click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  const sent = state.created[0] as { toAddress: string; distanceKm: number; stops: Array<{ address: string; plannedOrder: number }> };
  expect(sent.stops.map((x) => [x.plannedOrder, x.address])).toEqual([
    [1, 'Rua das Flores, 10 - Centro, Sobral - CE'],
    [2, 'Rua das Flores, 250 - Junco, Sobral - CE'],
  ]);
  expect(sent.toAddress).toBe('Rua das Flores, 250 - Junco, Sobral - CE'); // destino final = última da rota
  // o frete foi simulado sobre a mesma ordem e a mesma distância que foram no pedido
  const sim = state.simulations.at(-1) as { distanceKm: number; toAddress: string; stops: Array<{ address: string }> };
  expect(sim.stops.map((x) => x.address)).toEqual(sent.stops.map((x) => x.address));
  expect(sim.toAddress).toBe(sent.toAddress);
  expect(sim.distanceKm).toBe(sent.distanceKm);
});

test('rascunho: recarregar a página não perde paradas, número nem detalhes; "Limpar" recomeça e pedir apaga', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await expect(page.getByRole('button', { name: 'Limpar', exact: true })).toHaveCount(0);
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  await expect(ready(page)).toBeVisible();
  await page.getByLabel('Número').fill('10B');
  await page.getByRole('button', { name: /(Adicionar|Editar) detalhes/ }).click();
  await page.getByLabel(/Quem recebe/).fill('Dona Maria');
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('combobox', { name: 'Endereço' }).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 250/));
  await expect(page.getByRole('button', { name: /Chamar motoboy — R\$/ })).toBeVisible();

  await page.reload();
  const first = page.getByRole('region', { name: 'Entrega 1' });
  await expect(first.getByLabel('Número')).toHaveValue('10B');
  await expect(first.getByLabel(/Quem recebe/)).toHaveValue('Dona Maria');
  await expect(page.getByRole('region', { name: 'Entrega 2' }).locator('.sp-marked-address')).toContainText('Rua das Flores, 250');
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(2);
  await expect(page.getByRole('button', { name: /Chamar motoboy — R\$/ })).toBeVisible(); // frete volta sozinho
  await expectNoSidewaysScroll(page);
  await shot(page, '54-rascunho-depois-de-recarregar');

  await page.getByRole('button', { name: 'Limpar', exact: true }).click();
  await expect(addressField(page)).toHaveValue('');
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(0);
  await page.reload();
  await expect(addressField(page)).toHaveValue('');

  // pedido feito: o rascunho some (voltar à tela começa vazio)
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  expect(await page.evaluate((id) => sessionStorage.getItem(`sp-request-draft:${id}`), STORE_ID)).toBeNull();
});

test('cotação pelo servidor: o navegador não calcula rota; cartões, pinos, linha, frete e pedido seguem o servidor', async ({ page }) => {
  const state = newState({ serverPlans: true });
  await openRequest(page, state);
  // digita primeiro a mais longe (Junco) e depois a mais perto (Centro)
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 250/));
  await expect(page.getByRole('button', { name: 'Chamar motoboy — R$ 9,00' })).toBeVisible();
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('combobox', { name: 'Endereço' }).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 10/));
  const submit = page.getByRole('button', { name: 'Chamar motoboy — R$ 11,00' });
  await expect(submit).toBeVisible();
  await expect(page.getByRole('region', { name: 'Entrega 1' }).locator('.sp-marked-address')).toContainText('Rua das Flores, 10');
  await expect(page.getByRole('region', { name: 'Entrega 2' }).locator('.sp-marked-address')).toContainText('Rua das Flores, 250');
  await expect(page.getByRole('region', { name: 'Entrega 1' }).locator('.sp-pin-badge')).toHaveText('1');
  await expect(page.getByText(/3,9 km.*2 paradas/)).toBeVisible();
  await expect(page.getByText(/Ajuste \(não paga mais que corridas separadas\): −R\$ 1,50/)).toBeVisible();
  // sem traçado do servidor (linha reta): retas da loja às 2 paradas, na ordem planejada; nenhuma rota pedida ao Google pelo navegador
  expect(await page.evaluate(() => (window as unknown as { __routeLine: number }).__routeLine)).toBe(3);
  expect(await page.evaluate(() => ((window as unknown as { __routes?: unknown[] }).__routes || []).length)).toBe(0);
  // toda cotação foi sem distância e com todas as paradas
  expect(state.simulations.every((b) => b.distanceKm === undefined && Array.isArray(b.stops))).toBe(true);
  await expectNoSidewaysScroll(page);
  await shot(page, '56-cotacao-pelo-servidor');

  await submit.click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  const sent = state.created[0] as { distanceKm: number; stops: Array<{ address: string; plannedOrder: number }> };
  expect(sent.distanceKm).toBe(3.9);
  expect(sent.stops.map((x) => [x.plannedOrder, x.address])).toEqual([
    [1, 'Rua das Flores, 10 - Centro, Sobral - CE'],
    [2, 'Rua das Flores, 250 - Junco, Sobral - CE'],
  ]);
});

test('cotação pelo servidor recusa parada colada na loja: o erro aparece no cartão dela, mesmo com várias paradas', async ({ page }) => {
  const state = newState({ serverPlans: true });
  await openRequest(page, state);
  // toca no mapa bem ao lado da loja (o mapa abre centrado nela): a única parada, a poucos metros
  const map = page.locator('.sp-map-canvas');
  await map.scrollIntoViewIfNeeded();
  const box = (await map.boundingBox())!;
  await map.click({ position: { x: box.width / 2 + 14, y: box.height / 2 + 14 } });
  const near = page.locator('.sp-stop').filter({ hasText: 'Rua do Mapa, 77' });
  // parada única: o aviso é imediato, da própria tela (mínimo lido da configuração)
  await expect(near.getByText(/A entrega precisa ser a pelo menos 200 m\./)).toBeVisible();
  // com outra parada longe, a de perto continua recusada (a regra vale por parada, no servidor)
  await page.getByRole('button', { name: /Adicionar outra parada/ }).click();
  await page.getByRole('region', { name: 'Nova entrega' }).getByRole('combobox', { name: 'Endereço' }).pressSequentially('Rua das Flo', { delay: 15 });
  await touch(page, suggestion(page, /Rua das Flores, 250/));
  await expect(page.getByText('Endereço marcado')).toHaveCount(2);
  await expect(near.getByText('Esta entrega fica muito perto da loja. O mínimo é 200 m.')).toBeVisible();
  await page.getByRole('button', { name: 'Chamar motoboy', exact: true }).click();
  await expect(near.getByRole('button', { name: 'Trocar endereço' })).toBeFocused();
  expect(state.created).toHaveLength(0);
  await shot(page, '57-parada-recusada-pelo-servidor');
});

test('em andamento com várias paradas: progresso, parada alvo, um código para todas as paradas e WhatsApp por parada; devolução com "Recebi de volta"', async ({ page }) => {
  const stops = [
    { id: 1, stopOrder: 1, address: 'Rua A, 10', neighborhood: 'Centro', recipientName: 'Ana', recipientPhone: '88911110000', status: 'COMPLETED', completedAt: '2026-12-20T14:32:00-03:00', visitOrder: 1 },
    { id: 2, stopOrder: 2, address: 'Rua B, 20', neighborhood: 'Junco', recipientName: 'Bia', recipientPhone: '88922220000', status: 'PENDING', visitOrder: 3 },
    { id: 3, stopOrder: 3, address: 'Rua C, 30', neighborhood: 'Derby', recipientName: 'Caio', recipientPhone: '88933330000', status: 'PENDING', visitOrder: 2 },
  ];
  const state = newState({
    active: [
      { id: 4401, status: 'IN_TRANSIT', deliveryType: 'DELIVERY', createdAt: inMinutes(-30), pickedUpAt: inMinutes(-10), fromAddress: 'Av. Dom José, 100', toAddress: 'Rua C, 30', shippingFee: 14, estimatedDistanceKm: 5.2, distanceKm: 5.2, deliveryCode: '9999', courier: { id: 'c-1', name: 'João Silva', phone: '88988887777' }, stops },
      { id: 4402, status: 'COMPLETED', deliveryType: 'DELIVERY', deliveryOutcome: 'PARTIALLY_DELIVERED', returnStatus: 'PENDING', returnFee: 2, createdAt: inMinutes(-90), completedAt: inMinutes(-20), fromAddress: 'Av. Dom José, 100', toAddress: 'Rua B, 20', shippingFee: 12, estimatedDistanceKm: 2.35, distanceKm: 1.77, courier: { id: 'c-1', name: 'João Silva' },
        stops: [stops[0], { ...stops[1], status: 'SKIPPED', skipReason: 'CLIENTE_AUSENTE', skippedAt: '2026-12-20T14:50:00-03:00' }] },
      // o motoboy já informou que devolveu: continua à vista até a loja confirmar
      { id: 4400, status: 'COMPLETED', deliveryType: 'DELIVERY', deliveryOutcome: 'NOT_DELIVERED', returnStatus: 'RETURNED', returnFee: 4, createdAt: inMinutes(-200), completedAt: inMinutes(-120), fromAddress: 'Av. Dom José, 100', toAddress: 'Rua A, 10', shippingFee: 12, courier: { id: 'c-1', name: 'João Silva' },
        stops: [{ ...stops[0], status: 'SKIPPED', skipReason: 'CLIENTE_RECUSOU', completedAt: null }] },
    ],
  });
  await open(page, state, '/loja/entregas');
  const live = page.getByRole('article', { name: 'Entrega 4401' });
  await expect(live.getByText('João a caminho da Parada 3')).toBeVisible();
  await expect(live.getByText('1 de 3 entregues')).toBeVisible();
  // ordem de visita (1, 3, 2) com o número fixo de cada parada
  expect(await live.locator('.sp-destination-index').allTextContents()).toEqual(['1', '3', '2']);
  const target = live.locator('.sp-destinations li.is-target');
  await expect(target).toHaveCount(1);
  await expect(target).toContainText('Rua C, 30');
  await expect(target).toContainText('Motoboy a caminho desta parada');
  // UM código para a entrega toda, num bloco só; WhatsApp por parada pendente, com o mesmo código
  await expect(live.getByText('Código do destinatário')).toBeVisible();
  await expect(live.getByText('9999', { exact: true })).toHaveCount(1);
  await expect(live.getByText(/Vale para todas as paradas\./)).toBeVisible();
  await expect(live.locator('.sp-stop-code')).toHaveCount(2);
  const wa = live.getByRole('link', { name: 'Enviar o código pelo WhatsApp para a parada 3' });
  expect(await wa.getAttribute('href')).toContain('https://wa.me/5588933330000?text=');
  expect(decodeURIComponent((await wa.getAttribute('href')) || '')).toContain('*9999*');
  expect((await wa.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // devolução
  const back = page.getByRole('article', { name: 'Entrega 4402' });
  await expect(back.getByText('Aguardando devolução de 1 item')).toBeVisible();
  const returned = page.getByRole('article', { name: 'Entrega 4400' });
  await expect(returned.getByText('O motoboy informou que devolveu 1 item')).toBeVisible();
  await expect(returned.getByRole('button', { name: 'Recebi de volta' })).toBeVisible();
  await expect(back.getByText(/R\$ 12,00 · 2,[34] km/)).toBeVisible(); // distância do frete, não a percorrida
  await expect(back.getByText('Percorrido')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '58-andamento-varias-paradas-e-devolucao');
  await back.getByRole('button', { name: 'Recebi de volta' }).click();
  await expect(page.getByText('Devolução registrada.')).toBeVisible();
  await expect(back).toHaveCount(0);
  expect(state.returnsConfirmed).toEqual([4402]);
});

test('contraste (AA) nos dois temas: borda e placeholder dos campos, parada concluída e "Entregue às…"', async ({ page }) => {
  const stops = [
    { id: 1, stopOrder: 1, address: 'Rua A, 10', neighborhood: 'Centro', referencePoint: 'farmácia', status: 'COMPLETED', completedAt: '2026-12-20T14:32:00-03:00' },
    { id: 2, stopOrder: 2, address: 'Rua B, 20', neighborhood: 'Junco', status: 'SKIPPED', skipReason: 'CLIENTE_AUSENTE' },
  ];
  const state = newState({ history: [historyDelivery(4501, { stops, toAddress: 'Rua B, 20' })] });
  /** Contraste WCAG entre a cor pedida do elemento e o fundo opaco mais próximo. */
  const contrast = (selector: string, what: 'color' | 'border' | 'placeholder') =>
    page.evaluate(([sel, kind]) => {
      const el = document.querySelector(sel) as HTMLElement;
      const parse = (c: string) => (c.match(/[\d.]+/g) || []).map(Number);
      const over = (top: number[], under: number[]) => {
        const a = top[3] ?? 1;
        return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a));
      };
      // fundo: empilha os fundos dos ancestrais até um opaco (branco se não houver)
      const layers: number[][] = [];
      let opacity = 1;
      for (let n: HTMLElement | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        opacity *= Number(cs.opacity);
        const bg = parse(cs.backgroundColor);
        if (bg.length >= 3 && (bg[3] ?? 1) > 0) { layers.push(bg); if ((bg[3] ?? 1) === 1) break; }
      }
      let back = [255, 255, 255];
      for (const layer of layers.reverse()) back = over(layer, back);
      const style = kind === 'placeholder' ? getComputedStyle(el, '::placeholder') : getComputedStyle(el);
      const raw = parse(kind === 'border' ? style.borderTopColor : style.color);
      const alpha = (raw[3] ?? 1) * (kind === 'placeholder' ? Number(style.opacity || 1) : 1) * opacity;
      const fore = over([raw[0], raw[1], raw[2], alpha], back);
      const lum = (rgb: number[]) => {
        const [r, g, b] = rgb.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [hi, lo] = [lum(fore), lum(back)].sort((a, b) => b - a);
      return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
    }, [selector, what] as const);

  await openRequest(page, state);
  const border = await contrast('#sp-stop-0-address', 'border');
  const placeholder = await contrast('#sp-stop-0-address', 'placeholder');
  await page.goto('/loja/historico');
  await expect(page.getByRole('article', { name: 'Entrega 4501' }).getByText('Entregue às 14:32')).toBeVisible();
  const doneExtra = await contrast('.sp-destinations li.is-done .sp-destination-extra', 'color');
  const delivered = await contrast('.sp-stop-outcome.is-delivered', 'color');
  test.info().annotations.push({ type: 'contraste', description: JSON.stringify({ border, placeholder, doneExtra, delivered }) });
  console.log(`CONTRASTE ${test.info().project.name} borda=${border} placeholder=${placeholder} paradaConcluida=${doneExtra} entregue=${delivered}`);
  expect(border, 'borda do campo (componente de interface: 3:1)').toBeGreaterThanOrEqual(3);
  expect(placeholder, 'placeholder do campo').toBeGreaterThanOrEqual(4.5);
  expect(doneExtra, 'detalhe da parada concluída').toBeGreaterThanOrEqual(4.5);
  expect(delivered, '"Entregue às…"').toBeGreaterThanOrEqual(4.5);
});

test('últimos destinos: um toque repete endereço, bairro, referência e destinatário', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await addressField(page).click();
  await expect(page.getByRole('listbox', { name: 'Últimos destinos' })).toBeVisible();
  const recent = suggestion(page, /Rua Cel\. Mont’Alverne, 455/);
  await expect(recent).toContainText('ao lado da farmácia');
  await expect(recent).toContainText('Para Maria');
  await expect(suggestion(page, /Av\. John Sanford, 1200/)).toContainText('Junco'); // sem bairro no endereço: mostra o do cadastro
  expect((await recent.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expectNoSidewaysScroll(page);
  await shot(page, '34-ultimos-destinos');

  await touch(page, recent);
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await expect(page.getByLabel('Número')).toHaveValue('455');
  await expect(page.locator('.sp-details-closed')).toContainText('Bairro Centro');
  await expect(page.locator('.sp-details-closed')).toContainText('Para Maria');
  await shot(page, '35-destino-repetido');
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  expect(state.created[0]).toMatchObject({
    toAddress: 'Rua Cel. Mont’Alverne, 455', toLatitude: -3.6921, toLongitude: -40.3555,
    recipientName: 'Maria', recipientPhone: '88999991234',
    stops: [{ neighborhood: 'Centro', referencePoint: 'ao lado da farmácia' }],
  });
  // nenhuma consulta ao Google foi gasta para repetir
  expect((await placesLog(page)).predictions).toHaveLength(0);
  // e o destino fica guardado neste aparelho para a próxima vez
  expect(await page.evaluate((id) => localStorage.getItem(`sp-recent-destinations:${id}`), STORE_ID)).toContain('Mont’Alverne');
});

test('sugestão sem número: o campo Número vem vazio; a loja informa e o ponto fica onde está', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  await addressField(page).pressSequentially('Diogo Gomes', { delay: 15 });
  await touch(page, suggestion(page, /Rua Coronel Diogo Gomes/));
  const number = page.getByLabel('Número');
  await expect(number).toHaveValue('');
  await expect(page.getByText(/O número do mapa nem sempre é o da casa/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '36-sem-numero');

  await number.fill('45');
  await expect(page.locator('.sp-marked-address')).toContainText('Rua Coronel Diogo Gomes, 45');
  await ready(page).click();
  await expect(page).toHaveURL(/\/loja\/entregas$/);
  expect(state.created[0]).toMatchObject({
    toAddress: 'Rua Coronel Diogo Gomes, 45 - Centro, Sobral - CE', toLatitude: -3.69, toLongitude: -40.352,
  });
});

test('"Chamar motoboy" sempre clicável: diz o que falta, leva o foco ao campo e não envia', async ({ page }) => {
  const state = newState();
  await openRequest(page, state);
  const submit = page.getByRole('button', { name: 'Chamar motoboy', exact: true });
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect(page.getByText('Falta dizer para onde vai a entrega.')).toBeVisible();
  await expect(addressField(page)).toBeFocused();
  await expectNoSidewaysScroll(page);
  await shot(page, '38-falta-o-endereco');

  // texto digitado, mas nada escolhido: continua sem enviar
  await addressField(page).pressSequentially('Rua das Flo', { delay: 15 });
  await expect(suggestion(page, /Rua das Flores, 10/)).toBeVisible();
  await submit.click();
  await expect(page.getByText('Falta dizer para onde vai a entrega.')).toBeVisible();
  expect(state.created).toHaveLength(0);

  // "Trocar endereço" volta para a busca com o cursor no campo
  await addressField(page).press('Enter');
  await expect(page.getByText('Endereço marcado')).toBeVisible();
  await page.getByRole('button', { name: 'Trocar endereço' }).click();
  await expect(addressField(page)).toBeFocused();
  await expect(page.locator('.sp-map [data-pin]')).toHaveCount(0);
  await submit.click();
  await expect(page.getByText('Falta dizer para onde vai a entrega.')).toBeVisible();
  expect(state.created).toHaveLength(0);
});

test('resultado de cada parada: entregue com horário, não entregue com motivo e observação, taxa de devolução', async ({ page }) => {
  const stops = [
    { id: 1, stopOrder: 1, address: 'Rua A, 10', neighborhood: 'Centro', status: 'COMPLETED', completedAt: '2026-12-20T14:32:00-03:00' },
    { id: 2, stopOrder: 2, address: 'Rua B, 20', neighborhood: 'Junco', status: 'SKIPPED', skipReason: 'CLIENTE_AUSENTE', skipNote: 'Toquei a campainha 3 vezes', skippedAt: '2026-12-20T14:50:00-03:00' },
    { id: 3, stopOrder: 3, address: 'Rua C, 30', neighborhood: 'Derby', status: 'SKIPPED', skipReason: 'LOCAL_INSEGURO', skipReasonLabel: 'Local inseguro para parar' },
    { id: 4, stopOrder: 4, address: 'Rua D, 40', neighborhood: 'Derby', status: 'SKIPPED' }, // backend antigo: sem motivo
  ];
  const state = newState({
    history: [historyDelivery(4301, { stops, returnFee: 4, shippingFee: 16.5, toAddress: 'Rua D, 40' })],
    active: [{ id: 4302, status: 'IN_TRANSIT', deliveryType: 'DELIVERY', createdAt: inMinutes(-30), fromAddress: 'Av. Dom José, 100', toAddress: 'Rua C, 30', shippingFee: 12, stops: stops.slice(0, 2).concat([{ id: 5, stopOrder: 3, address: 'Rua C, 30', neighborhood: 'Derby', status: 'PENDING' }]) }],
  });
  await open(page, state, '/loja/historico');
  const card = page.getByRole('article', { name: 'Entrega 4301' });
  await expect(card.getByText('Entregue às 14:32')).toBeVisible();
  await expect(card.getByText(/Não entregue \(14:50\): Não tinha ninguém para receber/)).toBeVisible();
  await expect(card.getByText('“Toquei a campainha 3 vezes”')).toBeVisible();
  await expect(card.getByText(/Não entregue: Local inseguro para parar/)).toBeVisible(); // texto do backend tem prioridade
  await expect(card.locator('.sp-stop-outcome').nth(3)).toHaveText('Não entregue'); // sem motivo: só isso
  await expect(card.getByText('Taxa de devolução')).toBeVisible();
  await expect(card.getByText('R$ 4,00')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await shot(page, '52-historico-resultado-das-paradas');

  await page.goto('/loja/entregas');
  const live = page.getByRole('article', { name: 'Entrega 4302' });
  await expect(live.getByText('Entregue às 14:32')).toBeVisible();
  await expect(live.getByText(/Não entregue \(14:50\): Não tinha ninguém para receber/)).toBeVisible();
  await expect(live.locator('.sp-stop-outcome')).toHaveCount(2); // a pendente não mostra resultado
  await expectNoSidewaysScroll(page);
  await shot(page, '53-entregas-resultado-das-paradas');
});

test('endereço da loja: loja nova cadastra pela busca, informa o número, grava como padrão e volta ao início', async ({ page }) => {
  const state = newState({ addresses: [] });
  await open(page, state, '/');
  await page.getByRole('button', { name: 'Cadastrar endereço' }).click();
  await expect(page).toHaveURL(/\/loja\/endereco$/);
  const field = page.getByRole('combobox', { name: 'Onde fica a loja?' });
  await expect(field).toBeVisible();

  // salvar sem endereço: explica e leva ao campo
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page.getByText('Falta dizer onde fica a loja.')).toBeVisible();
  await expect(field).toBeFocused();
  expect(state.addressSaves).toHaveLength(0);

  await field.pressSequentially('Diogo Gomes', { delay: 15 });
  await touch(page, suggestion(page, /Rua Coronel Diogo Gomes/));
  await expect(page.getByText('Loja marcada no mapa')).toBeVisible();
  // o mapa aparece assim que há um ponto, descrito como o endereço DA LOJA
  await expect(page.getByRole('application', { name: /Mapa do endereço da loja/ })).toBeVisible();
  await expect(page.locator('.sp-map [data-pin]')).toHaveText('L');
  await page.getByLabel('Número').fill('45');
  await expect(page.locator('.sp-marked-address')).toContainText('Rua Coronel Diogo Gomes, 45');
  await expect(page.getByLabel('Bairro')).toHaveValue('Centro');
  await expect(page.getByText('Cidade: Sobral - CE')).toBeVisible();
  await page.getByLabel(/Complemento/).fill('loja 2');
  await page.getByLabel(/Ponto de referência/).fill('ao lado da farmácia');
  await expectNoSidewaysScroll(page);
  await shot(page, '40-endereco-da-loja-novo');

  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('Saindo de: Rua Coronel Diogo Gomes, 45 - Centro, Sobral - CE')).toBeVisible();
  expect(state.citySearches).toEqual(['Sobral']);
  expect(state.addressSaves).toEqual([{
    method: 'POST', // não havia endereço padrão
    body: {
      street: 'Rua Coronel Diogo Gomes', number: '45', complement: 'loja 2', neighborhood: 'Centro',
      referencePoint: 'ao lado da farmácia', zipCode: '62010-000', latitude: -3.69, longitude: -40.352, // número digitado não move o ponto
      cityId: 9, isDefault: true,
    },
  }]);
});

test('endereço da loja: loja com endereço corrige o número sem mover o pino; arrastar o pino reescreve o endereço (PUT)', async ({ page }) => {
  const state = newState();
  await open(page, state, '/loja/pedir-entrega');
  await page.getByRole('button', { name: 'Alterar endereço da loja' }).click();
  await expect(page).toHaveURL(/\/loja\/endereco$/);
  await expect(page.getByText('Loja marcada no mapa')).toBeVisible();
  await expect(page.locator('.sp-marked-address')).toContainText('Av. Dom José, 100');
  await expect(page.getByLabel('Número')).toHaveValue('100');
  await expect(page.getByLabel('Bairro')).toHaveValue('Centro');
  const map = page.locator('.sp-map');
  await expect(map.locator('[data-pin]')).toBeVisible();
  const box = (await map.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(test.info().project.use.isMobile ? 300 : 480);
  await shot(page, '41-endereco-da-loja');

  if (test.info().project.name.startsWith('celular')) {
    // só o número: grava o texto novo com o MESMO ponto
    await page.getByLabel('Número').fill('102');
    await page.getByRole('button', { name: 'Salvar endereço' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(state.addressSaves[0]).toMatchObject({ method: 'PUT', body: { street: 'Av. Dom José', number: '102', latitude: -3.6861, longitude: -40.3497, cityId: 9 } });
    expect(state.citySearches).toEqual([]);
    return;
  }
  await dragPin(page, -50, 30);
  await expect(page.locator('.sp-marked-address')).toContainText('Rua do Mapa, 77');
  await expect(page.getByLabel('Bairro')).toHaveValue('Derby');
  await page.getByRole('button', { name: 'Salvar endereço' }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(state.addressSaves).toHaveLength(1);
  const { method, body } = state.addressSaves[0] as { method: string; body: Record<string, number | string> };
  expect(method).toBe('PUT');
  expect(body).toMatchObject({ street: 'Rua do Mapa', number: '77', neighborhood: 'Derby', cityId: 9, isDefault: true });
  expect(body.latitude as number).toBeCloseTo(-3.6861 - 30 * DEG_PER_PX, 4);
  expect(body.longitude as number).toBeCloseTo(-40.3497 - 50 * DEG_PER_PX, 4);
});

test('endereço da loja: cadastro antigo sem ponto no mapa pede para procurar de novo', async ({ page }) => {
  const state = newState({ addresses: [{ ...ADDRESS, latitude: null, longitude: null }] });
  await open(page, state, '/loja/endereco');
  await expect(page.getByText(/está sem ponto no mapa/)).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Onde fica a loja?' })).toBeVisible();
  await expect(page.locator('.sp-map')).toHaveCount(0); // sem ponto ainda não há de onde abrir o mapa
  await shot(page, '42-endereco-da-loja-sem-ponto');
});

test('loja sem endereço: início e "Pedir entrega" levam ao cadastro', async ({ page }) => {
  const state = newState({ addresses: [] });
  await open(page, state, '/');
  await expect(page.getByText('Cadastre o endereço da loja')).toBeVisible();
  await expect(page.locator('.sp-cta')).toHaveCount(0);
  await shot(page, '20-inicio-sem-endereco');

  await page.goto('/loja/pedir-entrega');
  await expect(page.getByText('Cadastre o endereço da loja')).toBeVisible();
  await expect(page.getByRole('button', { name: /Chamar motoboy/ })).toHaveCount(0);
  await expectNoSidewaysScroll(page);
});

test('Pix vencido oferece gerar outro; loja bloqueada é avisada', async ({ page }) => {
  const state = newState({
    open: {
      totalAmount: 25.5, deliveryCount: 3, deliveries: OPEN_DELIVERIES, blocked: true,
      blockedMessage: 'Há entregas sem pagamento há mais de 48 horas. Novos pedidos estão bloqueados.',
      pendingPayment: { id: 900, amount: 25.5, status: 'PENDING', pixQrCode: PIX_CODE, expiresAt: inMinutes(-10), expired: true },
    },
  });
  await open(page, state, '/');
  await expect(page.getByText('Pague o Pix para voltar a pedir')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Gerar novo Pix' })).toBeVisible();
  await shot(page, '21-inicio-bloqueada');

  await page.goto('/loja/pagar');
  await expect(page.getByText(/O Pix anterior venceu/)).toBeVisible();
  await expect(page.getByTestId('sp-pix-qr')).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await shot(page, '22-pagar-pix-vencido');
  await page.getByRole('button', { name: 'Gerar novo Pix' }).click();
  await expect(page.getByTestId('sp-pix-qr')).toBeVisible();
});

test('backend ainda sem os endpoints novos: aviso amigável, o resto funciona', async ({ page }) => {
  const state = newState({ open: 'missing' });
  await open(page, state, '/');
  await expect(page.getByText('Esta função ainda não está disponível. Tente de novo mais tarde.')).toBeVisible();
  await expect(page.getByText('Saindo de: Av. Dom José, 100 - Centro, Sobral - CE')).toBeVisible();
  await shot(page, '23-inicio-sem-endpoint-de-pagamento');
  await page.goto('/loja/pagar');
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
});

test('outros perfis não entram no painel da loja', async ({ page }) => {
  const state = newState({ role: 'ROLE_ORGANIZER' });
  await open(page, state, '/loja/pagar');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.sp-nav')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Olá, Pizzaria do Zé', exact: true })).toBeVisible();
});
