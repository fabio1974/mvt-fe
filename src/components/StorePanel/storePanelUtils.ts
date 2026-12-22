/**
 * Funções puras do painel da loja (sem React, sem rede): formatação, textos de
 * situação, linha do tempo e regras de tela. Tudo testável isoladamente.
 */
import { getUserRole } from "../../utils/auth";
import type {
  StoreStop,
  StoreDebtState,
  StoreDelivery,
  StoreDeliveryStatus,
  StoreHistoryFilters,
  StoreOpenSummary,
  StoreStopDraft,
} from "../../services/storePanelTypes";

// ---------------------------------------------------------------------------
// Perfil
// ---------------------------------------------------------------------------

/**
 * O painel novo vale SÓ para a loja. Teste estrito: exatamente "ROLE_CLIENT".
 * Qualquer outro valor (inclusive "CLIENT" sem prefixo, CUSTOMER, ADMIN...) fica
 * nas telas antigas.
 */
export const isStoreOwnerRole = (role: string | null | undefined): boolean => role === "ROLE_CLIENT";

export const isStoreOwner = (): boolean => isStoreOwnerRole(getUserRole());

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------

export const STORE_ROUTES = {
  home: "/",
  request: "/loja/pedir-entrega",
  deliveries: "/loja/entregas",
  pay: "/loja/pagar",
  history: "/loja/historico",
  address: "/loja/endereco",
} as const;

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** R$ 12,50 (espaço comum, para comparar em teste e copiar sem surpresa). */
export const formatMoney = (value: number | null | undefined): string =>
  brl.format(typeof value === "number" && Number.isFinite(value) ? value : 0).replace(/\u00a0/g, " ");

export const formatKm = (km: number | null | undefined): string =>
  typeof km === "number" && Number.isFinite(km) ? `${km.toFixed(1).replace(".", ",")} km` : "";

