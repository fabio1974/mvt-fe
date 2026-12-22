/**
 * Camada de serviço do painel web da loja (ROLE_CLIENT).
 *
 * Única porta de saída das telas do StorePanel para o backend. Dois cuidados:
 *  1. Normaliza tudo para os tipos de storePanelTypes.ts — a tela não conhece o
 *     formato cru da API.
 *  2. Converte qualquer falha em StorePanelError com mensagem para leigo. Endpoints
 *     novos (my-open, generate-pix, my-active) que ainda não existam no backend
 *     viram kind="unavailable" em vez de erro técnico.
 *
 * CONTRATO: zapi10/CONTRATO-ENTREGA-LOJA.md (fonte única da entrega de loja). Resumo do que o painel usa:
 *
 *  GET  /api/addresses/me                       (já existe) lista de endereços da loja
 *  PUT|POST /api/addresses/me/default           (já existem) grava o endereço da loja como padrão:
 *         { street, number, complement, neighborhood, referencePoint, zipCode, latitude,
 *           longitude, cityId, isDefault: true } — PUT se já há padrão, POST se não há
 *  GET  /api/cities/search?q=                   (já existe) acha o cityId pelo nome + UF
 *  POST /api/deliveries/simulate-freight        cotação com plano do servidor (seção 3 do contrato):
 *         pedido SEM distanceKm e com stops[] (todas as paradas, até quando é uma só);
 *         resposta com plannedOrder (índices base 0 das paradas enviadas, na ordem de visita),
 *         distanceKm (do servidor), durationMin, routePolyline (texto codificado do Google; null sem
 *         rota por ruas: o painel liga os pontos com retas na ordem planejada) e
 *         stopErrors[] ({ index base 0 | null, code, message }) num 200 com o frete, ou num 400 STOPS_INVALID;
 *         motorcycle.multiStopCapDiscount = ajuste já descontado do total (null sem ajuste).
 *       Backend sem isso (400 por falta de distanceKm, ou resposta sem plannedOrder): a rota é
 *       planejada no navegador (planOpenRoute) e a cotação segue como antes, com distanceKm.
 *  PATCH /api/deliveries/{id}/return/confirm    a loja confirma que recebeu de volta o item não entregue
 *  Campos lidos da entrega (todos opcionais; ausentes = comportamento antigo):
 *         chargedDistanceKm, targetStopId, returnStatus, deliveryCodeRequired, stops[].visitOrder.
 *         deliveryCode é UM por entrega e vale para todas as paradas (só para a loja, com a entrega em aberto).
 *  POST /api/deliveries                         (já existe) + campos novos por parada:
 *         stops[].neighborhood, stops[].referencePoint, stops[].notes  (opcionais)
 *       Loja inadimplente: 4xx com { error: "STORE_BLOCKED_UNPAID", message: "..." }
 *  GET  /api/deliveries/my-active               DeliveryResponse[] (ou Page) das entregas em andamento
 *         da loja e das encerradas com devolução ainda não confirmada (returnStatus PENDING|RETURNED), com:
 *         deliveryCode (código do destinatário) e stops[].neighborhood/referencePoint/notes;
 *         resultado por parada: stops[].status (PENDING|COMPLETED|SKIPPED), completedAt,
 *         skipReason, skipReasonLabel, skipNote, skippedAt; na entrega, deliveryOutcome
 *         (NOT_DELIVERED | PARTIALLY_DELIVERED) e returnFee (taxa de devolução, já somada ao shippingFee)
 *       Enquanto não existir (404/405): cai em GET /api/deliveries?status=... (3 chamadas)
 *  PATCH /api/deliveries/{id}/cancel?reason=    (já existe)
 *  GET  /api/deliveries/{id}                    (já existe)
 *  GET  /api/deliveries?deliveryType=DELIVERY&status=&startDate=&endDate=&courier=
 *         &neighborhood=&page=&size=            (já existe; `neighborhood` é novo)
 *  GET  /api/payments/my-open                   (novo) ver normalizeOpenSummary()
 *  POST /api/payments/my-open/generate-pix      (novo) mesmo corpo de my-open, ou o
 *         PaymentResponse do Pix gerado
 *  GET  /api/payments/{id}/status               (já existe) PaymentResponse
 */
import { api } from "./api";
import { paymentService } from "./payment";
import { decodePolyline } from "./maps/googleMaps";
import { mergeRecents, readLocalRecents, recentsFrom } from "./storePanelRecents";
import type {
  StoreAddress,
  StoreAddressInput,
  StoreCourier,
  StoreDelivery,
  StoreDeliveryStatus,
  StoreFreightQuote,
  StoreHistoryFacets,
  StoreHistoryFilters,
  StoreHistoryPage,
  StoreOpenDelivery,
  StoreOpenSummary,
  StoreOrigin,
  StorePixPayment,
  StoreRequestMemory,
  StoreRouteQuote,
  StoreStop,
  StoreStopDraft,
  StoreStopError,
} from "./storePanelTypes";

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

