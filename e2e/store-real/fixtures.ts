/* eslint-disable @typescript-eslint/no-explicit-any -- respostas cruas da API, em código de teste */
import { execFileSync } from 'node:child_process';

/**
 * Apoio da bateria do painel da loja contra o BACKEND REAL LOCAL (localhost:8080) e o
 * banco do docker zapi10-local-db. Nunca aponte para outro ambiente: tudo aqui cria e
 * apaga dados (usuários pw.*, entregas, pagamentos e repasses deles).
 */
export const API = process.env.E2E_API || 'http://localhost:8080';
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(API)) throw new Error(`Bateria só roda contra backend local. API=${API}`);

/** Senha dummy do seed local (a mesma dos outros e2e do projeto). */
export const PASSWORD = process.env.E2E_PASSWORD || 'Teste@123';

export const STORE = 'pw.store1@mvt.com';
export const NEW_STORE = 'pw.store2@mvt.com';
export const COURIER = 'pw.courier@mvt.com';
export const ADMIN = 'admin@mvt.com';
const PW_USERS = [STORE, NEW_STORE, COURIER];

/** Loja de teste: mesmo ponto que o Google de mentira trata como "a loja" (Av. Dom José, Sobral). */
export const STORE_POINT = { lat: -3.6861, lng: -40.3497 };
const SOBRAL_CITY_ID = 1058;
const MANAGER_ORG_ID = 1;

const CONTAINER = process.env.E2E_DB_CONTAINER || 'zapi10-local-db';

export function sql(query: string): string {
  return execFileSync('docker', ['exec', CONTAINER, 'psql', '-U', 'mvt', '-d', 'mvt-events', '-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t', '-c', query], {
    encoding: 'utf8',
    timeout: 30_000,
  }).trim();
}

export const rows = (query: string): string[][] => {
  const out = sql(query);
  return out ? out.split('\n').map((l) => l.split('\t')) : [];
};

export const userId = (username: string): string => sql(`select id from users where username='${username}'`);

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

export interface ApiResult<T = any> { status: number; data: T }

export async function call<T = any>(method: string, path: string, token?: string, body?: unknown): Promise<ApiResult<T>> {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : null; } catch { /* texto puro */ }
  return { status: res.status, data: data as T };
}

export interface Session { token: string; user: Record<string, unknown>; id: string }

const sessions = new Map<string, Session>();

export async function login(username: string): Promise<Session> {
  const cached = sessions.get(username);
  if (cached) return cached;
  const r = await call('POST', '/auth/login', undefined, { username, password: PASSWORD });
  if (r.status !== 200) throw new Error(`login ${username}: ${r.status} ${JSON.stringify(r.data)}`);
  const session = { token: r.data.token as string, user: r.data.user as Record<string, unknown>, id: String(r.data.user.userId ?? r.data.user.id) };
  sessions.set(username, session);
  return session;
}

/** Espera o backend responder (ele pode reiniciar no meio da bateria). */
export async function waitBackend(timeoutMs = 180_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      const r = await fetch(`${API}/api/public/business-model`);
      if (r.ok) return;
    } catch { /* fora do ar */ }
    if (Date.now() > end) throw new Error('backend local não respondeu');
    sessions.clear(); // caiu: os tokens podem ter mudado
    await new Promise((r) => setTimeout(r, 3000));
  }
}

export async function businessModel(): Promise<Record<string, any>> {
  return (await call('GET', '/public/business-model')).data;
}

// ---------------------------------------------------------------------------
// Usuários de teste
// ---------------------------------------------------------------------------