/** (88) 99999-9999 enquanto digita. */
export const formatPhone = (raw: string): string => {
  const digits = raw.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const parseDate = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const formatTime = (iso: string | null | undefined): string => {
  const d = parseDate(iso);
  return d ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
};

export const formatDateTime = (iso: string | null | undefined): string => {
  const d = parseDate(iso);
  return d
    ? d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "";
};

/** yyyy-MM-dd no fuso do navegador (valor de <input type="date">). */
export const toDateInput = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

/** Tira acentos e caixa para comparar texto digitado com opção. */
export const normalizeText = (v: string): string =>
  v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

// ---------------------------------------------------------------------------
// Situação da entrega
// ---------------------------------------------------------------------------

export const STATUS_LABEL: Record<StoreDeliveryStatus, string> = {
  PENDING: "Procurando motoboy",
  WAITING_PAYMENT: "Aguardando pagamento",
  ACCEPTED: "Motoboy a caminho da loja",
  IN_TRANSIT: "Saiu para entrega",
  COMPLETED: "Entregue",
  CANCELLED: "Cancelada",
};

/** Opções do filtro "Situação" do histórico. */
export const STATUS_FILTER_OPTIONS: Array<{ value: StoreDeliveryStatus | ""; label: string }> = [
  { value: "", label: "Todas" },
  { value: "COMPLETED", label: "Entregue" },
  { value: "CANCELLED", label: "Cancelada" },
  { value: "PENDING", label: "Procurando motoboy" },
  { value: "ACCEPTED", label: "Motoboy a caminho da loja" },
  { value: "IN_TRANSIT", label: "Saiu para entrega" },
];

export type StatusTone = "waiting" | "active" | "done" | "cancelled";

export const statusTone = (status: StoreDeliveryStatus): StatusTone =>
  status === "COMPLETED" ? "done" : status === "CANCELLED" ? "cancelled" : status === "PENDING" || status === "WAITING_PAYMENT" ? "waiting" : "active";

/**
 * Em que pé a entrega está. É a ÚNICA fonte do título e da etiqueta do cartão (antes o
 * título dizia "chegou na loja" e a etiqueta, "a caminho da loja").
 */
export type DeliveryPhase =
  | "PENDING"
  | "WAITING_PAYMENT"
  | "TO_STORE"
  | "AT_STORE"
  | "IN_TRANSIT"
  | "COMPLETED"
  | "PARTIALLY_DELIVERED"
  | "NOT_DELIVERED"
  | "CANCELLED";

export function deliveryPhase(d: Pick<StoreDelivery, "status" | "arrivedAt" | "deliveryOutcome">): DeliveryPhase {
  if (d.status === "ACCEPTED") return d.arrivedAt ? "AT_STORE" : "TO_STORE";
  if (d.status === "COMPLETED" && (d.deliveryOutcome === "NOT_DELIVERED" || d.deliveryOutcome === "PARTIALLY_DELIVERED")) {
    return d.deliveryOutcome;
  }
  return d.status;
}

const PHASE_LABEL: Record<DeliveryPhase, string> = {
  PENDING: STATUS_LABEL.PENDING,
  WAITING_PAYMENT: STATUS_LABEL.WAITING_PAYMENT,
  TO_STORE: STATUS_LABEL.ACCEPTED,
  AT_STORE: "Motoboy chegou na loja",
  IN_TRANSIT: STATUS_LABEL.IN_TRANSIT,
  COMPLETED: STATUS_LABEL.COMPLETED,
  PARTIALLY_DELIVERED: "Entregue em parte",
  NOT_DELIVERED: "Não entregue",
  CANCELLED: STATUS_LABEL.CANCELLED,
};

/** Etiqueta curta da entrega (cartões e lista do início). */
export function deliveryBadge(d: Pick<StoreDelivery, "status" | "arrivedAt" | "deliveryOutcome">): { label: string; tone: StatusTone } {
  const phase = deliveryPhase(d);
  const tone: StatusTone =
    phase === "NOT_DELIVERED" ? "cancelled" : phase === "PARTIALLY_DELIVERED" ? "waiting" : statusTone(d.status);
  return { label: PHASE_LABEL[phase], tone };
}

/** Frase principal do cartão de entrega em andamento (mesma fase da etiqueta, com o nome do motoboy). */
export function deliveryHeadline(d: StoreDelivery): string {
  const who = d.courier?.name ? d.courier.name.split(" ")[0] : "O motoboy";
  const phase = deliveryPhase(d);
  switch (phase) {
    case "PENDING":
      return "Procurando motoboy…";
    case "TO_STORE":
      return `${who} está indo buscar na loja`;
    case "AT_STORE":
      return `${who} chegou na loja`;
    case "IN_TRANSIT": {
      // Várias paradas: diz para qual delas o motoboy está indo (o número fixo da parada).
      const target = d.stops.length > 1 ? targetStopOf(d) : null;
      return target ? `${who} a caminho da Parada ${target.stopOrder}` : `${who} saiu para entregar`;
    }
    default:
      return PHASE_LABEL[phase];
  }
}

export interface TimelineStep {
  key: "created" | "accepted" | "picked" | "delivered";
  label: string;
  time: string;
  state: "done" | "current" | "todo";
}

/** Linha do tempo: Pedido feito → Motoboy aceitou → Coletou na loja → Entregue. */
export function buildTimeline(d: StoreDelivery): TimelineStep[] {
  const reached: Record<TimelineStep["key"], boolean> = {
    created: true,
    accepted: d.status === "ACCEPTED" || d.status === "IN_TRANSIT" || d.status === "COMPLETED" || !!d.acceptedAt,
    picked: d.status === "IN_TRANSIT" || d.status === "COMPLETED" || !!d.pickedUpAt,
    delivered: d.status === "COMPLETED",
  };
  const steps: Array<Omit<TimelineStep, "state">> = [
    { key: "created", label: "Pedido feito", time: formatTime(d.createdAt) },
    { key: "accepted", label: "Motoboy aceitou", time: formatTime(d.acceptedAt) },
    { key: "picked", label: "Coletou na loja", time: formatTime(d.pickedUpAt) },
    { key: "delivered", label: "Entregue", time: formatTime(d.completedAt) },
  ];
  const firstTodo = steps.findIndex((s) => !reached[s.key]);
  return steps.map((s, i) => ({
    ...s,
    time: reached[s.key] ? s.time : "",
    state: reached[s.key] ? "done" : i === firstTodo && d.status !== "CANCELLED" ? "current" : "todo",
  }));
}

/** A loja pode cancelar enquanto o motoboy não coletou. */
export const canCancel = (d: StoreDelivery): boolean => d.status === "PENDING" || d.status === "ACCEPTED";

/** Motivos de cancelamento (select; nada de texto livre). */
export const CANCEL_REASONS = [
  "O cliente desistiu do pedido",
  "Endereço errado",
  "Está demorando demais",
  "Pedi por engano",
  "Outro motivo",
] as const;

/** Motivos de "não entregue" que o motoboy informa (códigos do backend). */
export const SKIP_REASON_LABEL: Record<string, string> = {
  CLIENTE_AUSENTE: "Não tinha ninguém para receber",
  ENDERECO_NAO_ENCONTRADO: "Endereço não encontrado",
  CLIENTE_RECUSOU: "A pessoa recusou o pedido",
  CODIGO_NAO_INFORMADO: "Quem recebeu não informou o código",
  LOCAL_INSEGURO: "Local sem segurança para entregar",
  OUTRO: "Outro motivo",
};

export interface StoreStopOutcome {
  kind: "delivered" | "skipped";
  /** "Entregue às 14:32" / "Não entregue" */
  text: string;
  /** Motivo em português ("" quando o backend não informou). */
  reason: string;
  note: string;
}

/** Resultado de uma parada. null = ainda não aconteceu. */
export function stopOutcome(s: Pick<StoreStop, "status" | "completedAt" | "skipReason" | "skipReasonLabel" | "skipNote" | "skippedAt">): StoreStopOutcome | null {
  if (s.status === "COMPLETED") {
    const time = formatTime(s.completedAt);
    return { kind: "delivered", text: time ? `Entregue às ${time}` : "Entregue", reason: "", note: "" };
  }
  if (s.status === "SKIPPED") {
    const time = formatTime(s.skippedAt);
    return {
      kind: "skipped",
      text: time ? `Não entregue (${time})` : "Não entregue",
      reason: s.skipReasonLabel || SKIP_REASON_LABEL[s.skipReason] || "",
      note: s.skipNote.trim(),
    };
  }
  return null;
}

/** Paradas na ordem de visita: a do backend (visitOrder) quando todas têm; senão a ordem fixa (stopOrder). */
export function stopsInVisitOrder(d: Pick<StoreDelivery, "stops">): StoreStop[] {
  if (d.stops.length > 0 && d.stops.every((s) => s.visitOrder !== null)) {
    return [...d.stops].sort((a, b) => (a.visitOrder ?? 0) - (b.visitOrder ?? 0));
  }
  return d.stops;
}

/**
 * Parada para onde o motoboy está indo agora (só depois da coleta): a que ele escolheu em
 * "Ir para esta" (targetStopId), senão a primeira pendente na ordem de visita. null = não há.
 */
export function targetStopOf(d: Pick<StoreDelivery, "status" | "stops" | "targetStopId">): StoreStop | null {
  if (d.status !== "IN_TRANSIT") return null;
  const pending = stopsInVisitOrder(d).filter((s) => s.status === "PENDING");
  return pending.find((s) => s.id !== null && s.id === d.targetStopId) ?? pending[0] ?? null;
}

/** Quantas paradas já foram entregues / não entregues, do total. */
export function stopProgress(d: Pick<StoreDelivery, "stops">): { total: number; delivered: number; notDelivered: number } {
  return {
    total: d.stops.length,
    delivered: d.stops.filter((s) => s.status === "COMPLETED").length,
    notDelivered: d.stops.filter((s) => s.status === "SKIPPED").length,
  };
}

/** "2 de 3 entregues · 1 não entregue" ("" quando a entrega tem uma parada só). */
export function stopProgressText(d: Pick<StoreDelivery, "stops">): string {
  const p = stopProgress(d);
  if (p.total < 2) return "";
  const delivered = `${p.delivered} de ${p.total} entregues`;
  return p.notDelivered > 0 ? `${delivered} · ${p.notDelivered} ${p.notDelivered === 1 ? "não entregue" : "não entregues"}` : delivered;
}

/** "1 item" / "2 itens" que voltam para a loja (paradas não entregues; no mínimo 1). */
/** A loja ainda precisa dizer "recebi de volta"? */
export const returnOpen = (d: Pick<StoreDelivery, "returnStatus">): boolean =>
  d.returnStatus === "PENDING" || d.returnStatus === "RETURNED";

export function returnItemsText(d: Pick<StoreDelivery, "stops">): string {
  const n = Math.max(1, stopProgress(d).notDelivered);
  return n === 1 ? "1 item" : `${n} itens`;
}

export interface StoreDestination {
  /** id da parada (null no destino único antigo, sem paradas). */
  id: number | null;
  /** Número fixo da parada (o mesmo do pedido, do push e do app do motoboy). */
  number: number;
  address: string;
  neighborhood: string;
  referencePoint: string;
  recipientName: string;
  recipientPhone: string;
  done: boolean;
  pending: boolean;
  /** O motoboy está indo para esta agora. */
  target: boolean;
  outcome: StoreStopOutcome | null;
}

/** Destinos da entrega, na ordem de visita (paradas ou o destino único). */
export function destinationsOf(d: StoreDelivery): StoreDestination[] {
  if (d.stops.length > 0) {
    const target = d.stops.length > 1 ? targetStopOf(d) : null;
    return stopsInVisitOrder(d).map((s) => ({
      id: s.id,
      number: s.stopOrder,
      address: s.address,
      neighborhood: s.neighborhood,
      referencePoint: s.referencePoint,
      recipientName: s.recipientName,
      recipientPhone: s.recipientPhone,
      done: s.status === "COMPLETED",
      pending: s.status === "PENDING",
      target: target !== null && target === s,
      outcome: stopOutcome(s),
    }));
  }
  return [{
    id: null,
    number: 1,
    address: d.toAddress,
    neighborhood: "",
    referencePoint: "",
    recipientName: d.recipientName,
    recipientPhone: d.recipientPhone,
    done: d.status === "COMPLETED",
    pending: d.status !== "COMPLETED" && d.status !== "CANCELLED",
    target: false,
    outcome: null,
  }];
}

// ---------------------------------------------------------------------------
// WhatsApp (código do destinatário)
// ---------------------------------------------------------------------------

/**
 * Código que quem recebe diz ao motoboy. A entrega tem UM código, que vale para todas as paradas.
 * "" = não há código a mostrar (não exigido, ou o backend não mandou).
 */
export function deliveryCodeOf(d: StoreDelivery): string {
  if (d.deliveryCodeRequired === false) return "";
  // backend que ainda manda o código só nas paradas: todas têm o mesmo; vale o de uma pendente
  return d.deliveryCode || d.stops.find((s) => s.status === "PENDING" && s.deliveryCode)?.deliveryCode || "";
}

export function buildCodeMessage(d: StoreDelivery, trackingBaseUrl: string, code: string = deliveryCodeOf(d)): string {
  const lines = [
    "Olá! Seu pedido saiu para entrega.",
    `Código para receber: *${code}*`,
    "Informe este código ao motoboy na hora da entrega.",
  ];
  if (d.trackingToken && trackingBaseUrl) {
    lines.push(`Acompanhe a entrega: ${trackingBaseUrl.replace(/\/$/, "")}/rastreio/${d.trackingToken}`);
  }
  return lines.join("\n");
}

/** Link do WhatsApp: direto para o destinatário se houver telefone válido, senão abre a escolha de contato. */
export function buildWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, "");
  const text = encodeURIComponent(message);
  if (digits.length === 10 || digits.length === 11) return `https://wa.me/55${digits}?text=${text}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return `https://wa.me/${digits}?text=${text}`;
  return `https://wa.me/?text=${text}`;
}

