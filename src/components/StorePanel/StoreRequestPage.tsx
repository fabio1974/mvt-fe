import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useGoogleMaps } from "../../services/maps/googleMaps";
import { FiAlertTriangle, FiChevronDown, FiChevronUp, FiMapPin, FiPlus, FiRotateCcw, FiShuffle, FiTrash2 } from "react-icons/fi";
import { getUserId } from "../../utils/auth";
import { rememberDestinations } from "../../services/storePanelRecents";
import { clearRequestDraft, draftHasContent, readRequestDraft, saveRequestDraft } from "../../services/storePanelDraft";
import {
  buildStoreDeliveryPayload,
  createStoreDelivery,
  getMinOrderDistanceMeters,
  getStoreMaxStops,
  getMyOpen,
  getStoreOrigin,
  getStoreRequestMemory,
  hasCoords,
  quoteStoreFreight,
  StorePanelError,
  StoreStopsRejected,
  toStorePanelError,
} from "../../services/storePanelApi";
import type {
  StoreFreightQuote,
  StoreOrigin,
  StoreRecentDestination,
  StoreRequestMemory,
  StoreStopDraft,
} from "../../services/storePanelTypes";
import StoreLayout from "./StoreLayout";
import StoreAddressPicker from "./StoreAddressPicker";
import StoreTypeahead from "./StoreTypeahead";
import StoreMap, { type StoreMapPin } from "./StoreMap";
import StoreMapColumn from "./StoreMapColumn";
import { describePoint } from "./storePanelPlaces";
import type { PlacePoint, ResolvedAddress } from "./storePanelPlaces";
import { computeRouteDistance } from "./storePanelRoute";
import {
  addressFieldsFrom,
  composeAddress,
  distanceMeters,
  emptyStop,
  formatKm,
  formatMoney,
  formatPhone,
  MIN_DISTANCE_FALLBACK_METERS,
  STORE_ROUTES,
} from "./storePanelUtils";

type QuoteState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; quote: StoreFreightQuote; path: PlacePoint[] }
  | { status: "error"; message: string };

/** O que impede o envio agora, e onde pôr o cursor para resolver. */
interface Blocker {
  message: string;
  focusId?: string;
}

const PAY_LINK_ID = "sp-request-pay";
const RETRY_QUOTE_ID = "sp-request-retry-quote";

/** Só as coordenadas, na ordem dos cartões: é o que decide recalcular rota e frete. */
const coordsKey = (list: StoreStopDraft[]) => list.map((s) => `${s.latitude},${s.longitude}`).join("|");

/**
 * Pedir entrega em UMA tela: a origem é a loja (fixa), o lojista só diz para onde
 * vai. O frete aparece assim que o endereço tem ponto no mapa. O botão "Chamar
 * motoboy" está sempre à mão: se faltar algo, ele diz o que falta e leva ao campo —
 * e nunca envia sem coordenadas.
 *
 * Várias paradas: os cartões ficam SEMPRE na ordem da rota. Quando a cotação pede outra
 * ordem, os cartões são reordenados (com aviso), de modo que o número do cartão
 * ("Entrega 2"), o do pino e o da lista do frete são sempre o mesmo. Cartão ainda sem
 * ponto no mapa é "Nova entrega", sem número. A ordem, a distância e o frete vêm da
 * cotação do servidor; o navegador só planeja a rota enquanto o backend não faz isso.
 * O rascunho fica no sessionStorage da loja e sobrevive a um recarregamento.
 */
