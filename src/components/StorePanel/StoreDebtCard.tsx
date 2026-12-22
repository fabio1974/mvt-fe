import React from "react";
import { FiAlertTriangle, FiCheckCircle } from "react-icons/fi";
import type { StoreOpenSummary } from "../../services/storePanelTypes";
import { deriveDebtState, formatMoney, formatTime, pluralEntregas } from "./storePanelUtils";

interface StoreDebtCardProps {
  /** null enquanto carrega. */
  summary: StoreOpenSummary | null;
  /** Mensagem amigável quando a consulta falhou. */
  error: string | null;
  onPay: () => void;
  onRetry: () => void;
  /** Para teste/contagem: "agora" em ms. */
  nowMs?: number;
}

/** Cartão "Você deve R$ X" da tela inicial. Um botão só, que muda conforme a situação. */
const StoreDebtCard: React.FC<StoreDebtCardProps> = ({ summary, error, onPay, onRetry, nowMs }) => {
  if (error) {
    return (
      <section className="sp-card" aria-label="Pagamentos">
        <p className="sp-card-kicker">Pagamentos</p>
        <p className="sp-muted">{error}</p>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={onRetry}>Tentar de novo</button>
      </section>
    );
  }

  if (!summary) {
    return (
      <section className="sp-card" aria-label="Pagamentos" aria-busy="true">
        <p className="sp-card-kicker">Pagamentos</p>
        <p className="sp-muted">Consultando…</p>
      </section>
    );
  }

  const state = deriveDebtState(summary, nowMs ?? Date.now());

  if (state === "NOTHING") {
    return (
      <section className="sp-card sp-debt is-clear" aria-label="Pagamentos">
        <p className="sp-debt-title"><FiCheckCircle aria-hidden /> Nada a pagar</p>
        <p className="sp-muted">Você está em dia. As entregas concluídas aparecem aqui para pagar com Pix.</p>
      </section>
    );
  }

  const pix = summary.pendingPayment;
  const detail =
    state === "PIX_PENDING"
      ? `Pix gerado${pix?.expiresAt ? ` · vale até ${formatTime(pix.expiresAt)}` : ""}`
      : state === "PIX_EXPIRED"
      ? "O Pix anterior venceu. Gere um novo para pagar."
      : summary.deliveryCount > 0
      ? `${pluralEntregas(summary.deliveryCount)} para pagar`
      : "Entregas concluídas para pagar";
  const action = state === "PIX_PENDING" ? "Ver Pix e pagar" : state === "PIX_EXPIRED" ? "Gerar novo Pix" : "Pagar com Pix";

  return (
    <section className={`sp-card sp-debt${summary.blocked ? " is-blocked" : ""}`} aria-label="Pagamentos">
      <p className="sp-card-kicker">Você deve</p>
      <p className="sp-debt-amount">{formatMoney(summary.totalAmount)}</p>
      <p className="sp-muted">{detail}</p>
      {summary.blocked && (
        <p className="sp-alert sp-alert-danger" role="alert">
          <FiAlertTriangle aria-hidden />
          <span>{summary.blockedMessage || "Novos pedidos estão bloqueados até o pagamento."}</span>
        </p>
      )}
      <button type="button" className="sp-btn sp-btn-pay" onClick={onPay}>{action}</button>
    </section>
  );
};

export default StoreDebtCard;
