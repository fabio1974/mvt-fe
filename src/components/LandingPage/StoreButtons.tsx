import { FaApple, FaGooglePlay } from "react-icons/fa";
import { APP_STORE_URL, PLAY_STORE_URL } from "../PublicMenu/platform";

type StoreButtonsProps = {
  /** false = app ainda não publicado: mostra os selos "Em breve", sem link. */
  available: boolean;
  appStoreUrl?: string;
  playStoreUrl?: string;
  /** Nome do app para os rótulos de acessibilidade. */
  appName: string;
};

/** Selos App Store / Google Play da landing (ou "Em breve" quando o app não está nas lojas). */
export default function StoreButtons({
  available,
  appStoreUrl = APP_STORE_URL,
  playStoreUrl = PLAY_STORE_URL,
  appName,
}: StoreButtonsProps) {
  if (!available) {
    return (
      <div className="zl-stores">
        <span className="zl-store zl-store-soon" aria-label={`${appName} em breve na App Store`}>
          <FaApple size={24} />
          <span className="zl-store-text">
            <span className="zl-store-sub">Em breve na</span>
            <span className="zl-store-name">App Store</span>
          </span>
        </span>
        <span className="zl-store zl-store-soon" aria-label={`${appName} em breve no Google Play`}>
          <FaGooglePlay size={20} />
          <span className="zl-store-text">
            <span className="zl-store-sub">Em breve no</span>
            <span className="zl-store-name">Google Play</span>
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="zl-stores">
      <a
        className="zl-store"
        href={appStoreUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`Baixar o ${appName} na App Store`}
      >
        <FaApple size={24} />
        <span className="zl-store-text">
          <span className="zl-store-sub">Baixar na</span>
          <span className="zl-store-name">App Store</span>
        </span>
      </a>
      <a
        className="zl-store"
        href={playStoreUrl}
        target="_blank"
        rel="noreferrer"
        aria-label={`Baixar o ${appName} no Google Play`}
      >
        <FaGooglePlay size={20} />
        <span className="zl-store-text">
          <span className="zl-store-sub">Disponível no</span>
          <span className="zl-store-name">Google Play</span>
        </span>
      </a>
    </div>
  );
}