const StoreRequestPage: React.FC = () => {
  const navigate = useNavigate();
  const { isLoaded: mapsReady, loadError: mapsLoadError } = useGoogleMaps();

  const [origin, setOrigin] = useState<StoreOrigin | null>(null);
  const [originError, setOriginError] = useState<string | null>(null);
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);
  const [memory, setMemory] = useState<StoreRequestMemory>({ neighborhoods: [], recents: [] });
  const clientId = useMemo(() => getUserId() || "", []);
  const initialDraft = useMemo(() => readRequestDraft(clientId), [clientId]);
  const [stops, setStops] = useState<StoreStopDraft[]>(() => initialDraft?.stops ?? [emptyStop()]);
  const [detailsOpen, setDetailsOpen] = useState<Record<string, boolean>>(() => initialDraft?.detailsOpen ?? {});
  /** Os cartões acabaram de mudar de lugar para seguir a rota. */
  const [minDistance, setMinDistance] = useState(MIN_DISTANCE_FALLBACK_METERS);
  /** Máximo de paradas por entrega (configuração do servidor; 5 se não vier). */
  const [maxStops, setMaxStops] = useState(5);
  /** Paradas que a cotação do servidor recusou (por chave). */
  const [serverStopErrors, setServerStopErrors] = useState<Record<string, string>>({});
  const [reordered, setReordered] = useState(false);
  /** A loja tocou no mapa com tudo já marcado: destaca a dica do que fazer. */
  const [mapNudge, setMapNudge] = useState(false);
  const [quote, setQuote] = useState<QuoteState>({ status: "idle" });
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [attention, setAttention] = useState<string | null>(null);
  const [locating, setLocating] = useState<Record<string, boolean>>({});
  const quoteSeq = useRef(0);
  /** Coordenadas (na ordem dos cartões) para as quais o frete na tela já vale. */
  const settledRoute = useRef("");
  /** Pedido enviado: o rascunho não volta a ser gravado. */
  const sent = useRef(false);
  const locateSeq = useRef<Record<string, number>>({});
  /** Texto que a busca não achou, por parada: vira o endereço se a loja marcar no mapa. */
  const notFound = useRef<Record<string, string>>({});

  useEffect(() => {
    getStoreOrigin()
      .then(setOrigin)
      .catch((err) => setOriginError(toStorePanelError(err).message));
    getStoreRequestMemory(clientId).then(setMemory);
    getMinOrderDistanceMeters(MIN_DISTANCE_FALLBACK_METERS).then(setMinDistance);
    getStoreMaxStops(5).then(setMaxStops);
    // Loja bloqueada por falta de pagamento: avisa antes de preencher tudo.
    getMyOpen()
      .then((s) => {
        if (s.blocked) setBlockedMessage(s.blockedMessage || "Há entregas sem pagamento. Pague o Pix para voltar a pedir.");
      })
      .catch(() => {
        /* sem resumo, segue: o backend barra na hora de criar se for o caso */
      });
  }, [clientId]);

  // Rascunho: cada mudança vai para o sessionStorage (um recarregamento não perde o pedido).
  useEffect(() => {
    if (!sent.current) saveRequestDraft(clientId, { stops, detailsOpen });
  }, [clientId, stops, detailsOpen]);

  const originPoint: PlacePoint | null = useMemo(
    () => (origin && hasCoords(origin) ? { lat: origin.latitude as number, lng: origin.longitude as number } : null),
    [origin],
  );

  /**
   * Destino colado na loja: avisa antes de enviar, mas só com UMA parada. Com várias, o
   * mínimo vale para a entrega inteira e quem confere é o backend (na criação).
   * O mínimo vem da configuração (zero desliga).
   */
  const localStopErrors = useMemo(() => {
    const errors: Record<string, string> = {};
    if (!originPoint || stops.length !== 1 || minDistance <= 0) return errors;
    const [only] = stops;
    if (!hasCoords(only)) return errors;
    const meters = distanceMeters(originPoint, { lat: only.latitude as number, lng: only.longitude as number });
    if (meters < minDistance) {
      errors[only.key] = `Este lugar fica a ${Math.round(meters)} m da loja. A entrega precisa ser a pelo menos ${minDistance} m.`;
    }
    return errors;
  }, [stops, originPoint, minDistance]);

  const allLocated = stops.length > 0 && stops.every((s) => s.address.trim() !== "" && hasCoords(s));
  const hasStopErrors = Object.keys(localStopErrors).length > 0;
  const stopErrors = useMemo(() => ({ ...serverStopErrors, ...localStopErrors }), [serverStopErrors, localStopErrors]);
  const routeKey = allLocated && !hasStopErrors ? coordsKey(stops) : "";

  // Frete: recalcula sempre que os pontos mudam (e só com todos localizados).
  useEffect(() => {
    // Só os cartões mudaram de lugar (acabamos de reordenar): rota e frete na tela já são desta ordem.
    if (routeKey && routeKey === settledRoute.current) return;
    settledRoute.current = "";
    const seq = ++quoteSeq.current;
    setReordered(false);
    setServerStopErrors({});
    if (!routeKey || !origin || !originPoint) {
      setQuote({ status: "idle" });
      return;
    }
    setQuote({ status: "loading" });
    if (!mapsReady) return;
    const points = stops.map((s) => ({ lat: s.latitude as number, lng: s.longitude as number }));
    (async () => {
      try {
        // Ordem, distância e frete saem da MESMA cotação (a ordem é a que vai no pedido).
        const route = await quoteStoreFreight(origin, stops, () => computeRouteDistance(originPoint, points));
        const result = route.quote;
        const ordered = route.order.map((i) => stops[i]);
        if (seq !== quoteSeq.current) return;
        // Cartões na ordem da rota: cartão, pino e lista do frete com o mesmo número.
        const rank = new Map(ordered.map((s, pos) => [s.key, pos]));
        const moved = route.order.some((i, pos) => i !== pos);
        settledRoute.current = coordsKey(ordered);
        if (moved) {
          setStops((prev) =>
            prev.length === rank.size && prev.every((s) => rank.has(s.key))
              ? [...prev].sort((a, b) => (rank.get(a.key) ?? 0) - (rank.get(b.key) ?? 0))
              : prev,
          );
          setReordered(true);
        }
        setQuote({ status: "ok", quote: result, path: route.path });
      } catch (err) {
        if (seq !== quoteSeq.current) return;
        if (err instanceof StoreStopsRejected) {
          // erro sem parada (ex.: paradas demais) fica como erro geral do frete
          setServerStopErrors(
            Object.fromEntries(err.stopErrors.flatMap((e) => (e.index === null ? [] : [[stops[e.index].key, e.message]]))),
          );
        }
        const message =
          err instanceof StorePanelError
            ? err.message
            : "Não foi possível calcular o frete para este endereço. Confira o endereço e tente de novo.";
        setQuote({ status: "error", message });
      }
    })();
    // `stops` entra pela routeKey (só coordenadas): digitar nome/telefone não recalcula o frete.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, origin, originPoint, mapsReady, quoteAttempt]);

  const patchStop = (key: string, patch: Partial<StoreStopDraft>) => {
    setAttention(null);
    setSubmitError(null);
    setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  };

  /** Sugestão escolhida, toque no mapa ou pino solto: o mapa manda no formulário (sobrescreve o endereço). */
  const handleResolved = (key: string, res: ResolvedAddress, recent?: StoreRecentDestination, typed = "") => {
    patchStop(key, {
      ...addressFieldsFrom(res, typed),
      latitude: res.latitude,
      longitude: res.longitude,
      neighborhood: res.neighborhood,
      // Destino repetido: volta com referência e destinatário de antes.
      ...(recent
        ? {
            referencePoint: recent.referencePoint,
            recipientName: recent.recipientName,
            recipientPhone: formatPhone(recent.recipientPhone),
          }
        : {}),
    });
  };

  /** Número corrigido à mão: só o texto muda; o ponto fica onde está. */
  const handleNumber = (stop: StoreStopDraft, number: string) =>
    patchStop(stop.key, { number, address: composeAddress(stop.street, number, stop.addressTail) });

  /** Ponto novo (toque no mapa ou pino solto): move já e busca o endereço dele para reescrever o formulário. */
  const placeAt = async (key: string, point: PlacePoint, typed = "") => {
    const seq = (locateSeq.current[key] = (locateSeq.current[key] ?? 0) + 1);
    setStops((prev) =>
      prev.map((s) =>
        s.key === key
          ? { ...s, latitude: point.lat, longitude: point.lng, address: s.address || typed || "Ponto marcado no mapa", street: s.street || typed }
          : s,
      ),
    );
    setAttention(null);
    setSubmitError(null);
    setLocating((prev) => ({ ...prev, [key]: true }));
    const described = await describePoint(point);
    if (locateSeq.current[key] !== seq) return; // já moveu de novo
    setLocating((prev) => ({ ...prev, [key]: false }));
    if (described) handleResolved(key, { ...described, latitude: point.lat, longitude: point.lng }, undefined, typed);
  };

  /** Toque no mapa marca a primeira parada ainda sem endereço. Com tudo marcado, só destaca a dica. */
  const handleMapClick = (point: PlacePoint) => {
    const target = stops.find((s) => !hasCoords(s));
    if (target) {
      setMapNudge(false);
      placeAt(target.key, point, notFound.current[target.key] ?? "");
    } else {
      setMapNudge(true);
    }
  };

  /** "Limpar": joga o rascunho fora e começa de novo. */
  const handleReset = () => {
    notFound.current = {};
    locateSeq.current = {};
    setAttention(null);
    setSubmitError(null);
    setLocating({});
    setMapNudge(false);
    setDetailsOpen({});
    setStops([emptyStop()]);
    clearRequestDraft(clientId);
  };

  const handleClear = (key: string) =>
    patchStop(key, {
      address: "",
      addressTail: "",
      latitude: null,
      longitude: null,
      street: "",
      number: "",
      neighborhood: "",
    });

  const addressId = (index: number) => `sp-stop-${index}-address`;

  /** O primeiro motivo que impede o envio, com o campo a focar. null = pode enviar. */
  const findBlocker = (): Blocker | null => {
    if (blockedMessage) return { message: blockedMessage, focusId: PAY_LINK_ID };
    if (Object.values(locating).some(Boolean)) return { message: "Estamos buscando o endereço do ponto. Toque de novo em um instante." };
    const missing = stops.findIndex((s) => !s.address.trim() || !hasCoords(s));
    if (missing !== -1) {
      return {
        message: stops.length === 1 ? "Falta dizer para onde vai a entrega." : "Falta o endereço da nova entrega.",
        focusId: addressId(missing),
      };
    }
    const wrong = stops.findIndex((s) => stopErrors[s.key]);
    if (wrong !== -1) return { message: stopErrors[stops[wrong].key], focusId: `${addressId(wrong)}-change` };
    if (quote.status === "error") return { message: quote.message, focusId: RETRY_QUOTE_ID };
    if (quote.status !== "ok") return { message: "Estamos calculando o frete. Toque de novo em um instante." };
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !origin) return;
    const blocker = findBlocker();
    if (blocker || quote.status !== "ok") {
      setAttention(blocker?.message ?? null);
      const target = blocker?.focusId ? document.getElementById(blocker.focusId) : null;
      if (target) {
        target.scrollIntoView?.({ block: "center", behavior: "smooth" });
        target.focus({ preventScroll: true });
      }
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setAttention(null);
    try {
      // buildStoreDeliveryPayload recusa qualquer parada sem coordenadas (segunda trava).
      // Os cartões já estão na ordem da rota (não na ordem em que foram digitados): é a ordem que vai no pedido.
      const payload = buildStoreDeliveryPayload(clientId, origin, stops, quote.quote.distanceKm);
      const id = await createStoreDelivery(payload);
      sent.current = true;
      clearRequestDraft(clientId);
      rememberDestinations(clientId, stops);
      navigate(STORE_ROUTES.deliveries, { state: { createdId: id } });
    } catch (err) {
      const panelError = toStorePanelError(err);
      if (panelError.kind === "blocked") setBlockedMessage(panelError.message);
      else setSubmitError(panelError.message);
      setSubmitting(false);
    }
  };

  if (originError) {
    return (
      <StoreLayout title="Pedir entrega">
        <section className="sp-card">
          <p className="sp-muted">{originError}</p>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={() => window.location.reload()}>
            Tentar de novo
          </button>
        </section>
      </StoreLayout>
    );
  }

  if (origin === null) {
    return (
      <StoreLayout title="Pedir entrega">
        <p className="sp-muted sp-center">Carregando…</p>
      </StoreLayout>
    );
  }

  if (!origin.hasCoordinates) {
    return (
      <StoreLayout title="Pedir entrega">
        <section className="sp-card sp-alert-card">
          <p className="sp-card-title"><FiMapPin aria-hidden /> Cadastre o endereço da loja</p>
          <p className="sp-muted">
            Para pedir uma entrega, o motoboy precisa saber onde buscar. Informe o endereço e marque o ponto no mapa.
          </p>
          <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate(STORE_ROUTES.address)}>
            Cadastrar endereço
          </button>
        </section>
      </StoreLayout>
    );
  }

  const ready = quote.status === "ok" && !blockedMessage;

  // Número de cada cartão = posição entre os que já têm ponto no mapa (os cartões seguem a ordem da
  // rota). É o mesmo número do pino. Cartão sem ponto não tem número ("Nova entrega").
  const numbers = stops.map((s, i) => (hasCoords(s) ? stops.slice(0, i + 1).filter(hasCoords).length : null));
  const pins: StoreMapPin[] = stops.flatMap((s, index) =>
    hasCoords(s)
      ? [{
          id: s.key,
          point: { lat: s.latitude as number, lng: s.longitude as number },
          label: String(numbers[index]),
          title: `${stops.length > 1 ? `Entrega ${numbers[index]}` : "Destino"}: arraste para ajustar`,
        }]
      : [],
  );
  const waitingForPoint = stops.some((s) => !hasCoords(s));
  const map = mapsReady && originPoint && (
    <StoreMapColumn>
      <StoreMap
        label="Mapa da entrega: sua loja e os destinos. Toque para marcar o destino ou arraste um pino para ajustar."
        center={originPoint}
        store={originPoint}
        pins={pins}
        path={quote.status === "ok" ? quote.path : undefined}
        onPinMove={(id, point) => placeAt(id, point)}
        onMapClick={handleMapClick}
        hint={
          waitingForPoint
            ? "Toque no mapa para marcar o destino"
            : "Arraste o pino para mudar o lugar. Para marcar outro ponto, adicione outra parada."
        }
        hintStrong={mapNudge && !waitingForPoint}
      />
    </StoreMapColumn>
  );

  return (
    <StoreLayout title="Pedir entrega" wide>
      <form className={`sp-form${map ? " sp-split" : ""}`} onSubmit={handleSubmit} noValidate>
        <section className="sp-card sp-origin" aria-label="Saindo de">
          <p className="sp-card-kicker">Saindo de</p>
          <p className="sp-origin-address">{origin.address}</p>
          <button type="button" className="sp-link" onClick={() => navigate(STORE_ROUTES.address)}>
            Alterar endereço da loja
          </button>
        </section>

        {blockedMessage && (
          <section className="sp-alert sp-alert-danger" role="alert">
            <FiAlertTriangle aria-hidden />
            <span>
              {blockedMessage}{" "}
              <button id={PAY_LINK_ID} type="button" className="sp-link" onClick={() => navigate(STORE_ROUTES.pay)}>
                Pagar agora
              </button>
            </span>
          </section>
        )}

        {reordered && stops.length > 1 && (
          <p className="sp-alert sp-alert-info" role="status">
            <FiShuffle aria-hidden />
            <span>Reordenamos as entregas pela melhor rota: a Entrega 1 é a primeira.</span>
          </p>
        )}

        {stops.map((stop, index) => {
          const prefix = `sp-stop-${index}`;
          const located = hasCoords(stop);
          const cardTitle = numbers[index] !== null ? `Entrega ${numbers[index]}` : "Nova entrega";
          const open = detailsOpen[stop.key] === true;
          const summary = [
            stop.neighborhood && `Bairro ${stop.neighborhood}`,
            stop.referencePoint,
            stop.recipientName && `Para ${stop.recipientName}`,
            stop.recipientPhone,
            stop.notes,
          ].filter(Boolean) as string[];
          const card = (
            <section key={stop.key} className="sp-card sp-stop" aria-label={stops.length > 1 ? cardTitle : "Destino"}>
              {stops.length > 1 && (
                <div className="sp-card-head">
                  <p className="sp-card-title">
                    {numbers[index] !== null && <span className="sp-pin-badge" aria-hidden>{numbers[index]}</span>}
                    {cardTitle}
                  </p>
                  <button
                    type="button"
                    className="sp-link sp-link-danger"
                    onClick={() => {
                      setAttention(null);
                      setStops((prev) => prev.filter((s) => s.key !== stop.key));
                    }}
                  >
                    <FiTrash2 aria-hidden /> Remover
                  </button>
                </div>
              )}

              <StoreAddressPicker
                id={addressId(index)}
                label={stops.length > 1 ? "Endereço" : "Para onde vai?"}
                stop={stop}
                origin={originPoint}
                mapsReady={mapsReady}
                mapsFailed={!!mapsLoadError}
                recents={memory.recents}
                pinName={stops.length > 1 && numbers[index] !== null ? `o pino ${numbers[index]}` : "o pino"}
                canTapMap={!!map}
                locating={locating[stop.key] === true}
                error={stopErrors[stop.key]}
                onResolved={(res, recent) => handleResolved(stop.key, res, recent)}
                onNumber={(number) => handleNumber(stop, number)}
                onClear={() => handleClear(stop.key)}
                onNotFound={(text) => {
                  notFound.current[stop.key] = text;
                }}
              />

              {located && !open && (
                <div className="sp-details-closed">
                  {summary.length > 0 && <p className="sp-muted">{summary.join(" · ")}</p>}
                  <button
                    type="button"
                    className="sp-btn sp-btn-ghost"
                    aria-expanded={false}
                    onClick={() => setDetailsOpen((prev) => ({ ...prev, [stop.key]: true }))}
                  >
                    <FiChevronDown aria-hidden /> {summary.length > 0 ? "Editar detalhes" : "Adicionar detalhes"}
                  </button>
                  {summary.length === 0 && (
                    <p className="sp-hint-muted">Opcional: ponto de referência, quem recebe, recado para o motoboy.</p>
                  )}
                </div>
              )}

              {located && open && (
                <div className="sp-details">
                  <div className="sp-grid-2">
                    <StoreTypeahead
                      id={`${prefix}-neighborhood`}
                      label="Bairro"
                      options={memory.neighborhoods}
                      value={stop.neighborhood}
                      onChange={(v) => patchStop(stop.key, { neighborhood: v })}
                      allowFreeText
                      placeholder="Ex.: Centro"
                    />
                    <div className="sp-field">
                      <label htmlFor={`${prefix}-reference`}>Ponto de referência</label>
                      <input
                        id={`${prefix}-reference`}
                        type="text"
                        className="sp-input"
                        maxLength={120}
                        placeholder="Ex.: ao lado da farmácia"
                        value={stop.referencePoint}
                        onChange={(e) => patchStop(stop.key, { referencePoint: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="sp-grid-2">
                    <div className="sp-field">
                      <label htmlFor={`${prefix}-name`}>Quem recebe</label>
                      <input
                        id={`${prefix}-name`}
                        type="text"
                        className="sp-input"
                        maxLength={80}
                        autoComplete="off"
                        value={stop.recipientName}
                        onChange={(e) => patchStop(stop.key, { recipientName: e.target.value })}
                      />
                    </div>
                    <div className="sp-field">
                      <label htmlFor={`${prefix}-phone`}>Telefone de quem recebe</label>
                      <input
                        id={`${prefix}-phone`}
                        type="tel"
                        inputMode="numeric"
                        className="sp-input"
                        autoComplete="off"
                        placeholder="(88) 99999-9999"
                        value={stop.recipientPhone}
                        onChange={(e) => patchStop(stop.key, { recipientPhone: formatPhone(e.target.value) })}
                      />
                    </div>
                  </div>
                  <div className="sp-field">
                    <label htmlFor={`${prefix}-notes`}>Recado para o motoboy</label>
                    <input
                      id={`${prefix}-notes`}
                      type="text"
                      className="sp-input"
                      maxLength={200}
                      placeholder="Ex.: levar troco para R$ 50"
                      value={stop.notes}
                      onChange={(e) => patchStop(stop.key, { notes: e.target.value })}
                    />
                  </div>
                  <button
                    type="button"
                    className="sp-link"
                    aria-expanded
                    onClick={() => setDetailsOpen((prev) => ({ ...prev, [stop.key]: false }))}
                  >
                    <FiChevronUp aria-hidden /> Fechar detalhes
                  </button>
                </div>
              )}
            </section>
          );
          // No celular o mapa fica logo abaixo do primeiro cartão; no desktop vai para a coluna da direita (CSS).
          // A chave do mapa é fixa: reordenar ou remover cartões não recria o mapa.
          return index === 0 ? [card, <React.Fragment key="sp-request-map">{map}</React.Fragment>] : card;
        })}

        <button
          type="button"
          className="sp-btn sp-btn-dashed"
          disabled={stops.length >= maxStops}
          aria-describedby={stops.length >= maxStops ? "sp-stops-limit" : undefined}
          onClick={() => {
            if (stops.length >= maxStops) return;
            setAttention(null);
            setMapNudge(false);
            setStops((prev) => [...prev, emptyStop()]);
          }}
        >
          <FiPlus aria-hidden /> Adicionar outra parada
        </button>
        {stops.length >= maxStops && (
          <p id="sp-stops-limit" className="sp-hint-muted" data-testid="sp-stops-limit">
            Máximo de {maxStops} paradas por entrega. Para mais, peça outra entrega.
          </p>
        )}

        {draftHasContent(stops) && (
          <button type="button" className="sp-link sp-link-danger sp-reset" onClick={handleReset} title="Apaga o que foi preenchido e começa de novo">
            <FiRotateCcw aria-hidden /> Limpar
          </button>
        )}

        <section className="sp-card sp-quote" aria-label="Valor do frete" aria-live="polite">
          {quote.status === "ok" ? (
            <>
              <p className="sp-card-kicker">Frete</p>
              <p className="sp-quote-value">{formatMoney(quote.quote.total)}</p>
              <p className="sp-muted">
                {[
                  formatKm(quote.quote.distanceKm),
                  quote.quote.durationMin ? `cerca de ${quote.quote.durationMin} min` : "",
                  stops.length > 1 ? `${stops.length} paradas` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {stops.length > 1 && (
                <p className="sp-muted">
                  Ordem das entregas: {stops.map((s, pos) => `${pos + 1}. ${s.street || s.address}`).join(" → ")}.
                  {" "}Montamos a rota mais curta saindo da loja; o motoboy pode mudar a ordem no caminho.
                </p>
              )}
              {quote.quote.capDiscount ? (
                <p className="sp-muted sp-quote-adjust">
                  Ajuste (não paga mais que corridas separadas): −{formatMoney(quote.quote.capDiscount)}, já descontado.
                </p>
              ) : null}
              <p className="sp-muted">Você paga depois, por Pix, junto com as outras entregas.</p>
            </>
          ) : quote.status === "loading" ? (
            <p className="sp-muted"><span className="sp-spinner" aria-hidden /> Calculando o frete…</p>
          ) : quote.status === "error" ? (
            <>
              <p className="sp-hint-error" role="alert">{quote.message}</p>
              <button id={RETRY_QUOTE_ID} type="button" className="sp-btn sp-btn-ghost" onClick={() => setQuoteAttempt((n) => n + 1)}>
                Calcular de novo
              </button>
            </>
          ) : (
            <p className="sp-muted">
              {stops.length > 1
                ? "O valor aparece quando todas as paradas tiverem endereço."
                : "O valor aparece assim que você escolher o endereço."}
            </p>
          )}
        </section>

        {submitError && <p className="sp-alert sp-alert-danger" role="alert"><FiAlertTriangle aria-hidden /><span>{submitError}</span></p>}

        <div className="sp-submit-bar">
          {attention && (
            <p id="sp-request-attention" className="sp-alert sp-alert-warning" role="alert">
              <FiAlertTriangle aria-hidden />
              <span>{attention}</span>
            </p>
          )}
          <button
            type="submit"
            className={`sp-btn sp-btn-primary sp-btn-big${ready ? "" : " is-waiting"}`}
            disabled={submitting}
            aria-describedby={attention ? "sp-request-attention" : undefined}
          >
            {submitting
              ? "Chamando motoboy…"
              : quote.status === "ok"
              ? `Chamar motoboy — ${formatMoney(quote.quote.total)}`
              : "Chamar motoboy"}
          </button>
        </div>
      </form>
    </StoreLayout>
  );
};

export default StoreRequestPage;
