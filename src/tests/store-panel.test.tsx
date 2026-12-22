import { describe, it, expect, beforeEach, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { api } from "../services/api";
import {
  buildHistoryParams,
  buildStoreDeliveryPayload,
  facetsFrom,
  forgetStoreQuoteMemory,
  getMyActiveDeliveries,
  getMyOpen,
  normalizeDelivery,
  normalizeOpenSummary,
  normalizeOrigin,
  quoteStoreFreight,
  StorePanelError,
  StoreStopsRejected,
  toStorePanelError,
} from "../services/storePanelApi";
import type { StoreOpenSummary, StoreOrigin, StoreStopDraft } from "../services/storePanelTypes";
import {
  buildCodeMessage,
  buildTimeline,
  buildWhatsAppLink,
  canCancel,
  defaultHistoryFilters,
  deriveDebtState,
  findNewlyAccepted,
  formatCountdown,
  formatMoney,
  formatPhone,
  isStoreOwnerRole,
  stopProgressText,
  targetStopOf,
} from "../components/StorePanel/storePanelUtils";
import { decodePolyline } from "../services/maps/googleMaps";
import StoreDebtCard from "../components/StorePanel/StoreDebtCard";
import StoreDeliveryCard from "../components/StorePanel/StoreDeliveryCard";
import StoreTypeahead from "../components/StorePanel/StoreTypeahead";
import StoreRequestPage from "../components/StorePanel/StoreRequestPage";
import * as places from "../components/StorePanel/storePanelPlaces";
import * as routeModule from "../components/StorePanel/storePanelRoute";
import { mergeRecents, recentsFrom } from "../services/storePanelRecents";
import { addressFieldsFrom, cleanAddress, composeAddress, deliveryBadge, splitAddress, splitStreetNumber, stopOutcome } from "../components/StorePanel/storePanelUtils";
import StoreDeliveriesPage from "../components/StorePanel/StoreDeliveriesPage";
import StorePayPage from "../components/StorePanel/StorePayPage";
import StoreHistoryPage from "../components/StorePanel/StoreHistoryPage";
import StoreAddressPage from "../components/StorePanel/StoreAddressPage";
import { findCityId, normalizeStoreAddress } from "../services/storePanelApi";

vi.mock("../services/api", () => ({
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
}));

// Google Maps não existe no jsdom: o carregador diz "pronto" e as peças que usam o
// mapa de verdade são trocadas por versões simples.
vi.mock("@react-google-maps/api", () => ({
  useJsApiLoader: () => ({ isLoaded: true, loadError: undefined }),
}));

vi.mock("../components/StorePanel/storePanelRoute", () => ({
  // rota falsa: 3,2 km e as paradas na ordem INVERSA da digitada (para provar que a ordem da rota é a que vale)
  computeRouteDistance: vi.fn(async (_origin: unknown, stops: unknown[]) => ({
    distanceKm: 3.2,
    durationMin: 9,
    order: stops.map((_, i) => stops.length - 1 - i),
    path: [],
  })),
}));

vi.mock("../components/StorePanel/storePanelPlaces", () => ({
  newPlacesSession: () => null,
  searchAddresses: vi.fn(),
  resolveSuggestion: vi.fn(),
  describePoint: vi.fn(),
}));

// O mapa de verdade precisa do Google: aqui vira botões que "arrastam o pino" e "tocam no mapa".
vi.mock("../components/StorePanel/StoreMap", () => ({
  default: (props: {
    label: string;
    store?: { lat: number; lng: number } | null;
    pins: Array<{ id: string; label: string; point: { lat: number; lng: number } }>;
    onPinMove: (id: string, p: { lat: number; lng: number }) => void;
    onMapClick?: (p: { lat: number; lng: number }) => void;
    hint?: string;
    hintStrong?: boolean;
  }) => (
    <div aria-label={props.label}>
      <span data-testid="loja-no-mapa">{props.store ? `${props.store.lat},${props.store.lng}` : "sem-loja"}</span>
      <span data-testid="dica-do-mapa" data-forte={props.hintStrong ? "sim" : "nao"}>{props.hint}</span>
      <span data-testid="pinos">{props.pins.map((p) => `${p.label}@${p.point.lat},${p.point.lng}`).join(" ")}</span>
      {props.pins.length > 0 && (
        <button type="button" onClick={() => props.onPinMove(props.pins[0].id, { lat: -3.72, lng: -40.37 })}>arrastar-pino</button>
      )}
      {props.onMapClick && (
        <button type="button" onClick={() => props.onMapClick?.({ lat: -3.75, lng: -40.39 })}>tocar-mapa</button>
      )}
    </div>
  ),
}));

vi.mock("../components/Delivery/DeliveryRouteMapModal", () => ({
  default: ({ deliveryId }: { deliveryId: number }) => <div>mapa-da-entrega-{deliveryId}</div>,
}));

vi.mock("../utils/newOrderSound", () => ({ playNewOrderAlert: vi.fn() }));

const apiGet = api.get as unknown as ReturnType<typeof vi.fn>;
const apiPost = api.post as unknown as ReturnType<typeof vi.fn>;
const apiPatch = api.patch as unknown as ReturnType<typeof vi.fn>;
const apiPut = (api as unknown as { put: ReturnType<typeof vi.fn> }).put;

function fakeJwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}

const loginAsStore = () =>
  localStorage.setItem("authToken", fakeJwt({ authorities: ["ROLE_CLIENT"], userId: "store-uuid", name: "Loja Teste" }));

const httpError = (status: number, data: unknown = {}) => ({ response: { status, data } });

const ORIGIN_RAW = [
  {
    id: 1,
    street: "Av. Dom José",
    number: "100",
    neighborhood: "Centro",
    latitude: -3.6861,
    longitude: -40.3497,
    isDefault: true,
    city: { id: 9, name: "Sobral", stateCode: "CE" },
  },
];

const ORIGIN: StoreOrigin = normalizeOrigin(ORIGIN_RAW);

const stop = (over: Partial<StoreStopDraft> = {}): StoreStopDraft => ({
  key: "k1",
  address: "Rua das Flores, 10",
  latitude: -3.71,
  longitude: -40.36,
  street: "Rua das Flores",
  number: "10",
  addressTail: "",
  neighborhood: "Centro",
  referencePoint: "ao lado da farmácia",
  notes: "",
  recipientName: "Maria",
  recipientPhone: "(88) 99999-1234",
  ...over,
});

const deliveryRaw = (over: Record<string, unknown> = {}) => ({
  id: 77,
  status: "PENDING",
  createdAt: "2026-12-21T10:00:00-03:00",
  fromAddress: "Av. Dom José, 100",
  toAddress: "Rua das Flores, 10",
  shippingFee: 8.5,
  distanceKm: 3.2,
  stops: [
    { id: 1, stopOrder: 1, address: "Rua das Flores, 10", neighborhood: "Centro", referencePoint: "farmácia", recipientPhone: "88999991234", status: "PENDING" },
  ],
  ...over,
});

const summary = (over: Partial<StoreOpenSummary> = {}): StoreOpenSummary => ({
  totalAmount: 25.5,
  deliveryCount: 3,
  deliveries: [],
  pendingPayment: null,
  blocked: false,
  blockedMessage: "",
  ...over,
});

const renderAt = (path: string, element: React.ReactElement, extraRoutes: React.ReactNode = null) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path={path} element={element} />
        {extraRoutes}
        <Route path="*" element={<div>outra-tela</div>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  forgetStoreQuoteMemory();
  loginAsStore();
});

// ---------------------------------------------------------------------------

describe("Painel da loja: ativação só para ROLE_CLIENT (teste estrito)", () => {
  it("só 'ROLE_CLIENT' ativa o painel", () => {
    expect(isStoreOwnerRole("ROLE_CLIENT")).toBe(true);
    for (const role of ["CLIENT", "ROLE_CUSTOMER", "CUSTOMER", "ROLE_ADMIN", "ROLE_ORGANIZER", "ROLE_COURIER", "role_client", "", null, undefined]) {
      expect(isStoreOwnerRole(role)).toBe(false);
    }
  });
});

