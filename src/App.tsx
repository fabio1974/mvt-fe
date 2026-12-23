import "./App.css";
import { lazy, Suspense } from "react";
import Header from "./components/Header/Header";
import Footer from "./components/Footer/Footer";
import Sidebar from "./components/Sidebar/Sidebar";
import ActivationGate from "./components/activation/ActivationGate";
import Toast from "./components/Common/Toast";
import SessionExpiredOverlay from "./components/Common/SessionExpiredOverlay";
import MetadataLoader from "./components/Common/MetadataLoader";
import { MetadataProvider } from "./contexts/MetadataContext";
import { NewOrderAlertProvider } from "./hooks/useNewOrderAlert";
import NewOrderAlertModal from "./components/NewOrderAlert/NewOrderAlertModal";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useState, useEffect } from "react";
import { registerToast } from "./utils/toast";
import { installAudioUnlock } from "./utils/newOrderSound";
import { getUserRole, mustChangePassword, CREATE_PASSWORD_PATH } from "./utils/auth";
import { isAppOnlyRole } from "./components/AppHandoff/appOnlyRole";
import { isStoreOwnerRole, STORE_ROUTES } from "./components/StorePanel/storePanelUtils";
import { useDarkMode } from "./hooks/useDarkMode";
import { useHeaderCollapsed } from "./hooks/useHeaderCollapsed";

// Página pública de rastreamento (sem layout autenticado)
const TrackingPage = lazy(() => import("./components/Tracking/TrackingPage"));

// Página pública de cardápio por loja (/c/<slug>) — funil pro download do app.
// Renderiza fora do layout autenticado, distribuída como link de WhatsApp.
const PublicMenuPage = lazy(() => import("./components/PublicMenu/PublicMenuPage"));

// Página pública de promoções (/promocoes) — slides de cada campanha pro download
// do app. Renderiza fora do layout autenticado, distribuída como link de propaganda.
const PromotionsPage = lazy(() => import("./components/Promotions/PromotionsPage"));