/** Cria (ou recoloca no estado inicial) os usuários pw.*. A senha é copiada do seed (dummy). */
export function seedUsers(): void {
  purge(); // começa sempre do zero
  const mk = (username: string, role: string, name: string, phone: string, extra = '') => `
    INSERT INTO users (id, created_at, updated_at, enabled, password, role, username, name, confirmed, blocked, phone_ddd, phone_number${extra ? ', ' + extra.split('=>')[0] : ''})
    SELECT gen_random_uuid(), now(), now(), true, u.password, '${role}', '${username}', '${name}', true, false, '88', '${phone}'${extra ? ', ' + extra.split('=>')[1] : ''}
      FROM users u WHERE u.username = '${ADMIN}';`;
  sql(`
    ${mk(STORE, 'CLIENT', 'Loja PW Um', '999990101')}
    ${mk(NEW_STORE, 'CLIENT', 'Loja PW Nova', '999990102')}
    ${mk(COURIER, 'COURIER', 'Motoboy PW Silva', '999990103',
      `pix_key, pix_key_type, service_type, gps_latitude, gps_longitude, gps_city_id, gps_updated_at, accepting_rides=>'pw.courier@pix.test', 'EMAIL', 'BOTH', ${STORE_POINT.lat}, ${STORE_POINT.lng}, ${SOBRAL_CITY_ID}, now(), true`)}
    INSERT INTO addresses (user_id, city_id, street, number, complement, neighborhood, reference_point, latitude, longitude, zip_code, is_default)
    SELECT id, ${SOBRAL_CITY_ID}, 'Av. Dom José', '100', '', 'Centro', '', ${STORE_POINT.lat}, ${STORE_POINT.lng}, '62010290', true FROM users WHERE username = '${STORE}';
    INSERT INTO client_contracts (client_id, organization_id, is_primary, status, start_date)
    SELECT id, ${MANAGER_ORG_ID}, true, 'ACTIVE', current_date FROM users WHERE username IN ('${STORE}', '${NEW_STORE}');
    INSERT INTO customer_payment_preferences (user_id, preferred_payment_type)
    SELECT id, 'PIX' FROM users WHERE username IN ('${STORE}', '${NEW_STORE}');
    INSERT INTO employment_contracts (courier_id, organization_id, is_active)
    SELECT id, ${MANAGER_ORG_ID}, true FROM users WHERE username = '${COURIER}';
    INSERT INTO vehicles (owner_id, type, plate, brand, model, color, is_active)
    SELECT id, 'MOTORCYCLE', 'PWT1E23', 'Honda', 'CG 160', 'PRETO', true FROM users WHERE username = '${COURIER}';
  `);
}

const IN_PW = `(select id from users where username in (${PW_USERS.map((u) => `'${u}'`).join(',')}))`;
const PW_DELIVERIES = `(select id from deliveries where client_id in ${IN_PW} or courier_id in ${IN_PW})`;
const PW_PAYMENTS = `select id from payments where payer_id in ${IN_PW} union select payment_id from payment_deliveries where delivery_id in ${PW_DELIVERIES}`;

/** Apaga as entregas, pagamentos e repasses dos usuários pw.* (os usuários ficam). */
export function purgeActivity(): void {
  sql(`
    CREATE TEMP TABLE pw_del AS SELECT id FROM deliveries WHERE id IN ${PW_DELIVERIES};
    CREATE TEMP TABLE pw_pay AS SELECT id FROM (${PW_PAYMENTS}) x(id) WHERE id IS NOT NULL;
    UPDATE users SET current_delivery_id = NULL WHERE current_delivery_id IN (select id from pw_del) OR id IN ${IN_PW};
    UPDATE recipient_ledger_entries SET settled_by_transfer_id = NULL
     WHERE settled_by_transfer_id IN (select id from pagarme_transfers where delivery_id in (select id from pw_del) or recipient_user_id in ${IN_PW});
    DELETE FROM recipient_ledger_entries WHERE recipient_user_id IN ${IN_PW}
        OR (origin_type = 'DELIVERY' AND origin_id IN (select id from pw_del));
    DELETE FROM pagarme_transfers WHERE delivery_id IN (select id from pw_del) OR recipient_user_id IN ${IN_PW};
    DELETE FROM payment_refunds WHERE payment_id IN (select id from pw_pay);
    UPDATE deliveries SET payment_id = NULL WHERE payment_id IN (select id from pw_pay);
    DELETE FROM payment_deliveries WHERE payment_id IN (select id from pw_pay) OR delivery_id IN (select id from pw_del);
    DELETE FROM payments WHERE id IN (select id from pw_pay);
    DELETE FROM deliveries WHERE id IN (select id from pw_del);
  `);
}

/** Apaga tudo dos usuários pw.*, inclusive eles. */
export function purge(): void {
  if (rows(`select 1 from users where username like 'pw.%'`).length === 0) return;
  purgeActivity();
  sql(`
    DELETE FROM support_messages WHERE user_id IN ${IN_PW};
    DELETE FROM store_profiles WHERE user_id IN ${IN_PW};
    DELETE FROM users WHERE username IN (${PW_USERS.map((u) => `'${u}'`).join(',')});
  `);
}

/** Ids das entregas e pagamentos dos pw.* (para conferir, depois de apagar, que nada ficou para trás). */
export function activityIds(): { deliveries: number[]; payments: number[] } {
  return {
    deliveries: rows(`select id from deliveries where id in ${PW_DELIVERIES}`).map((r) => Number(r[0])),
    payments: rows(`select id from (${PW_PAYMENTS}) x(id) where id is not null`).map((r) => Number(r[0])),
  };
}

