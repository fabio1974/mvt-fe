/**
 * Rascunho do pedido de entrega (paradas, números, detalhes). Fica no sessionStorage,
 * por loja, para sobreviver a um recarregamento da página. Some ao pedir, ao tocar em
 * "Limpar" e quando a aba fecha.
 */
import type { StoreStopDraft } from "./storePanelTypes";

export interface StoreRequestDraft {
  stops: StoreStopDraft[];
  /** Paradas com "detalhes" abertos (por chave). */
  detailsOpen: Record<string, boolean>;
}

const draftKey = (clientId: string) => `sp-request-draft:${clientId}`;

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const coord = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function reviveStop(raw: unknown): StoreStopDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const key = text(r.key);
  if (!key) return null;
  const latitude = coord(r.latitude);
  const longitude = coord(r.longitude);
  const located = latitude !== null && longitude !== null;
  return {
    key,
    address: text(r.address),
    latitude: located ? latitude : null,
    longitude: located ? longitude : null,
    street: text(r.street),
    number: text(r.number),
    addressTail: text(r.addressTail),
    neighborhood: text(r.neighborhood),
    referencePoint: text(r.referencePoint),
    notes: text(r.notes),
    recipientName: text(r.recipientName),
    recipientPhone: text(r.recipientPhone),
  };
}

/** Uma parada tem algo que valha guardar? */
const stopHasContent = (s: StoreStopDraft): boolean =>
  [s.address, s.neighborhood, s.referencePoint, s.notes, s.recipientName, s.recipientPhone].some((v) => v.trim() !== "");

export const draftHasContent = (stops: StoreStopDraft[]): boolean => stops.length > 1 || stops.some(stopHasContent);

export function readRequestDraft(clientId: string): StoreRequestDraft | null {
  if (!clientId) return null;
  try {
    const raw = sessionStorage.getItem(draftKey(clientId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { stops?: unknown; detailsOpen?: unknown };
    if (!Array.isArray(parsed.stops)) return null;
    const stops = parsed.stops.map(reviveStop).filter((s): s is StoreStopDraft => s !== null);
    if (stops.length === 0 || new Set(stops.map((s) => s.key)).size !== stops.length) return null;
    const detailsOpen: Record<string, boolean> = {};
    if (parsed.detailsOpen && typeof parsed.detailsOpen === "object") {
      for (const [key, open] of Object.entries(parsed.detailsOpen as Record<string, unknown>)) {
        if (open === true && stops.some((s) => s.key === key)) detailsOpen[key] = true;
      }
    }
    return { stops, detailsOpen };
  } catch {
    return null;
  }
}

export function saveRequestDraft(clientId: string, draft: StoreRequestDraft): void {
  if (!clientId) return;
  try {
    if (draftHasContent(draft.stops)) sessionStorage.setItem(draftKey(clientId), JSON.stringify(draft));
    else sessionStorage.removeItem(draftKey(clientId));
  } catch {
    /* sem sessionStorage (modo privado cheio): o rascunho só não sobrevive ao recarregamento */
  }
}

export function clearRequestDraft(clientId: string): void {
  if (!clientId) return;
  try {
    sessionStorage.removeItem(draftKey(clientId));
  } catch {
    /* nada a limpar */
  }
}
