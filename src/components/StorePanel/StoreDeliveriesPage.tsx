import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FiCheckCircle } from "react-icons/fi";
import { Modal } from "../Common/Modal";
import DeliveryRouteMapModal from "../Delivery/DeliveryRouteMapModal";
import { playNewOrderAlert } from "../../utils/newOrderSound";
import { showToast } from "../../utils/toast";
import {
  cancelDelivery,
  confirmStoreReturn,
  getDelivery,
  getMyActiveDeliveries,
  toStorePanelError,
} from "../../services/storePanelApi";
import type { StoreDelivery } from "../../services/storePanelTypes";
import StoreLayout from "./StoreLayout";
import StoreDeliveryCard from "./StoreDeliveryCard";
import { CANCEL_REASONS, findNewlyAccepted, STORE_ROUTES } from "./storePanelUtils";
import { usePolling } from "./usePolling";

const POLL_MS = 8_000;

/** Minhas entregas: o que está em andamento agora, atualizado sozinho. */
const StoreDeliveriesPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const createdId = (location.state as { createdId?: number } | null)?.createdId ?? null;

  const [deliveries, setDeliveries] = useState<StoreDelivery[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapDeliveryId, setMapDeliveryId] = useState<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<StoreDelivery | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [confirmingReturnId, setConfirmingReturnId] = useState<number | null>(null);
  const previousRef = useRef<StoreDelivery[] | null>(null);
  const cancelledByMeRef = useRef<Set<number>>(new Set());

  const load = useCallback(async () => {
    try {
      const current = await getMyActiveDeliveries();
      const previous = previousRef.current;
      if (previous) {
        // Som + aviso quando um motoboy aceita.
        const accepted = findNewlyAccepted(previous, current);
        if (accepted.length > 0) {
          playNewOrderAlert(1);
          const who = accepted[0].courier?.name;
          showToast(who ? `${who} aceitou sua entrega!` : "Um motoboy aceitou sua entrega!", "success");
        }
        // Entrega que saiu da lista: descobre se foi entregue ou cancelada e avisa.
        const currentIds = new Set(current.map((d) => d.id));
        previous
          .filter((d) => !currentIds.has(d.id) && !cancelledByMeRef.current.has(d.id))
          .forEach((gone) => {
            getDelivery(gone.id)
              .then((d) => {
                if (d.status === "COMPLETED") showToast(`Entrega nº ${d.id} concluída.`, "success");
                else if (d.status === "CANCELLED") showToast(`Entrega nº ${d.id} foi cancelada.`, "warning");
              })
              .catch(() => {
                /* aviso é cortesia; sem ele a lista já está certa */
              });
          });
      }
      previousRef.current = current;
      setDeliveries(current);
      setError(null);
    } catch (err) {
      // Falha numa atualização automática não apaga o que já está na tela.
      setError(toStorePanelError(err).message);
      setDeliveries((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  usePolling(load, POLL_MS, true);

  const openCancel = (d: StoreDelivery) => {
    setCancelTarget(d);
    setCancelReason("");
    setCancelError(null);
  };

  const confirmCancel = async () => {
    if (!cancelTarget || !cancelReason || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await cancelDelivery(cancelTarget.id, cancelReason);
      cancelledByMeRef.current.add(cancelTarget.id);
      showToast("Entrega cancelada.", "success");
      setCancelTarget(null);
      await load();
    } catch (err) {
      setCancelError(toStorePanelError(err).message);
    } finally {
      setCancelling(false);
    }
  };

  /** "Recebi de volta": a loja confirma que o item não entregue voltou. */
  const confirmReturn = async (d: StoreDelivery) => {
    if (confirmingReturnId !== null) return;
    setConfirmingReturnId(d.id);
    try {
      await confirmStoreReturn(d.id);
      cancelledByMeRef.current.add(d.id); // sai da lista por ação da loja: sem aviso de "concluída"
      showToast("Devolução registrada.", "success");
      await load();
    } catch (err) {
      showToast(toStorePanelError(err).message, "error");
    } finally {
      setConfirmingReturnId(null);
    }
  };

  const justCreated = createdId !== null && deliveries?.some((d) => d.id === createdId && d.status === "PENDING");

  return (
    <StoreLayout title="Minhas entregas">
      {justCreated && (
        <p className="sp-alert sp-alert-success" role="status">
          <FiCheckCircle aria-hidden />
          <span>Pedido feito! Estamos chamando os motoboys. Esta tela avisa (com som) quando alguém aceitar.</span>
        </p>
      )}

      {error && deliveries !== null && (
        <p className="sp-alert sp-alert-warning" role="alert">
          <span>{error}</span>
        </p>
      )}

      {deliveries === null ? (
        <p className="sp-muted sp-center">Carregando…</p>
      ) : deliveries.length === 0 ? (
        <section className="sp-card sp-empty">
          <p className="sp-card-title">Nenhuma entrega em andamento</p>
          <p className="sp-muted">Quando você pedir uma entrega, ela aparece aqui até ser concluída.</p>
          <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate(STORE_ROUTES.request)}>
            Pedir entrega
          </button>
          <button type="button" className="sp-link" onClick={() => navigate(STORE_ROUTES.history)}>
            Ver entregas anteriores
          </button>
        </section>
      ) : (
        <>
          <div className="sp-list">
            {deliveries.map((d) => (
              <StoreDeliveryCard
                key={d.id}
                delivery={d}
                variant="active"
                onMap={(x) => setMapDeliveryId(x.id)}
                onCancel={openCancel}
                onConfirmReturn={confirmReturn}
                confirmingReturnId={confirmingReturnId}
              />
            ))}
          </div>
          <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate(STORE_ROUTES.request)}>
            Pedir outra entrega
          </button>
        </>
      )}

      {mapDeliveryId !== null && (
        <DeliveryRouteMapModal deliveryId={mapDeliveryId} isOpen onClose={() => setMapDeliveryId(null)} />
      )}

      <Modal isOpen={cancelTarget !== null} onClose={() => !cancelling && setCancelTarget(null)} title="Cancelar entrega" size="small">
        {cancelTarget && (
          <div className="sp-modal-body">
            <p>
              Cancelar a entrega nº {cancelTarget.id}
              {cancelTarget.courier ? `? ${cancelTarget.courier.name} já está a caminho da loja.` : "?"}
            </p>
            <div className="sp-field">
              <label htmlFor="sp-cancel-reason">Por que está cancelando?</label>
              <select
                id="sp-cancel-reason"
                className="sp-input"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              >
                <option value="">Escolha um motivo</option>
                {CANCEL_REASONS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            {cancelError && <p className="sp-hint-error" role="alert">{cancelError}</p>}
            <div className="sp-actions">
              <button type="button" className="sp-btn sp-btn-ghost" onClick={() => setCancelTarget(null)} disabled={cancelling}>
                Manter entrega
              </button>
              <button type="button" className="sp-btn sp-btn-danger" onClick={confirmCancel} disabled={!cancelReason || cancelling}>
                {cancelling ? "Cancelando…" : "Cancelar entrega"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </StoreLayout>
  );
};

export default StoreDeliveriesPage;