/** O que sobrou no banco (tem de voltar tudo zero no fim): usuários pw.* e qualquer linha que cite as entregas/pagamentos deles. */
export function leftovers(ids: { deliveries: number[]; payments: number[] }): Record<string, number> {
  const count = (q: string) => Number(sql(q));
  const out: Record<string, number> = { users: count(`select count(*) from users where username like 'pw.%'`) };
  const scan = (column: string, list: number[]) => {
    if (list.length === 0) return;
    for (const [table] of rows(`select table_name from information_schema.columns where table_schema='public' and column_name='${column}'`)) {
      out[`${table}.${column}`] = count(`select count(*) from ${table} where ${column} in (${list.join(',')})`);
    }
  };
  scan('delivery_id', ids.deliveries);
  scan('payment_id', ids.payments);
  if (ids.deliveries.length) {
    out['deliveries.id'] = count(`select count(*) from deliveries where id in (${ids.deliveries.join(',')})`);
    out['recipient_ledger_entries.origin_id'] = count(`select count(*) from recipient_ledger_entries where origin_type='DELIVERY' and origin_id in (${ids.deliveries.join(',')})`);
    out['users.current_delivery_id'] = count(`select count(*) from users where current_delivery_id in (${ids.deliveries.join(',')})`);
  }
  if (ids.payments.length) out['payments.id'] = count(`select count(*) from payments where id in (${ids.payments.join(',')})`);
  return out;
}

/** Loja nova volta a não ter endereço. */
export function resetNewStore(): void {
  sql(`DELETE FROM addresses WHERE user_id = (select id from users where username='${NEW_STORE}')`);
}

/** Motoboy livre, parado na loja e aceitando. */
export function resetCourier(): void {
  sql(`UPDATE users SET current_delivery_id = NULL, enabled = true, blocked = false, accepting_rides = true,
              gps_latitude = ${STORE_POINT.lat}, gps_longitude = ${STORE_POINT.lng}, gps_updated_at = now()
        WHERE username = '${COURIER}'`);
}

// ---------------------------------------------------------------------------
// Lado do motoboy, pela API
// ---------------------------------------------------------------------------

export interface DeliveryRow { id: number; status: string; shippingFee: number; distanceKm: number; estimatedDistanceKm: number | null; outcome: string; }

export function deliveryRow(id: number): DeliveryRow {
  const [r] = rows(`select id, status, coalesce(shipping_fee,0), coalesce(distance_km,0), estimated_distance_km, coalesce(delivery_outcome,'') from deliveries where id=${id}`);
  return { id: Number(r[0]), status: r[1], shippingFee: Number(r[2]), distanceKm: Number(r[3]), estimatedDistanceKm: r[4] ? Number(r[4]) : null, outcome: r[5] };
}

export const lastDeliveryId = (username: string): number =>
  Number(sql(`select coalesce(max(d.id),0) from deliveries d join users u on u.id=d.client_id where u.username='${username}'`));

export interface StopRow { id: number; stopOrder: number; completionOrder: number | null; address: string; lat: number; lng: number; status: string; skipReason: string }

export const stopRows = (deliveryId: number): StopRow[] =>
  rows(`select id, stop_order, completion_order, address, latitude, longitude, status, coalesce(skip_reason,'') from delivery_stops where delivery_id=${deliveryId} order by stop_order`)
    .map((r) => ({ id: Number(r[0]), stopOrder: Number(r[1]), completionOrder: r[2] ? Number(r[2]) : null, address: r[3], lat: Number(r[4]), lng: Number(r[5]), status: r[6], skipReason: r[7] }));

