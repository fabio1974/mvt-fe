/**
 * Google Maps: o que é COMUM às telas que usam mapa/endereço (cadastro de endereço
 * — AddressMapPicker —, assistente de corrida — DeliveryWizard — e painel da loja).
 *
 * Só chamadas ao Google, sem regra de tela: cada componente decide o que fazer com o
 * resultado (texto, estado, mensagens). Todas as funções supõem o script já carregado
 * (use `useGoogleMaps()` e espere `isLoaded`).
 */
import { useJsApiLoader } from "@react-google-maps/api";

// ---------------------------------------------------------------------------
// Carregamento
// ---------------------------------------------------------------------------

/** Bibliotecas pedidas ao Google. A MESMA referência em todo lugar: o carregador exige opções idênticas. */
export const GOOGLE_MAPS_LIBRARIES: ("places" | "geometry")[] = ["places", "geometry"];

/** Carrega o Google Maps com a chave do projeto (VITE_GOOGLE_MAPS_API_KEY). */
export function useGoogleMaps() {
  return useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "",
    libraries: GOOGLE_MAPS_LIBRARIES,
  });
}

// ---------------------------------------------------------------------------
// Endereço: componentes, geocodificação
// ---------------------------------------------------------------------------

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface AddressParts {
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  /** UF em duas letras (ex.: "CE"). */
  stateCode: string;
  zipCode: string;
}

/** Lê rua, número, bairro, cidade, UF e CEP dos componentes que o Google devolve. */
export function readAddressParts(components: google.maps.GeocoderAddressComponent[] | undefined): AddressParts {
  const get = (type: string) => components?.find((c) => c.types.includes(type))?.long_name || "";
  return {
    street: get("route"),
    number: get("street_number"),
    neighborhood: get("sublocality_level_1") || get("sublocality") || get("neighborhood"),
    city: get("locality") || get("administrative_area_level_2"),
    state: get("administrative_area_level_1"),
    stateCode: components?.find((c) => c.types.includes("administrative_area_level_1"))?.short_name || "",
    zipCode: get("postal_code"),
  };
}

/** Geocodificação reversa: melhor endereço para um ponto. null = o Google não soube dizer. */
export async function reverseGeocode(point: MapPoint): Promise<google.maps.GeocoderResult | null> {
  const response = await new google.maps.Geocoder().geocode({ location: { lat: point.lat, lng: point.lng } });
  return (response.results && response.results[0]) || null;
}

/** Geocodificação: melhor ponto para um endereço escrito. null = não achou. */
export async function geocodeAddress(
  address: string,
  options: Omit<google.maps.GeocoderRequest, "address" | "location"> = {},
): Promise<google.maps.GeocoderResult | null> {
  const response = await new google.maps.Geocoder().geocode({ address, ...options });
  return (response.results && response.results[0]) || null;
}

// ---------------------------------------------------------------------------
// Places: busca de endereços
// ---------------------------------------------------------------------------

/** Busca só no Brasil. */
export const PLACES_COUNTRY = "br";
/** Campos pedidos do lugar escolhido (os únicos cobrados). */
export const PLACE_FIELDS = ["formatted_address", "geometry", "address_components"];

export const placesReady = (): boolean =>
  typeof google !== "undefined" && !!google.maps?.places?.AutocompleteService;

/** Widget de autocompletar do Google preso a um campo de texto (lista desenhada pelo Google). */
export function createAddressAutocomplete(input: HTMLInputElement): google.maps.places.Autocomplete {
  return new google.maps.places.Autocomplete(input, {
    componentRestrictions: { country: PLACES_COUNTRY },
    fields: PLACE_FIELDS,
  });
}

export type PlacesSession = google.maps.places.AutocompleteSessionToken | null;

/** Sessão de busca: digitação + escolha contam como UMA consulta na cobrança do Google. */
export function newPlacesSession(): PlacesSession {
  return placesReady() && google.maps.places.AutocompleteSessionToken
    ? new google.maps.places.AutocompleteSessionToken()
    : null;
}

/** Sugestões para um texto (para quem desenha a própria lista). [] = nada encontrado. */
export function searchPlacePredictions(
  input: string,
  options: {
    /** Prefere esta região, mas aceita o resto do país. */
    bias?: google.maps.LatLngBoundsLiteral | null;
    /** Só esta região. */
    restriction?: google.maps.LatLngBoundsLiteral | null;
    session?: PlacesSession;
  } = {},
): Promise<google.maps.places.AutocompletePrediction[]> {
  if (!placesReady()) return Promise.reject(new Error("Google Maps não carregado"));
  const request: google.maps.places.AutocompletionRequest = {
    input,
    componentRestrictions: { country: PLACES_COUNTRY },
  };
  if (options.session) request.sessionToken = options.session;
  if (options.restriction) request.locationRestriction = options.restriction;
  else if (options.bias) request.locationBias = options.bias;
  return new Promise((resolve, reject) => {
    new google.maps.places.AutocompleteService().getPlacePredictions(request, (predictions, status) => {
      const S = google.maps.places.PlacesServiceStatus;
      if (status === S.OK && predictions) resolve(predictions);
      else if (status === S.ZERO_RESULTS) resolve([]);
      else reject(new Error(`Places: ${status}`));
    });
  });
}

let detailsHost: HTMLDivElement | null = null;

