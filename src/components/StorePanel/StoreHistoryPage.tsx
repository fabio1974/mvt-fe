import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import DeliveryRouteMapModal from "../Delivery/DeliveryRouteMapModal";
import { showToast } from "../../utils/toast";
import {
  confirmStoreReturn,
  getStoreHistoryFacets,
  listStoreHistory,
  toStorePanelError,
} from "../../services/storePanelApi";
import type {
  StoreDelivery,
  StoreDeliveryStatus,
  StoreHistoryFacets,
  StoreHistoryFilters,
} from "../../services/storePanelTypes";
import StoreLayout from "./StoreLayout";
import StoreDeliveryCard from "./StoreDeliveryCard";
import StoreTypeahead from "./StoreTypeahead";
import { defaultHistoryFilters, formatMoney, pluralEntregas, STATUS_FILTER_OPTIONS } from "./storePanelUtils";

/** Histórico: entregas anteriores, filtradas por período, situação, motoboy e bairro. */
const StoreHistoryPage: React.FC = () => {
  const [filters, setFilters] = useState<StoreHistoryFilters>(() => defaultHistoryFilters(new Date()));
  const [facets, setFacets] = useState<StoreHistoryFacets>({ couriers: [], neighborhoods: [] });
  const [items, setItems] = useState<StoreDelivery[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mapDeliveryId, setMapDeliveryId] = useState<number | null>(null);
  const [confirmingReturnId, setConfirmingReturnId] = useState<number | null>(null);
  const seq = useRef(0);

  const periodInvalid = filters.from !== "" && filters.to !== "" && filters.from > filters.to;

  useEffect(() => {
    getStoreHistoryFacets().then(setFacets);
  }, []);

  // Filtro mudou: recomeça da primeira página.
  useEffect(() => {
    if (periodInvalid) return;
    const current = ++seq.current;
    setLoading(true);
    setError(null);
    listStoreHistory(filters, 0)
      .then((res) => {
        if (current !== seq.current) return;
        setItems(res.items);
        setPage(0);
        setTotalPages(res.totalPages);
      })
      .catch((err) => {
        if (current !== seq.current) return;
        setItems([]);
        setTotalPages(0);
        setError(toStorePanelError(err).message);
      })
      .finally(() => {
        if (current === seq.current) setLoading(false);
      });
  }, [filters, periodInvalid]);

  const loadMore = useCallback(async () => {
    if (loadingMore) return;
    const current = seq.current;
    setLoadingMore(true);
    try {
      const res = await listStoreHistory(filters, page + 1);
      if (current !== seq.current) return;
      setItems((prev) => [...prev, ...res.items.filter((d) => !prev.some((p) => p.id === d.id))]);
      setPage(page + 1);
      setTotalPages(res.totalPages);
    } catch (err) {
      if (current === seq.current) setError(toStorePanelError(err).message);
    } finally {
      setLoadingMore(false);
    }
  }, [filters, page, loadingMore]);

  /** "Recebi de volta": a loja confirma que o item não entregue voltou. */
  const confirmReturn = async (d: StoreDelivery) => {
    if (confirmingReturnId !== null) return;
    setConfirmingReturnId(d.id);
    try {
      await confirmStoreReturn(d.id);
      setItems((prev) => prev.map((x) => (x.id === d.id ? { ...x, returnStatus: "CONFIRMED_BY_STORE" } : x)));
      showToast("Devolução registrada.", "success");
    } catch (err) {
      showToast(toStorePanelError(err).message, "error");
    } finally {
      setConfirmingReturnId(null);
    }
  };

  const set = <K extends keyof StoreHistoryFilters>(key: K, value: StoreHistoryFilters[K]) =>
    setFilters((prev) => ({ ...prev, [key]: value }));

  const totalFee = useMemo(
    () => items.filter((d) => d.status === "COMPLETED").reduce((sum, d) => sum + (d.shippingFee ?? 0), 0),
    [items],
  );
  const hasMore = page + 1 < totalPages;

  return (
    <StoreLayout title="Histórico de entregas">
      <section className="sp-card sp-filters" aria-label="Filtros">
        <div className="sp-grid-2">
          <div className="sp-field">
            <label htmlFor="sp-hist-from">De</label>
            <input
              id="sp-hist-from"
              type="date"
              className="sp-input"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => set("from", e.target.value)}
            />
          </div>
          <div className="sp-field">
            <label htmlFor="sp-hist-to">Até</label>
            <input
              id="sp-hist-to"
              type="date"
              className="sp-input"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => set("to", e.target.value)}
            />
          </div>
        </div>
        {periodInvalid && <p className="sp-hint-error" role="alert">A data "De" precisa ser antes da data "Até".</p>}

        <div className="sp-field">
          <label htmlFor="sp-hist-status">Situação</label>
          <select
            id="sp-hist-status"
            className="sp-input"
            value={filters.status}
            onChange={(e) => set("status", e.target.value as StoreDeliveryStatus | "")}
          >
            {STATUS_FILTER_OPTIONS.map((o) => (
              <option key={o.value || "all"} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="sp-grid-2">
          <StoreTypeahead
            id="sp-hist-courier"
            label="Motoboy"
            options={facets.couriers}
            value={filters.courierId}
            onChange={(v) => set("courierId", v)}
            placeholder="Todos"
            emptyHint="Nenhum motoboy com esse nome"
          />
          <StoreTypeahead
            id="sp-hist-neighborhood"
            label="Bairro"
            options={facets.neighborhoods}
            value={filters.neighborhood}
            onChange={(v) => set("neighborhood", v)}
            placeholder="Todos"
            emptyHint="Nenhum bairro com esse nome"
          />
        </div>

        <button type="button" className="sp-link" onClick={() => setFilters(defaultHistoryFilters(new Date()))}>
          Limpar filtros
        </button>
      </section>

      {error && <p className="sp-alert sp-alert-warning" role="alert"><span>{error}</span></p>}

      {loading ? (
        <p className="sp-muted sp-center">Carregando…</p>
      ) : items.length === 0 && !error && !hasMore ? (
        <section className="sp-card sp-empty">
          <p className="sp-card-title">Nenhuma entrega encontrada</p>
          <p className="sp-muted">Tente outro período ou tire algum filtro.</p>
        </section>
      ) : (
        <>
          {items.length > 0 && (
            <p className="sp-summary" role="status">
              {pluralEntregas(items.length)}
              {hasMore ? " carregadas" : ""}
              {totalFee > 0 ? ` · ${formatMoney(totalFee)} em fretes de entregas concluídas` : ""}
            </p>
          )}
          <div className="sp-list">
            {items.map((d) => (
              <StoreDeliveryCard
                key={d.id}
                delivery={d}
                variant="history"
                onMap={(x) => setMapDeliveryId(x.id)}
                onConfirmReturn={confirmReturn}
                confirmingReturnId={confirmingReturnId}
              />
            ))}
          </div>
          {hasMore && (
            <button type="button" className="sp-btn sp-btn-ghost" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? "Carregando…" : "Carregar mais"}
            </button>
          )}
        </>
      )}

      {mapDeliveryId !== null && (
        <DeliveryRouteMapModal deliveryId={mapDeliveryId} isOpen onClose={() => setMapDeliveryId(null)} />
      )}
    </StoreLayout>
  );
};

export default StoreHistoryPage;
