import React from "react";
import { FiAlertCircle, FiCheckCircle, FiCornerUpLeft, FiMap, FiNavigation, FiPhone, FiXCircle } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";
import type { StoreDelivery } from "../../services/storePanelTypes";
import {
  buildCodeMessage,
  deliveryCodeOf,
  buildTimeline,
  buildWhatsAppLink,
  canCancel,
  deliveryHeadline,
  destinationsOf,
  formatDateTime,
  formatKm,
  formatMoney,
  formatPhone,
  deliveryBadge,
  returnItemsText,
  returnOpen,
  stopProgressText,
} from "./storePanelUtils";

interface StoreDeliveryCardProps {
  delivery: StoreDelivery;
  /** "active": cartão completo (linha do tempo, código, ações). "history": resumo. */
  variant: "active" | "history";
  onMap?: (delivery: StoreDelivery) => void;
  onCancel?: (delivery: StoreDelivery) => void;
  /** "Recebi de volta" (item não entregue que voltou para a loja). Sem isto o botão não aparece. */
  onConfirmReturn?: (delivery: StoreDelivery) => void;
  /** id da entrega cuja devolução está sendo confirmada agora (botão ocupado). */
  confirmingReturnId?: number | null;
}

const paymentLabel = (d: StoreDelivery): { text: string; tone: string } | null => {
  if (d.status !== "COMPLETED") return null;
  if (d.paymentStatus === "PAID") return { text: "Pago", tone: "done" };
  if (d.paymentStatus === "PENDING") return { text: "Pix gerado", tone: "waiting" };
  return { text: "A pagar", tone: "waiting" };
};