describe("Painel da loja: regras puras", () => {
  it("formata dinheiro e telefone", () => {
    expect(formatMoney(12.5)).toBe("R$ 12,50");
    expect(formatMoney(null)).toBe("R$ 0,00");
    expect(formatPhone("88999991234")).toBe("(88) 99999-1234");
    expect(formatPhone("8836111234")).toBe("(88) 3611-1234");
  });

  it("situação do 'quanto devo'", () => {
    const now = new Date("2026-12-21T12:00:00Z").getTime();
    expect(deriveDebtState(summary({ totalAmount: 0, deliveryCount: 0 }), now)).toBe("NOTHING");
    expect(deriveDebtState(summary(), now)).toBe("OPEN");
    const pix = { id: 5, amount: 25.5, status: "PENDING", pixQrCode: "000201", pixQrCodeUrl: "", expired: false };
    expect(deriveDebtState(summary({ pendingPayment: { ...pix, expiresAt: "2026-12-21T12:30:00Z" } }), now)).toBe("PIX_PENDING");
    expect(deriveDebtState(summary({ pendingPayment: { ...pix, expiresAt: "2026-12-21T11:59:00Z" } }), now)).toBe("PIX_EXPIRED");
    expect(deriveDebtState(summary({ pendingPayment: { ...pix, expiresAt: null, expired: true } }), now)).toBe("PIX_EXPIRED");
  });

  it("contador da validade do Pix", () => {
    const now = new Date("2026-12-21T12:00:00Z").getTime();
    expect(formatCountdown("2026-12-21T12:14:05Z", now)).toBe("14 min 05 s");
    expect(formatCountdown("2026-12-21T13:03:00Z", now)).toBe("1 h 03 min");
    expect(formatCountdown("2026-12-21T11:00:00Z", now)).toBe("");
    expect(formatCountdown(null, now)).toBe("");
  });

  it("linha do tempo acompanha a situação", () => {
    const pending = buildTimeline(normalizeDelivery(deliveryRaw()));
    expect(pending.map((s) => s.state)).toEqual(["done", "current", "todo", "todo"]);
    const transit = buildTimeline(normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT", acceptedAt: "2026-12-21T10:05:00-03:00" })));
    expect(transit.map((s) => s.state)).toEqual(["done", "done", "done", "current"]);
    const done = buildTimeline(normalizeDelivery(deliveryRaw({ status: "COMPLETED" })));
    expect(done.every((s) => s.state === "done")).toBe(true);
  });

  it("cancelar só antes da coleta", () => {
    expect(canCancel(normalizeDelivery(deliveryRaw({ status: "PENDING" })))).toBe(true);
    expect(canCancel(normalizeDelivery(deliveryRaw({ status: "ACCEPTED" })))).toBe(true);
    expect(canCancel(normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT" })))).toBe(false);
    expect(canCancel(normalizeDelivery(deliveryRaw({ status: "COMPLETED" })))).toBe(false);
  });

  it("detecta o aceite entre duas consultas (dispara o som)", () => {
    const before = [normalizeDelivery(deliveryRaw({ id: 1 })), normalizeDelivery(deliveryRaw({ id: 2 }))];
    const after = [normalizeDelivery(deliveryRaw({ id: 1, status: "ACCEPTED" })), normalizeDelivery(deliveryRaw({ id: 2 }))];
    expect(findNewlyAccepted(before, after).map((d) => d.id)).toEqual([1]);
    expect(findNewlyAccepted(after, after)).toEqual([]);
  });

  it("WhatsApp: com telefone vai direto ao destinatário; sem telefone abre a escolha de contato", () => {
    const d = normalizeDelivery(deliveryRaw({ deliveryCode: "4821", trackingToken: "tok123" }));
    const msg = buildCodeMessage(d, "https://zapi10.com.br/");
    expect(msg).toContain("*4821*");
    expect(msg).toContain("https://zapi10.com.br/rastreio/tok123");
    expect(buildWhatsAppLink("(88) 99999-1234", "oi")).toBe("https://wa.me/5588999991234?text=oi");
    expect(buildWhatsAppLink("", "oi")).toBe("https://wa.me/?text=oi");
    expect(buildWhatsAppLink("123", "oi")).toBe("https://wa.me/?text=oi");
  });

  it("endereço: limpa CEP/Brasil, separa em duas linhas e encaixa o número", () => {
    expect(cleanAddress("Rua das Flores, 10 - Centro, Sobral - CE, 62010-000, Brasil")).toBe("Rua das Flores, 10 - Centro, Sobral - CE");
    expect(splitAddress("Rua das Flores, 10 - Centro, Sobral - CE")).toEqual({ main: "Rua das Flores, 10", secondary: "Centro, Sobral - CE" });
    expect(composeAddress("Rua A", " 7 ", "Centro, Sobral - CE")).toBe("Rua A, 7 - Centro, Sobral - CE");
    expect(composeAddress("Rua A", "", "Centro")).toBe("Rua A - Centro");
    expect(composeAddress("Sítio Boa Vista", "", "")).toBe("Sítio Boa Vista");
    expect(splitStreetNumber("Rua das Flores, 10")).toEqual({ street: "Rua das Flores", number: "10" });
    expect(splitStreetNumber("Av. Dom José, 100A")).toEqual({ street: "Av. Dom José", number: "100A" });
    expect(splitStreetNumber("Rua Sem Número, Centro")).toEqual({ street: "Rua Sem Número, Centro", number: "" });
    // o que vem do mapa/busca vira rua + número + resto (o Google abrevia "Av." no texto e não no nome da rua)
    expect(addressFieldsFrom({ address: "Rua das Flores, 10 - Centro, Sobral - CE", street: "Rua das Flores", number: "10", hasNumber: true }))
      .toEqual({ address: "Rua das Flores, 10 - Centro, Sobral - CE", street: "Rua das Flores", number: "10", addressTail: "Centro, Sobral - CE" });
    expect(addressFieldsFrom({ address: "Av. Dom José, 1200 - Centro, Sobral - CE", street: "Avenida Dom José", number: "1200", hasNumber: true }))
      .toEqual({ address: "Avenida Dom José, 1200 - Centro, Sobral - CE", street: "Avenida Dom José", number: "1200", addressTail: "Centro, Sobral - CE" });
    expect(addressFieldsFrom({ address: "Rua X - Centro, Sobral - CE", street: "Rua X", hasNumber: false }))
      .toMatchObject({ address: "Rua X - Centro, Sobral - CE", number: "", addressTail: "Centro, Sobral - CE" });
    expect(addressFieldsFrom({ address: "Rua Cel. Mont’Alverne, 455", street: "", hasNumber: true }))
      .toEqual({ address: "Rua Cel. Mont’Alverne, 455", street: "Rua Cel. Mont’Alverne", number: "455", addressTail: "" });
    // texto que a busca não achou vale como rua; bairro/cidade vêm do ponto
    expect(addressFieldsFrom({ address: "Rua do Mapa, 77 - Derby, Sobral - CE", street: "Rua do Mapa", number: "77", hasNumber: true }, "Sítio Boa Vista"))
      .toEqual({ address: "Sítio Boa Vista - Derby, Sobral - CE", street: "Sítio Boa Vista", number: "", addressTail: "Derby, Sobral - CE" });
  });

  it("etiqueta e título da entrega saem da mesma fase; resultado de cada parada em português", () => {
    const base = { status: "ACCEPTED" as const, arrivedAt: null, deliveryOutcome: "" };
    expect(deliveryBadge(base).label).toBe("Motoboy a caminho da loja");
    expect(deliveryBadge({ ...base, arrivedAt: "2026-12-21T10:05:00-03:00" }).label).toBe("Motoboy chegou na loja");
    expect(deliveryBadge({ ...base, status: "COMPLETED", deliveryOutcome: "PARTIALLY_DELIVERED" })).toEqual({ label: "Entregue em parte", tone: "waiting" });
    expect(deliveryBadge({ ...base, status: "COMPLETED", deliveryOutcome: "NOT_DELIVERED" })).toEqual({ label: "Não entregue", tone: "cancelled" });
    expect(deliveryBadge({ ...base, status: "COMPLETED" }).label).toBe("Entregue");

    const s = { status: "PENDING", completedAt: null, skipReason: "", skipReasonLabel: "", skipNote: "", skippedAt: null };
    expect(stopOutcome(s)).toBeNull();
    expect(stopOutcome({ ...s, status: "COMPLETED" })).toMatchObject({ kind: "delivered", text: "Entregue" });
    expect(stopOutcome({ ...s, status: "SKIPPED" })).toEqual({ kind: "skipped", text: "Não entregue", reason: "", note: "" }); // backend antigo
    expect(stopOutcome({ ...s, status: "SKIPPED", skipReason: "CLIENTE_RECUSOU" })?.reason).toBe("A pessoa recusou o pedido");
    expect(stopOutcome({ ...s, status: "SKIPPED", skipReason: "OUTRO", skipReasonLabel: "Outro", skipNote: " portão trancado " }))
      .toMatchObject({ reason: "Outro", note: "portão trancado" });
  });

  it("últimos destinos: mais novo primeiro, sem repetir endereço e só com ponto no mapa", () => {
    const list = recentsFrom([
      normalizeDelivery(deliveryRaw({ id: 1, stops: [{ address: "Rua A, 1", latitude: -3.7, longitude: -40.3, referencePoint: "antiga" }] })),
      normalizeDelivery(deliveryRaw({ id: 2, recipientName: "Maria", stops: [{ address: "rua a, 1", latitude: -3.7, longitude: -40.3, referencePoint: "nova" }] })),
      normalizeDelivery(deliveryRaw({ id: 3, stops: [{ address: "Rua Sem Ponto, 9" }] })),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ referencePoint: "nova", recipientName: "Maria" });
    expect(mergeRecents([{ ...list[0], address: "Rua B, 2" }], list).map((r) => r.address)).toEqual(["Rua B, 2", "rua a, 1"]);
  });

  it("histórico abre nos últimos 30 dias", () => {
    const f = defaultHistoryFilters(new Date(2026, 11, 21));
    expect(f).toEqual({ from: "2026-11-21", to: "2026-12-21", status: "", courierId: "", neighborhood: "" });
  });
});

describe("Painel da loja: camada de serviço", () => {
  it("origem: endereço padrão com coordenadas", () => {
    expect(ORIGIN).toMatchObject({
      address: "Av. Dom José, 100 - Centro, Sobral - CE",
      latitude: -3.6861,
      longitude: -40.3497,
      hasCoordinates: true,
    });
  });

  it("origem: sem endereço ou sem ponto no mapa não tem coordenadas", () => {
    expect(normalizeOrigin([]).hasCoordinates).toBe(false);
    expect(normalizeOrigin([{ street: "Rua A", latitude: 0, longitude: 0 }]).hasCoordinates).toBe(false);
    expect(normalizeOrigin([{ street: "Rua A", latitude: null, longitude: null }]).hasCoordinates).toBe(false);
  });

  it("corpo do pedido: origem fixa, paradas com bairro/referência/recado e telefone só com dígitos", () => {
    const payload = buildStoreDeliveryPayload("store-uuid", ORIGIN, [stop({ notes: "troco para 50" })], 3.204);
    expect(payload).toMatchObject({
      client: { id: "store-uuid" },
      deliveryType: "DELIVERY",
      fromAddress: ORIGIN.address,
      fromLatitude: -3.6861,
      fromLongitude: -40.3497,
      toAddress: "Rua das Flores, 10",
      toLatitude: -3.71,
      toLongitude: -40.36,
      recipientName: "Maria",
      recipientPhone: "88999991234",
      distanceKm: 3.2,
    });
    expect((payload.stops as unknown[])[0]).toEqual({
      address: "Rua das Flores, 10",
      latitude: -3.71,
      longitude: -40.36,
      neighborhood: "Centro",
      referencePoint: "ao lado da farmácia",
      notes: "troco para 50",
      recipientName: "Maria",
      recipientPhone: "88999991234",
      plannedOrder: 1,
    });
  });

  it("NUNCA monta pedido sem coordenadas (parada, origem ou distância)", () => {
    expect(() => buildStoreDeliveryPayload("store-uuid", ORIGIN, [stop({ latitude: null, longitude: null })], 3)).toThrow(StorePanelError);
    expect(() => buildStoreDeliveryPayload("store-uuid", ORIGIN, [stop({ latitude: 0, longitude: 0 })], 3)).toThrow(StorePanelError);
    expect(() => buildStoreDeliveryPayload("store-uuid", ORIGIN, [stop(), stop({ key: "k2", latitude: null })], 3)).toThrow(/entrega 2/);
    expect(() => buildStoreDeliveryPayload("store-uuid", normalizeOrigin([]), [stop()], 3)).toThrow(/endereço da loja/);
    expect(() => buildStoreDeliveryPayload("store-uuid", ORIGIN, [stop()], 0)).toThrow(StorePanelError);
    expect(() => buildStoreDeliveryPayload("store-uuid", ORIGIN, [], 3)).toThrow(StorePanelError);
  });

  it("erros viram mensagem para leigo", () => {
    expect(toStorePanelError(new Error("Network Error")).kind).toBe("network");
    expect(toStorePanelError(httpError(404), { newEndpoint: true }).kind).toBe("unavailable");
    expect(toStorePanelError(httpError(404)).kind).toBe("error");
    const blocked = toStorePanelError(httpError(409, { error: "STORE_BLOCKED_UNPAID", message: "Pague o Pix em aberto." }));
    expect(blocked.kind).toBe("blocked");
    expect(blocked.message).toBe("Pague o Pix em aberto.");
    // texto técnico do backend nunca chega ao lojista
    const tech = toStorePanelError(httpError(400, { message: "org.hibernate.exception.SQLGrammarException: could not execute" }));
    expect(tech.message).not.toMatch(/hibernate|exception/i);
    expect(toStorePanelError(httpError(400, { message: "A corrida já está em andamento." })).message).toBe("A corrida já está em andamento.");
  });

  it("my-open: normaliza e só considera Pix PENDING como pendente", () => {
    const s = normalizeOpenSummary({
      totalAmount: "25.50",
      deliveryCount: 2,
      deliveries: [{ id: 1, shippingFee: 10, toAddress: "Rua A", courier: { name: "João" } }, { id: 2, shippingFee: 15.5 }],
      pendingPayment: { id: 9, amount: 25.5, status: "PENDING", pixQrCode: "000201", expiresAt: "2026-12-21T12:30:00Z" },
    });
    expect(s.totalAmount).toBe(25.5);
    expect(s.deliveries[0].courierName).toBe("João");
    expect(s.pendingPayment?.id).toBe(9);
    expect(normalizeOpenSummary({ totalAmount: 0, pendingPayment: { id: 9, status: "PAID" } }).pendingPayment).toBeNull();
    expect(normalizeOpenSummary({ deliveries: [{ id: 1, shippingFee: 7 }] }).totalAmount).toBe(7);
  });

  it("my-open ainda não existe no backend: erro amigável 'indisponível'", async () => {
    apiGet.mockRejectedValueOnce(httpError(404));
    await expect(getMyOpen()).rejects.toMatchObject({ kind: "unavailable" });
  });

  it("my-active ainda não existe: cai na listagem antiga por situação", async () => {
    apiGet.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => {
      if (url === "/api/deliveries/my-active") return Promise.reject(httpError(404));
      if (url === "/api/deliveries") {
        const status = config?.params?.status;
        return Promise.resolve({ data: { content: status === "PENDING" ? [deliveryRaw({ id: 3 })] : status === "ACCEPTED" ? [deliveryRaw({ id: 8, status: "ACCEPTED" })] : [] } });
      }
      return Promise.reject(httpError(500));
    });
    const list = await getMyActiveDeliveries();
    expect(list.map((d) => d.id)).toEqual([8, 3]);
    const statuses = apiGet.mock.calls.filter((c) => c[0] === "/api/deliveries").map((c) => c[1].params.status);
    expect(statuses.sort()).toEqual(["ACCEPTED", "IN_TRANSIT", "PENDING"]);
  });

  it("my-active devolve lista: usa direto e ignora o que não está em andamento", async () => {
    apiGet.mockResolvedValueOnce({ data: [deliveryRaw({ id: 1 }), deliveryRaw({ id: 2, status: "COMPLETED" })] });
    const list = await getMyActiveDeliveries();
    expect(list.map((d) => d.id)).toEqual([1]);
    expect(apiGet).toHaveBeenCalledTimes(1);
  });

  it("histórico: período vira início/fim do dia e filtros só entram quando preenchidos", () => {
    expect(buildHistoryParams({ from: "2026-12-01", to: "2026-12-21", status: "", courierId: "", neighborhood: "" }, 0)).toEqual({
      deliveryType: "DELIVERY",
      page: 0,
      size: 20,
      startDate: "2026-12-01T00:00:00",
      endDate: "2026-12-21T23:59:59",
    });
    expect(buildHistoryParams({ from: "", to: "", status: "COMPLETED", courierId: "c-1", neighborhood: "Centro" }, 2)).toEqual({
      deliveryType: "DELIVERY",
      page: 2,
      size: 20,
      status: "COMPLETED",
      courier: "c-1",
      neighborhood: "Centro",
    });
  });

  it("opções de motoboy e bairro saem das entregas da loja, sem repetir", () => {
    const f = facetsFrom([
      normalizeDelivery(deliveryRaw({ courier: { id: "c-1", name: "João" } })),
      normalizeDelivery(deliveryRaw({ id: 78, courier: { id: "c-1", name: "João" }, stops: [{ address: "x", neighborhood: "Junco" }] })),
      normalizeDelivery(deliveryRaw({ id: 79, courier: { id: "c-2", name: "Ana" } })),
    ]);
    expect(f.couriers).toEqual([{ value: "c-2", label: "Ana" }, { value: "c-1", label: "João" }]);
    expect(f.neighborhoods.map((n) => n.label)).toEqual(["Centro", "Junco"]);
  });
});

// ---------------------------------------------------------------------------

describe("Painel da loja: cotação (fonte única da ordem, da distância e do frete)", () => {
  const stops = [stop({ key: "a", latitude: -3.71, longitude: -40.36 }), stop({ key: "b", address: "Rua B, 2", latitude: -3.69, longitude: -40.35 })];
  const browserPlan = () => Promise.resolve({ distanceKm: 4, durationMin: 12, order: [1, 0], path: [{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }] });
  const price = { motorcycle: { totalShippingFee: 9.9 } };

  it("servidor planeja: uma chamada só, sem distância, com todas as paradas; ordem, distância e traçado são os dele", async () => {
    apiPost.mockResolvedValue({ data: { ...price, distanceKm: 5.4, durationMin: 14, plannedOrder: [1, 0], routePolyline: "_p~iF~ps|U_ulLnnqC" } });
    const plan = vi.fn(browserPlan);
    const r = await quoteStoreFreight(ORIGIN, stops, plan);
    expect(plan).not.toHaveBeenCalled();
    expect(apiPost).toHaveBeenCalledTimes(1);
    const body = apiPost.mock.calls[0][1] as { distanceKm?: number; stops: unknown[] };
    expect(body.distanceKm).toBeUndefined();
    expect(body.stops).toHaveLength(2);
    expect(r.order).toEqual([1, 0]);
    expect(r.quote).toMatchObject({ total: 9.9, distanceKm: 5.4, durationMin: 14 });
    expect(r.path).toEqual([{ lat: 38.5, lng: -120.2 }, { lat: 40.7, lng: -120.95 }]);
    // nas próximas cotações já vai direto ao servidor
    await quoteStoreFreight(ORIGIN, stops, plan);
    expect(plan).not.toHaveBeenCalled();
  });

  it("sem rota por ruas (routePolyline null, STRAIGHT_LINE): liga a loja às paradas com retas na ordem planejada", async () => {
    apiPost.mockResolvedValue({ data: { ...price, distanceKm: 5.4, plannedOrder: [1, 0], distanceSource: "STRAIGHT_LINE", durationMin: null, routePolyline: null } });
    const plan = vi.fn(browserPlan);
    const r = await quoteStoreFreight(ORIGIN, stops, plan);
    expect(plan).not.toHaveBeenCalled();
    expect(r.order).toEqual([1, 0]);
    expect(r.path).toEqual([
      { lat: ORIGIN.latitude, lng: ORIGIN.longitude },
      { lat: stops[1].latitude, lng: stops[1].longitude },
      { lat: stops[0].latitude, lng: stops[0].longitude },
    ]);
  });

  it("plannedOrder é base 0: lista que não seja permutação de 0..n-1 não vale como plano (cai no navegador)", async () => {
    apiPost.mockImplementation((_url: string, body: { distanceKm?: number }) =>
      Promise.resolve({ data: { ...price, distanceKm: body.distanceKm ?? 5.4, plannedOrder: body.distanceKm ? null : [2, 1] } }),
    );
    const plan = vi.fn(browserPlan);
    const r = await quoteStoreFreight(ORIGIN, stops, plan);
    expect(plan).toHaveBeenCalledTimes(1);
    expect(r.order).toEqual([1, 0]);
  });

  it("ajuste do teto de várias paradas: vem em capDiscount (o total já chega descontado); sem ajuste, null", async () => {
    apiPost.mockResolvedValue({ data: { distanceKm: 5.4, plannedOrder: [1, 0], routePolyline: null, motorcycle: { totalShippingFee: 16, multiStopCapDiscount: 3.5 } } });
    const r = await quoteStoreFreight(ORIGIN, stops, browserPlan);
    expect(r.quote).toMatchObject({ total: 16, capDiscount: 3.5 });
    apiPost.mockResolvedValue({ data: { distanceKm: 5.4, plannedOrder: [1, 0], routePolyline: null, motorcycle: { totalShippingFee: 16, multiStopCapDiscount: null } } });
    expect((await quoteStoreFreight(ORIGIN, stops, browserPlan)).quote.capDiscount).toBeNull();
  });

  it("uma parada só também é cotada sem distanceKm, com stops", async () => {
    apiPost.mockResolvedValue({ data: { ...price, distanceKm: 2.1, plannedOrder: [0], routePolyline: null } });
    const r = await quoteStoreFreight(ORIGIN, [stops[0]], browserPlan);
    const sent = apiPost.mock.calls[0][1] as { distanceKm?: number; stops: unknown[] };
    expect(sent.distanceKm).toBeUndefined();
    expect(sent.stops).toHaveLength(1);
    expect(r.quote.distanceKm).toBe(2.1);
    expect(r.path).toHaveLength(2);
  });

  it("backend antigo (400 sem distância): planeja no navegador, cota sobre essa distância e não pergunta de novo", async () => {
    apiPost.mockImplementation((_url: string, body: { distanceKm?: number }) =>
      body.distanceKm ? Promise.resolve({ data: { ...price, distanceKm: body.distanceKm } }) : Promise.reject(httpError(400, { error: "distanceKm é obrigatório" })),
    );
    const plan = vi.fn(browserPlan);
    const r = await quoteStoreFreight(ORIGIN, stops, plan);
    expect(plan).toHaveBeenCalledTimes(1);
    expect(r.order).toEqual([1, 0]);
    expect(r.quote).toMatchObject({ total: 9.9, distanceKm: 4, durationMin: 12, plan: null });
    const sent = apiPost.mock.calls.at(-1)?.[1] as { distanceKm: number; stops: Array<{ address: string }> };
    expect(sent.distanceKm).toBe(4);
    expect(sent.stops.map((x) => x.address)).toEqual(["Rua B, 2", stops[0].address]); // na ordem da rota
    await quoteStoreFreight(ORIGIN, stops, plan);
    expect(apiPost).toHaveBeenCalledTimes(3); // 1 pergunta + 2 cotações
  });

  it("parada recusada pelo servidor: o erro aponta a parada certa da lista da loja", async () => {
    // 200 com o frete E a lista de erros: mostra os erros e não deixa confirmar
    apiPost.mockResolvedValue({ data: { ...price, distanceKm: 5.4, plannedOrder: [1, 0], stopErrors: [{ index: 1, code: "STOP_TOO_CLOSE", message: "Esta entrega fica a 90 m da loja." }] } });
    const err = await quoteStoreFreight(ORIGIN, stops, browserPlan).catch((e) => e);
    expect(err).toBeInstanceOf(StoreStopsRejected);
    expect(err.stopErrors).toEqual([{ index: 1, message: "Esta entrega fica a 90 m da loja." }]);
    // 400 STOPS_INVALID (parada sem coordenada)
    apiPost.mockRejectedValue(httpError(400, { error: "STOPS_INVALID", message: "Marque no mapa o local da parada 1.", stopErrors: [{ index: 0, code: "NO_COORDINATES", message: "Marque no mapa o local da parada 1." }] }));
    const invalid = await quoteStoreFreight(ORIGIN, stops, browserPlan).catch((e) => e);
    expect(invalid).toBeInstanceOf(StoreStopsRejected);
    expect(invalid.stopErrors).toEqual([{ index: 0, message: "Marque no mapa o local da parada 1." }]);
    // paradas demais: sem índice = erro do pedido inteiro
    apiPost.mockResolvedValue({ data: { ...price, distanceKm: 5.4, plannedOrder: [1, 0], stopErrors: [{ index: null, code: "TOO_MANY_STOPS", message: "No máximo 8 paradas por entrega. Divida em duas entregas." }] } });
    const many = await quoteStoreFreight(ORIGIN, stops, browserPlan).catch((e) => e);
    expect(many).toBeInstanceOf(StoreStopsRejected);
    expect(many.message).toBe("No máximo 8 paradas por entrega. Divida em duas entregas.");
    expect(many.stopErrors).toEqual([{ index: null, message: "No máximo 8 paradas por entrega. Divida em duas entregas." }]);
    // no caminho do navegador a lista vai reordenada: o índice volta para o da lista da loja
    forgetStoreQuoteMemory();
    apiPost.mockImplementation((_url: string, body: { distanceKm?: number }) =>
      body.distanceKm
        ? Promise.reject(httpError(400, { error: "STOPS_INVALID", stopErrors: [{ index: 0, message: "Perto demais." }] }))
        : Promise.reject(httpError(400)),
    );
    const viaBrowser = await quoteStoreFreight(ORIGIN, stops, browserPlan).catch((e) => e);
    expect(viaBrowser.stopErrors).toEqual([{ index: 1, message: "Perto demais." }]);
  });

  it("traçado inválido não quebra", () => {
    expect(decodePolyline("")).toEqual([]);
    expect(decodePolyline("_p~iF")).toEqual([]);
  });

  it("'Distância' é a do frete; a percorrida só aparece à parte quando difere", () => {
    const done = normalizeDelivery(deliveryRaw({ status: "COMPLETED", distanceKm: 1.77, estimatedDistanceKm: 2.35 }));
    expect(done.distanceKm).toBe(2.35);
    expect(done.travelledKm).toBe(1.77);
    expect(normalizeDelivery(deliveryRaw({ status: "COMPLETED", distanceKm: 1.77, estimatedDistanceKm: 2.35, chargedDistanceKm: 2.4 })).distanceKm).toBe(2.4);
    const live = normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT", distanceKm: 2.35, estimatedDistanceKm: 2.35 }));
    expect([live.distanceKm, live.travelledKm]).toEqual([2.35, null]);
    expect(normalizeDelivery(deliveryRaw({ distanceKm: 3.2 })).distanceKm).toBe(3.2); // backend sem o campo novo
  });
});

describe("Cartão 'Você deve'", () => {
  const noop = () => {};

  it("nada a pagar", () => {
    render(<StoreDebtCard summary={summary({ totalAmount: 0, deliveryCount: 0 })} error={null} onPay={noop} onRetry={noop} />);
    expect(screen.getByText("Nada a pagar")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("em aberto: valor e 'Pagar com Pix'", async () => {
    const onPay = vi.fn();
    render(<StoreDebtCard summary={summary()} error={null} onPay={onPay} onRetry={noop} />);
    expect(screen.getByText("R$ 25,50")).toBeInTheDocument();
    expect(screen.getByText("3 entregas para pagar")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pagar com Pix" }));
    expect(onPay).toHaveBeenCalledTimes(1);
  });

  it("Pix pendente mostra a validade; vencido pede um novo", () => {
    const now = new Date("2026-12-21T12:00:00Z").getTime();
    const pix = { id: 5, amount: 25.5, status: "PENDING", pixQrCode: "000201", pixQrCodeUrl: "", expired: false };
    const { rerender } = render(
      <StoreDebtCard summary={summary({ pendingPayment: { ...pix, expiresAt: "2026-12-21T12:30:00Z" } })} error={null} onPay={noop} onRetry={noop} nowMs={now} />,
    );
    expect(screen.getByText(/Pix gerado · vale até/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver Pix e pagar" })).toBeInTheDocument();
    rerender(
      <StoreDebtCard summary={summary({ pendingPayment: { ...pix, expiresAt: "2026-12-21T11:00:00Z" } })} error={null} onPay={noop} onRetry={noop} nowMs={now} />,
    );
    expect(screen.getByRole("button", { name: "Gerar novo Pix" })).toBeInTheDocument();
  });

  it("loja bloqueada avisa; erro oferece tentar de novo", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<StoreDebtCard summary={summary({ blocked: true })} error={null} onPay={noop} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Novos pedidos estão bloqueados até o pagamento.");
    rerender(<StoreDebtCard summary={null} error="Não foi possível consultar seus pagamentos agora." onPay={noop} onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("Cartão da entrega", () => {
  it("em andamento: código do destinatário com link do WhatsApp e cancelar", async () => {
    const onCancel = vi.fn();
    const d = normalizeDelivery(deliveryRaw({ status: "ACCEPTED", deliveryCode: "4821", courier: { id: "c-1", name: "João Silva", phone: "88988887777" } }));
    render(<StoreDeliveryCard delivery={d} variant="active" onMap={() => {}} onCancel={onCancel} />);
    expect(screen.getByText("João está indo buscar na loja")).toBeInTheDocument();
    expect(screen.getByText("4821")).toBeInTheDocument();
    const wa = screen.getByRole("link", { name: /Enviar pelo WhatsApp/ });
    expect(wa.getAttribute("href")).toContain("https://wa.me/5588999991234?text=");
    expect(decodeURIComponent(wa.getAttribute("href") || "")).toContain("*4821*");
    await userEvent.click(screen.getByRole("button", { name: /Cancelar entrega/ }));
    expect(onCancel).toHaveBeenCalledWith(d);
  });

  it("depois da coleta não oferece cancelar; sem código não mostra o bloco", () => {
    const d = normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT" }));
    render(<StoreDeliveryCard delivery={d} variant="active" onMap={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole("button", { name: /Cancelar entrega/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Código do destinatário")).not.toBeInTheDocument();
  });

  const THREE = [
    { id: 11, stopOrder: 1, address: "Rua A, 10", recipientPhone: "88911110000", status: "COMPLETED", completedAt: "2026-12-20T14:32:00-03:00", visitOrder: 1 },
    { id: 12, stopOrder: 2, address: "Rua B, 20", recipientPhone: "88922220000", status: "PENDING", visitOrder: 3 },
    { id: 13, stopOrder: 3, address: "Rua C, 30", recipientPhone: "88933330000", status: "PENDING", visitOrder: 2 },
  ];

  it("várias paradas em rota: progresso, parada alvo, ordem de visita, UM código para todas as paradas e WhatsApp por parada", () => {
    const d = normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT", deliveryCode: "9999", courier: { id: "c-1", name: "João Silva" }, stops: THREE }));
    expect(stopProgressText(d)).toBe("1 de 3 entregues");
    expect(targetStopOf(d)?.id).toBe(13); // próxima na ordem de visita
    render(<StoreDeliveryCard delivery={d} variant="active" />);
    expect(screen.getByText("João a caminho da Parada 3")).toBeInTheDocument();
    expect(screen.getByText("1 de 3 entregues")).toBeInTheDocument();
    const items = screen.getAllByRole("listitem").filter((li) => li.closest(".sp-destinations"));
    expect(items.map((li) => li.querySelector(".sp-destination-index")?.textContent)).toEqual(["1", "3", "2"]);
    expect(within(items[1]).getByText("Motoboy a caminho desta parada")).toBeInTheDocument();
    expect(within(items[2]).queryByText("Motoboy a caminho desta parada")).not.toBeInTheDocument();
    // um código só, num bloco único, que vale para todas as paradas; nada de código na lista
    expect(screen.getAllByText("9999")).toHaveLength(1);
    expect(screen.getByText("Código do destinatário")).toBeInTheDocument();
    expect(screen.getByText(/Vale para todas as paradas\./)).toBeInTheDocument();
    items.forEach((li) => expect(within(li).queryByText("9999")).not.toBeInTheDocument());
    // WhatsApp por parada pendente: o mesmo código, para o telefone de cada cliente
    expect(within(items[0]).queryByRole("link")).not.toBeInTheDocument(); // já entregue
    const link = within(items[1]).getByRole("link", { name: "Enviar o código pelo WhatsApp para a parada 3" });
    expect(link.getAttribute("href")).toContain("https://wa.me/5588933330000?text=");
    expect(decodeURIComponent(link.getAttribute("href") || "")).toContain("*9999*");
    const other = within(items[2]).getByRole("link", { name: "Enviar o código pelo WhatsApp para a parada 2" });
    expect(other.getAttribute("href")).toContain("https://wa.me/5588922220000?text=");
    expect(decodeURIComponent(other.getAttribute("href") || "")).toContain("*9999*");
    // código não exigido: nem bloco nem links
    cleanup();
    render(<StoreDeliveryCard delivery={normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT", deliveryCode: "9999", deliveryCodeRequired: false, stops: THREE }))} variant="active" />);
    expect(screen.queryByText("Código do destinatário")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /WhatsApp/ })).not.toBeInTheDocument();
  });

  it("'Ir para esta': a parada escolhida pelo motoboy é a alvo; backend antigo (sem campos novos) segue a ordem fixa", () => {
    const chosen = normalizeDelivery(deliveryRaw({ status: "IN_TRANSIT", targetStopId: 12, stops: THREE }));
    expect(targetStopOf(chosen)?.id).toBe(12);
    const old = normalizeDelivery(deliveryRaw({
      status: "IN_TRANSIT", deliveryCode: "9999",
      stops: THREE.map((s) => ({ id: s.id, stopOrder: s.stopOrder, address: s.address, status: s.status })),
    }));
    expect(targetStopOf(old)?.id).toBe(12);
    render(<StoreDeliveryCard delivery={old} variant="active" />);
    expect(screen.getByText("Código do destinatário")).toBeInTheDocument(); // código único, como antes
    expect(targetStopOf(normalizeDelivery(deliveryRaw({ status: "ACCEPTED", stops: THREE })))).toBeNull(); // antes da coleta não há alvo
  });

  it("devolução: faixa 'Aguardando devolução' com 'Recebi de volta'; depois vira só um registro; distância percorrida rotulada", async () => {
    const onConfirmReturn = vi.fn();
    const raw = deliveryRaw({
      status: "COMPLETED", deliveryOutcome: "PARTIALLY_DELIVERED", returnStatus: "PENDING", distanceKm: 1.8, estimatedDistanceKm: 2.35,
      stops: [THREE[0], { ...THREE[1], status: "SKIPPED", skipReason: "CLIENTE_AUSENTE" }, { ...THREE[2], status: "SKIPPED" }],
    });
    const d = normalizeDelivery(raw);
    const view = render(<StoreDeliveryCard delivery={d} variant="history" onConfirmReturn={onConfirmReturn} />);
    expect(screen.getByText("Aguardando devolução de 2 itens")).toBeInTheDocument();
    expect(screen.getByText("1 de 3 entregues · 2 não entregues")).toBeInTheDocument();
    expect(screen.getByText(/2,[34] km/)).toBeInTheDocument();
    expect(screen.getByText("Percorrido")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Recebi de volta" }));
    expect(onConfirmReturn).toHaveBeenCalledWith(d);
    // o motoboy informou que devolveu: a loja ainda confirma
    view.rerender(<StoreDeliveryCard delivery={normalizeDelivery({ ...raw, returnStatus: "RETURNED" })} variant="active" onConfirmReturn={onConfirmReturn} />);
    expect(screen.getByText("O motoboy informou que devolveu 2 itens")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recebi de volta" })).toBeInTheDocument();
    view.rerender(<StoreDeliveryCard delivery={normalizeDelivery({ ...raw, returnStatus: "CONFIRMED_BY_STORE" })} variant="history" onConfirmReturn={onConfirmReturn} />);
    expect(screen.queryByRole("button", { name: "Recebi de volta" })).not.toBeInTheDocument();
    expect(screen.getByText("Recebida pela loja")).toBeInTheDocument();
  });

  it("histórico: situação do pagamento", () => {
    const d = normalizeDelivery(deliveryRaw({ status: "COMPLETED", paymentStatus: "PAID" }));
    render(<StoreDeliveryCard delivery={d} variant="history" />);
    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Andamento" })).not.toBeInTheDocument();
  });
});

describe("Typeahead dos filtros", () => {
  const options = [
    { value: "c-1", label: "João" },
    { value: "c-2", label: "Ana" },
  ];

  it("sugere desde a 1ª letra, sem acento, e só vale o que for escolhido", async () => {
    const onChange = vi.fn();
    render(<StoreTypeahead id="t" label="Motoboy" options={options} value="" onChange={onChange} />);
    const input = screen.getByLabelText("Motoboy");
    await userEvent.type(input, "jo");
    expect(screen.getByRole("option", { name: "João" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Ana" })).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled(); // digitar não filtra nada
    await userEvent.click(screen.getByRole("button", { name: "João" }));
    expect(onChange).toHaveBeenCalledWith("c-1");
  });

  it("texto que não é opção é descartado ao sair do campo", async () => {
    const onChange = vi.fn();
    render(<StoreTypeahead id="t" label="Motoboy" options={options} value="" onChange={onChange} />);
    const input = screen.getByLabelText("Motoboy") as HTMLInputElement;
    await userEvent.type(input, "zzz");
    expect(screen.getByText("Nada encontrado")).toBeInTheDocument();
    await userEvent.tab();
    expect(input.value).toBe("");
    expect(onChange).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------

describe("Tela 'Pedir entrega'", () => {
  const searchAddresses = places.searchAddresses as unknown as ReturnType<typeof vi.fn>;
  const resolveSuggestion = places.resolveSuggestion as unknown as ReturnType<typeof vi.fn>;
  const describePoint = places.describePoint as unknown as ReturnType<typeof vi.fn>;
  const computeRoute = routeModule.computeRouteDistance as unknown as ReturnType<typeof vi.fn>;

  const FLORES = { placeId: "p1", main: "Rua das Flores, 10", secondary: "Centro, Sobral - CE" };
  const JUNCO = { placeId: "p2", main: "Rua das Flores, 250", secondary: "Junco, Sobral - CE" };
  const RESOLVED: Record<string, unknown> = {
    p1: { address: "Rua das Flores, 10 - Centro, Sobral - CE", latitude: -3.71, longitude: -40.36, neighborhood: "Centro", street: "Rua das Flores", hasNumber: true, number: "10" },
    p2: { address: "Rua das Flores, 250 - Junco, Sobral - CE", latitude: -3.68, longitude: -40.33, neighborhood: "Junco", street: "Rua das Flores", hasNumber: true, number: "250" },
    p3: { address: "Rua Cel. Diogo Gomes - Centro, Sobral - CE", latitude: -3.7, longitude: -40.35, neighborhood: "Centro", street: "Rua Cel. Diogo Gomes", hasNumber: false, number: "" },
  };
  /** O que a geocodificação reversa "acha" no ponto para onde o pino/toque foi. */
  const AT_POINT = { address: "Rua do Mapa, 77 - Derby, Sobral - CE", neighborhood: "Derby", street: "Rua do Mapa", hasNumber: true, number: "77" };

  const mockRequestApis = (originRaw: unknown = ORIGIN_RAW, history: unknown[] = []) => {
    apiGet.mockImplementation((url: string) => {
      if (url === "/api/addresses/me") return Promise.resolve({ data: originRaw });
      if (url === "/api/payments/my-open") return Promise.resolve({ data: { totalAmount: 0, deliveries: [] } });
      if (url === "/api/deliveries") return Promise.resolve({ data: { content: history } });
      return Promise.reject(httpError(404));
    });
    apiPost.mockImplementation((url: string) => {
      if (url === "/api/deliveries/simulate-freight") {
        return Promise.resolve({ data: { distanceKm: 3.2, motorcycle: { totalShippingFee: 8.5 } } });
      }
      if (url === "/api/deliveries") return Promise.resolve({ data: { id: 501 } });
      return Promise.reject(httpError(404));
    });
    searchAddresses.mockResolvedValue([FLORES, JUNCO]);
    resolveSuggestion.mockImplementation((sug: { placeId: string }) => Promise.resolve(RESOLVED[sug.placeId]));
    describePoint.mockImplementation((p: { lat: number; lng: number }) => Promise.resolve({ ...AT_POINT, latitude: p.lat, longitude: p.lng }));
  };

  const openPage = async () => {
    renderAt("/loja/pedir-entrega", <StoreRequestPage />, <Route path="/loja/entregas" element={<div>tela-minhas-entregas</div>} />);
    return (await screen.findByLabelText("Para onde vai?")) as HTMLInputElement;
  };
  const pickFlores = async (input: HTMLElement, name: RegExp = /Rua das Flores, 10/) => {
    await userEvent.type(input, "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name }));
  };
  const createBody = () => apiPost.mock.calls.find((c) => c[0] === "/api/deliveries")?.[1];
  const simulations = () => apiPost.mock.calls.filter((c) => c[0] === "/api/deliveries/simulate-freight").map((c) => c[1]);
  const READY = "Chamar motoboy — R$ 8,50";

  it("loja sem endereço: leva ao cadastro, sem formulário", async () => {
    mockRequestApis([]);
    renderAt("/loja/pedir-entrega", <StoreRequestPage />, <Route path="/loja/endereco" element={<div>tela-endereco-da-loja</div>} />);
    expect(await screen.findByText("Cadastre o endereço da loja")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chamar motoboy/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar endereço" }));
    expect(await screen.findByText("tela-endereco-da-loja")).toBeInTheDocument();
  });

  it("o mapa já abre com a página, na loja, antes de qualquer endereço", async () => {
    mockRequestApis();
    await openPage();
    expect(screen.getByLabelText(/Mapa da entrega: sua loja e os destinos/)).toBeInTheDocument();
    expect(screen.getByTestId("loja-no-mapa")).toHaveTextContent("-3.6861,-40.3497");
    expect(screen.getByTestId("pinos")).toHaveTextContent("");
    expect(screen.queryByRole("button", { name: /Marcar no mapa/ })).not.toBeInTheDocument(); // o próprio mapa marca
  });

  it("botão sempre clicável: sem endereço diz o que falta, leva o foco ao campo e NÃO envia", async () => {
    mockRequestApis();
    const input = await openPage();
    const submit = screen.getByRole("button", { name: "Chamar motoboy" });
    expect(submit).toBeEnabled();
    await userEvent.click(submit);
    expect(await screen.findByText("Falta dizer para onde vai a entrega.")).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(createBody()).toBeUndefined();
  });

  it("texto digitado sem escolher na lista não vale como endereço", async () => {
    mockRequestApis();
    const input = await openPage();
    await userEvent.type(input, "Rua das Flo");
    await screen.findByRole("option", { name: /Rua das Flores, 10/ });
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy" }));
    expect(await screen.findByText("Falta dizer para onde vai a entrega.")).toBeInTheDocument();
    expect(createBody()).toBeUndefined();
  });

  it("toque na sugestão: marca o endereço, número à vista, bairro preenchido, frete e envio com coordenadas", async () => {
    mockRequestApis();
    const input = await openPage();
    await userEvent.type(input, "Rua das Flo");
    const option = await screen.findByRole("option", { name: /Rua das Flores, 10/ });
    expect(within(option).getByText("Centro, Sobral - CE")).toBeInTheDocument();
    expect(searchAddresses).toHaveBeenCalledTimes(1); // espera parar de digitar: uma consulta, não uma por letra
    expect(searchAddresses).toHaveBeenLastCalledWith("Rua das Flo", { lat: -3.6861, lng: -40.3497 }, null); // região da loja
    await userEvent.click(option);

    expect(await screen.findByText("Endereço marcado")).toBeInTheDocument();
    expect(screen.getByText("Rua das Flores, 10")).toBeInTheDocument();
    expect(screen.getByLabelText("Número")).toHaveValue("10");
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.71,-40.36");
    const submit = await screen.findByRole("button", { name: READY });

    // opcionais ficam recolhidos; o bairro já veio preenchido
    expect(screen.queryByLabelText("Ponto de referência")).not.toBeInTheDocument();
    expect(screen.getByText("Bairro Centro")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Editar detalhes/ }));
    expect((screen.getByRole("combobox", { name: "Bairro" }) as HTMLInputElement).value).toBe("Centro");
    await userEvent.type(screen.getByLabelText("Ponto de referência"), "ao lado da farmácia");
    await userEvent.click(submit);

    expect(await screen.findByText("tela-minhas-entregas")).toBeInTheDocument();
    expect(createBody()).toMatchObject({
      client: { id: "store-uuid" },
      fromLatitude: -3.6861,
      toAddress: "Rua das Flores, 10 - Centro, Sobral - CE",
      toLatitude: -3.71,
      toLongitude: -40.36,
      distanceKm: 3.2,
      stops: [{ latitude: -3.71, longitude: -40.36, neighborhood: "Centro", referencePoint: "ao lado da farmácia", plannedOrder: 1 }],
    });
  });

  it("teclado: setas escolhem, Enter marca (sem enviar o formulário) e Esc fecha a lista", async () => {
    mockRequestApis();
    const input = await openPage();
    await userEvent.type(input, "Rua das Flo");
    await screen.findByRole("option", { name: /Rua das Flores, 10/ });
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(screen.getByRole("option", { name: /Rua das Flores, 250/ })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByText("Rua das Flores, 250")).toBeInTheDocument();
    expect(screen.getByText("Endereço marcado")).toBeInTheDocument();
    expect(createBody()).toBeUndefined();
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({ toLatitude: -3.68, toLongitude: -40.33 });
  });

  it("o mapa manda no formulário: pino arrastado muda o ponto e reescreve rua, número e bairro", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: READY });
    await userEvent.click(screen.getByRole("button", { name: "arrastar-pino" }));
    expect(await screen.findByText("Rua do Mapa, 77")).toBeInTheDocument();
    expect(screen.getByLabelText("Número")).toHaveValue("77");
    expect(screen.getByText("Bairro Derby")).toBeInTheDocument();
    expect(describePoint).toHaveBeenCalledWith({ lat: -3.72, lng: -40.37 });
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({
      toAddress: "Rua do Mapa, 77 - Derby, Sobral - CE",
      toLatitude: -3.72,
      toLongitude: -40.37,
      stops: [{ latitude: -3.72, longitude: -40.37, neighborhood: "Derby" }],
    });
  });

  it("o formulário não manda no mapa: corrigir o número não move o ponto nem geocodifica; vai o texto novo + o ponto do pino", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: READY });
    const quotes = simulations().length;
    const number = screen.getByLabelText("Número");
    await userEvent.clear(number);
    await userEvent.type(number, "118{Enter}"); // Enter no número não envia
    expect(screen.getByText("Rua das Flores, 118")).toBeInTheDocument();
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.71,-40.36");
    expect(describePoint).not.toHaveBeenCalled();
    expect(createBody()).toBeUndefined();
    expect(simulations().length).toBe(quotes); // o frete depende do ponto, não do texto
    await userEvent.click(screen.getByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({
      toAddress: "Rua das Flores, 118 - Centro, Sobral - CE",
      toLatitude: -3.71,
      toLongitude: -40.36,
      stops: [{ address: "Rua das Flores, 118 - Centro, Sobral - CE", latitude: -3.71, longitude: -40.36 }],
    });
  });

  it("depois de corrigir o número, arrastar o pino de novo sobrescreve o número com o do novo ponto", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    const number = await screen.findByLabelText("Número");
    await userEvent.clear(number);
    await userEvent.type(number, "118");
    await userEvent.click(screen.getByRole("button", { name: "arrastar-pino" }));
    await waitFor(() => expect(screen.getByLabelText("Número")).toHaveValue("77"));
    expect(screen.getByText("Rua do Mapa, 77")).toBeInTheDocument();
  });

  it("não encontrado: orienta; tocar no mapa marca o ponto e o texto digitado vale como rua", async () => {
    mockRequestApis();
    searchAddresses.mockResolvedValue([]);
    const input = await openPage();
    await userEvent.type(input, "Sítio Boa Vista");
    expect(await screen.findByText("Não achamos esse endereço. Tente incluir o bairro ou marque no mapa.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "tocar-mapa" }));
    expect(await screen.findByText("Endereço marcado")).toBeInTheDocument();
    expect(await screen.findByText("Derby, Sobral - CE")).toBeInTheDocument();
    expect(screen.getByText("Sítio Boa Vista")).toBeInTheDocument();
    expect(screen.getByLabelText("Número")).toHaveValue("");
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({ toAddress: "Sítio Boa Vista - Derby, Sobral - CE", toLatitude: -3.75, toLongitude: -40.39 });
  });

  it("tocar no mapa sem digitar: endereço do ponto; com tudo marcado o toque não move nada e destaca a dica (arrastar ou adicionar parada)", async () => {
    mockRequestApis();
    await openPage();
    expect(screen.getByTestId("dica-do-mapa")).toHaveTextContent("Toque no mapa para marcar o destino");
    await userEvent.click(screen.getByRole("button", { name: "tocar-mapa" }));
    expect(await screen.findByText("Rua do Mapa, 77")).toBeInTheDocument();
    const hint = screen.getByTestId("dica-do-mapa");
    expect(hint).toHaveTextContent("Arraste o pino para mudar o lugar. Para marcar outro ponto, adicione outra parada.");
    expect(hint).toHaveAttribute("data-forte", "nao");
    await userEvent.click(screen.getByRole("button", { name: "tocar-mapa" }));
    expect(screen.getByTestId("dica-do-mapa")).toHaveAttribute("data-forte", "sim");
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.75,-40.39");
    // sem endereço do Google para o ponto, ainda assim fica marcado (e nunca sem coordenadas)
    describePoint.mockResolvedValue(null);
    await userEvent.click(screen.getByRole("button", { name: "arrastar-pino" }));
    await waitFor(() => expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.72,-40.37"));
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({ toLatitude: -3.72, toLongitude: -40.37 });
  });

  it("últimos destinos: ao focar o campo vazio, um toque preenche endereço, bairro, referência e destinatário", async () => {
    mockRequestApis(ORIGIN_RAW, [
      deliveryRaw({
        id: 90,
        status: "COMPLETED",
        stops: [{ address: "Rua Padre Fialho, 78", latitude: -3.69, longitude: -40.34, neighborhood: "Derby", referencePoint: "portão azul", recipientName: "Dona Ana", recipientPhone: "88999990000" }],
      }),
    ]);
    const input = await openPage();
    await waitFor(() => expect(apiGet.mock.calls.some((c) => c[0] === "/api/deliveries")).toBe(true));
    await userEvent.click(input);
    const recent = await screen.findByRole("option", { name: /Rua Padre Fialho, 78/ });
    expect(screen.getByText("Últimos destinos")).toBeInTheDocument();
    await userEvent.click(recent);
    expect(await screen.findByText("Endereço marcado")).toBeInTheDocument();
    expect(screen.getByLabelText("Número")).toHaveValue("78");
    expect(searchAddresses).not.toHaveBeenCalled();
    expect(screen.getByText("Bairro Derby · portão azul · Para Dona Ana · (88) 99999-0000")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({
      toLatitude: -3.69,
      recipientName: "Dona Ana",
      recipientPhone: "88999990000",
      stops: [{ address: "Rua Padre Fialho, 78", neighborhood: "Derby", referencePoint: "portão azul" }],
    });
    // o destino usado agora fica guardado neste aparelho
    expect(localStorage.getItem("sp-recent-destinations:store-uuid")).toContain("Rua Padre Fialho, 78");
  });

  it("sugestão sem número: o campo Número vem vazio e o que a loja digitar entra no endereço, sem mover o ponto", async () => {
    mockRequestApis();
    searchAddresses.mockResolvedValue([{ placeId: "p3", main: "Rua Cel. Diogo Gomes", secondary: "Centro, Sobral - CE" }]);
    const input = await openPage();
    await userEvent.type(input, "Diogo Gomes");
    await userEvent.click(await screen.findByRole("option", { name: /Rua Cel\. Diogo Gomes/ }));
    const number = await screen.findByLabelText("Número");
    expect(number).toHaveValue("");
    await userEvent.type(number, "45");
    expect(await screen.findByText("Rua Cel. Diogo Gomes, 45")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(createBody()).toMatchObject({ toAddress: "Rua Cel. Diogo Gomes, 45 - Centro, Sobral - CE", toLatitude: -3.7, toLongitude: -40.35 });
  });

  it("'Trocar endereço' volta para a busca, tira o pino e o envio volta a pedir o endereço", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: READY });
    await userEvent.click(screen.getByRole("button", { name: "Trocar endereço" }));
    const again = await screen.findByLabelText("Para onde vai?");
    expect(again).toHaveFocus();
    expect(again).toHaveValue("");
    expect(screen.getByTestId("pinos")).toHaveTextContent("");
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy" }));
    expect(await screen.findByText("Falta dizer para onde vai a entrega.")).toBeInTheDocument();
    expect(createBody()).toBeUndefined();
  });

  it("segunda parada sem endereço: o botão diz qual parada falta e não envia", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: READY });
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Chamar motoboy" }));
    expect(await screen.findByText("Falta o endereço da nova entrega.")).toBeInTheDocument();
    expect(document.getElementById("sp-stop-1-address")).toHaveFocus();
    expect(createBody()).toBeUndefined();
  });

  it("várias paradas: os cartões são reordenados pela ROTA (com aviso); cartão, pino, frete e pedido com o mesmo número", async () => {
    mockRequestApis();
    await pickFlores(await openPage()); // digitada primeiro: Flores, 10
    await screen.findByRole("button", { name: READY });
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    await userEvent.type(within(screen.getByRole("region", { name: "Nova entrega" })).getByLabelText("Endereço"), "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 250/ }));
    const submit = await screen.findByRole("button", { name: READY });
    // a rota (falsa) devolve a ordem invertida: a digitada por último vira a Entrega 1
    expect(screen.getByRole("status")).toHaveTextContent("Reordenamos as entregas pela melhor rota");
    expect(within(screen.getByRole("region", { name: "Entrega 1" })).getByText("Rua das Flores, 250")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Entrega 2" })).getByText("Rua das Flores, 10")).toBeInTheDocument();
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.68,-40.33 2@-3.71,-40.36");
    expect(screen.queryByText(/entrega da rota/)).not.toBeInTheDocument();
    // reordenar os cartões não recalcula a rota nem o frete
    expect(computeRoute).toHaveBeenCalledTimes(2);
    await userEvent.click(submit);
    await screen.findByText("tela-minhas-entregas");
    const body = createBody() as { toAddress: string; stops: Array<{ address: string; plannedOrder: number }> };
    expect(body.stops.map((x) => [x.plannedOrder, x.address])).toEqual([
      [1, "Rua das Flores, 250 - Junco, Sobral - CE"],
      [2, "Rua das Flores, 10 - Centro, Sobral - CE"],
    ]);
    expect(body.toAddress).toBe("Rua das Flores, 10 - Centro, Sobral - CE");
    // o frete foi simulado nessa mesma ordem
    const sim = simulations().at(-1) as { toAddress: string; stops: Array<{ address: string }> };
    expect(sim.stops.map((x) => x.address)).toEqual(body.stops.map((x) => x.address));
    expect(sim.toAddress).toBe(body.toAddress);
  }, 30_000);

  it("várias paradas: arrastar um pino recalcula a ordem, e cartão e pino continuam com o mesmo número", async () => {
    mockRequestApis();
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: READY });
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    await userEvent.type(within(screen.getByRole("region", { name: "Nova entrega" })).getByLabelText("Endereço"), "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 250/ }));
    await screen.findByRole("button", { name: READY });
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.68,-40.33 2@-3.71,-40.36");
    // arrasta o pino 1 (Flores, 250): rota recalculada (a falsa inverte de novo) e os cartões acompanham
    await userEvent.click(screen.getByRole("button", { name: "arrastar-pino" }));
    await waitFor(() => expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.71,-40.36 2@-3.72,-40.37"));
    expect(computeRoute).toHaveBeenCalledTimes(3);
    expect(within(screen.getByRole("region", { name: "Entrega 1" })).getByText("Rua das Flores, 10")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Entrega 2" })).getByText("Rua do Mapa, 77")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    const body = createBody() as { stops: Array<{ latitude: number; plannedOrder: number }> };
    expect(body.stops.map((x) => [x.plannedOrder, x.latitude])).toEqual([[1, -3.71], [2, -3.72]]);
  }, 30_000);

  it("rascunho: recarregar a página não perde paradas, número nem detalhes; 'Limpar' e o envio apagam", async () => {
    mockRequestApis();
    const first = await openPage();
    expect(screen.queryByRole("button", { name: "Limpar" })).not.toBeInTheDocument();
    await pickFlores(first);
    await screen.findByRole("button", { name: READY });
    await userEvent.clear(screen.getByLabelText("Número"));
    await userEvent.type(screen.getByLabelText("Número"), "10B");
    await userEvent.click(screen.getByRole("button", { name: /detalhes/ }));
    await userEvent.type(screen.getByLabelText("Quem recebe"), "Dona Maria");
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    expect(sessionStorage.getItem("sp-request-draft:store-uuid")).toContain("Dona Maria");

    // "recarrega": desmonta e abre de novo
    cleanup();
    renderAt("/loja/pedir-entrega", <StoreRequestPage />, <Route path="/loja/entregas" element={<div>tela-minhas-entregas</div>} />);
    const restored = await screen.findByRole("region", { name: "Entrega 1" });
    expect(within(restored).getByLabelText("Número")).toHaveValue("10B");
    expect(within(restored).getByLabelText("Quem recebe")).toHaveValue("Dona Maria");
    expect(screen.getByRole("region", { name: "Nova entrega" })).toBeInTheDocument();
    expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.71,-40.36");

    await userEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(await screen.findByLabelText("Para onde vai?")).toHaveValue("");
    expect(screen.queryByRole("region", { name: "Nova entrega" })).not.toBeInTheDocument();
    expect(sessionStorage.getItem("sp-request-draft:store-uuid")).toBeNull();

    // pedido enviado: o rascunho some
    await pickFlores(screen.getByLabelText("Para onde vai?"));
    expect(sessionStorage.getItem("sp-request-draft:store-uuid")).toContain("Rua das Flores");
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    await screen.findByText("tela-minhas-entregas");
    expect(sessionStorage.getItem("sp-request-draft:store-uuid")).toBeNull();
  }, 30_000);

  it("rascunho de outra loja ou estragado é ignorado", async () => {
    mockRequestApis();
    sessionStorage.setItem("sp-request-draft:outra-loja", JSON.stringify({ stops: [{ key: "x", address: "Rua Alheia, 1", latitude: -3.7, longitude: -40.3 }] }));
    sessionStorage.setItem("sp-request-draft:store-uuid", "{não é json");
    expect(await openPage()).toHaveValue("");
    expect(screen.getByTestId("pinos")).toHaveTextContent("");
  });

  it("destino colado na loja é recusado com explicação", async () => {
    mockRequestApis();
    resolveSuggestion.mockResolvedValue({ address: "Av. Dom José, 110 - Centro, Sobral - CE", latitude: -3.6862, longitude: -40.3498, neighborhood: "Centro", street: "Av. Dom José", hasNumber: true, number: "110" });
    await pickFlores(await openPage());
    expect(await screen.findByText(/A entrega precisa ser a pelo menos 200 m\./)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy" }));
    expect(screen.getByRole("button", { name: "Trocar endereço" })).toHaveFocus();
    expect(createBody()).toBeUndefined();
  });

  it("servidor planeja a rota: o navegador não calcula rota; cartões, pinos, frete e pedido seguem a ordem e a distância do servidor", async () => {
    mockRequestApis();
    apiPost.mockImplementation((url: string, body: { stops?: unknown[]; distanceKm?: number }) => {
      if (url === "/api/deliveries/simulate-freight") {
        const n = body.stops?.length ?? 1;
        return Promise.resolve({ data: { distanceKm: 6.4, durationMin: 17, plannedOrder: Array.from({ length: n }, (_, i) => n - 1 - i), routePolyline: [[-3.68, -40.34], [-3.7, -40.35]], motorcycle: { totalShippingFee: 12 } } });
      }
      if (url === "/api/deliveries") return Promise.resolve({ data: { id: 502 } });
      return Promise.reject(httpError(404));
    });
    await pickFlores(await openPage());
    await screen.findByRole("button", { name: "Chamar motoboy — R$ 12,00" });
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    await userEvent.type(within(screen.getByRole("region", { name: "Nova entrega" })).getByLabelText("Endereço"), "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 250/ }));
    await waitFor(() => expect(screen.getByTestId("pinos")).toHaveTextContent("1@-3.68,-40.33 2@-3.71,-40.36"));
    expect(computeRoute).not.toHaveBeenCalled();
    expect(screen.getByText(/6,4 km · cerca de 17 min · 2 paradas/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy — R$ 12,00" }));
    await screen.findByText("tela-minhas-entregas");
    const body = createBody() as { distanceKm: number; stops: Array<{ address: string; plannedOrder: number }> };
    expect(body.distanceKm).toBe(6.4);
    expect(body.stops.map((x) => [x.plannedOrder, x.address])).toEqual([
      [1, "Rua das Flores, 250 - Junco, Sobral - CE"],
      [2, "Rua das Flores, 10 - Centro, Sobral - CE"],
    ]);
  }, 30_000);

  it("parada recusada pela cotação do servidor: o erro aparece no cartão dela e o botão leva até lá", async () => {
    mockRequestApis();
    apiPost.mockImplementation((url: string) =>
      url === "/api/deliveries/simulate-freight"
        ? Promise.resolve({ data: { stopErrors: [{ index: 0, message: "Esta entrega fica a 90 m da loja. O mínimo é 200 m." }] } })
        : Promise.reject(httpError(404)),
    );
    await pickFlores(await openPage());
    expect((await screen.findAllByText("Esta entrega fica a 90 m da loja. O mínimo é 200 m.")).length).toBeGreaterThan(0);
    expect(document.querySelector(".sp-stop .sp-hint-error, .sp-stop [role='alert']")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy" }));
    expect(screen.getByRole("button", { name: "Trocar endereço" })).toHaveFocus();
    expect(createBody()).toBeUndefined();
  });

  it("paradas demais (erro sem parada): aparece como erro geral do frete e não deixa pedir", async () => {
    mockRequestApis();
    apiPost.mockImplementation((url: string) =>
      url === "/api/deliveries/simulate-freight"
        ? Promise.resolve({ data: { distanceKm: 3, plannedOrder: [0], motorcycle: { totalShippingFee: 9 }, stopErrors: [{ index: null, code: "TOO_MANY_STOPS", message: "No máximo 8 paradas por entrega. Divida em duas entregas." }] } })
        : Promise.reject(httpError(404)),
    );
    await pickFlores(await openPage());
    expect((await screen.findAllByText("No máximo 8 paradas por entrega. Divida em duas entregas.")).length).toBeGreaterThan(0);
    expect(document.querySelector(".sp-stop .sp-hint-error, .sp-stop [role='alert']")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Chamar motoboy" }));
    expect(createBody()).toBeUndefined();
  });

  it("distância mínima vem da configuração; com várias paradas não há recusa por parada (o backend confere o total)", async () => {
    mockRequestApis();
    const base = apiGet.getMockImplementation() as (url: string) => Promise<unknown>;
    apiGet.mockImplementation((url: string) =>
      url === "/api/site-configuration/active" ? Promise.resolve({ data: { minOrderDistanceMeters: 500 } }) : base(url),
    );
    // ~330 m da loja: passaria com 200, mas a configuração pede 500
    resolveSuggestion.mockImplementation((sug: { placeId: string }) =>
      Promise.resolve(sug.placeId === "p1"
        ? { address: "Av. Dom José, 400 - Centro, Sobral - CE", latitude: -3.689, longitude: -40.3498, neighborhood: "Centro", street: "Av. Dom José", hasNumber: true, number: "400" }
        : RESOLVED[sug.placeId]),
    );
    await pickFlores(await openPage());
    expect(await screen.findByText(/A entrega precisa ser a pelo menos 500 m\./)).toBeInTheDocument();
    // com outra parada, a parada perto da loja deixa de ser recusada e o frete sai
    await userEvent.click(screen.getByRole("button", { name: /Adicionar outra parada/ }));
    expect(screen.queryByText(/A entrega precisa ser a pelo menos/)).not.toBeInTheDocument();
    await userEvent.type(within(screen.getByRole("region", { name: "Nova entrega" })).getByLabelText("Endereço"), "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 250/ }));
    expect(await screen.findByRole("button", { name: READY })).toBeInTheDocument();
    expect(screen.queryByText(/A entrega precisa ser a pelo menos/)).not.toBeInTheDocument();
  });

  it("limite de paradas vem da configuração: no máximo, o botão de adicionar trava e explica", async () => {
    mockRequestApis();
    const base = apiGet.getMockImplementation() as (url: string) => Promise<unknown>;
    apiGet.mockImplementation((url: string) =>
      url === "/api/site-configuration/active" ? Promise.resolve({ data: { storeMaxStops: 2 } }) : base(url),
    );
    await pickFlores(await openPage());
    const add = await screen.findByRole("button", { name: /Adicionar outra parada/ });
    expect(add).toBeEnabled();
    expect(screen.queryByTestId("sp-stops-limit")).not.toBeInTheDocument();
    await userEvent.click(add);
    await waitFor(() => expect(screen.getByRole("button", { name: /Adicionar outra parada/ })).toBeDisabled());
    expect(screen.getByTestId("sp-stops-limit")).toHaveTextContent("Máximo de 2 paradas por entrega. Para mais, peça outra entrega.");
  });

  it("distância mínima zero na configuração desliga o aviso", async () => {
    mockRequestApis();
    const base = apiGet.getMockImplementation() as (url: string) => Promise<unknown>;
    apiGet.mockImplementation((url: string) =>
      url === "/api/site-configuration/active" ? Promise.resolve({ data: { minOrderDistanceMeters: 0 } }) : base(url),
    );
    resolveSuggestion.mockResolvedValue({ address: "Av. Dom José, 110 - Centro, Sobral - CE", latitude: -3.6862, longitude: -40.3498, neighborhood: "Centro", street: "Av. Dom José", hasNumber: true, number: "110" });
    await pickFlores(await openPage());
    expect(await screen.findByRole("button", { name: READY })).toBeInTheDocument();
    expect(screen.queryByText(/A entrega precisa ser a pelo menos/)).not.toBeInTheDocument();
  });

  it("loja bloqueada (inadimplente): avisa, oferece pagar e não envia de novo", async () => {
    mockRequestApis();
    apiPost.mockImplementation((url: string) => {
      if (url === "/api/deliveries/simulate-freight") return Promise.resolve({ data: { distanceKm: 3.2, motorcycle: { totalShippingFee: 8.5 } } });
      return Promise.reject(httpError(409, { error: "STORE_BLOCKED_UNPAID", message: "Há entregas sem pagamento há mais de 48 horas." }));
    });
    await pickFlores(await openPage());
    await userEvent.click(await screen.findByRole("button", { name: READY }));
    expect(await screen.findByRole("button", { name: "Pagar agora" })).toBeInTheDocument();
    const calls = apiPost.mock.calls.filter((c) => c[0] === "/api/deliveries").length;
    await userEvent.click(screen.getByRole("button", { name: /Chamar motoboy/ }));
    expect(screen.getByRole("button", { name: "Pagar agora" })).toHaveFocus();
    expect(apiPost.mock.calls.filter((c) => c[0] === "/api/deliveries").length).toBe(calls);
  });
});

describe("Tela 'Minhas entregas'", () => {
  it("lista em andamento e cancela com motivo escolhido em select", async () => {
    apiGet.mockImplementation((url: string) => {
      if (url === "/api/deliveries/my-active") return Promise.resolve({ data: [deliveryRaw({ id: 77 })] });
      return Promise.reject(httpError(404));
    });
    apiPatch.mockResolvedValue({ data: {} });
    renderAt("/loja/entregas", <StoreDeliveriesPage />);
    expect(await screen.findByText("Procurando motoboy…")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: /Cancelar entrega/ }));
    const dialogConfirm = screen.getAllByRole("button", { name: "Cancelar entrega" }).at(-1) as HTMLElement;
    expect(dialogConfirm).toBeDisabled(); // sem motivo não cancela
    await userEvent.selectOptions(screen.getByLabelText("Por que está cancelando?"), "Endereço errado");
    await userEvent.click(dialogConfirm);
    await waitFor(() =>
      expect(apiPatch).toHaveBeenCalledWith("/api/deliveries/77/cancel", null, { params: { reason: "Endereço errado" } }),
    );
  });

  it("entrega fechada com item voltando fica na lista; 'Recebi de volta' confirma no backend e ela sai", async () => {
    let returned = false;
    const back = deliveryRaw({ id: 88, status: "COMPLETED", deliveryOutcome: "NOT_DELIVERED", returnStatus: "PENDING", stops: [{ id: 1, stopOrder: 1, address: "Rua A, 10", status: "SKIPPED" }] });
    apiGet.mockImplementation((url: string) => {
      if (url === "/api/deliveries/my-active") return Promise.resolve({ data: returned ? [] : [back] });
      return Promise.reject(httpError(404));
    });
    apiPatch.mockImplementation(() => {
      returned = true;
      return Promise.resolve({ data: {} });
    });
    renderAt("/loja/entregas", <StoreDeliveriesPage />);
    expect(await screen.findByText("Aguardando devolução de 1 item")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Recebi de volta" }));
    await waitFor(() => expect(apiPatch).toHaveBeenCalledWith("/api/deliveries/88/return/confirm"));
    expect(await screen.findByText("Nenhuma entrega em andamento")).toBeInTheDocument();
  });

  it("sem entregas: convida a pedir", async () => {
    apiGet.mockResolvedValue({ data: [] });
    renderAt("/loja/entregas", <StoreDeliveriesPage />);
    expect(await screen.findByText("Nenhuma entrega em andamento")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pedir entrega" })).toBeInTheDocument();
  });

  it("'Ver no mapa' abre o mapa da entrega", async () => {
    apiGet.mockResolvedValue({ data: [deliveryRaw({ id: 77 })] });
    renderAt("/loja/entregas", <StoreDeliveriesPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Ver no mapa/ }));
    expect(screen.getByText("mapa-da-entrega-77")).toBeInTheDocument();
  });
});

describe("Tela 'Pagar'", () => {
  const OPEN = {
    totalAmount: 25.5,
    deliveryCount: 2,
    deliveries: [
      { id: 1, shippingFee: 10, toAddress: "Rua A, 1", neighborhood: "Centro" },
      { id: 2, shippingFee: 15.5, toAddress: "Rua B, 2" },
    ],
    pendingPayment: null,
  };
  const future = () => new Date(Date.now() + 20 * 60 * 1000).toISOString();
  const withPix = () => ({ ...OPEN, pendingPayment: { id: 9, amount: 25.5, status: "PENDING", pixQrCode: "00020126BR.GOV.BCB.PIX", expiresAt: future() } });

  it("em aberto: total, entregas incluídas e gera o Pix em um toque", async () => {
    apiGet.mockResolvedValueOnce({ data: OPEN });
    apiPost.mockResolvedValueOnce({ data: withPix() });
    renderAt("/loja/pagar", <StorePayPage />);
    expect(await screen.findByText("R$ 25,50")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Entregas incluídas" });
    expect(within(list).getByText("Rua A, 1")).toBeInTheDocument();
    expect(within(list).getByText("R$ 15,50")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Pagar R$ 25,50 com Pix" }));
    expect(apiPost).toHaveBeenCalledWith("/api/payments/my-open/generate-pix");
    expect(await screen.findByTestId("sp-pix-qr")).toBeInTheDocument();
    expect(screen.getByText(/Vale por mais/)).toBeInTheDocument();
  });

  it("copia o código Pix", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    apiGet.mockResolvedValueOnce({ data: withPix() });
    renderAt("/loja/pagar", <StorePayPage />);
    await user.click(await screen.findByRole("button", { name: /Copiar código Pix/ }));
    expect(writeText).toHaveBeenCalledWith("00020126BR.GOV.BCB.PIX");
    expect(await screen.findByRole("button", { name: /Código copiado!/ })).toBeInTheDocument();
  });

  it("Pix vencido: oferece gerar outro", async () => {
    apiGet.mockResolvedValueOnce({
      data: { ...OPEN, pendingPayment: { id: 9, amount: 25.5, status: "PENDING", pixQrCode: "000201", expiresAt: "2020-01-01T00:00:00Z" } },
    });
    renderAt("/loja/pagar", <StorePayPage />);
    expect(await screen.findByText(/O Pix anterior venceu/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar novo Pix" })).toBeInTheDocument();
    expect(screen.queryByTestId("sp-pix-qr")).not.toBeInTheDocument();
  });

  it("Inter fora do ar: mensagem amigável, sem texto técnico", async () => {
    apiGet.mockResolvedValueOnce({ data: OPEN });
    apiPost.mockRejectedValueOnce(httpError(500, { message: "java.net.SocketTimeoutException: Read timed out" }));
    renderAt("/loja/pagar", <StorePayPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Pagar R$ 25,50 com Pix" }));
    expect(await screen.findByText("Não foi possível gerar o Pix agora. Tente de novo em alguns minutos.")).toBeInTheDocument();
    expect(screen.queryByText(/SocketTimeout/)).not.toBeInTheDocument();
  });

  it("nada a pagar", async () => {
    apiGet.mockResolvedValueOnce({ data: { totalAmount: 0, deliveryCount: 0, deliveries: [], pendingPayment: null } });
    renderAt("/loja/pagar", <StorePayPage />);
    expect(await screen.findByText("Nada a pagar")).toBeInTheDocument();
  });

  it("endpoint ainda não publicado: aviso amigável com 'Tentar de novo'", async () => {
    apiGet.mockRejectedValueOnce(httpError(404));
    renderAt("/loja/pagar", <StorePayPage />);
    expect(await screen.findByText("Esta função ainda não está disponível. Tente de novo mais tarde.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
  });
});

describe("Tela 'Histórico'", () => {
  const page = (content: unknown[], totalPages = 1) => ({ data: { content, number: 0, totalPages, totalElements: content.length } });

  it("filtros são select, typeahead e datas de/até — nenhum texto livre", async () => {
    apiGet.mockResolvedValue(page([deliveryRaw({ status: "COMPLETED", courier: { id: "c-1", name: "João" } })]));
    renderAt("/loja/historico", <StoreHistoryPage />);
    await screen.findByText("1 entrega · R$ 8,50 em fretes de entregas concluídas");
    expect(screen.getByLabelText("De")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("Até")).toHaveAttribute("type", "date");
    expect(screen.getByLabelText("Situação").tagName).toBe("SELECT");
    expect(screen.getByLabelText("Motoboy")).toHaveAttribute("role", "combobox");
    expect(screen.getByLabelText("Bairro")).toHaveAttribute("role", "combobox");
    const filters = screen.getByRole("region", { name: "Filtros" });
    expect(within(filters).queryAllByRole("textbox")).toHaveLength(0);
  });

  it("cada filtro chega ao backend", async () => {
    apiGet.mockResolvedValue(page([deliveryRaw({ status: "COMPLETED", courier: { id: "c-1", name: "João" } })]));
    renderAt("/loja/historico", <StoreHistoryPage />);
    await screen.findByText(/1 entrega/);
    const lastParams = () => apiGet.mock.calls.filter((c) => c[1]?.params?.size === 20).at(-1)?.[1].params;

    expect(lastParams()).toMatchObject({ deliveryType: "DELIVERY", page: 0 });
    expect(lastParams().startDate).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00$/);
    expect(lastParams().endDate).toMatch(/^\d{4}-\d{2}-\d{2}T23:59:59$/);

    await userEvent.selectOptions(screen.getByLabelText("Situação"), "COMPLETED");
    await waitFor(() => expect(lastParams().status).toBe("COMPLETED"));

    await userEvent.type(screen.getByLabelText("Motoboy"), "j");
    await userEvent.click(await screen.findByRole("button", { name: "João" }));
    await waitFor(() => expect(lastParams().courier).toBe("c-1"));

    await userEvent.type(screen.getByLabelText("Bairro"), "cen");
    await userEvent.click(await screen.findByRole("button", { name: "Centro" }));
    await waitFor(() => expect(lastParams().neighborhood).toBe("Centro"));

    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(lastParams().status).toBeUndefined());
    expect(lastParams().courier).toBeUndefined();
    expect(lastParams().neighborhood).toBeUndefined();
  });

  it("período invertido avisa e não consulta", async () => {
    apiGet.mockResolvedValue(page([]));
    renderAt("/loja/historico", <StoreHistoryPage />);
    await screen.findByText("Nenhuma entrega encontrada");
    const before = apiGet.mock.calls.length;
    const from = screen.getByLabelText("De");
    await userEvent.clear(from);
    await userEvent.type(from, "2030-01-01");
    expect(await screen.findByText('A data "De" precisa ser antes da data "Até".')).toBeInTheDocument();
    const after = apiGet.mock.calls.filter((c) => c[1]?.params?.startDate === "2030-01-01T00:00:00").length;
    expect(after).toBe(0);
    expect(apiGet.mock.calls.length).toBeGreaterThanOrEqual(before);
  });

  it("'Carregar mais' pede a página seguinte", async () => {
    apiGet.mockImplementation((_url: string, config?: { params?: Record<string, unknown> }) => {
      if (config?.params?.size === 200) return Promise.resolve(page([]));
      const p = Number(config?.params?.page ?? 0);
      return Promise.resolve({ data: { content: [deliveryRaw({ id: 100 + p, status: "COMPLETED" })], number: p, totalPages: 2, totalElements: 2 } });
    });
    renderAt("/loja/historico", <StoreHistoryPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByLabelText("Entrega 101")).toBeInTheDocument();
    expect(screen.getByLabelText("Entrega 100")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });
});

describe("Tela 'Endereço da loja'", () => {
  const searchAddresses = places.searchAddresses as unknown as ReturnType<typeof vi.fn>;
  const resolveSuggestion = places.resolveSuggestion as unknown as ReturnType<typeof vi.fn>;
  const CITIES = [
    { id: 7, name: "Sobral", state: "Piauí", stateCode: "PI" },
    { id: 9, name: "Sobral", state: "Ceará", stateCode: "CE" },
  ];

  const mockApis = (addresses: unknown[]) => {
    apiGet.mockImplementation((url: string) => {
      if (url === "/api/addresses/me") return Promise.resolve({ data: addresses });
      if (url === "/api/cities/search") return Promise.resolve({ data: CITIES });
      return Promise.reject(httpError(404));
    });
    apiPost.mockResolvedValue({ data: {} });
    apiPut.mockResolvedValue({ data: {} });
    searchAddresses.mockResolvedValue([{ placeId: "p1", main: "Rua das Flores, 10", secondary: "Centro, Sobral - CE" }]);
    resolveSuggestion.mockResolvedValue({
      address: "Rua das Flores, 10 - Centro, Sobral - CE", latitude: -3.71, longitude: -40.36, neighborhood: "Centro",
      street: "Rua das Flores", hasNumber: true, number: "10", city: "Sobral", stateCode: "CE", zipCode: "62010-000",
    });
    (places.describePoint as unknown as ReturnType<typeof vi.fn>).mockImplementation((p: { lat: number; lng: number }) =>
      Promise.resolve({
        address: "Rua do Mapa, 77 - Derby, Sobral - CE", latitude: p.lat, longitude: p.lng, neighborhood: "Derby",
        street: "Rua do Mapa", hasNumber: true, number: "77", city: "Sobral", stateCode: "CE", zipCode: "62042-000",
      }),
    );
  };
  const open = () =>
    renderAt("/loja/endereco", <StoreAddressPage />, <Route path="/" element={<div>tela-inicio</div>} />);

  it("normaliza o endereço padrão do cadastro e acha a cidade pela UF (não pega homônima)", async () => {
    expect(normalizeStoreAddress([])).toBeNull();
    expect(normalizeStoreAddress(ORIGIN_RAW)).toMatchObject({ street: "Av. Dom José", number: "100", latitude: -3.6861, isDefault: true });
    mockApis([]);
    expect(await findCityId("sobral", "CE")).toBe(9);
    expect(await findCityId("Sobral", "SP")).toBeNull();
    expect(await findCityId("Sobral", "")).toBeNull(); // duas com o mesmo nome e sem UF: não arrisca
    expect(await findCityId("", "CE")).toBeNull();
  });

  it("loja nova: sem endereço não salva; escolhido na busca, grava como padrão (POST) com ponto e cidade", async () => {
    mockApis([]);
    open();
    const input = await screen.findByLabelText("Onde fica a loja?");
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText("Falta dizer onde fica a loja.")).toBeInTheDocument();
    await waitFor(() => expect(input).toHaveFocus());
    expect(apiPost).not.toHaveBeenCalled();

    await userEvent.type(input, "Rua das Flo");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 10/ }));
    expect(await screen.findByText("Loja marcada no mapa")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText("tela-inicio")).toBeInTheDocument();
    expect(apiPut).not.toHaveBeenCalled();
    expect(apiPost).toHaveBeenCalledWith("/api/addresses/me/default", {
      street: "Rua das Flores", number: "10", complement: "", neighborhood: "Centro", referencePoint: "",
      zipCode: "62010-000", latitude: -3.71, longitude: -40.36, cityId: 9, isDefault: true,
    });
  });

  it("loja com endereço: abre marcado com o mapa do endereço DA LOJA; corrigir o número grava o texto novo no mesmo ponto (PUT, sem consultar cidade)", async () => {
    mockApis(ORIGIN_RAW);
    open();
    expect(await screen.findByText("Loja marcada no mapa")).toBeInTheDocument();
    expect(screen.getByText("Av. Dom José, 100")).toBeInTheDocument();
    expect(screen.getByLabelText(/Mapa do endereço da loja/)).toBeInTheDocument();
    expect(screen.getByTestId("pinos")).toHaveTextContent("L@-3.6861,-40.3497");
    const number = screen.getByLabelText("Número");
    await userEvent.clear(number);
    await userEvent.type(number, "102");
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText("tela-inicio")).toBeInTheDocument();
    expect(apiGet.mock.calls.some((c) => c[0] === "/api/cities/search")).toBe(false);
    expect(apiPut).toHaveBeenCalledWith("/api/addresses/me/default", expect.objectContaining({
      street: "Av. Dom José", number: "102", neighborhood: "Centro", latitude: -3.6861, longitude: -40.3497, isDefault: true,
    }));
  });

  it("loja com endereço: pino arrastado muda o ponto e reescreve rua, número e bairro pelo do novo lugar", async () => {
    mockApis(ORIGIN_RAW);
    open();
    await screen.findByText("Loja marcada no mapa");
    await userEvent.click(screen.getByRole("button", { name: "arrastar-pino" }));
    expect(await screen.findByText("Rua do Mapa, 77")).toBeInTheDocument();
    expect(screen.getByLabelText("Bairro")).toHaveValue("Derby");
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText("tela-inicio")).toBeInTheDocument();
    expect(apiPut).toHaveBeenCalledWith("/api/addresses/me/default", expect.objectContaining({
      street: "Rua do Mapa", number: "77", neighborhood: "Derby", zipCode: "62042-000", latitude: -3.72, longitude: -40.37, cityId: 9,
    }));
  });

  it("bairro vazio ou cidade fora do cadastro: explica e não grava", async () => {
    mockApis([]);
    resolveSuggestion.mockResolvedValue({
      address: "Rua X, 1 - Cidade Nova - ZZ", latitude: -3.71, longitude: -40.36, neighborhood: "",
      street: "Rua X", hasNumber: true, number: "1", city: "Cidade Nova", stateCode: "ZZ", zipCode: "",
    });
    open();
    await userEvent.type(await screen.findByLabelText("Onde fica a loja?"), "Rua X");
    await userEvent.click(await screen.findByRole("option", { name: /Rua das Flores, 10/ }));
    await screen.findByText("Loja marcada no mapa");
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText("Falta o bairro.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Bairro"), "Centro");
    await userEvent.click(screen.getByRole("button", { name: /Salvar endereço/ }));
    expect(await screen.findByText(/Não achamos a cidade deste endereço/)).toBeInTheDocument();
    expect(apiPost).not.toHaveBeenCalled();
  });
});
