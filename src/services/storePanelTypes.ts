/**
 * Tipos do painel web da loja (ROLE_CLIENT).
 *
 * Tudo aqui é o formato JÁ NORMALIZADO que as telas usam. A tradução do que o
 * backend devolve para estes tipos fica em storePanelApi.ts — as telas nunca leem
 * a resposta crua.
 */

/** Endereço de onde a entrega sai (endereço cadastrado da loja). */
export interface StoreOrigin {
  address: string;
  latitude: number | null;
  longitude: number | null;
  city: string;
  state: string;
  neighborhood: string;
  /** false = loja sem endereço ou sem ponto no mapa: não pode pedir entrega. */
  hasCoordinates: boolean;
}

/** Endereço cadastrado da loja (o padrão), como o backend guarda. */
export interface StoreAddress {
  id: number | null;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  referencePoint: string;
  zipCode: string;
  latitude: number | null;
  longitude: number | null;
  cityId: number | null;
  city: string;
  /** UF em duas letras. */
  state: string;
  isDefault: boolean;
}

/** O que a tela "Endereço da loja" manda gravar. */
export interface StoreAddressInput {
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  referencePoint: string;
  zipCode: string;
  latitude: number;
  longitude: number;
  cityId: number;
}

/** Uma parada preenchida no formulário "Pedir entrega". */
export interface StoreStopDraft {
  /** chave local (não vai para o backend) */
  key: string;
  /** Endereço por extenso = rua + número + resto (montado por composeAddress). */
  address: string;
  /** O PONTO é a verdade de onde entregar: só muda arrastando o pino ou tocando no mapa. */
  latitude: number | null;
  longitude: number | null;
  /** Rua e número: texto livre da loja (o do Google muitas vezes não bate com o da casa). Editar não move o ponto. */
  street: string;
  number: string;
  /** Resto do endereço como veio da busca/mapa ("Centro, Sobral - CE"). */
  addressTail: string;
  neighborhood: string;
  referencePoint: string;
  notes: string;
  recipientName: string;
  recipientPhone: string;
}

/** Destino já usado pela loja: um toque preenche tudo de novo. */
export interface StoreRecentDestination {
  address: string;
  latitude: number;
  longitude: number;
  neighborhood: string;
  referencePoint: string;
  recipientName: string;
  recipientPhone: string;
}

export interface StoreFreightQuote {
  /** Valor do frete (moto), em reais. */
  total: number;
  distanceKm: number;
  durationMin: number | null;
  zoneName: string | null;
  /** Ajuste já descontado do total: com várias paradas a loja não paga mais que entregas separadas. null = sem ajuste. */
  capDiscount?: number | null;
  /**
   * Plano da rota calculado pelo SERVIDOR (ordem das paradas enviadas e traçado).
   * null = o backend ainda não planeja: a ordem e a distância vieram do navegador.
   */
  plan: { order: number[]; path: Array<{ lat: number; lng: number }> } | null;
}

/** Parada recusada pela cotação do servidor (ex.: colada na loja). `index` = posição na lista enviada. */
export interface StoreStopError {
  /** Posição da parada na lista da loja (base 0). null = erro do pedido inteiro (ex.: paradas demais). */
  index: number | null;
  message: string;
}

/** Cotação pronta para a tela: frete + ordem das paradas (índices da lista informada) + traçado. */
export interface StoreRouteQuote {
  quote: StoreFreightQuote;
  order: number[];
  path: Array<{ lat: number; lng: number }>;
}

export type StoreDeliveryStatus =
  | "PENDING"
  | "WAITING_PAYMENT"
  | "ACCEPTED"
  | "IN_TRANSIT"
  | "COMPLETED"
  | "CANCELLED";