const StoreDeliveryCard: React.FC<StoreDeliveryCardProps> = ({ delivery: d, variant, onMap, onCancel, onConfirmReturn, confirmingReturnId = null }) => {
  const destinations = destinationsOf(d);
  const badge = deliveryBadge(d);
  const payment = paymentLabel(d);
  const isActive = variant === "active";
  const codePhone = d.stops[0]?.recipientPhone || d.recipientPhone;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const progress = stopProgressText(d);
  // Um código só por entrega, que vale para todas as paradas.
  const code = isActive && d.status !== "COMPLETED" && d.status !== "CANCELLED" ? deliveryCodeOf(d) : "";
  const manyStops = d.stops.length > 1;

  return (
    <article className="sp-card sp-delivery" aria-label={`Entrega ${d.id}`}>
      <header className="sp-delivery-head">
        <div>
          <p className="sp-delivery-title">{isActive ? deliveryHeadline(d) : badge.label}</p>
          <p className="sp-muted">
            Entrega nº {d.id}
            {d.createdAt ? ` · ${formatDateTime(d.createdAt)}` : ""}
          </p>
        </div>
        <span className={`sp-badge is-${badge.tone}`}>{badge.label}</span>
      </header>

      {returnOpen(d) && (
        <div className="sp-return" role="status">
          <FiCornerUpLeft aria-hidden />
          <div>
            <p className="sp-return-title">
              {d.returnStatus === "RETURNED"
                ? `O motoboy informou que devolveu ${returnItemsText(d)}`
                : `Aguardando devolução de ${returnItemsText(d)}`}
            </p>
            <p className="sp-return-text">
              {d.returnStatus === "RETURNED"
                ? "Confirme quando o que não foi entregue estiver de volta na loja."
                : "O motoboy deve trazer de volta à loja o que não foi entregue."}
            </p>
          </div>
          {onConfirmReturn && (
            <button
              type="button"
              className="sp-btn sp-btn-primary"
              onClick={() => onConfirmReturn(d)}
              disabled={confirmingReturnId === d.id}
            >
              {confirmingReturnId === d.id ? "Registrando…" : "Recebi de volta"}
            </button>
          )}
        </div>
      )}

      {isActive && (
        <ol className="sp-timeline" aria-label="Andamento">
          {buildTimeline(d).map((step) => (
            <li key={step.key} className={`is-${step.state}`}>
              <span className="sp-timeline-dot" aria-hidden />
              <span className="sp-timeline-label">{step.label}</span>
              <span className="sp-timeline-time">{step.time}</span>
            </li>
          ))}
        </ol>
      )}

      {progress && <p className="sp-progress">{progress}</p>}

      <ul className="sp-destinations">
        {destinations.map((dest, i) => (
          <li key={dest.id ?? `${dest.address}-${i}`} className={[dest.done ? "is-done" : "", dest.target ? "is-target" : ""].filter(Boolean).join(" ")}>
            <span className="sp-destination-index" aria-hidden>{destinations.length > 1 ? dest.number : "→"}</span>
            <span>
              {destinations.length > 1 && <span className="sp-visually-hidden">Parada {dest.number}: </span>}
              <strong>{dest.address || "Endereço não informado"}</strong>
              {(dest.neighborhood || dest.referencePoint || dest.recipientName) && (
                <span className="sp-destination-extra">
                  {[dest.neighborhood, dest.referencePoint, dest.recipientName && `Para ${dest.recipientName}`]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
              {dest.outcome && (
                <span className={`sp-stop-outcome is-${dest.outcome.kind}`}>
                  {dest.outcome.kind === "delivered" ? <FiCheckCircle aria-hidden /> : <FiAlertCircle aria-hidden />}
                  <span>
                    <strong>{dest.outcome.text}</strong>
                    {dest.outcome.reason && `: ${dest.outcome.reason}`}
                    {dest.outcome.note && <span className="sp-stop-outcome-note">“{dest.outcome.note}”</span>}
                  </span>
                </span>
              )}
              {dest.target && (
                <span className="sp-stop-target">
                  <FiNavigation aria-hidden /> Motoboy a caminho desta parada
                </span>
              )}
              {code && manyStops && dest.pending && (
                <span className="sp-stop-code">
                  <a
                    className="sp-btn sp-btn-whatsapp sp-btn-small"
                    href={buildWhatsAppLink(dest.recipientPhone, buildCodeMessage(d, origin, code))}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Enviar o código pelo WhatsApp para a parada ${dest.number}`}
                  >
                    <FaWhatsapp aria-hidden /> Enviar código no WhatsApp
                  </a>
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <dl className="sp-facts">
        {d.courier && (
          <div>
            <dt>Motoboy</dt>
            <dd>
              {d.courier.name}
              {d.vehicleLabel ? ` · ${d.vehicleLabel}` : ""}
            </dd>
          </div>
        )}
        {d.shippingFee !== null && (
          <div>
            <dt>Frete</dt>
            <dd>
              {formatMoney(d.shippingFee)}
              {d.distanceKm ? ` · ${formatKm(d.distanceKm)}` : ""}
            </dd>
          </div>
        )}
        {d.travelledKm !== null && (
          <div>
            <dt>Percorrido</dt>
            <dd>{formatKm(d.travelledKm)}</dd>
          </div>
        )}
        {d.returnStatus === "CONFIRMED_BY_STORE" && (
          <div>
            <dt>Devolução</dt>
            <dd>Recebida pela loja</dd>
          </div>
        )}
        {d.returnFee !== null && (
          <div>
            <dt>Taxa de devolução</dt>
            <dd>{formatMoney(d.returnFee)} <span className="sp-muted">(já no frete)</span></dd>
          </div>
        )}
        {payment && (
          <div>
            <dt>Pagamento</dt>
            <dd><span className={`sp-badge is-${payment.tone}`}>{payment.text}</span></dd>
          </div>
        )}
        {d.status === "CANCELLED" && d.cancellationReason && (
          <div>
            <dt>Motivo</dt>
            <dd>{d.cancellationReason}</dd>
          </div>
        )}
      </dl>

      {code && (
        <div className="sp-code">
          <div>
            <p className="sp-card-kicker">Código do destinatário</p>
            <p className="sp-code-value" aria-label={`Código ${code.split("").join(" ")}`}>{code}</p>
            <p className="sp-muted">
              Quem recebe diz este código ao motoboy.{manyStops ? " Vale para todas as paradas." : ""}
            </p>
          </div>
          {!manyStops && (
            <a
              className="sp-btn sp-btn-whatsapp"
              href={buildWhatsAppLink(codePhone, buildCodeMessage(d, origin, code))}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FaWhatsapp aria-hidden /> Enviar pelo WhatsApp
            </a>
          )}
        </div>
      )}

      {(onMap || (isActive && d.courier?.phone) || (onCancel && canCancel(d))) && (
        <div className="sp-actions">
          {onMap && (
            <button type="button" className="sp-btn sp-btn-ghost" onClick={() => onMap(d)}>
              <FiMap aria-hidden /> Ver no mapa
            </button>
          )}
          {isActive && d.courier?.phone && (
            <a className="sp-btn sp-btn-ghost" href={`tel:${d.courier.phone.replace(/\D/g, "")}`}>
              <FiPhone aria-hidden /> Ligar: {formatPhone(d.courier.phone)}
            </a>
          )}
          {onCancel && canCancel(d) && (
            <button type="button" className="sp-btn sp-btn-danger-ghost" onClick={() => onCancel(d)}>
              <FiXCircle aria-hidden /> Cancelar entrega
            </button>
          )}
        </div>
      )}
    </article>
  );
};

export default StoreDeliveryCard;
