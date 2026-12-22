import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiChevronDown, FiChevronRight, FiHome, FiMapPin } from "react-icons/fi";
import { api } from "../../services/api";
import { getUserName } from "../../utils/auth";
import { useHeaderCollapsed } from "../../hooks/useHeaderCollapsed";
import MobileAppBanner from "../Dashboard/MobileAppBanner";
import MyStoreCard from "../Dashboard/MyStoreCard";
import ShareMenuCard from "../Dashboard/ShareMenuCard";
import StoreOpenToggle from "../Dashboard/StoreOpenToggle";
import {
  getMyActiveDeliveries,
  getMyOpen,
  getStoreOrigin,
  toStorePanelError,
} from "../../services/storePanelApi";
import type { StoreDelivery, StoreOpenSummary, StoreOrigin } from "../../services/storePanelTypes";
import StoreDebtCard from "./StoreDebtCard";
import { StoreNav } from "./StoreLayout";
import { deliveryHeadline, destinationsOf, STORE_ROUTES, deliveryBadge } from "./storePanelUtils";
import { usePolling } from "./usePolling";
import "../Generic/EntityCRUD.css";
import "./StorePanel.css";

const ACTIVE_POLL_MS = 10_000;

/**
 * Tela inicial da loja: o que fazer agora (pedir entrega), o que está acontecendo
 * (entregas em andamento) e quanto deve (Pix). Abaixo, o que já existia para a
 * loja do Zapi10 Food (vitrine e cardápio).
 */
const StoreHomePage: React.FC = () => {
  const navigate = useNavigate();
  const userName = getUserName();
  const [headerCollapsed, toggleHeader] = useHeaderCollapsed();

  const [origin, setOrigin] = useState<StoreOrigin | null>(null);
  const [summary, setSummary] = useState<StoreOpenSummary | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [active, setActive] = useState<StoreDelivery[] | null>(null);

  // Aberta/fechada (Zapi10 Food) — mesmo comportamento da tela inicial antiga.
  const [storeOpen, setStoreOpen] = useState<boolean | null>(null);
  // O perfil da loja nasce na 1ª consulta a /store-profile/me: o cartão "como seus clientes veem"
  // só pede os dados depois dela (antes disso o backend ainda não tem o que devolver).
  const [profileChecked, setProfileChecked] = useState(false);
  const [togglingStore, setTogglingStore] = useState(false);

  const loadSummary = useCallback(async () => {
    setSummaryError(null);
    try {
      setSummary(await getMyOpen());
    } catch (err) {
      setSummary(null);
      setSummaryError(toStorePanelError(err).message);
    }
  }, []);

  const loadActive = useCallback(async () => {
    try {
      setActive(await getMyActiveDeliveries());
    } catch {
      setActive((prev) => prev ?? []);
    }
  }, []);

  useEffect(() => {
    getStoreOrigin()
      .then(setOrigin)
      .catch(() => setOrigin(null));
    loadSummary();
    loadActive();
    api
      .get<{ isOpen: boolean }>("/api/store-profile/me")
      .then((res) => {
        setStoreOpen(!!res.data.isOpen);
        setProfileChecked(true);
      })
      .catch(() => {
        /* sem perfil de loja: o interruptor não aparece */
        setProfileChecked(true);
      });
  }, [loadSummary, loadActive]);

  usePolling(loadActive, ACTIVE_POLL_MS, true);

  const toggleStore = async () => {
    if (togglingStore || storeOpen === null) return;
    setTogglingStore(true);
    const next = !storeOpen;
    setStoreOpen(next);
    try {
      const res = await api.patch<{ isOpen: boolean }>("/api/store-profile/me/toggle");
      setStoreOpen(!!res.data.isOpen);
    } catch {
      setStoreOpen(!next);
    } finally {
      setTogglingStore(false);
    }
  };

  const missingAddress = origin !== null && !origin.hasCoordinates;
  const blocked = summary?.blocked === true;

  return (
    <div className="entity-crud-container">
      <div className="entity-crud-breadcrumb">
        <div className="breadcrumb-content">
          <div className="breadcrumb-item breadcrumb-current">
            <FiHome className="breadcrumb-icon" />
            <span>Início</span>
          </div>
        </div>
        <StoreOpenToggle isOpen={storeOpen} busy={togglingStore} onToggle={toggleStore} />
        {headerCollapsed && (
          <button className="breadcrumb-expand-header-btn" onClick={toggleHeader} title="Mostrar header">
            <FiChevronDown size={16} />
          </button>
        )}
      </div>

      <div className="sp-page">
        <StoreNav />

        <h1 className="sp-hello">Olá, {userName || "lojista"}</h1>

        {missingAddress ? (
          <section className="sp-card sp-alert-card" aria-label="Endereço da loja">
            <p className="sp-card-title"><FiMapPin aria-hidden /> Cadastre o endereço da loja</p>
            <p className="sp-muted">
              O motoboy precisa saber onde buscar. Informe o endereço e marque o ponto no mapa — é só uma vez.
            </p>
            <button type="button" className="sp-btn sp-btn-primary" onClick={() => navigate(STORE_ROUTES.address)}>
              Cadastrar endereço
            </button>
          </section>
        ) : (
          <button
            type="button"
            className="sp-cta"
            onClick={() => navigate(blocked ? STORE_ROUTES.pay : STORE_ROUTES.request)}
            disabled={origin === null}
          >
            <span className="sp-cta-emoji" aria-hidden>🛵</span>
            <span className="sp-cta-text">
              <span className="sp-cta-title">Pedir entrega</span>
              <span className="sp-cta-sub">
                {origin === null
                  ? "Carregando…"
                  : blocked
                  ? "Pague o Pix para voltar a pedir"
                  : `Saindo de: ${origin.address}`}
              </span>
            </span>
            <FiChevronRight aria-hidden />
          </button>
        )}

        <StoreDebtCard
          summary={summary}
          error={summaryError}
          onPay={() => navigate(STORE_ROUTES.pay)}
          onRetry={loadSummary}
        />

        <section className="sp-card" aria-label="Entregas em andamento">
          <div className="sp-card-head">
            <p className="sp-card-title">Entregas em andamento</p>
            {active && active.length > 0 && (
              <button type="button" className="sp-link" onClick={() => navigate(STORE_ROUTES.deliveries)}>
                Ver todas
              </button>
            )}
          </div>
          {active === null ? (
            <p className="sp-muted">Carregando…</p>
          ) : active.length === 0 ? (
            <p className="sp-muted">Nenhuma entrega em andamento agora.</p>
          ) : (
            <ul className="sp-mini-list">
              {active.slice(0, 4).map((d) => {
                const dest = destinationsOf(d);
                return (
                  <li key={d.id}>
                    <button type="button" onClick={() => navigate(STORE_ROUTES.deliveries)}>
                      <span>
                        <strong>{deliveryHeadline(d)}</strong>
                        <span className="sp-muted">
                          {dest.length > 1 ? `${dest.length} paradas` : dest[0]?.address || `Entrega nº ${d.id}`}
                        </span>
                      </span>
                      <span className={`sp-badge is-${deliveryBadge(d).tone}`}>{deliveryBadge(d).label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Sua loja no Zapi10 Food" className="sp-food">
          <h2 className="sp-section-title">Como seus clientes veem você</h2>
          {profileChecked && <MyStoreCard isOpenOverride={storeOpen} />}
          <ShareMenuCard />
        </section>

        <MobileAppBanner userName={userName || undefined} />
      </div>
    </div>
  );
};

export default StoreHomePage;