export interface StoreStop {
  id: number | null;
  stopOrder: number;
  address: string;
  latitude: number | null;
  longitude: number | null;
  neighborhood: string;
  referencePoint: string;
  notes: string;
  recipientName: string;
  recipientPhone: string;
  /** PENDING | COMPLETED | SKIPPED (texto do backend) */
  status: string;
  completedAt: string | null;
  /** Não entregue: motivo (código do backend), observação do motoboy e horário. Vazio = backend não informou. */
  skipReason: string;
  /** Motivo já em português, quando o backend manda. */
  skipReasonLabel: string;
  skipNote: string;
  skippedAt: string | null;
  /** Posição na visita (1..N: resolvidas pelo horário, depois pendentes na ordem planejada). null = backend não informa. */
  visitOrder: number | null;
  /** Código próprio desta parada ("" = não há; vale o da entrega). */
  deliveryCode: string;
  /** false = esta parada não pede código. null = backend não informou. */
  deliveryCodeRequired: boolean | null;
}

export interface StoreCourier {
  id: string;
  name: string;
  phone: string;
}

export interface StoreDelivery {
  id: number;
  status: StoreDeliveryStatus;
  createdAt: string | null;
  acceptedAt: string | null;
  arrivedAt: string | null;
  pickedUpAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string;
  fromAddress: string;
  toAddress: string;
  recipientName: string;
  recipientPhone: string;
  shippingFee: number | null;
  /** Distância do FRETE (a planejada, cobrada). */
  distanceKm: number | null;
  /** Distância percorrida de fato, quando o backend informa e difere da do frete. */
  travelledKm: number | null;
  courier: StoreCourier | null;
  vehicleLabel: string;
  stops: StoreStop[];
  /** Código que o destinatário informa ao motoboy na entrega. */
  deliveryCode: string;
  /** false = esta entrega não pede código (não mostrar). null = backend não informou. */
  deliveryCodeRequired: boolean | null;
  trackingToken: string;
  /** PAID | PENDING | "" (texto do backend) */
  paymentStatus: string;
  /** NOT_DELIVERED = nada foi entregue; PARTIALLY_DELIVERED = parte das paradas; "" = normal. */
  deliveryOutcome: string;
  /** Taxa de devolução (já incluída no frete) quando alguma parada não foi entregue. null = não houve. */
  returnFee: number | null;
  /** Parada que o motoboy escolheu em "Ir para esta" (null = segue a ordem planejada). */
  targetStopId: number | null;
  /** Item não entregue voltando à loja: PENDING | RETURNED | CONFIRMED_BY_STORE | "" (não se aplica). */
  returnStatus: string;
  foodOrderId: number | null;
}

/** Entrega incluída no valor em aberto. */
export interface StoreOpenDelivery {
  id: number;
  completedAt: string | null;
  toAddress: string;
  neighborhood: string;
  courierName: string;
  shippingFee: number;
}

export interface StorePixPayment {
  id: number;
  amount: number;
  /** PENDING | PAID | EXPIRED | CANCELLED | FAILED ... */
  status: string;
  pixQrCode: string;
  pixQrCodeUrl: string;
  expiresAt: string | null;
  expired: boolean;
}

export interface StoreOpenSummary {
  /** Tudo que a loja deve agora (inclui o que já está num Pix pendente). */
  totalAmount: number;
  deliveryCount: number;
  deliveries: StoreOpenDelivery[];
  pendingPayment: StorePixPayment | null;
  /** Loja inadimplente: novos pedidos bloqueados. */
  blocked: boolean;
  blockedMessage: string;
}

/** Situação do "quanto devo", derivada do resumo. */
export type StoreDebtState =
  | "NOTHING"
  | "OPEN"
  | "PIX_PENDING"
  | "PIX_EXPIRED";

export interface StoreHistoryFilters {
  /** yyyy-MM-dd */
  from: string;
  /** yyyy-MM-dd */
  to: string;
  status: StoreDeliveryStatus | "";
  courierId: string;
  neighborhood: string;
}

export interface StoreHistoryPage {
  items: StoreDelivery[];
  page: number;
  totalPages: number;
  totalElements: number;
}

export interface StoreFilterOption {
  value: string;
  label: string;
}

export interface StoreHistoryFacets {
  couriers: StoreFilterOption[];
  neighborhoods: StoreFilterOption[];
}

/** O que a tela "Pedir entrega" reaproveita das entregas anteriores. */
export interface StoreRequestMemory {
  neighborhoods: StoreFilterOption[];
  recents: StoreRecentDestination[];
}
