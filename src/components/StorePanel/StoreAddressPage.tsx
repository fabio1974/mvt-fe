import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiAlertTriangle, FiCheck } from "react-icons/fi";
import { useGoogleMaps } from "../../services/maps/googleMaps";
import { showToast } from "../../utils/toast";
import {
  findCityId,
  getStoreAddress,
  hasCoords,
  saveStoreAddress,
  toStorePanelError,
} from "../../services/storePanelApi";
import type { StoreAddress, StoreStopDraft } from "../../services/storePanelTypes";
import StoreLayout from "./StoreLayout";
import StoreAddressPicker from "./StoreAddressPicker";
import StoreMap from "./StoreMap";
import StoreMapColumn from "./StoreMapColumn";
import { describePoint } from "./storePanelPlaces";
import type { PlacePoint, ResolvedAddress } from "./storePanelPlaces";
import { addressFieldsFrom, composeAddress, emptyStop, STORE_ROUTES } from "./storePanelUtils";

const SEARCH_ID = "sp-store-address";
const NEIGHBORHOOD_ID = "sp-store-neighborhood";
/** O cadastro exige número: endereço sem número é gravado assim. */
const NO_NUMBER = "S/N";

interface CityRef {
  /** id já conhecido (endereço que veio do cadastro). */
  id: number | null;
  name: string;
  stateCode: string;
}

/** Rua, número e resto do endereço cadastrado, no formato do formulário. */
const addressParts = (a: StoreAddress) => {
  const number = a.number === NO_NUMBER ? "" : a.number;
  const addressTail = [a.neighborhood, [a.city, a.state].filter(Boolean).join(" - ")].filter(Boolean).join(", ");
  return { street: a.street, number, addressTail, address: composeAddress(a.street, number, addressTail) };
};

const labelOf = (a: StoreAddress): string => {
  const street = [a.street, a.number].filter(Boolean).join(", ");
  const city = [a.city, a.state].filter(Boolean).join(" - ");
  return [[street, a.neighborhood].filter(Boolean).join(" - "), city].filter(Boolean).join(", ");
};

/**
 * "Endereço da loja": de onde o motoboy busca os pedidos. Usa o mesmo seletor da tela
 * "Pedir entrega" (busca, número, mini-mapa com pino arrastável) e grava pelo cadastro
 * de endereços que já existe, sempre como endereço padrão e com o ponto no mapa.
 */
