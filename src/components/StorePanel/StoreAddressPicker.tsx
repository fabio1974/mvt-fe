import React, { useEffect, useMemo, useRef, useState } from "react";
import { FiCheckCircle, FiClock, FiMapPin } from "react-icons/fi";
import type { StoreRecentDestination, StoreStopDraft } from "../../services/storePanelTypes";
import { hasCoords } from "../../services/storePanelApi";
import { newPlacesSession, resolveSuggestion, searchAddresses } from "./storePanelPlaces";
import type { AddressSuggestion, PlacePoint, PlacesSession, ResolvedAddress } from "./storePanelPlaces";
import { splitAddress } from "./storePanelUtils";

interface StoreAddressPickerProps {
  /** id do campo de busca (o número recebe `${id}-number` e "Trocar endereço", `${id}-change`). */
  id: string;
  label: string;
  stop: StoreStopDraft;
  /** Ponto da loja: a busca fica na região dela. */
  origin: PlacePoint | null;
  mapsReady: boolean;
  mapsFailed: boolean;
  recents: StoreRecentDestination[];
  /** Título do endereço já marcado (padrão: destino de entrega). */
  markedTitle?: string;
  placeholder?: string;
  /** Como a tela chama o pino deste endereço no mapa ("o pino 2", "o pino da loja"). */
  pinName?: string;
  /** true = dá para marcar tocando no mapa da tela (muda as dicas). */
  canTapMap?: boolean;
  /** true = o mapa está buscando o endereço do ponto tocado/arrastado. */
  locating?: boolean;
  /** Problema do endereço já marcado (ex.: perto demais da loja). */
  error?: string;
  /** Endereço escolhido na lista ou num destino recente. */
  onResolved: (address: ResolvedAddress, recent?: StoreRecentDestination) => void;
  /** Número corrigido à mão: só texto, o ponto no mapa não muda. */
  onNumber: (number: string) => void;
  /** "Trocar endereço": volta para a busca. */
  onClear: () => void;
  /** Texto que a busca não achou ("" quando não há): a tela usa como endereço se a loja marcar no mapa. */
  onNotFound?: (text: string) => void;
}

type SearchStatus = "idle" | "loading" | "empty" | "failed" | "resolving";
type Option =
  | { kind: "recent"; key: string; recent: StoreRecentDestination }
  | { kind: "suggestion"; key: string; suggestion: AddressSuggestion };

const MIN_CHARS = 3;
const DEBOUNCE_MS = 350;

/**
 * Endereço em dois momentos, sempre dentro do cartão:
 *  1. buscar  — lista própria de sugestões; campo vazio mostra os "Últimos destinos";
 *  2. marcado — endereço por extenso, "Número" sempre editável e "Trocar endereço".
 * O mapa fica na tela (StoreMap): tocar nele ou arrastar o pino muda o PONTO e reescreve o
 * endereço; corrigir o número aqui muda só o texto. Só existe endereço "marcado" com ponto.
 */
