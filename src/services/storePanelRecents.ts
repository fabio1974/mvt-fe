/**
 * "Últimos destinos" da tela Pedir entrega: junta o que está guardado neste aparelho
 * com os destinos das entregas anteriores. Sem chamadas ao backend aqui.
 */
import type { StoreDelivery, StoreRecentDestination, StoreStopDraft } from "./storePanelTypes";

const text = (v: unknown): string => (typeof v === "string" ? v : "");
/** Coordenada válida: número finito e diferente de 0 (0,0 é "sem ponto" neste sistema). */
const point = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export const RECENTS_LIMIT = 6;

const recentKey = (address: string) =>
  address.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Junta listas de destinos sem repetir endereço (vale o primeiro que aparecer). */
export function mergeRecents(...lists: StoreRecentDestination[][]): StoreRecentDestination[] {
  const seen = new Set<string>();
  const out: StoreRecentDestination[] = [];
  for (const item of lists.flat()) {
    const key = recentKey(item.address);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= RECENTS_LIMIT) break;
  }
  return out;
}

/** Destinos das entregas anteriores (mais nova primeiro), só os que têm ponto no mapa. */
export function recentsFrom(deliveries: StoreDelivery[]): StoreRecentDestination[] {
  const sorted = [...deliveries].sort((a, b) => b.id - a.id);
  const all: StoreRecentDestination[] = [];
  sorted.forEach((d) => {
    d.stops.forEach((s) => {
      if (!s.address.trim() || s.latitude === null || s.longitude === null) return;
      all.push({
        address: s.address.trim(),
        latitude: s.latitude,
        longitude: s.longitude,
        neighborhood: s.neighborhood,
        referencePoint: s.referencePoint,
        recipientName: s.recipientName || (d.stops.length === 1 ? d.recipientName : ""),
        recipientPhone: s.recipientPhone || (d.stops.length === 1 ? d.recipientPhone : ""),
      });
    });
  });
  return mergeRecents(all);
}

const localRecentsKey = (clientId: string) => `sp-recent-destinations:${clientId}`;

/** Destinos guardados neste aparelho (têm referência e destinatário mesmo se o backend não devolver). */
export function readLocalRecents(clientId: string): StoreRecentDestination[] {
  try {
    const raw = JSON.parse(localStorage.getItem(localRecentsKey(clientId)) || "[]");
    return (Array.isArray(raw) ? raw : [])
      .map((r): Record<string, unknown> => (r !== null && typeof r === "object" ? r : {}))
      .map((r) => ({
        address: text(r.address),
        latitude: point(r.latitude),
        longitude: point(r.longitude),
        neighborhood: text(r.neighborhood),
        referencePoint: text(r.referencePoint),
        recipientName: text(r.recipientName),
        recipientPhone: text(r.recipientPhone),
      }))
      .filter((r) => r.address !== "" && r.latitude !== 0 && r.longitude !== 0);
  } catch {
    return [];
  }
}

/** Guarda os destinos de um pedido feito agora no topo dos "Últimos destinos". */
export function rememberDestinations(clientId: string, stops: StoreStopDraft[]): void {
  if (!clientId) return;
  const fresh: StoreRecentDestination[] = stops
    .filter((s) => typeof s.latitude === "number" && typeof s.longitude === "number" && s.latitude !== 0 && s.longitude !== 0)
    .map((s) => ({
    address: s.address.trim(),
    latitude: s.latitude as number,
    longitude: s.longitude as number,
    neighborhood: s.neighborhood.trim(),
    referencePoint: s.referencePoint.trim(),
    recipientName: s.recipientName.trim(),
    recipientPhone: s.recipientPhone.trim(),
  }));
  try {
    localStorage.setItem(localRecentsKey(clientId), JSON.stringify(mergeRecents(fresh, readLocalRecents(clientId))));
  } catch {
    /* sem espaço/privado: só não lembra */
  }
}
