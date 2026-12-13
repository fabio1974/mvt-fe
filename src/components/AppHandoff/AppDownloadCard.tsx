import QRCode from "react-qr-code";
import BrandName from "../Brand/BrandName";
import FoodBrandName from "../Brand/FoodBrandName";
import StoreButtons from "../LandingPage/StoreButtons";
import { detectPlatform } from "../PublicMenu/platform";
import { APPS, ROLE_IN_APP, downloadPath, type AppId, type PublicRole } from "../../config/apps";
import carIcon from "../../assets/icon-car.png";
import motoIcon from "../../assets/icon-moto.png";
import "./AppHandoff.css";

type Props = {
  app: AppId;
  /** Perfil do usuário: muda o texto do que ele faz no app. */
  role?: PublicRole;
  /** Destaque visual ("Seu app"). */
  highlight?: boolean;
  /** Texto do destaque. */
  highlightLabel?: string;
  /** Fundo claro (dentro do formulário de cadastro) ou escuro (padrão). */
  light?: boolean;
};

/**
 * Cartão de download de um app: ícone, marca, o que o perfil faz nele, os botões da
 * App Store e do Google Play e, no computador, um QR code que abre a loja certa no celular.
 */
export default function AppDownloadCard({ app, role, highlight, highlightLabel = "Seu app", light }: Props) {
  const info = APPS[app];
  const roleText = role ? ROLE_IN_APP[app][role]?.text : undefined;
  const isDesktop = detectPlatform() === "desktop";
  const qrValue = `${window.location.origin}${downloadPath(app)}`;

  return (
    <article
      className={`ah-card ah-card-${app}${highlight ? " ah-card-highlight" : ""}${light ? " ah-card-light" : ""}`}
      data-testid={`app-card-${app}`}
    >
      {highlight && <span className="ah-card-badge">{highlightLabel}</span>}
      <div className="ah-card-head">
        <img className="ah-card-icon" src={app === "food" ? motoIcon : carIcon} alt={`Ícone do app ${info.name}`} />
        <div>
          <div className="ah-card-brand">
            {app === "food" ? <FoodBrandName onDark={!light} inline /> : <BrandName onDark={!light} />}
          </div>
          <div className="ah-card-tagline">{info.tagline}</div>
        </div>
      </div>
      {roleText && <p className="ah-card-text">{roleText}</p>}
      <StoreButtons
        available
        appStoreUrl={info.appStoreUrl}
        playStoreUrl={info.playStoreUrl}
        appName={info.name}
      />
      {isDesktop && (
        <div className="ah-qr">
          <div className="ah-qr-box">
            <QRCode value={qrValue} size={96} />
          </div>
          <span>Aponte a câmera do celular para baixar o {info.name}.</span>
        </div>
      )}
    </article>
  );
}