// Lazy load das páginas para code splitting
const LandingPage = lazy(() => import("./components/LandingPage/LandingPage"));
const GetTheAppPage = lazy(() => import("./components/AppHandoff/GetTheAppPage"));
const DownloadRedirectPage = lazy(() => import("./components/AppHandoff/DownloadRedirectPage"));
const GroupLinkPage = lazy(() => import("./components/Groups/GroupLinkPage"));
const Dashboard = lazy(() => import("./components/Dashboard/Dashboard"));
const LoginRegisterPage = lazy(() => import("./components/Auth/LoginRegisterPage"));
const ResetPasswordPage = lazy(() => import("./components/Auth/ResetPasswordPage"));
const ForgotPasswordPage = lazy(() => import("./components/Auth/ForgotPasswordPage"));
const NewPasswordPage = lazy(() => import("./components/Auth/NewPasswordPage"));
const ConfirmEmailPage = lazy(() => import("./components/Auth/ConfirmEmailPage"));
const ResendConfirmationPage = lazy(() => import("./components/Auth/ResendConfirmationPage"));
const ChangePasswordPage = lazy(() => import("./components/Auth/ChangePasswordPage"));
// Primeiro acesso do gerente convidado: troca obrigatória da senha temporária.
const CreatePasswordPage = lazy(() => import("./components/Auth/CreatePasswordPage"));
const PublicRouteGuard = lazy(() => import("./components/Auth/PublicRouteGuard"));
const OrganizationCRUDPage = lazy(() => import("./components/Organization/OrganizationCRUDPage"));
const OrganizerOrganizationPage = lazy(() => import("./components/Organization/OrganizerOrganizationPage"));
const CourierCRUDPage = lazy(() => import("./components/Courier/CourierCRUDPage"));
const ClientCRUDPage = lazy(() => import("./components/Client/ClientCRUDPage"));
const ManagerCRUDPage = lazy(() => import("./components/Manager/ManagerCRUDPage"));
const OrganizerInvitesPage = lazy(() => import("./components/Manager/OrganizerInvitesPage"));
const AccountInvitesPage = lazy(() => import("./components/Manager/AccountInvitesPage"));
const DeliveryCRUDPage = lazy(() => import("./components/Delivery/DeliveryCRUDPage"));
const OrganizerFinancialPage = lazy(() => import("./components/Delivery/OrganizerFinancialPage"));
const PaymentSuccessPage = lazy(() => import("./components/Payment/PaymentSuccessPage"));
const PaymentCancelPage = lazy(() => import("./components/Payment/PaymentCancelPage"));
const PaymentCRUDPage = lazy(() => import("./components/Payment/PaymentCRUDPage"));
const PersonalDataPage = lazy(() => import("./components/User/PersonalDataPage"));
const StoreProfilePage = lazy(() => import("./components/User/StoreProfilePage"));
const StoreMenuPage = lazy(() => import("./components/Store/StoreMenuPage"));
const StoreSettingsPage = lazy(() => import("./components/Store/StoreSettingsPage"));
const AddressPage = lazy(() => import("./components/User/AddressPage"));
const ConsolidatedPaymentProcessor = lazy(() => import("./components/ConsolidatedPayment/ConsolidatedPaymentProcessor"));
const SiteConfigurationCRUDPage = lazy(() => import("./components/SiteConfiguration/SiteConfigurationCRUDPage"));
const CouponCRUDPage = lazy(() => import("./components/Coupon/CouponCRUDPage"));
const AnnouncementCRUDPage = lazy(() => import("./components/Announcement/AnnouncementCRUDPage"));
const MarketingPage = lazy(() => import("./components/Marketing/MarketingPage"));
const MobileVersionReportPage = lazy(() => import("./components/Reports/MobileVersionReportPage"));
const SpecialZonesMapPage = lazy(() => import("./components/SpecialZones/SpecialZonesMapPage"));
const PixKeyPage = lazy(() => import("./components/User/PixKeyPage"));
const CourierEarningsPage = lazy(() => import("./components/Courier/CourierEarningsPage"));
const CourierWalletPage = lazy(() => import("./components/Courier/CourierWalletPage"));
const CreditCardsPage = lazy(() => import("./components/Client/CreditCardsPage"));
const PaymentPreferencePage = lazy(() => import("./components/Client/PaymentPreferencePage"));
const FoodOrderCRUDPage = lazy(() => import("./components/FoodOrder/FoodOrderCRUDPage"));
const TablesCRUDPage = lazy(() => import("./components/TableOrders/TablesCRUDPage"));
const CashReportPage = lazy(() => import("./components/Reports/CashReportPage"));
const CashRegisterPage = lazy(() => import("./components/CashRegister/CashRegisterPage"));
const RepassesPage = lazy(() => import("./components/Repasses/RepassesPage"));
const PlatformEarningsPage = lazy(() => import("./components/Reports/PlatformEarningsPage"));
const SupportPage = lazy(() => import("./components/Support/SupportPage"));
const DownloadsPage = lazy(() => import("./components/Downloads/DownloadsPage"));
// Painel da loja (só ROLE_CLIENT): pedir entrega, acompanhar, pagar o Pix e histórico.
const StoreHomePage = lazy(() => import("./components/StorePanel/StoreHomePage"));
const StoreRequestPage = lazy(() => import("./components/StorePanel/StoreRequestPage"));
const StoreDeliveriesPage = lazy(() => import("./components/StorePanel/StoreDeliveriesPage"));
const StorePayPage = lazy(() => import("./components/StorePanel/StorePayPage"));
const StoreHistoryPage = lazy(() => import("./components/StorePanel/StoreHistoryPage"));
const StoreAddressPage = lazy(() => import("./components/StorePanel/StoreAddressPage"));

// Loading fallback component
const PageLoader = () => (
  <div style={{ 
    display: "flex", 
    justifyContent: "center", 
    alignItems: "center", 
    minHeight: "50vh",
    color: "#666"
  }}>
    <div style={{ textAlign: "center" }}>
      <div style={{
        width: 40,
        height: 40,
        border: "3px solid #e5e7eb",
        borderTop: "3px solid #3b82f6",
        borderRadius: "50%",
        animation: "spin 1s linear infinite",
        margin: "0 auto 16px"
      }} />
      <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      Carregando...
    </div>
  </div>
);

interface ToastState {
  message: string;
  type: "success" | "error" | "warning" | "info";
}