export type StorePanelErrorKind = "unavailable" | "network" | "blocked" | "error";

export class StorePanelError extends Error {
  kind: StorePanelErrorKind;
  status: number | null;

  constructor(kind: StorePanelErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "StorePanelError";
    this.kind = kind;
    this.status = status;
  }
}

/** A cotação recusou uma ou mais paradas (ex.: colada na loja). A mensagem é a da primeira. */
export class StoreStopsRejected extends StorePanelError {
  stopErrors: StoreStopError[];

  constructor(stopErrors: StoreStopError[]) {
    super("error", stopErrors[0]?.message || "Confira os endereços das entregas.");
    this.name = "StoreStopsRejected";
    this.stopErrors = stopErrors;
  }
}

/** Código que o backend usa quando a loja está bloqueada por falta de pagamento. */
export const STORE_BLOCKED_CODE = "STORE_BLOCKED_UNPAID";

const MSG_NETWORK = "Sem conexão com o servidor. Confira sua internet e tente de novo.";
const MSG_UNAVAILABLE = "Esta função ainda não está disponível. Tente de novo mais tarde.";
const MSG_GENERIC = "Algo deu errado. Tente de novo em instantes.";

type Rec = Record<string, unknown>;

const rec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** Coordenada válida: número finito e diferente de 0 (0,0 é "sem ponto" neste sistema). */
const coord = (v: unknown): number | null => {
  const n = num(v);
  return n === null || n === 0 ? null : n;
};

/** Mensagem do backend só é mostrada se parecer escrita para gente (curta, sem stack). */
const humanMessage = (data: unknown): string => {
  const d = rec(data);
  const candidate = str(d.message) || (str(d.error) !== str(d.error).toUpperCase() ? str(d.error) : "");
  if (!candidate) return "";
  if (candidate.length > 220) return "";
  if (/exception|sql|null pointer|stack|\bat com\.|http/i.test(candidate)) return "";
  return candidate;
};

/**
 * Converte qualquer erro em StorePanelError.
 * @param newEndpoint true para endpoints que o backend ainda pode não ter (404/405/501 = "indisponível").
 */
export function toStorePanelError(err: unknown, opts: { newEndpoint?: boolean; fallback?: string } = {}): StorePanelError {
  if (err instanceof StorePanelError) return err;
  const response = rec(rec(err).response);
  const status = num(response.status);
  if (status === null) return new StorePanelError("network", MSG_NETWORK);
  const data = response.data;
  const code = str(rec(data).error) || str(rec(data).code);
  if (code === STORE_BLOCKED_CODE) {
    return new StorePanelError(
      "blocked",
      humanMessage(data) || "Há entregas sem pagamento há muito tempo. Pague o Pix para voltar a pedir entregas.",
      status,
    );
  }
  // 400 entra aqui porque, num backend sem a rota nova, "my-open"/"my-active" caem em /{id}.
  if (opts.newEndpoint && (status === 400 || status === 404 || status === 405 || status === 501)) {
    return new StorePanelError("unavailable", MSG_UNAVAILABLE, status);
  }
  if (status === 401) return new StorePanelError("error", "Sua sessão expirou. Entre de novo.", status);
  if (status >= 500) return new StorePanelError("error", opts.fallback || MSG_GENERIC, status);
  return new StorePanelError("error", humanMessage(data) || opts.fallback || MSG_GENERIC, status);
}

type ErrorOptions = { newEndpoint?: boolean; fallback?: string };

/** Faz a chamada e, se falhar, devolve o erro já traduzido para a loja. */
async function call<T>(fn: () => Promise<T>, opts: ErrorOptions = {}): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw toStorePanelError(err, opts);
  }
}

/** Entregas mais recentes da loja (base dos filtros do histórico e dos "últimos destinos"). */
async function latestDeliveries(): Promise<StoreDelivery[]> {
  const res = await api.get<unknown>("/api/deliveries", {
    params: { deliveryType: "DELIVERY", size: 200, page: 0 },
  });
  return listOf(res.data).map(normalizeDelivery);
}

// ---------------------------------------------------------------------------
// Configuração
// ---------------------------------------------------------------------------

/**
 * Distância mínima de uma entrega (m), da configuração ativa do backend
 * (GET /api/site-configuration/active, aberto a qualquer usuário logado). Zero = sem mínimo.
 * Se a consulta falhar ou o campo não vier, devolve o `fallback`.
 */
export async function getMinOrderDistanceMeters(fallback: number): Promise<number> {
  return readActiveConfigNumber("minOrderDistanceMeters", fallback, (v) => v >= 0);
}

/** Máximo de paradas por entrega de loja (storeMaxStops; o servidor recusa acima disso). */
export async function getStoreMaxStops(fallback: number): Promise<number> {
  return readActiveConfigNumber("storeMaxStops", fallback, (v) => v >= 1);
}