/** Detalhes (ponto no mapa e componentes) de uma sugestão escolhida. */
export function getPlaceDetails(placeId: string, session: PlacesSession = null): Promise<google.maps.places.PlaceResult> {
  if (!placesReady()) return Promise.reject(new Error("Google Maps não carregado"));
  detailsHost = detailsHost ?? document.createElement("div");
  const request: google.maps.places.PlaceDetailsRequest = { placeId, fields: PLACE_FIELDS };
  if (session) request.sessionToken = session;
  return new Promise((resolve, reject) => {
    new google.maps.places.PlacesService(detailsHost as HTMLDivElement).getDetails(request, (place, status) => {
      if (status !== google.maps.places.PlacesServiceStatus.OK || !place) reject(new Error(`Places details: ${status}`));
      else resolve(place);
    });
  });
}

// ---------------------------------------------------------------------------
// Rota
// ---------------------------------------------------------------------------

type RoutePlace = string | google.maps.LatLngLiteral;

/**
 * Rota de carro passando pelas paradas. null = o Google não achou rota.
 * @param optimize false (padrão) = paradas na ordem dada; true = o Google escolhe a melhor ordem das intermediárias.
 */
export function routeByCar(
  origin: RoutePlace,
  destination: RoutePlace,
  waypoints: google.maps.DirectionsWaypoint[],
  optimize = false,
): Promise<google.maps.DirectionsResult | null> {
  const directionsService = new google.maps.DirectionsService();
  return new Promise<google.maps.DirectionsResult | null>((resolve) => {
    directionsService.route(
      {
        origin,
        destination,
        waypoints,
        travelMode: google.maps.TravelMode.DRIVING,
        optimizeWaypoints: optimize,
      },
      (res, status) => {
        resolve(status === google.maps.DirectionsStatus.OK ? res : null);
      },
    );
  });
}

/** Soma distância (m) e tempo (s) de todos os trechos da rota. Sem rota = zeros. */
export function sumRouteLegs(result: google.maps.DirectionsResult | null): { meters: number; seconds: number } {
  let meters = 0;
  let seconds = 0;
  if (result?.routes[0]?.legs) {
    for (const leg of result.routes[0].legs) {
      meters += leg.distance?.value ?? 0;
      seconds += leg.duration?.value ?? 0;
    }
  }
  return { meters, seconds };
}

/** Decodifica o traçado compacto do Google ("encoded polyline") em pontos. Texto inválido = lista vazia. */
export function decodePolyline(encoded: string): MapPoint[] {
  const points: MapPoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) return null;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat === null || dLng === null) return [];
    lat += dLat;
    lng += dLng;
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

// ---------------------------------------------------------------------------
// Ordem das paradas (a mesma regra do app e do backend)
// ---------------------------------------------------------------------------

function haversineKm(a: MapPoint, b: MapPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Vizinho mais próximo: da origem, sempre a parada mais perto da anterior. Devolve os
 * índices na ordem de visita. É o PlannedRouteService.nearestNeighborOrder do backend.
 */
export function nearestNeighborOrder(origin: MapPoint, stops: MapPoint[]): number[] {
  const remaining = stops.map((_, i) => i);
  const order: number[] = [];
  let current = origin;
  while (remaining.length > 0) {
    let best = 0;
    for (let k = 1; k < remaining.length; k++) {
      if (haversineKm(current, stops[remaining[k]]) < haversineKm(current, stops[remaining[best]])) best = k;
    }
    const [next] = remaining.splice(best, 1);
    order.push(next);
    current = stops[next];
  }
  return order;
}

export interface OpenRoutePlan {
  /** Índices das paradas na ordem de visita. */
  order: number[];
  /** Rota do Google nessa ordem. null = o Google não achou rota (a ordem veio do vizinho mais próximo). */
  directions: google.maps.DirectionsResult | null;
  meters: number;
  seconds: number;
}

/**
 * Melhor rota ABERTA saindo da origem e passando por todas as paradas: testa cada parada
 * como última, deixa o Google ordenar as intermediárias e fica com a menor distância total.
 * É a mesma lógica do routeService.getOptimizedRoute do app. Se o Google falhar em tudo,
 * a ordem cai no vizinho mais próximo (o fallback do backend).
 */
export async function planOpenRoute(origin: MapPoint, stops: MapPoint[]): Promise<OpenRoutePlan> {
  if (stops.length === 0) return { order: [], directions: null, meters: 0, seconds: 0 };
  const candidates = await Promise.all(
    stops.map(async (destination, finalIdx): Promise<OpenRoutePlan | null> => {
      const others = stops.map((s, i) => ({ s, i })).filter((x) => x.i !== finalIdx);
      const directions = await routeByCar(
        origin,
        destination,
        others.map((x) => ({ location: x.s, stopover: true })),
        others.length > 1,
      );
      if (!directions) return null;
      const waypointOrder = directions.routes[0]?.waypoint_order ?? [];
      const middle = waypointOrder.length === others.length ? waypointOrder.map((pos) => others[pos].i) : others.map((x) => x.i);
      return { order: [...middle, finalIdx], directions, ...sumRouteLegs(directions) };
    }),
  );
  let best: OpenRoutePlan | null = null;
  for (const candidate of candidates) {
    if (candidate && candidate.meters > 0 && (!best || candidate.meters < best.meters)) best = candidate;
  }
  return best ?? { order: nearestNeighborOrder(origin, stops), directions: null, meters: 0, seconds: 0 };
}
