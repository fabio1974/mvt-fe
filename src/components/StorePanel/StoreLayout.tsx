import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FiHome, FiPlusCircle, FiTruck, FiDollarSign, FiClock } from "react-icons/fi";
import PageContainer from "../Generic/PageContainer";
import { STORE_ROUTES } from "./storePanelUtils";
import "./StorePanel.css";

const NAV_ITEMS = [
  { path: STORE_ROUTES.home, label: "Início", icon: <FiHome aria-hidden /> },
  { path: STORE_ROUTES.request, label: "Pedir", icon: <FiPlusCircle aria-hidden /> },
  { path: STORE_ROUTES.deliveries, label: "Entregas", icon: <FiTruck aria-hidden /> },
  { path: STORE_ROUTES.pay, label: "Pagar", icon: <FiDollarSign aria-hidden /> },
  { path: STORE_ROUTES.history, label: "Histórico", icon: <FiClock aria-hidden /> },
];

/** Atalhos das 5 telas da loja — sempre visíveis, inclusive no celular (sem depender do menu lateral). */
export const StoreNav: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <nav className="sp-nav" aria-label="Entregas da loja">
      {NAV_ITEMS.map((item) => {
        const active = pathname === item.path;
        return (
          <button
            key={item.path}
            type="button"
            className={`sp-nav-item${active ? " is-active" : ""}`}
            aria-current={active ? "page" : undefined}
            onClick={() => navigate(item.path)}
          >
            <span className="sp-nav-icon">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

interface StoreLayoutProps {
  title: string;
  /** Tela com mapa grande ao lado (no desktop ocupa a largura toda). */
  wide?: boolean;
  children: React.ReactNode;
}

/** Moldura das telas internas da loja: trilha do projeto + atalhos + coluna única. */
const StoreLayout: React.FC<StoreLayoutProps> = ({ title, wide = false, children }) => (
  <PageContainer title={title}>
    <div className={`sp-page${wide ? " is-wide" : ""}`}>
      <StoreNav />
      {children}
    </div>
  </PageContainer>
);

export default StoreLayout;