const StoreAddressPicker: React.FC<StoreAddressPickerProps> = ({
  id,
  label,
  stop,
  origin,
  mapsReady,
  mapsFailed,
  recents,
  markedTitle = "Endereço marcado",
  placeholder = "Rua e número. Ex.: Rua das Flores, 120",
  pinName = "o pino",
  canTapMap = false,
  locating = false,
  error,
  onResolved,
  onNumber,
  onClear,
  onNotFound,
}) => {
  const located = hasCoords(stop);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<SearchStatus>("idle");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [active, setActive] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<PlacesSession>(null);
  const seqRef = useRef(0);
  const focusAfterClear = useRef(false);
  const notFoundRef = useRef(onNotFound);

  useEffect(() => {
    notFoundRef.current = onNotFound;
  }, [onNotFound]);

  const query = text.trim();

  // Busca com pausa: só consulta quando a pessoa para de digitar.
  useEffect(() => {
    const seq = ++seqRef.current;
    if (located || query.length < MIN_CHARS || !mapsReady) {
      setSuggestions([]);
      setStatus((s) => (s === "resolving" ? s : "idle"));
      return;
    }
    setStatus("loading");
    const timer = setTimeout(() => {
      sessionRef.current = sessionRef.current ?? newPlacesSession();
      searchAddresses(query, origin, sessionRef.current)
        .then((found) => {
          if (seq !== seqRef.current) return;
          setSuggestions(found);
          setActive(-1);
          setStatus(found.length === 0 ? "empty" : "idle");
        })
        .catch(() => {
          if (seq !== seqRef.current) return;
          setSuggestions([]);
          setStatus("failed");
        });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // `origin` entra pelos valores: o objeto pode ser recriado a cada render de quem usa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, located, mapsReady, origin?.lat, origin?.lng]);

  // Conta para a tela o texto que a busca não achou (vira o endereço se ela marcar no mapa).
  useEffect(() => {
    notFoundRef.current?.(status === "empty" && query.length >= MIN_CHARS ? query : "");
  }, [status, query]);

  // Marcado (pela lista ou pelo mapa): a busca volta ao começo para a próxima vez.
  useEffect(() => {
    if (located) {
      sessionRef.current = null; // a sessão do Google termina na escolha
      setText("");
      setSuggestions([]);
      setStatus("idle");
      setOpen(false);
    } else if (focusAfterClear.current) {
      // Depois de "Trocar endereço" o cursor já cai no campo de busca.
      focusAfterClear.current = false;
      inputRef.current?.focus();
    }
  }, [located]);

  const options: Option[] = useMemo(() => {
    if (query === "") return recents.map((recent, i) => ({ kind: "recent", key: `r-${i}`, recent }));
    return suggestions.map((suggestion) => ({ kind: "suggestion", key: suggestion.placeId, suggestion }));
  }, [query, recents, suggestions]);

  const showList = open && !located && options.length > 0 && status !== "resolving";

  const pick = (option: Option) => {
    if (option.kind === "recent") {
      const r = option.recent;
      onResolved({ address: r.address, latitude: r.latitude, longitude: r.longitude, neighborhood: r.neighborhood, street: "", hasNumber: true }, r);
      return;
    }
    setStatus("resolving");
    setOpen(false);
    resolveSuggestion(option.suggestion, sessionRef.current)
      .then((resolved) => onResolved(resolved))
      .catch(() => setStatus("failed"));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault(); // nunca envia o formulário daqui
      if (showList) pick(options[active >= 0 ? active : 0]);
      return;
    }
    if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return;
      e.preventDefault();
      setOpen(true);
      setActive((prev) => {
        if (e.key === "ArrowDown") return prev >= options.length - 1 ? 0 : prev + 1;
        return prev <= 0 ? options.length - 1 : prev - 1;
      });
    }
  };

  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const numberId = `${id}-number`;

  // ---------------------------------------------------------------- marcado
  if (located) {
    const { main, secondary } = splitAddress(stop.address);
    return (
      <div className={`sp-marked${error ? " has-error" : ""}`}>
        <p className="sp-marked-title"><FiCheckCircle aria-hidden /> {markedTitle}</p>
        <p className="sp-marked-address" aria-live="polite">
          <strong>{main}</strong>
          {secondary && <span>{secondary}</span>}
        </p>
        {error && <p className="sp-hint-error" role="alert">{error}</p>}

        <div className="sp-field sp-number-field">
          <label htmlFor={numberId}>Número</label>
          <input
            id={numberId}
            type="text"
            inputMode="numeric"
            className="sp-input"
            maxLength={10}
            autoComplete="off"
            placeholder="Ex.: 123"
            aria-describedby={`${numberId}-hint`}
            value={stop.number}
            onChange={(e) => onNumber(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault(); // Enter no número não envia o pedido
            }}
          />
        </div>
        <p id={`${numberId}-hint`} className="sp-hint-muted">
          {locating ? (
            <><span className="sp-spinner" aria-hidden /> Buscando o endereço do ponto…</>
          ) : (
            <>O número do mapa nem sempre é o da casa: corrija aqui se precisar (o ponto não muda). Para mudar o lugar, arraste {pinName} no mapa.</>
          )}
        </p>

        <button
          id={`${id}-change`}
          type="button"
          className="sp-link"
          onClick={() => {
            focusAfterClear.current = true;
            onClear();
          }}
        >
          Trocar endereço
        </button>
      </div>
    );
  }

  // ---------------------------------------------------------------- buscar
  const activeId = showList && active >= 0 ? `${id}-opt-${active}` : undefined;
  const orMap = canTapMap ? " ou marque no mapa" : "";

  return (
    <div
      className="sp-field sp-address"
      ref={wrapperRef}
      onBlur={(e) => {
        if (!wrapperRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="sp-address-box">
        <input
          id={id}
          ref={inputRef}
          type="text"
          className="sp-input"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeId}
          aria-describedby={hintId}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
        />
        {showList && (
          <ul className="sp-address-list" id={listId} role="listbox" aria-label={query === "" ? "Últimos destinos" : "Endereços encontrados"}>
            {query === "" && <li className="sp-address-list-title" role="presentation">Últimos destinos</li>}
            {options.map((option, index) => {
              const isRecent = option.kind === "recent";
              const split = isRecent ? splitAddress(option.recent.address) : null;
              const lines = isRecent && split
                ? { main: split.main, secondary: split.secondary || option.recent.neighborhood }
                : (option as { suggestion: AddressSuggestion }).suggestion;
              const extra = isRecent
                ? [option.recent.referencePoint, option.recent.recipientName && `Para ${option.recent.recipientName}`].filter(Boolean).join(" · ")
                : "";
              return (
                <li
                  key={option.key}
                  id={`${id}-opt-${index}`}
                  role="option"
                  aria-selected={index === active}
                  className={`sp-address-option${index === active ? " is-active" : ""}`}
                  // mousedown: não deixa o campo perder o foco antes do clique/toque valer
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(option)}
                  onMouseEnter={() => setActive(index)}
                >
                  <span className="sp-address-option-icon" aria-hidden>{isRecent ? <FiClock /> : <FiMapPin />}</span>
                  <span className="sp-address-option-text">
                    <strong>{lines.main}</strong>
                    {lines.secondary && <span>{lines.secondary}</span>}
                    {extra && <span>{extra}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div id={hintId} className="sp-address-hint" aria-live="polite">
        {mapsFailed ? (
          <span className="sp-hint-error" role="alert">O mapa não carregou. Confira sua internet e recarregue a página.</span>
        ) : locating ? (
          <span className="sp-hint-muted"><span className="sp-spinner" aria-hidden /> Buscando o endereço do ponto…</span>
        ) : status === "loading" ? (
          <span className="sp-hint-muted"><span className="sp-spinner" aria-hidden /> Procurando endereços…</span>
        ) : status === "resolving" ? (
          <span className="sp-hint-muted"><span className="sp-spinner" aria-hidden /> Marcando o endereço…</span>
        ) : status === "empty" ? (
          <span className="sp-hint-warn">Não achamos esse endereço. Tente incluir o bairro{orMap}.</span>
        ) : status === "failed" ? (
          <span className="sp-hint-warn">Não deu para buscar agora. Tente de novo{orMap}.</span>
        ) : query !== "" && query.length < MIN_CHARS ? (
          <span className="sp-hint-muted">Continue digitando…</span>
        ) : query !== "" ? (
          <span className="sp-hint-warn">Escolha um endereço da lista{orMap}.</span>
        ) : (
          <span className="sp-hint-muted">Digite a rua e escolha na lista{canTapMap ? ", ou toque no mapa para marcar" : ""}.</span>
        )}
      </div>
    </div>
  );
};

export default StoreAddressPicker;