// ---------------------------------------------------------------------------
// Quanto devo
// ---------------------------------------------------------------------------

export function deriveDebtState(summary: StoreOpenSummary, nowMs: number): StoreDebtState {
  const pix = summary.pendingPayment;
  if (pix) {
    const expiresMs = pix.expiresAt ? new Date(pix.expiresAt).getTime() : NaN;
    const expired = pix.expired || (Number.isFinite(expiresMs) && expiresMs <= nowMs);
    return expired ? "PIX_EXPIRED" : "PIX_PENDING";
  }
  return summary.totalAmount > 0 ? "OPEN" : "NOTHING";
}

/** "14 min 05 s" / "1 h 03 min" até o vencimento; "" se já venceu ou sem data. */
export function formatCountdown(expiresAt: string | null, nowMs: number): string {
  if (!expiresAt) return "";
  const ms = new Date(expiresAt).getTime() - nowMs;
  if (!Number.isFinite(ms) || ms <= 0) return "";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, "0")} min`;
  return `${m} min ${String(s).padStart(2, "0")} s`;
}

export const pluralEntregas = (n: number): string => (n === 1 ? "1 entrega" : `${n} entregas`);

// ---------------------------------------------------------------------------
// Formulário "Pedir entrega"
// ---------------------------------------------------------------------------

let stopSeq = 0;

export const emptyStop = (): StoreStopDraft => ({
  key: `stop-${Date.now()}-${++stopSeq}`,
  address: "",
  latitude: null,
  longitude: null,
  street: "",
  number: "",
  addressTail: "",
  neighborhood: "",
  referencePoint: "",
  notes: "",
  recipientName: "",
  recipientPhone: "",
});

/** Distância em metros entre dois pontos (haversine). */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Distância mínima de uma entrega, em metros, SÓ para quando a configuração do backend
 * (SiteConfiguration.minOrderDistanceMeters, lida em getMinOrderDistanceMeters) não puder
 * ser consultada. É o padrão do backend; o valor que vale é o da configuração.
 */
export const MIN_DISTANCE_FALLBACK_METERS = 200;

// ---------------------------------------------------------------------------
// Minhas entregas / Histórico
// ---------------------------------------------------------------------------

/** Quem acabou de ser aceito por um motoboy entre duas consultas (dispara o som). */
export function findNewlyAccepted(previous: StoreDelivery[], current: StoreDelivery[]): StoreDelivery[] {
  const before = new Map(previous.map((d) => [d.id, d.status]));
  return current.filter((d) => before.get(d.id) === "PENDING" && (d.status === "ACCEPTED" || d.status === "IN_TRANSIT"));
}

/** Dias que o histórico mostra ao abrir. */
export const HISTORY_DEFAULT_DAYS = 30;

export function defaultHistoryFilters(today: Date): StoreHistoryFilters {
  const from = new Date(today);
  from.setDate(from.getDate() - HISTORY_DEFAULT_DAYS);
  return { from: toDateInput(from), to: toDateInput(today), status: "", courierId: "", neighborhood: "" };
}

// ---------------------------------------------------------------------------
// Endereço
// ---------------------------------------------------------------------------

/** Tira o que não ajuda o lojista a ler: ", Brasil" e o CEP do fim. */
export function cleanAddress(formatted: string): string {
  return formatted
    .replace(/,?\s*Brasil\s*$/i, "")
    .replace(/,?\s*\d{5}-?\d{3}\s*$/, "")
    .trim();
}

/** Monta o endereço por extenso: "Rua A, 45 - Centro, Sobral - CE" (número e resto são opcionais). */
export function composeAddress(street: string, number: string, tail: string): string {
  const main = [street.trim(), number.trim()].filter(Boolean).join(", ");
  return [main, tail.trim()].filter(Boolean).join(" - ");
}

/** Separa "Rua A, 45" em rua e número (só quando o fim parece número de casa). */
export function splitStreetNumber(main: string): { street: string; number: string } {
  const m = main.match(/^(.*\S)\s*,\s*(\d[\w/-]*|s\/?n)$/i);
  return m ? { street: m[1], number: m[2] } : { street: main.trim(), number: "" };
}

/**
 * Campos de endereço do formulário a partir do que a busca/mapa devolveu. O mapa manda
 * no formulário: chamado ao escolher sugestão, tocar no mapa ou soltar o pino, e
 * sobrescreve rua, número e resto. (Editar o texto depois não mexe no ponto.)
 * @param typed texto que a loja digitou e a busca não achou: vale como rua.
 */
export function addressFieldsFrom(
  res: { address: string; street: string; number?: string; hasNumber: boolean },
  typed = "",
): { address: string; street: string; number: string; addressTail: string } {
  const split = splitAddress(res.address);
  const fromMain = splitStreetNumber(split.main);
  let street = res.street || fromMain.street;
  let number = res.hasNumber ? res.number ?? fromMain.number : "";
  let addressTail = split.secondary;
  if (res.street && res.address.startsWith(res.street)) {
    // corta "Rua X" e ", 123" do começo: o que sobra é bairro/cidade
    addressTail = res.address
      .slice(res.street.length)
      .replace(/^\s*,\s*(\d[\w/-]*|s\/?n)(?=\s*(-|,|$))/i, "")
      .replace(/^[\s,-]+/, "");
  }
  if (typed.trim()) {
    street = typed.trim();
    number = "";
  }
  return { address: composeAddress(street, number, addressTail), street, number, addressTail };
}

/** Primeira linha (rua e número) e resto (bairro, cidade) de um endereço por extenso. */
export function splitAddress(address: string): { main: string; secondary: string } {
  const cut = address.search(/\s-\s/);
  if (cut === -1) {
    const comma = address.indexOf(",", address.indexOf(",") + 1);
    return comma === -1 ? { main: address, secondary: "" } : { main: address.slice(0, comma), secondary: address.slice(comma + 1).trim() };
  }
  return { main: address.slice(0, cut), secondary: address.slice(cut + 3).trim() };
}