const StoreAddressPage: React.FC = () => {
  const navigate = useNavigate();
  const { isLoaded: mapsReady, loadError } = useGoogleMaps();

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState("");
  const [saved, setSaved] = useState<StoreAddress | null>(null);
  const [draft, setDraft] = useState<StoreStopDraft>(emptyStop);
  const [city, setCity] = useState<CityRef>({ id: null, name: "", stateCode: "" });
  const [zipCode, setZipCode] = useState("");
  const [complement, setComplement] = useState("");
  const [attention, setAttention] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const locateSeq = useRef(0);
  /** Texto que a busca não achou: vira a rua se a loja marcar no mapa. */
  const notFound = useRef("");

  useEffect(() => {
    let alive = true;
    getStoreAddress()
      .then((address) => {
        if (!alive) return;
        setSaved(address);
        if (!address) return;
        setComplement(address.complement);
        setZipCode(address.zipCode);
        setCity({ id: address.cityId, name: address.city, stateCode: address.state });
        setDraft((prev) => ({
          ...prev,
          // sem ponto no mapa o endereço antigo não vale como "marcado": a loja procura de novo
          ...addressParts(address),
          latitude: address.latitude,
          longitude: address.longitude,
          neighborhood: address.neighborhood,
          referencePoint: address.referencePoint,
        }));
      })
      .catch((err) => alive && setLoadFailed(toStorePanelError(err).message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const located = hasCoords(draft);
  // A busca prioriza a região do endereço atual (se houver) e o "Marcar no mapa" parte dele.
  const bias = useMemo<PlacePoint | null>(
    () => (saved?.latitude != null && saved.longitude != null ? { lat: saved.latitude, lng: saved.longitude } : null),
    [saved],
  );

  const touch = () => {
    setAttention("");
    setSaveError("");
  };

  /** Sugestão escolhida, toque no mapa ou pino solto: o mapa manda no formulário. */
  const handleResolved = (resolved: ResolvedAddress, typed = "") => {
    touch();
    setDraft((prev) => ({
      ...prev,
      ...addressFieldsFrom(resolved, typed),
      latitude: resolved.latitude,
      longitude: resolved.longitude,
      neighborhood: resolved.neighborhood || prev.neighborhood,
    }));
    // cidade nova só quando o Google informou; senão continua a que já estava
    if (resolved.city) setCity({ id: null, name: resolved.city, stateCode: resolved.stateCode ?? "" });
    setZipCode(resolved.zipCode ?? "");
  };

  /** Ponto novo (toque no mapa ou pino solto): move já e reescreve o endereço pelo do ponto. */
  const placeAt = async (point: PlacePoint) => {
    touch();
    const seq = ++locateSeq.current;
    const typed = hasCoords(draft) ? "" : notFound.current;
    setDraft((prev) => ({ ...prev, latitude: point.lat, longitude: point.lng, address: prev.address || typed || "Ponto marcado no mapa", street: prev.street || typed }));
    setLocating(true);
    const described = await describePoint(point);
    if (seq !== locateSeq.current) return;
    setLocating(false);
    if (described) handleResolved({ ...described, latitude: point.lat, longitude: point.lng }, typed);
  };

  /** Número corrigido à mão: só o texto muda; o ponto fica onde está. */
  const handleNumber = (number: string) => {
    touch();
    setDraft((prev) => ({ ...prev, number, address: composeAddress(prev.street, number, prev.addressTail) }));
  };

  const handleClear = () => {
    touch();
    setDraft((prev) => ({ ...prev, address: "", addressTail: "", latitude: null, longitude: null, street: "", number: "" }));
  };

  const complain = (message: string, focusId: string) => {
    setAttention(message);
    requestAnimationFrame(() => document.getElementById(focusId)?.focus());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    touch();
    if (locating) return setAttention("Estamos buscando o endereço do ponto. Toque de novo em um instante.");
    if (!located) return complain("Falta dizer onde fica a loja.", SEARCH_ID);
    if (!draft.neighborhood.trim()) return complain("Falta o bairro.", NEIGHBORHOOD_ID);

    setSaving(true);
    try {
      const cityId = city.id ?? (await findCityId(city.name, city.stateCode));
      if (cityId === null) {
        setSaving(false);
        return complain(
          "Não achamos a cidade deste endereço no nosso cadastro. Toque em Trocar endereço e escolha um endereço da lista.",
          `${SEARCH_ID}-change`,
        );
      }
      const street = (draft.street || draft.address).trim().slice(0, 200);
      await saveStoreAddress(
        {
          street,
          number: draft.number.trim() || NO_NUMBER,
          complement: complement.trim(),
          neighborhood: draft.neighborhood.trim(),
          referencePoint: draft.referencePoint.trim(),
          zipCode,
          latitude: draft.latitude as number,
          longitude: draft.longitude as number,
          cityId,
        },
        saved?.isDefault === true,
      );
      showToast("Endereço da loja salvo.", "success");
      navigate(STORE_ROUTES.home);
    } catch (err) {
      setSaveError(toStorePanelError(err, { fallback: "Não foi possível salvar o endereço agora. Tente de novo." }).message);
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <StoreLayout title="Endereço da loja">
        <p className="sp-muted sp-center">Carregando…</p>
      </StoreLayout>
    );
  }

  if (loadFailed) {
    return (
      <StoreLayout title="Endereço da loja">
        <section className="sp-card sp-alert-card">
          <p className="sp-hint-error" role="alert">{loadFailed}</p>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={() => window.location.reload()}>
            Tentar de novo
          </button>
        </section>
      </StoreLayout>
    );
  }

  // O mapa abre no ponto marcado; sem ele, no ponto que já estava cadastrado. Loja sem ponto nenhum
  // ainda não tem de onde abrir: escolhe pela busca e o mapa aparece.
  const mapCenter: PlacePoint | null = located ? { lat: draft.latitude as number, lng: draft.longitude as number } : bias;
  const oldWithoutPoint = saved !== null && (saved.latitude === null || saved.longitude === null) && !located;

  return (
    <StoreLayout title="Endereço da loja" wide>
      <form className={`sp-form${mapCenter ? " sp-split" : ""}`} onSubmit={handleSave} noValidate>
        <section className="sp-card" aria-label="Endereço da loja">
          <p className="sp-muted">É aqui que o motoboy busca os pedidos. Confira se o pino está na porta da loja.</p>
          {oldWithoutPoint && saved && labelOf(saved) && (
            <p className="sp-alert sp-alert-warning">
              <FiAlertTriangle aria-hidden />
              <span>O endereço cadastrado ({labelOf(saved)}) está sem ponto no mapa. Procure o endereço abaixo para marcar.</span>
            </p>
          )}

          <StoreAddressPicker
            id={SEARCH_ID}
            label="Onde fica a loja?"
            markedTitle="Loja marcada no mapa"
            placeholder="Rua e número da loja"
            stop={draft}
            origin={bias}
            mapsReady={mapsReady}
            mapsFailed={!!loadError}
            recents={[]}
            pinName="o pino da loja"
            canTapMap={!!mapCenter}
            locating={locating}
            onResolved={(resolved) => handleResolved(resolved)}
            onNumber={handleNumber}
            onClear={handleClear}
            onNotFound={(text) => {
              notFound.current = text;
            }}
          />
        </section>

        {mapsReady && mapCenter && (
          <StoreMapColumn>
            <StoreMap
              label="Mapa do endereço da loja. Toque para marcar onde fica a loja ou arraste o pino para ajustar."
              center={mapCenter}
              pins={located ? [{ id: "loja", point: { lat: draft.latitude as number, lng: draft.longitude as number }, label: "L", title: "Sua loja: arraste para ajustar" }] : []}
              onPinMove={(_id, point) => placeAt(point)}
              onMapClick={located ? undefined : placeAt}
              hint={located ? "Arraste o pino até a porta da loja" : "Toque no mapa para marcar a loja"}
            />
          </StoreMapColumn>
        )}

        {located && (
          <section className="sp-card" aria-label="Mais sobre o endereço">
            <div className="sp-details">
              <div className="sp-field">
                <label htmlFor={NEIGHBORHOOD_ID}>Bairro</label>
                <input
                  id={NEIGHBORHOOD_ID}
                  type="text"
                  className="sp-input"
                  maxLength={100}
                  autoComplete="off"
                  value={draft.neighborhood}
                  onChange={(e) => {
                    touch();
                    setDraft((prev) => ({ ...prev, neighborhood: e.target.value }));
                  }}
                />
              </div>
              <div className="sp-field">
                <label htmlFor="sp-store-complement">Complemento <span className="sp-optional">(opcional)</span></label>
                <input
                  id="sp-store-complement"
                  type="text"
                  className="sp-input"
                  maxLength={100}
                  autoComplete="off"
                  placeholder="Ex.: loja 2, térreo"
                  value={complement}
                  onChange={(e) => setComplement(e.target.value)}
                />
              </div>
              <div className="sp-field">
                <label htmlFor="sp-store-reference">Ponto de referência <span className="sp-optional">(opcional)</span></label>
                <input
                  id="sp-store-reference"
                  type="text"
                  className="sp-input"
                  maxLength={200}
                  autoComplete="off"
                  placeholder="Ex.: ao lado da farmácia"
                  value={draft.referencePoint}
                  onChange={(e) => setDraft((prev) => ({ ...prev, referencePoint: e.target.value }))}
                />
              </div>
              {city.name && <p className="sp-muted">Cidade: {[city.name, city.stateCode].filter(Boolean).join(" - ")}</p>}
            </div>
          </section>
        )}

        {saveError && <p className="sp-alert sp-alert-danger" role="alert"><FiAlertTriangle aria-hidden /><span>{saveError}</span></p>}

        <div className="sp-submit-bar">
          {attention && (
            <p id="sp-store-address-attention" className="sp-alert sp-alert-warning" role="alert">
              <FiAlertTriangle aria-hidden />
              <span>{attention}</span>
            </p>
          )}
          <button
            type="submit"
            className={`sp-btn sp-btn-primary sp-btn-big${located ? "" : " is-waiting"}`}
            disabled={saving}
            aria-describedby={attention ? "sp-store-address-attention" : undefined}
          >
            <FiCheck aria-hidden /> {saving ? "Salvando…" : "Salvar endereço"}
          </button>
          <button type="button" className="sp-btn sp-btn-ghost" onClick={() => navigate(STORE_ROUTES.home)} disabled={saving}>
            Voltar sem salvar
          </button>
        </div>
      </form>
    </StoreLayout>
  );
};

export default StoreAddressPage;
