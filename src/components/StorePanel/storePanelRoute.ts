/**
 * Rota da loja até as paradas. A ORDEM das paradas não é a que a loja digitou: é a do
 * módulo comum (planOpenRoute — melhor rota aberta, a mesma regra do app; sem Google,
 * vizinho mais próximo como no backend). A distância que vai para o cálculo do frete
 * é a dessa mesma ordem. As telas dependem só desta função (os testes trocam por uma falsa).
 */
import { planOpenRoute, type MapPoint } from "../../services/maps/googleMaps";

export type RoutePoint = MapPoint;

export interface RouteResult {
  distanceKm: number;
  durationMin: number | null;
  /** Índices das paradas na ordem de visita (0 = primeira parada informada). */
  order: number[];
  /** Traçado da rota para desenhar no mapa. */
  path: RoutePoint[];
}

export async function computeRouteDistance(origin: RoutePoint, stops: RoutePoint[]): Promise<RouteResult> {
  if (typeof google === "undefined" || !google.maps?.DirectionsService) {
    throw new Error("Google Maps não carregado");
  }
  if (stops.length === 0) throw new Error("Sem destino");

  const plan = await planOpenRoute(origin, stops);
  if (plan.meters <= 0) throw new Error("Rota não encontrada");
  return {
    distanceKm: plan.meters / 1000,
    durationMin: plan.seconds > 0 ? Math.ceil(plan.seconds / 60) : null,
    order: plan.order,
    path: (plan.directions?.routes[0]?.overview_path ?? []).map((p) => ({ lat: p.lat(), lng: p.lng() })),
  };
}
