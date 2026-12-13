import { LogOut, MessageCircle } from "lucide-react";
import BrandMark from "../Brand/BrandMark";
import AppDownloadCard from "./AppDownloadCard";
import { getUserName, getUserRole } from "../../utils/auth";
import { preferredAppFor, type AppId, type PublicRole } from "../../config/apps";
import { buildSupportWhatsappUrl } from "../../config/support";
import "../LandingPage/AppsLanding.css";
import "./AppHandoff.css";

function logout() {
  localStorage.clear();
  window.location.href = "/login";
}

/**
 * Tela única do cliente e do motorista que entram pela web. O uso é todo pelo app:
 * aqui ele só encontra o caminho para baixar o app certo e entrar com o mesmo login.
 */
export default function GetTheAppPage() {
  const rawRole = (getUserRole() || "").replace(/^ROLE_/, "").toUpperCase();
  const role: PublicRole = rawRole === "COURIER" ? "COURIER" : "CUSTOMER";
  const firstName = (getUserName() || "").trim().split(/\s+/)[0];
  const preferred = preferredAppFor(role);
  // Motorista/entregador só usa o Zapi10 (o Food não recebe corridas). Cliente: o app que
  // escolheu no cadastro primeiro, o outro em seguida.
  const apps: AppId[] = role === "COURIER" ? ["zapi10"] : [preferred, preferred === "food" ? "zapi10" : "food"];

  const steps =
    role === "COURIER"
      ? [
          "Baixe o app Zapi10 no seu celular.",
          "Entre com o mesmo e-mail e senha do cadastro.",
          "Complete seus dados no app (veículo, chave Pix e tipo de serviço) para começar a receber corridas e entregas.",
        ]
      : [
          "Baixe o app no seu celular.",
          "Entre com o mesmo e-mail e senha do cadastro.",
          "Pronto: é só fazer seu pedido pelo app.",
        ];

  return (
    <div className="ah-page" data-testid="get-the-app-page">
      <header className="ah-topbar">
        <BrandMark onDark height={34} />
        <button type="button" className="ah-logout" onClick={logout}>
          <LogOut size={16} /> Sair
        </button>
      </header>

      <main className="ah-main">
        <h1 className="ah-title">{firstName ? `Olá, ${firstName}!` : "Olá!"} Sua conta está pronta.</h1>
        <p className="ah-lead">
          O Zapi10 funciona pelo aplicativo. Baixe o app e entre com o mesmo e-mail e senha.
        </p>

        <ol className="ah-steps">
          {steps.map((s, i) => (
            <li key={s}>
              <span className="ah-step-n">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>

        <div className={`ah-cards ah-cards-${apps.length}`}>
          {apps.map((app, i) => (
            <AppDownloadCard
              key={app}
              app={app}
              role={role}
              highlight={i === 0}
            />
          ))}
        </div>
        {role === "CUSTOMER" && (
          <p className="ah-note">Os dois apps usam a mesma conta: baixe também o outro quando quiser.</p>
        )}

        <a
          className="ah-help"
          href={buildSupportWhatsappUrl("Olá! Preciso de ajuda para usar o app Zapi10.")}
          target="_blank"
          rel="noopener noreferrer"
        >
          <MessageCircle size={16} /> Precisa de ajuda? Fale no WhatsApp
        </a>
      </main>
    </div>
  );
}