/** Um número da configuração ativa; se a consulta falhar, o campo não vier ou for inválido, o `fallback`. */
async function readActiveConfigNumber(field: string, fallback: number, valid: (v: number) => boolean): Promise<number> {
  try {
    const res = await api.get<unknown>("/api/site-configuration/active");
    const raw = (res.data as Record<string, unknown> | null)?.[field];
    const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
    return Number.isFinite(value) && valid(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Origem (endereço da loja)
// ---------------------------------------------------------------------------

export const EMPTY_ORIGIN: StoreOrigin = {
  address: "",
  latitude: null,
  longitude: null,
  city: "",
  state: "",
  neighborhood: "",
  hasCoordinates: false,
};

export function normalizeOrigin(raw: unknown): StoreOrigin {
  const list = arr(raw).map(rec);
  if (list.length === 0) return EMPTY_ORIGIN;
  const chosen = list.find((a) => a.isDefault === true) ?? list[0];
  const cityRaw = chosen.city;
  const city = typeof cityRaw === "string" ? cityRaw : str(rec(cityRaw).name);
  const state = typeof cityRaw === "string" ? str(chosen.state) : str(rec(cityRaw).stateCode) || str(rec(cityRaw).state);
  const street = [str(chosen.street), str(chosen.number)].filter(Boolean).join(", ");
  const neighborhood = str(chosen.neighborhood);
  const cityLabel = [city, state].filter(Boolean).join(" - ");
  const address = [[street, neighborhood].filter(Boolean).join(" - "), cityLabel].filter(Boolean).join(", ");
  const latitude = coord(chosen.latitude);
  const longitude = coord(chosen.longitude);
  return {
    address,
    latitude,
    longitude,
    city,
    state,
    neighborhood,
    hasCoordinates: address !== "" && latitude !== null && longitude !== null,
  };
}

/** Endereço de saída da loja. Loja sem endereço devolve EMPTY_ORIGIN (não é erro). */
export async function getStoreOrigin(): Promise<StoreOrigin> {
  try {
    const res = await api.get<unknown>("/api/addresses/me");
    return normalizeOrigin(res.data);
  } catch (err) {
    const e = toStorePanelError(err);
    if (e.status === 404) return EMPTY_ORIGIN;
    throw e;
  }
}

/** Endereço padrão da loja (ou o primeiro), com os campos do cadastro. null = loja sem endereço. */
export function normalizeStoreAddress(raw: unknown): StoreAddress | null {
  const list = arr(raw).map(rec);
  if (list.length === 0) return null;
  const chosen = list.find((a) => a.isDefault === true) ?? list[0];
  const city = rec(chosen.city);
  return {
    id: num(chosen.id),
    street: str(chosen.street),
    number: str(chosen.number),
    complement: str(chosen.complement),
    neighborhood: str(chosen.neighborhood),
    referencePoint: str(chosen.referencePoint),
    zipCode: str(chosen.zipCode),
    latitude: coord(chosen.latitude),
    longitude: coord(chosen.longitude),
    cityId: num(city.id),
    city: str(city.name),
    state: str(city.stateCode) || str(city.state),
    isDefault: chosen.isDefault === true,
  };
}

export async function getStoreAddress(): Promise<StoreAddress | null> {
  try {
    return normalizeStoreAddress((await api.get<unknown>("/api/addresses/me")).data);
  } catch (err) {
    const e = toStorePanelError(err);
    if (e.status === 404) return null;
    throw e;
  }
}

const plain = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * Cidade do cadastro (tabela de cidades) pelo nome e UF que o Google informou — a mesma
 * busca que o formulário de endereço do site usa. null = não achou com segurança.
 */
export async function findCityId(name: string, stateCode: string): Promise<number | null> {
  if (!name.trim()) return null;
  const res = await call(async () => await api.get<unknown>("/api/cities/search", { params: { q: name.trim() } }), {
    fallback: "Não foi possível conferir a cidade agora. Tente de novo.",
  });
  const sameName = arr(res.data).map(rec).filter((c) => plain(str(c.name)) === plain(name));
  const match = stateCode
    ? sameName.find((c) => plain(str(c.stateCode)) === plain(stateCode) || plain(str(c.state)) === plain(stateCode))
    : sameName.length === 1 ? sameName[0] : undefined;
  return match ? num(match.id) : null;
}

/**
 * Grava o endereço da loja como padrão, pelos endpoints de endereço que já existem:
 * PUT /api/addresses/me/default quando já há um padrão, POST quando não há.
 */
export function saveStoreAddress(input: StoreAddressInput, hasDefault: boolean): Promise<void> {
  const body = { ...input, isDefault: true };
  return call(
    async () => {
      if (hasDefault) await api.put("/api/addresses/me/default", body);
      else await api.post("/api/addresses/me/default", body);
    },
    { fallback: "Não foi possível salvar o endereço agora. Tente de novo." },
  );
}

// ---------------------------------------------------------------------------
// Entregas
// ---------------------------------------------------------------------------

const KNOWN_STATUSES: StoreDeliveryStatus[] = [
  "PENDING",
  "WAITING_PAYMENT",
  "ACCEPTED",
  "IN_TRANSIT",
  "COMPLETED",
  "CANCELLED",
];

export const ACTIVE_STATUSES: StoreDeliveryStatus[] = ["PENDING", "ACCEPTED", "IN_TRANSIT"];

function normalizeStop(raw: unknown, index: number): StoreStop {
  const s = rec(raw);
  return {
    id: num(s.id),
    stopOrder: num(s.stopOrder) ?? index + 1,
    address: str(s.address),
    latitude: coord(s.latitude),
    longitude: coord(s.longitude),
    neighborhood: str(s.neighborhood),
    referencePoint: str(s.referencePoint),
    notes: str(s.notes),
    recipientName: str(s.recipientName),
    recipientPhone: str(s.recipientPhone),
    status: (str(s.status) || "PENDING").toUpperCase(),
    completedAt: str(s.completedAt) || null,
    skipReason: str(s.skipReason),
    skipReasonLabel: str(s.skipReasonLabel),
    skipNote: str(s.skipNote),
    skippedAt: str(s.skippedAt) || null,
    visitOrder: num(s.visitOrder),
    deliveryCode: str(s.deliveryCode),
    deliveryCodeRequired: typeof s.deliveryCodeRequired === "boolean" ? s.deliveryCodeRequired : null,
  };
}

function normalizeCourier(raw: unknown): StoreCourier | null {
  const c = rec(raw);
  const id = str(c.id);
  const name = str(c.name);
  if (!id && !name) return null;
  return { id, name: name || "Motoboy", phone: str(c.phone) };
}

export function normalizeDelivery(raw: unknown): StoreDelivery {
  const d = rec(raw);
  const statusRaw = str(d.status).toUpperCase() as StoreDeliveryStatus;
  const status = KNOWN_STATUSES.includes(statusRaw) ? statusRaw : "PENDING";
  const vehicle = rec(d.vehicle);
  const vehicleLabel = [str(vehicle.model) || str(vehicle.brand), str(vehicle.color), str(vehicle.plate)]
    .filter(Boolean)
    .join(" · ");
  const stops = arr(d.stops)
    .map(normalizeStop)
    .sort((a, b) => a.stopOrder - b.stopOrder);
  const payments = arr(d.payments).map(rec);
  const paymentStatus =
    str(d.paymentStatus) ||
    (payments.some((p) => str(p.status) === "PAID") ? "PAID" : payments.some((p) => str(p.status) === "PENDING") ? "PENDING" : "");
  // "Distância" é sempre a do frete (planejada). Ao concluir, o backend troca distanceKm pela
  // percorrida: essa vira "Percorrido", só quando difere.
  const chargedKm = num(d.chargedDistanceKm) ?? num(d.estimatedDistanceKm);
  const rawKm = num(d.distanceKm);
  const travelledKm =
    status === "COMPLETED" && chargedKm !== null && rawKm !== null && Math.abs(rawKm - chargedKm) >= 0.05 ? rawKm : null;
  return {
    id: num(d.id) ?? 0,
    status,
    createdAt: str(d.createdAt) || null,
    acceptedAt: str(d.acceptedAt) || null,
    arrivedAt: str(d.arrivedAt) || null,
    pickedUpAt: str(d.pickedUpAt) || str(d.inTransitAt) || null,
    completedAt: str(d.completedAt) || null,
    cancelledAt: str(d.cancelledAt) || null,
    cancellationReason: str(d.cancellationReason),
    fromAddress: str(d.fromAddress),
    toAddress: str(d.toAddress),
    recipientName: str(d.recipientName),
    recipientPhone: str(d.recipientPhone),
    shippingFee: num(d.shippingFee) ?? num(d.estimatedShippingFee),
    distanceKm: chargedKm ?? rawKm,
    travelledKm,
    courier: normalizeCourier(d.courier),
    vehicleLabel,
    stops,
    deliveryCode: str(d.deliveryCode) || str(d.recipientCode),
    deliveryCodeRequired: typeof d.deliveryCodeRequired === "boolean" ? d.deliveryCodeRequired : null,
    trackingToken: str(d.trackingToken),
    paymentStatus,
    deliveryOutcome: str(d.deliveryOutcome).toUpperCase(),
    returnFee: (num(d.returnFee) ?? 0) > 0 ? num(d.returnFee) : null,
    targetStopId: num(d.targetStopId),
    returnStatus: str(d.returnStatus).toUpperCase(),
    foodOrderId: num(d.foodOrderId),
  };
}

/** Aceita lista simples ou página do Spring ({ content: [...] }). */
const listOf = (data: unknown): unknown[] => (Array.isArray(data) ? data : arr(rec(data).content));

async function listByStatus(status: StoreDeliveryStatus): Promise<StoreDelivery[]> {
  const res = await api.get<unknown>("/api/deliveries", {
    params: { deliveryType: "DELIVERY", status, size: 50 },
  });
  return listOf(res.data).map(normalizeDelivery);
}

/** Devolução ainda sem o "recebi de volta" da loja (o motoboy já pode ter informado que devolveu). */
export const RETURN_OPEN = ["PENDING", "RETURNED"];

/** Entregas em andamento da loja (procurando motoboy, aceitas, a caminho) e devoluções em aberto. */
export async function getMyActiveDeliveries(): Promise<StoreDelivery[]> {
  let list: StoreDelivery[];
  try {
    const res = await api.get<unknown>("/api/deliveries/my-active");
    list = listOf(res.data).map(normalizeDelivery);
  } catch (err) {
    const e = toStorePanelError(err, { newEndpoint: true });
    // Backend ainda sem /my-active (a rota cai em /{id} e falha): usa a listagem antiga.
    if (e.kind === "network" || e.status === 401 || e.status === 403) throw e;
    try {
      const parts = await Promise.all(ACTIVE_STATUSES.map(listByStatus));
      list = parts.flat();
    } catch (fallbackErr) {
      throw toStorePanelError(fallbackErr, { fallback: "Não foi possível carregar suas entregas agora." });
    }
  }
  // Entrega fechada com item voltando à loja continua à vista até a devolução ser resolvida.
  return list
    .filter((d) => ACTIVE_STATUSES.includes(d.status) || RETURN_OPEN.includes(d.returnStatus))
    .sort((a, b) => b.id - a.id);
}

export function getDelivery(id: number): Promise<StoreDelivery> {
  return call(async () => normalizeDelivery((await api.get<unknown>(`/api/deliveries/${id}`)).data));
}

/** A loja confirma que recebeu de volta o que não foi entregue. */
export function confirmStoreReturn(id: number): Promise<void> {
  return call(
    async () => {
      await api.patch(`/api/deliveries/${id}/return/confirm`);
    },
    { newEndpoint: true, fallback: "Não foi possível registrar a devolução agora. Tente de novo." },
  );
}

export function cancelDelivery(id: number, reason: string): Promise<void> {
  return call(
    async () => {
      await api.patch(`/api/deliveries/${id}/cancel`, null, { params: { reason } });
    },
    { fallback: "Não foi possível cancelar a entrega. Tente de novo." },
  );
}

// ---------------------------------------------------------------------------
// Pedir entrega
// ---------------------------------------------------------------------------

export const hasCoords = (p: { latitude: number | null; longitude: number | null }): boolean =>
  typeof p.latitude === "number" &&
  typeof p.longitude === "number" &&
  Number.isFinite(p.latitude) &&
  Number.isFinite(p.longitude) &&
  p.latitude !== 0 &&
  p.longitude !== 0;

const onlyDigits = (v: string) => v.replace(/\D/g, "");
const orUndefined = (v: string) => (v.trim() ? v.trim() : undefined);

/**
 * Monta o corpo de POST /api/deliveries. Lança StorePanelError se a origem ou
 * qualquer parada estiver sem coordenadas — NUNCA monta pedido sem ponto no mapa.
 */
export function buildStoreDeliveryPayload(
  clientId: string,
  origin: StoreOrigin,
  stops: StoreStopDraft[],
  distanceKm: number,
): Record<string, unknown> {
  if (!clientId) throw new StorePanelError("error", "Sua sessão expirou. Entre de novo.");
  if (!origin.hasCoordinates || !hasCoords(origin)) {
    throw new StorePanelError("error", "Cadastre o endereço da loja antes de pedir uma entrega.");
  }
  if (stops.length === 0) throw new StorePanelError("error", "Informe para onde vai a entrega.");
  stops.forEach((s, i) => {
    if (!s.address.trim() || !hasCoords(s)) {
      throw new StorePanelError(
        "error",
        stops.length === 1
          ? "Escolha o endereço de entrega na lista ou marque no mapa."
          : `Escolha o endereço da entrega ${i + 1} na lista ou marque no mapa.`,
      );
    }
  });
  if (!(distanceKm > 0)) throw new StorePanelError("error", "Não foi possível calcular a distância. Tente de novo.");

  const first = stops[0];
  const last = stops[stops.length - 1];
  return {
    client: { id: clientId },
    deliveryType: "DELIVERY",
    fromAddress: origin.address,
    fromLatitude: origin.latitude,
    fromLongitude: origin.longitude,
    fromCity: orUndefined(origin.city),
    fromState: orUndefined(origin.state),
    toAddress: last.address.trim(),
    toLatitude: last.latitude,
    toLongitude: last.longitude,
    recipientName: orUndefined(first.recipientName),
    recipientPhone: orUndefined(onlyDigits(first.recipientPhone)),
    distanceKm: Number(distanceKm.toFixed(2)),
    stops: stops.map((s, idx) => ({
      address: s.address.trim(),
      latitude: s.latitude,
      longitude: s.longitude,
      neighborhood: orUndefined(s.neighborhood),
      referencePoint: orUndefined(s.referencePoint),
      notes: orUndefined(s.notes),
      recipientName: orUndefined(s.recipientName),
      recipientPhone: orUndefined(onlyDigits(s.recipientPhone)),
      plannedOrder: idx + 1,
    })),
  };
}

/** Ordem de visita devolvida pelo servidor: índices base 0 das paradas enviadas. */
function readPlannedOrder(raw: unknown, count: number): number[] | null {
  const values = arr(raw).map(num);
  if (values.length !== count || values.some((v) => v === null || !Number.isInteger(v))) return null;
  const list = values as number[];
  return new Set(list).size === count && list.every((v) => v >= 0 && v < count) ? list : null;
}

/** Traçado da rota: texto codificado do Google ou lista de pontos ({lat,lng} | {latitude,longitude} | [lat,lng]). */
function readPath(raw: unknown): Array<{ lat: number; lng: number }> {
  if (typeof raw === "string") return raw ? decodePolyline(raw) : [];
  return arr(raw).flatMap((p) => {
    const r = rec(p);
    const lat = Array.isArray(p) ? num(p[0]) : num(r.lat) ?? num(r.latitude);
    const lng = Array.isArray(p) ? num(p[1]) : num(r.lng) ?? num(r.longitude);
    return lat !== null && lng !== null ? [{ lat, lng }] : [];
  });
}

function readStopErrors(raw: unknown, count: number): StoreStopError[] {
  return arr(rec(raw).stopErrors).flatMap((e) => {
    const r = rec(e);
    const raw = num(r.index);
    // index fora da lista ou ausente (ex.: TOO_MANY_STOPS) = erro do pedido inteiro
    const index = raw !== null && Number.isInteger(raw) && raw >= 0 && raw < count ? raw : null;
    const message = str(r.message);
    return message ? [{ index, message }] : [];
  });
}

/**
 * Valor do frete (moto).
 * - com `route`: cotação de sempre, sobre a distância informada (rota planejada no navegador);
 * - com `route = null`: pede ao servidor que planeje (sem distanceKm, com todas as paradas).
 * Nos dois casos, se a resposta trouxer o plano do servidor (plannedOrder + distanceKm), ele vem em `plan`.
 * Parada recusada pelo servidor (stopErrors) vira StoreStopsRejected.
 */
export async function simulateStoreFreight(
  origin: StoreOrigin,
  stops: StoreStopDraft[],
  route: { distanceKm: number; durationMin: number | null } | null,
): Promise<StoreFreightQuote> {
  const last = stops[stops.length - 1];
  const body: Record<string, unknown> = {
    fromLatitude: origin.latitude,
    fromLongitude: origin.longitude,
    fromAddress: origin.address,
    toLatitude: last.latitude,
    toLongitude: last.longitude,
    toAddress: last.address,
  };
  if (route) body.distanceKm = Number(route.distanceKm.toFixed(2));
  if (stops.length > 1 || !route) {
    body.stops = stops.map((s) => ({ latitude: s.latitude, longitude: s.longitude, address: s.address }));
  }
  let data: Rec;
  try {
    data = rec((await api.post<unknown>("/api/deliveries/simulate-freight", body)).data);
  } catch (err) {
    const rejected = readStopErrors(rec(rec(err).response).data, stops.length);
    if (rejected.length > 0) throw new StoreStopsRejected(rejected);
    throw toStorePanelError(err, { fallback: "Não foi possível calcular o frete. Tente de novo." });
  }
  const rejected = readStopErrors(data, stops.length);
  if (rejected.length > 0) throw new StoreStopsRejected(rejected);
  const total = num(rec(data.motorcycle).totalShippingFee);
  const serverKm = num(data.distanceKm);
  const order = readPlannedOrder(data.plannedOrder, stops.length);
  let plan: StoreFreightQuote["plan"] = null;
  if (order && serverKm !== null && serverKm > 0) {
    const drawn = readPath(data.routePolyline);
    // Sem rota por ruas (routePolyline null): retas da loja às paradas, na ordem planejada.
    const straight = [origin, ...order.map((i) => stops[i])].flatMap((p) =>
      hasCoords(p) ? [{ lat: p.latitude as number, lng: p.longitude as number }] : [],
    );
    plan = { order, path: drawn.length >= 2 ? drawn : straight };
  }
  if (total === null || (!route && !plan)) {
    throw new StorePanelError("error", "Não foi possível calcular o frete. Tente de novo.");
  }
  return {
    total,
    distanceKm: serverKm ?? route?.distanceKm ?? 0,
    durationMin: num(data.durationMin) ?? route?.durationMin ?? null,
    zoneName: str(data.zoneName) || null,
    capDiscount: (num(rec(data.motorcycle).multiStopCapDiscount) ?? 0) > 0 ? num(rec(data.motorcycle).multiStopCapDiscount) : null,
    plan,
  };
}

/** O servidor planeja a rota na cotação? null = ainda não sabemos (pergunta na 1ª cotação). */
let serverPlansRoute: boolean | null = null;

/** Só para testes: esquece o que já se sabe do servidor. */
export function forgetStoreQuoteMemory(): void {
  serverPlansRoute = null;
}

/**
 * Cotação da entrega: frete + ordem das paradas + traçado. Fonte única = servidor.
 * 1. Pede a cotação com plano ao servidor (uma chamada, sem gastar Google no navegador).
 * 2. Backend ainda sem isso: planeja a rota no navegador (`planInBrowser`, o planOpenRoute)
 *    e cota sobre essa distância, como antes. Se mesmo assim a resposta trouxer o plano do
 *    servidor, é ele que vale.
 * `order` são índices de `stops` na ordem de visita.
 */
export async function quoteStoreFreight(
  origin: StoreOrigin,
  stops: StoreStopDraft[],
  planInBrowser: () => Promise<{ distanceKm: number; durationMin: number | null; order: number[]; path: Array<{ lat: number; lng: number }> }>,
): Promise<StoreRouteQuote> {
  if (serverPlansRoute !== false) {
    try {
      const quote = await simulateStoreFreight(origin, stops, null);
      if (quote.plan) {
        serverPlansRoute = true;
        return { quote, order: quote.plan.order, path: quote.plan.path };
      }
    } catch (err) {
      if (err instanceof StoreStopsRejected) throw err;
      const e = toStorePanelError(err);
      if (e.kind === "network" || e.kind === "blocked" || e.status === 401 || e.status === 403) throw e;
      // 400 do backend antigo (distanceKm obrigatório) ou falha do plano: segue pelo navegador.
    }
    if (serverPlansRoute === null) serverPlansRoute = false;
  }
  const route = await planInBrowser();
  const ordered = route.order.map((i) => stops[i]);
  let quote: StoreFreightQuote;
  try {
    quote = await simulateStoreFreight(origin, ordered, route);
  } catch (err) {
    // os índices do erro são da lista enviada (já na ordem da rota): volta para os de `stops`
    if (err instanceof StoreStopsRejected) {
      throw new StoreStopsRejected(err.stopErrors.map((e) => ({ ...e, index: e.index === null ? null : route.order[e.index] })));
    }
    throw err;
  }
  if (quote.plan) {
    return {
      quote,
      order: quote.plan.order.map((i) => route.order[i]),
      path: quote.plan.path.length >= 2 ? quote.plan.path : route.path,
    };
  }
  return { quote, order: route.order, path: route.path };
}

/** Cria a entrega. Devolve o id criado. */
export function createStoreDelivery(payload: Record<string, unknown>): Promise<number> {
  return call(async () => num(rec((await api.post<unknown>("/api/deliveries", payload)).data).id) ?? 0, {
    fallback: "Não foi possível chamar o motoboy agora. Tente de novo.",
  });
}

// ---------------------------------------------------------------------------
// Quanto devo / Pix
// ---------------------------------------------------------------------------

export function normalizePixPayment(raw: unknown): StorePixPayment | null {
  const p = rec(raw);
  const id = num(p.id);
  if (id === null) return null;
  const expiresAt = str(p.expiresAt) || null;
  return {
    id,
    amount: num(p.amount) ?? 0,
    status: str(p.status).toUpperCase() || "PENDING",
    pixQrCode: str(p.pixQrCode),
    pixQrCodeUrl: str(p.pixQrCodeUrl),
    expiresAt,
    expired: p.expired === true,
  };
}

function normalizeOpenDelivery(raw: unknown): StoreOpenDelivery {
  const d = rec(raw);
  return {
    id: num(d.id) ?? 0,
    completedAt: str(d.completedAt) || null,
    toAddress: str(d.toAddress),
    neighborhood: str(d.neighborhood),
    courierName: str(d.courierName) || str(rec(d.courier).name),
    shippingFee: num(d.shippingFee) ?? 0,
  };
}

/**
 * Formato esperado de GET /api/payments/my-open:
 * {
 *   totalAmount: number,            // tudo em aberto (inclui o que está no Pix pendente)
 *   deliveryCount: number,
 *   deliveries: [{ id, completedAt, toAddress, neighborhood, courierName, shippingFee }],
 *   pendingPayment: null | { id, amount, status, pixQrCode, pixQrCodeUrl, expiresAt, expired },
 *   blocked: boolean, blockedMessage: string | null
 * }
 */
export function normalizeOpenSummary(raw: unknown): StoreOpenSummary {
  const d = rec(raw);
  const deliveries = arr(d.deliveries).map(normalizeOpenDelivery);
  const pending = normalizePixPayment(d.pendingPayment ?? d.payment);
  const sum = deliveries.reduce((acc, x) => acc + x.shippingFee, 0);
  const totalAmount = num(d.totalAmount) ?? num(d.amount) ?? (deliveries.length > 0 ? sum : pending?.amount ?? 0);
  return {
    totalAmount,
    deliveryCount: num(d.deliveryCount) ?? deliveries.length,
    deliveries,
    pendingPayment: pending && pending.status === "PENDING" ? pending : null,
    blocked: d.blocked === true,
    blockedMessage: str(d.blockedMessage),
  };
}

/** Quanto a loja deve agora e o Pix pendente, se houver. */
export function getMyOpen(): Promise<StoreOpenSummary> {
  return call(async () => normalizeOpenSummary((await api.get<unknown>("/api/payments/my-open")).data), {
    newEndpoint: true,
    fallback: "Não foi possível consultar seus pagamentos agora.",
  });
}

/** Gera (ou devolve) o Pix consolidado das entregas em aberto. */
export async function generateMyOpenPix(): Promise<StoreOpenSummary> {
  const body = rec(
    await call(async () => (await api.post<unknown>("/api/payments/my-open/generate-pix")).data, {
      newEndpoint: true,
      fallback: "Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.",
    }),
  );
  // Resposta já no formato de my-open
  if ("pendingPayment" in body || "totalAmount" in body) {
    const summary = normalizeOpenSummary(body);
    if (summary.pendingPayment) return summary;
  }
  // Resposta = o pagamento gerado (PaymentResponse): busca o resumo e encaixa o Pix.
  const payment = normalizePixPayment(body.payment ?? body);
  const summary = await getMyOpen();
  if (summary.pendingPayment) return summary;
  if (payment && payment.status === "PENDING" && payment.pixQrCode) {
    return {
      ...summary,
      totalAmount: summary.totalAmount || payment.amount,
      pendingPayment: payment,
    };
  }
  throw new StorePanelError("error", "Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.");
}

/** Situação atual de um Pix (consulta periódica na tela de pagamento). */
export function getPixStatus(paymentId: number): Promise<StorePixPayment> {
  return call(async () => {
    // mesma consulta que o resto do site já usa (services/payment)
    const payment = normalizePixPayment(await paymentService.getPaymentStatus(String(paymentId)));
    if (!payment) throw new StorePanelError("error", MSG_GENERIC);
    return payment;
  });
}

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------

export const HISTORY_PAGE_SIZE = 20;

export function buildHistoryParams(filters: StoreHistoryFilters, page: number): Record<string, string | number> {
  const params: Record<string, string | number> = {
    deliveryType: "DELIVERY",
    page,
    size: HISTORY_PAGE_SIZE,
  };
  if (filters.from) params.startDate = `${filters.from}T00:00:00`;
  if (filters.to) params.endDate = `${filters.to}T23:59:59`;
  if (filters.status) params.status = filters.status;
  if (filters.courierId) params.courier = filters.courierId;
  if (filters.neighborhood) params.neighborhood = filters.neighborhood;
  return params;
}

const sameText = (a: string, b: string) =>
  a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase() ===
  b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Bairros de uma entrega (das paradas). */
export const neighborhoodsOf = (d: StoreDelivery): string[] =>
  Array.from(new Set(d.stops.map((s) => s.neighborhood.trim()).filter(Boolean)));

export function listStoreHistory(filters: StoreHistoryFilters, page: number): Promise<StoreHistoryPage> {
  return call(async () => {
    const res = await api.get<unknown>("/api/deliveries", { params: buildHistoryParams(filters, page) });
    const data = rec(res.data);
    let items = listOf(res.data).map(normalizeDelivery);
    // Rede de segurança: se o backend ainda ignorar `neighborhood`, filtra aqui.
    if (filters.neighborhood) {
      items = items.filter((d) => neighborhoodsOf(d).some((n) => sameText(n, filters.neighborhood)));
    }
    return {
      items,
      page: num(data.number) ?? page,
      totalPages: num(data.totalPages) ?? 1,
      totalElements: num(data.totalElements) ?? items.length,
    };
  }, { fallback: "Não foi possível carregar o histórico agora." });
}

/** Opções dos filtros "Motoboy" e "Bairro": o que já apareceu nas entregas da loja. */
export function facetsFrom(deliveries: StoreDelivery[]): StoreHistoryFacets {
  const couriers = new Map<string, string>();
  const neighborhoods = new Set<string>();
  deliveries.forEach((d) => {
    if (d.courier?.id) couriers.set(d.courier.id, d.courier.name);
    neighborhoodsOf(d).forEach((n) => neighborhoods.add(n));
  });
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "pt-BR");
  return {
    couriers: Array.from(couriers, ([value, label]) => ({ value, label })).sort(byLabel),
    neighborhoods: Array.from(neighborhoods, (n) => ({ value: n, label: n })).sort(byLabel),
  };
}

export async function getStoreHistoryFacets(): Promise<StoreHistoryFacets> {
  try {
    return facetsFrom(await latestDeliveries());
  } catch {
    // Sem opções os filtros ficam vazios; o resto da tela segue funcionando.
    return { couriers: [], neighborhoods: [] };
  }
}

// ---------------------------------------------------------------------------
// Memória da tela Pedir entrega (bairros já usados + últimos destinos)
// ---------------------------------------------------------------------------

/** Bairros já usados (sugestão) e últimos destinos (aparelho + entregas anteriores). */
export async function getStoreRequestMemory(clientId: string): Promise<StoreRequestMemory> {
  const local = readLocalRecents(clientId);
  try {
    const deliveries = await latestDeliveries();
    return { neighborhoods: facetsFrom(deliveries).neighborhoods, recents: mergeRecents(local, recentsFrom(deliveries)) };
  } catch {
    return { neighborhoods: [], recents: local };
  }
}
