/**
 * Busca de endereços do painel da loja. As chamadas ao Google ficam no módulo comum
 * (services/maps/googleMaps — o mesmo do AddressMapPicker e do DeliveryWizard); aqui
 * só entra o que é da loja: o formato enxuto que as telas usam, o viés para a cidade
 * da loja e a limpeza do endereço para leitura.
 *
 * As telas só enxergam as funções deste arquivo (os testes trocam por versões falsas).
 */
import {
  getPlaceDetails,
  readAddressParts,
  reverseGeocode,
  searchPlacePredictions,
  type MapPoint,
  type PlacesSession,
} from "../../services/maps/googleMaps";
import { cleanAddress } from "./storePanelUtils";

export { newPlacesSession, type PlacesSession } from "../../services/maps/googleMaps";
export type PlacePoint = MapPoint;

export interface AddressSuggestion {
  placeId: string;
  /** Rua e número (linha em destaque). */
  main: string;
  /** Bairro, cidade (linha de baixo). */
  secondary: string;
}

export interface ResolvedAddress {
  address: string;
  latitude: number;
  longitude: number;
  neighborhood: string;
  /** Nome da rua, quando o Google informou. */
  street: string;
  /** false = o endereço veio sem número (a tela pede o número). */
  hasNumber: boolean;
  /** Só quando vem do Google (o cadastro do endereço da loja usa). */
  number?: string;
  city?: string;
  stateCode?: string;
  zipCode?: string;
}

/** ~30 km em graus: caixa em volta da loja (a "região da loja"). */
const BIAS_DEGREES = 0.27;
/** Com menos que isto na região da loja, completa com endereços de fora (no fim da lista). */
const ENOUGH_LOCAL = 3;

const geocoderReady = (): boolean => typeof google !== "undefined" && !!google.maps?.Geocoder;

function toResolved(
  formatted: string,
  point: PlacePoint,
  components: google.maps.GeocoderAddressComponent[] | undefined,
): ResolvedAddress {
  const parts = readAddressParts(components);
  return {
    address: cleanAddress(formatted),
    latitude: point.lat,
    longitude: point.lng,
    neighborhood: parts.neighborhood,
    street: parts.street,
    hasNumber: parts.number !== "",
    // "123 - 129" (faixa que o Google chuta) vira "123", como no app
    number: parts.number.replace(/^(\d+)\s*-\s*\d+$/, "$1"),
    city: parts.city,
    stateCode: parts.stateCode,
    zipCode: parts.zipCode,
  };
}

/** Sugestões para o texto digitado, priorizando a região da loja. [] = nada encontrado. */
export async function searchAddresses(query: string, bias: PlacePoint | null, session: PlacesSession): Promise<AddressSuggestion[]> {
  const box = bias && {
    north: bias.lat + BIAS_DEGREES,
    south: bias.lat - BIAS_DEGREES,
    east: bias.lng + BIAS_DEGREES,
    west: bias.lng - BIAS_DEGREES,
  };
  const toSuggestion = (p: google.maps.places.AutocompletePrediction): AddressSuggestion => ({
    placeId: p.place_id,
    main: p.structured_formatting?.main_text || p.description,
    secondary: cleanAddress(p.structured_formatting?.secondary_text || ""),
  });
  if (!box) return (await searchPlacePredictions(query, { session })).map(toSuggestion);

  // 1º só a região da loja: rua homônima de outro estado não passa na frente.
  const local = (await searchPlacePredictions(query, { restriction: box, session }).catch(() => [])).map(toSuggestion);
  if (local.length >= ENOUGH_LOCAL) return local;
  // Poucos (ou nenhum) por perto: completa com o resto do país, sempre DEPOIS dos da região.
  const wide = (await searchPlacePredictions(query, { bias: box, session })).map(toSuggestion);
  const seen = new Set(local.map((s) => s.placeId));
  return [...local, ...wide.filter((s) => !seen.has(s.placeId))];
}

/** Ponto no mapa e bairro da sugestão escolhida. */
export async function resolveSuggestion(suggestion: AddressSuggestion, session: PlacesSession): Promise<ResolvedAddress> {
  const place = await getPlaceDetails(suggestion.placeId, session);
  const location = place.geometry?.location;
  if (!location) throw new Error("Places details: sem ponto no mapa");
  const fallback = [suggestion.main, suggestion.secondary].filter(Boolean).join(" - ");
  return toResolved(place.formatted_address || fallback, { lat: location.lat(), lng: location.lng() }, place.address_components);
}

/** Endereço de um ponto marcado no mapa. null = o Google não soube dizer. */
export async function describePoint(point: PlacePoint): Promise<ResolvedAddress | null> {
  if (!geocoderReady()) return null;
  try {
    const best = await reverseGeocode(point);
    // o ponto é o que a pessoa marcou, não o que o Google arredondou
    return best ? toResolved(best.formatted_address, point, best.address_components) : null;
  } catch {
    return null;
  }
}