const ok = (r: ApiResult, what: string) => {
  if (r.status >= 300) throw new Error(`${what}: ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
};

export async function courierAccept(id: number) {
  const c = await login(COURIER);
  return ok(await call('PATCH', `/deliveries/${id}/accept`, c.token, { courierId: c.id }), 'aceitar');
}
export async function courierArrived(id: number) {
  return ok(await call('PATCH', `/deliveries/${id}/arrived`, (await login(COURIER)).token), 'cheguei na loja');
}
export async function courierPickup(id: number) {
  return ok(await call('PATCH', `/deliveries/${id}/pickup`, (await login(COURIER)).token), 'coletar');
}

/** Código que o destinatário diria ao motoboy (a loja é quem enxerga): o da parada, senão o da entrega. */
export async function codeFor(deliveryId: number, stopId?: number): Promise<string | undefined> {
  const d = (await call('GET', `/deliveries/${deliveryId}`, (await login(STORE)).token)).data;
  const stop = (d?.stops || []).find((s: any) => s.id === stopId);
  return stop?.deliveryCode || d?.deliveryCode || undefined;
}

export async function courierCompleteStop(deliveryId: number, stopId: number) {
  const code = await codeFor(deliveryId, stopId);
  return ok(await call('PATCH', `/deliveries/${deliveryId}/stops/${stopId}/complete`, (await login(COURIER)).token, code ? { code } : undefined), 'concluir parada');
}
export async function courierSkipStop(deliveryId: number, stopId: number, reason: string, note?: string) {
  return ok(await call('PATCH', `/deliveries/${deliveryId}/stops/${stopId}/skip`, (await login(COURIER)).token, { reason, ...(note ? { note } : {}) }), `pular parada (${reason})`);
}
export async function courierComplete(deliveryId: number) {
  const code = await codeFor(deliveryId);
  return ok(await call('PATCH', `/deliveries/${deliveryId}/complete`, (await login(COURIER)).token, code ? { code } : undefined), 'concluir');
}
export async function courierNotDelivered(deliveryId: number, reason = 'RECIPIENT_ABSENT', note?: string) {
  return ok(await call('PATCH', `/deliveries/${deliveryId}/not-delivered`, (await login(COURIER)).token, { reason, ...(note ? { note } : {}) }), 'não entregue');
}

/** Paga o Pix pendente da loja no Inter de mentira (perfil inter-fake do backend local). */
export async function payStorePix(username: string): Promise<number> {
  const [r] = rows(`select p.id, p.provider_payment_id from payments p join users u on u.id=p.payer_id where u.username='${username}' and p.status='PENDING' order by p.id desc limit 1`);
  if (!r) throw new Error('nenhum Pix pendente para pagar');
  ok(await call('POST', `/dev/inter-fake/pay/${r[1]}`, (await login(ADMIN)).token), 'pagar Pix de mentira');
  return Number(r[0]);
}

// ---------------------------------------------------------------------------
// Entregas criadas direto pela API (para preparar Histórico, Pagar e não entregas sem repetir a tela)
// ---------------------------------------------------------------------------

export const POINTS = {
  centro: { lat: -3.695, lng: -40.358, address: 'Rua das Flores, 10 - Centro, Sobral - CE', neighborhood: 'Centro' },
  junco: { lat: -3.679, lng: -40.337, address: 'Rua das Flores, 250 - Junco, Sobral - CE', neighborhood: 'Junco' },
  derby: { lat: -3.693, lng: -40.36, address: 'Av. Dom José, 2000 - Derby, Sobral - CE', neighborhood: 'Derby' },
} as const;
export type PointName = keyof typeof POINTS;

export async function apiCreateDelivery(points: PointName[], distanceKm = 3.2): Promise<any> {
  const s = await login(STORE);
  const list = points.map((p) => POINTS[p]);
  const last = list[list.length - 1];
  const body = {
    client: { id: s.id }, deliveryType: 'DELIVERY',
    fromAddress: 'Av. Dom José, 100 - Centro, Sobral - CE', fromLatitude: STORE_POINT.lat, fromLongitude: STORE_POINT.lng, fromCity: 'Sobral', fromState: 'CE',
    toAddress: last.address, toLatitude: last.lat, toLongitude: last.lng,
    recipientName: 'Maria PW', recipientPhone: '88999990000', distanceKm,
    stops: list.map((p, i) => ({ address: p.address, latitude: p.lat, longitude: p.lng, neighborhood: p.neighborhood, recipientName: `Cliente ${i + 1}`, recipientPhone: '88999990000', plannedOrder: i + 1 })),
  };
  const r = await call('POST', '/deliveries', s.token, body);
  if (r.status !== 201 && r.status !== 200) throw new Error(`criar entrega pela API: ${r.status} ${JSON.stringify(r.data).slice(0, 300)}`);
  return r.data;
}

/** Entrega concluída inteira (aceita, coleta, entrega todas as paradas). Devolve o id. */
export async function apiCompletedDelivery(points: PointName[]): Promise<number> {
  resetCourier();
  const d = await apiCreateDelivery(points);
  await courierAccept(d.id);
  await courierPickup(d.id);
  for (const s of stopRows(d.id)) {
    if (stopRows(d.id).find((x) => x.id === s.id)?.status === 'PENDING') await courierCompleteStop(d.id, s.id);
  }
  if (deliveryRow(d.id).status !== 'COMPLETED') await courierComplete(d.id);
  return d.id;
}