function App() {
  // Usuário está logado se existe token no localStorage
  const isLoggedIn = Boolean(localStorage.getItem("authToken"));

  // Estados do sidebar
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 600);
  const [sidebarVisible, setSidebarVisible] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem("sidebarCollapsed");
    if (saved !== null) return saved === "true";
    return window.innerWidth <= 1024;
  });

  // Persistir estado do sidebar no localStorage
  useEffect(() => {
    localStorage.setItem("sidebarCollapsed", String(sidebarCollapsed));
  }, [sidebarCollapsed]);

  // Estado do header (collapse/expand) — só para CLIENT (estabelecimento).
  // Usa useHeaderCollapsed (hook compartilhado) pra que TODAS as páginas
  // (Header, PageContainer, EntityCRUD) compartilhem o mesmo source-of-truth
  // via window event "headerCollapsedChange".
  const userRole = getUserRole();
  const isClientRole = userRole === "ROLE_CLIENT" || userRole === "CLIENT";
  // Painel novo da loja: teste estrito (só "ROLE_CLIENT"). Os outros perfis seguem nas telas de sempre.
  const isStoreOwner = isLoggedIn && isStoreOwnerRole(userRole);
  const [headerCollapsed, toggleHeaderCollapsed] = useHeaderCollapsed();

  useDarkMode(isLoggedIn);

  // Estado do toast
  const [toast, setToast] = useState<ToastState | null>(null);

  // Registrar callback do toast
  useEffect(() => {
    registerToast((message, type) => {
      setToast({ message, type });
    });
  }, []);

  // Destrava o AudioContext na primeira interação do user (Chrome/Safari
  // bloqueiam autoplay até gesture). Sem isso, o ding-dong de novo pedido
  // do CLIENT é engolido silenciosamente se o pedido chegar antes do user
  // clicar em algo na página.
  useEffect(() => {
    installAudioUnlock();
  }, []);

  // Controle de responsividade
  useEffect(() => {
    function handleResize() {
      const w = window.innerWidth;
      const mobile = w <= 600;
      const medium = w > 600 && w <= 1024;

      setIsMobile(mobile);

      if (mobile) {
        setSidebarCollapsed(true);
        setSidebarVisible(false);
      } else if (medium) {
        setSidebarCollapsed(true); // só ícones em telas médias
        setSidebarVisible(true);
      } else {
        // desktop largo: expande (mas só se o usuário não tiver colapsado manualmente)
        setSidebarVisible(true);
      }
    }

    window.addEventListener("resize", handleResize);
    handleResize(); // Executa na inicialização

    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Calcular largura do sidebar
  const getSidebarWidth = () => {
    if (!isLoggedIn) return 0;
    if (isMobile) return sidebarVisible ? 60 : 0;
    return sidebarCollapsed ? 78 : 280;
  };

  const sidebarWidth = getSidebarWidth();
  const location = useLocation();

  // Guard central: senha temporária (gerente convidado) → só "Criar sua senha", antes de
  // qualquer outra tela (sem sidebar/header, que chamariam rotas bloqueadas pelo BE com
  // 403 PASSWORD_CHANGE_REQUIRED). Qualquer outra URL redireciona pra cá.
  if (isLoggedIn && mustChangePassword()) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path={CREATE_PASSWORD_PATH} element={<CreatePasswordPage />} />
          <Route path="*" element={<Navigate to={CREATE_PASSWORD_PATH} replace />} />
        </Routes>
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      </Suspense>
    );
  }

  // Rota pública de rastreamento — renderiza fora do layout principal
  if (location.pathname.startsWith("/rastreio/")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/rastreio/:token" element={<TrackingPage />} />
        </Routes>
      </Suspense>
    );
  }

  // Cardápio público por slug — renderiza fora do layout principal (sem sidebar/header).
  if (location.pathname.startsWith("/c/")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/c/:slug" element={<PublicMenuPage />} />
        </Routes>
      </Suspense>
    );
  }

  // Promoções — página pública renderizada fora do layout principal (sem sidebar/header).
  if (location.pathname.startsWith("/promocoes")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/promocoes" element={<PromotionsPage />} />
        </Routes>
      </Suspense>
    );
  }

  // Download do app (destino dos QR codes): manda para a loja certa no celular.
  if (location.pathname.startsWith("/baixar/")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/baixar/:app" element={<DownloadRedirectPage />} />
        </Routes>
      </Suspense>
    );
  }

  // Link do grupo (o gerente manda no WhatsApp): página própria, com ou sem login, para qualquer perfil.
  if (location.pathname.startsWith("/g/")) {
    return (
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/g/:code" element={<GroupLinkPage />} />
        </Routes>
      </Suspense>
    );
  }

  // Cliente e motorista usam o Zapi10 só pelo app: logados na web, qualquer URL mostra
  // apenas a tela "Continue no app" (baixar o app certo e entrar com o mesmo login).
  if (isLoggedIn && isAppOnlyRole(userRole)) {
    return (
      <Suspense fallback={<PageLoader />}>
        <GetTheAppPage />
        {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      </Suspense>
    );
  }

  // Landing e páginas de parceiros não usam a metadata do backend: para o
  // visitante deslogado, abrem mesmo com o backend fora do ar.
  const isPublicMarketingPage = !isLoggedIn && location.pathname === "/";

  return (
    <MetadataProvider>
      <MetadataLoader bypass={isPublicMarketingPage}>
        <NewOrderAlertProvider>
        <div className="App" style={{ display: "flex", minHeight: "100vh" }}>
          {/* Cadastro obrigatório do CLIENT — overlay global (z 2000) que trava a tela
              inteira, sidebar inclusa, até as pendências serem preenchidas. */}
          {isLoggedIn && isClientRole && <ActivationGate />}
          {isLoggedIn && sidebarVisible && (
            <Sidebar
              collapsed={sidebarCollapsed}
              setCollapsed={setSidebarCollapsed}
              isMobile={isMobile}
              visible={sidebarVisible}
              onClose={() => setSidebarVisible(false)}
            />
          )}
          <div
            className={isLoggedIn && isClientRole && headerCollapsed ? "header-hidden" : ""}
            style={{
              display: "flex",
              flexDirection: "column",
              minHeight: "100vh",
              marginLeft: sidebarWidth,
              width: `calc(100% - ${sidebarWidth}px)`,
              boxSizing: "border-box",
              minWidth: 0,
              paddingBottom: "60px", // Espaço para o footer fixo
              transition: "margin-left 0.3s ease, width 0.3s ease",
            }}
          >
            {(!isLoggedIn || !isClientRole || !headerCollapsed) && (
              <Header
                isMobile={isMobile}
                isLoggedIn={isLoggedIn}
                sidebarVisible={sidebarVisible}
                sidebarCollapsed={sidebarCollapsed}
                headerCollapsed={headerCollapsed}
                onToggleHeader={toggleHeaderCollapsed}
              />
            )}
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/" element={isLoggedIn ? (isStoreOwner ? <StoreHomePage /> : <Dashboard />) : <LandingPage />} />
                {/* Páginas antigas de parceiro: o cadastro agora é por app, na landing. */}
                <Route path="/parceiros" element={<Navigate to="/#cadastro" replace />} />
                <Route path="/parceiro-cliente" element={<Navigate to="/#cadastro" replace />} />
                <Route path="/login" element={<PublicRouteGuard><LoginRegisterPage /></PublicRouteGuard>} />
                <Route path="/confirm-email" element={<PublicRouteGuard><ConfirmEmailPage /></PublicRouteGuard>} />
                <Route path="/confirmar-email" element={<PublicRouteGuard><ConfirmEmailPage /></PublicRouteGuard>} />
                <Route path="/reenviar-confirmacao" element={<PublicRouteGuard><ResendConfirmationPage /></PublicRouteGuard>} />
                <Route path="/recuperar-senha" element={<PublicRouteGuard><ResetPasswordPage /></PublicRouteGuard>} />
                <Route path="/esqueci-senha" element={<PublicRouteGuard><ForgotPasswordPage /></PublicRouteGuard>} />
                <Route path="/nova-senha" element={<PublicRouteGuard><NewPasswordPage /></PublicRouteGuard>} />
                <Route path="/alterar-senha" element={<ChangePasswordPage />} />
                <Route path={CREATE_PASSWORD_PATH} element={isLoggedIn ? <CreatePasswordPage /> : <Navigate to="/login" replace />} />
                <Route path="/organizacao" element={<OrganizerOrganizationPage />} />
                <Route
                  path="/organizacao/gerenciar"
                  element={<OrganizationCRUDPage />}
                />
                <Route path="/estabelecimentos" element={<ClientCRUDPage />} />
                <Route path="/gerentes" element={<ManagerCRUDPage />} />
                <Route path="/gerentes/convidar" element={<OrganizerInvitesPage />} />
                <Route path="/estabelecimentos/convidar" element={<AccountInvitesPage kind="store" />} />
                <Route path="/motoristas/convidar" element={<AccountInvitesPage kind="courier" />} />
                <Route path="/garcons/convidar" element={<AccountInvitesPage kind="waiter" />} />
                <Route path="/motoboy" element={<CourierCRUDPage />} />
                <Route path="/deliveries" element={isStoreOwner ? <Navigate to={STORE_ROUTES.deliveries} replace /> : <DeliveryCRUDPage />} />
                <Route path={STORE_ROUTES.request} element={isStoreOwner ? <StoreRequestPage /> : <Navigate to="/" replace />} />
                <Route path={STORE_ROUTES.deliveries} element={isStoreOwner ? <StoreDeliveriesPage /> : <Navigate to="/" replace />} />
                <Route path={STORE_ROUTES.pay} element={isStoreOwner ? <StorePayPage /> : <Navigate to="/" replace />} />
                <Route path={STORE_ROUTES.history} element={isStoreOwner ? <StoreHistoryPage /> : <Navigate to="/" replace />} />
                <Route path={STORE_ROUTES.address} element={isStoreOwner ? <StoreAddressPage /> : <Navigate to="/" replace />} />
                <Route path="/pedidos" element={<FoodOrderCRUDPage />} />
                <Route path="/mesas" element={<TablesCRUDPage />} />
                <Route path="/relatorios/caixa" element={<CashReportPage />} />
                <Route path="/caixa" element={<CashRegisterPage />} />
                <Route path="/repasses" element={<RepassesPage />} />
                <Route path="/ganhos" element={<PlatformEarningsPage />} />
                <Route path="/suporte" element={<SupportPage />} />
                <Route path="/downloads" element={<DownloadsPage />} />
                <Route path="/pagamentos" element={<PaymentCRUDPage />} />
                <Route path="/balanco-financeiro" element={<OrganizerFinancialPage />} />
                <Route path="/dados-pessoais" element={<PersonalDataPage />} />
                <Route path="/dados-estabelecimento" element={<StoreProfilePage />} />
                <Route path="/cardapio" element={<StoreMenuPage />} />
                <Route path="/configurar-loja" element={<StoreSettingsPage />} />

                <Route path="/dados-endereco" element={<AddressPage />} />
                <Route path="/processar-pagamentos" element={<ConsolidatedPaymentProcessor />} />
                <Route path="/configuracoes" element={<SiteConfigurationCRUDPage />} />
                <Route path="/cupons" element={<CouponCRUDPage />} />
                <Route path="/anuncios" element={<AnnouncementCRUDPage />} />
                <Route path="/marketing" element={<MarketingPage />} />
                <Route path="/versoes-mobile" element={<MobileVersionReportPage />} />
                <Route path="/zonas-especiais" element={<SpecialZonesMapPage />} />
                <Route path="/payment/success" element={<PaymentSuccessPage />} />
                <Route path="/payment/cancel" element={<PaymentCancelPage />} />
                {/* /dados-bancarios desativada — substituída por /chave-pix (pix-only desde 2026-05-08) */}
                <Route path="/chave-pix" element={<PixKeyPage />} />
                <Route path="/meus-ganhos" element={<CourierEarningsPage />} />
                <Route path="/minha-carteira" element={<CourierWalletPage />} />
                <Route path="/meus-cartoes" element={<CreditCardsPage />} />
                <Route path="/preferencias-pagamento" element={<PaymentPreferencePage />} />
              </Routes>
            </Suspense>
            <Footer isLoggedIn={isLoggedIn} sidebarWidth={sidebarWidth} />
          </div>

          {/* Toast Global */}
          {toast && (
            <Toast
              message={toast.message}
              type={toast.type}
              onClose={() => setToast(null)}
            />
          )}

          {/* Overlay de sessão expirada (escuta event 'session-expired' do interceptor) */}
          <SessionExpiredOverlay />

          {/* Alerta de pedido novo pro CLIENT (Zapi-Food). Provider monta polling 5s
              quando role é CLIENT; modal só renderiza se houver PLACED não-acked. */}
          <NewOrderAlertModal />
        </div>
        </NewOrderAlertProvider>
      </MetadataLoader>
    </MetadataProvider>
  );
}

export default App;
