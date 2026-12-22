import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import QRCode from "react-qr-code";
import { FiAlertTriangle, FiCheckCircle, FiCopy } from "react-icons/fi";
import {
  generateMyOpenPix,
  getMyOpen,
  getPixStatus,
  toStorePanelError,
} from "../../services/storePanelApi";
import type { StoreOpenSummary } from "../../services/storePanelTypes";
import StoreLayout from "./StoreLayout";
import {
  deriveDebtState,
  formatCountdown,
  formatDateTime,
  formatMoney,
  formatTime,
  pluralEntregas,
  STORE_ROUTES,
} from "./storePanelUtils";
import { usePolling } from "./usePolling";

const STATUS_POLL_MS = 7_000;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Pagar: o total devido, as entregas incluídas e o Pix (QR + copia-e-cola).
 * Enquanto o Pix está pendente a tela consulta sozinha e confirma o pagamento.
 */
const StorePayPage: React.FC = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<StoreOpenSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [paidAmount, setPaidAmount] = useState<number | null>(null);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pollingBusy = useRef(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setSummary(await getMyOpen());
    } catch (err) {
      setLoadError(toStorePanelError(err).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pix = summary?.pendingPayment ?? null;
  const state = summary ? deriveDebtState(summary, now) : null;
  const waitingPayment = state === "PIX_PENDING" && pix !== null;

  // Relógio da validade (só enquanto há Pix esperando).
  useEffect(() => {
    if (!waitingPayment) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waitingPayment]);

  const checkStatus = useCallback(async () => {
    if (!pix || pollingBusy.current) return;
    pollingBusy.current = true;
    try {
      const current = await getPixStatus(pix.id);
      if (current.status === "PAID") {
        setPaidAmount(current.amount || pix.amount);
        await load();
      } else if (current.status !== "PENDING" || current.expired) {
        await load();
      }
    } catch {
      /* falha de uma consulta não interrompe: a próxima tenta de novo */
    } finally {
      pollingBusy.current = false;
    }
  }, [pix, load]);

  usePolling(checkStatus, STATUS_POLL_MS, waitingPayment);

  const generate = async () => {
    if (generating) return;
    setGenerating(true);
    setGenerateError(null);
    setPaidAmount(null);
    setCopied(null);
    try {
      setSummary(await generateMyOpenPix());
      setNow(Date.now());
    } catch (err) {
      setGenerateError(toStorePanelError(err).message);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!pix) return;
    setCopied((await copyText(pix.pixQrCode)) ? "ok" : "fail");
  };

  const renderDeliveries = () =>
    summary && summary.deliveries.length > 0 ? (
      <section className="sp-card" aria-label="Entregas incluídas">
        <p className="sp-card-title">Entregas incluídas ({summary.deliveries.length})</p>
        <ul className="sp-pay-list">
          {summary.deliveries.map((d) => (
            <li key={d.id}>
              <span>
                <strong>{d.toAddress || `Entrega nº ${d.id}`}</strong>
                <span className="sp-muted">
                  {[d.neighborhood, formatDateTime(d.completedAt), d.courierName].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="sp-pay-list-value">{formatMoney(d.shippingFee)}</span>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  let body: React.ReactNode;

  if (loadError) {
    body = (
      <section className="sp-card">
        <p className="sp-muted">{loadError}</p>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={load}>Tentar de novo</button>
      </section>
    );
  } else if (!summary || !state) {
    body = <p className="sp-muted sp-center">Consultando…</p>;
  } else if (state === "NOTHING") {
    body = (
      <section className="sp-card sp-debt is-clear sp-center">
        <p className="sp-debt-title"><FiCheckCircle aria-hidden /> {paidAmount !== null ? "Pagamento confirmado!" : "Nada a pagar"}</p>
        <p className="sp-muted">
          {paidAmount !== null
            ? `Recebemos seu Pix de ${formatMoney(paidAmount)}. Obrigado!`
            : "Você está em dia. Quando uma entrega for concluída, o valor aparece aqui."}
        </p>
        <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate(STORE_ROUTES.request)}>
          Pedir entrega
        </button>
      </section>
    );
  } else {
    const remaining = pix ? formatCountdown(pix.expiresAt, now) : "";
    const newAfterPix = pix && summary.totalAmount - pix.amount > 0.009 ? summary.totalAmount - pix.amount : 0;
    body = (
      <>
        {paidAmount !== null && (
          <p className="sp-alert sp-alert-success" role="status">
            <FiCheckCircle aria-hidden />
            <span>Pagamento de {formatMoney(paidAmount)} confirmado. Ainda há entregas novas para pagar.</span>
          </p>
        )}

        <section className="sp-card sp-debt sp-center" aria-label="Total a pagar">
          <p className="sp-card-kicker">Você deve</p>
          <p className="sp-debt-amount">{formatMoney(summary.totalAmount)}</p>
          {summary.deliveryCount > 0 && <p className="sp-muted">{pluralEntregas(summary.deliveryCount)}</p>}
          {summary.blocked && (
            <p className="sp-alert sp-alert-danger" role="alert">
              <FiAlertTriangle aria-hidden />
              <span>{summary.blockedMessage || "Novos pedidos estão bloqueados até o pagamento."}</span>
            </p>
          )}
        </section>

        {state === "PIX_PENDING" && pix ? (
          <section className="sp-card sp-pix sp-center" aria-label="Pix">
            <p className="sp-card-title">Pague {formatMoney(pix.amount)} com Pix</p>
            {pix.pixQrCode ? (
              <>
                <div className="sp-qr" data-testid="sp-pix-qr">
                  <QRCode value={pix.pixQrCode} size={220} />
                </div>
                <p className="sp-muted">Aponte a câmera do app do banco para o código, ou copie e cole.</p>
                <button type="button" className="sp-btn sp-btn-pay sp-btn-big" onClick={handleCopy}>
                  <FiCopy aria-hidden /> {copied === "ok" ? "Código copiado!" : "Copiar código Pix"}
                </button>
                {copied === "fail" && (
                  <>
                    <p className="sp-hint-warn">Não deu para copiar sozinho. Selecione o código abaixo e copie.</p>
                    <textarea className="sp-input sp-pix-code" readOnly value={pix.pixQrCode} rows={4} onFocus={(e) => e.target.select()} aria-label="Código Pix copia e cola" />
                  </>
                )}
              </>
            ) : (
              <p className="sp-hint-warn">O código deste Pix não está disponível. Gere um novo.</p>
            )}
            <p className="sp-pix-validity" aria-live="off">
              {remaining ? (
                <>Vale por mais <strong>{remaining}</strong>{pix.expiresAt ? ` (até ${formatTime(pix.expiresAt)})` : ""}</>
              ) : pix.expiresAt ? (
                <>Vale até {formatDateTime(pix.expiresAt)}</>
              ) : null}
            </p>
            <p className="sp-muted" role="status">Aguardando o pagamento… esta tela confirma sozinha.</p>
            {newAfterPix > 0 && (
              <p className="sp-muted">
                Entregas feitas depois deste Pix ({formatMoney(newAfterPix)}) entram no próximo.
              </p>
            )}
            {!pix.pixQrCode && (
              <button type="button" className="sp-btn sp-btn-pay" onClick={generate} disabled={generating}>
                {generating ? "Gerando Pix…" : "Gerar novo Pix"}
              </button>
            )}
          </section>
        ) : (
          <section className="sp-card sp-center" aria-label="Pix">
            {state === "PIX_EXPIRED" && (
              <p className="sp-alert sp-alert-warning" role="status">
                <FiAlertTriangle aria-hidden />
                <span>O Pix anterior venceu sem pagamento. Gere um novo para pagar.</span>
              </p>
            )}
            <button type="button" className="sp-btn sp-btn-pay sp-btn-big" onClick={generate} disabled={generating}>
              {generating
                ? "Gerando Pix…"
                : state === "PIX_EXPIRED"
                ? "Gerar novo Pix"
                : `Pagar ${formatMoney(summary.totalAmount)} com Pix`}
            </button>
            <p className="sp-muted">Um Pix só paga todas as entregas da lista.</p>
          </section>
        )}

        {generateError && (
          <p className="sp-alert sp-alert-danger" role="alert">
            <FiAlertTriangle aria-hidden />
            <span>{generateError}</span>
          </p>
        )}

        {renderDeliveries()}
      </>
    );
  }

  return <StoreLayout title="Pagar">{body}</StoreLayout>;
};

export default StorePayPage;
