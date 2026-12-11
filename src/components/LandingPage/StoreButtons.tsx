import { FaApple, FaGooglePlay } from "react-icons/fa";
import { APP_STORE_URL, PLAY_STORE_URL } from "../PublicMenu/platform";

type StoreButtonsProps = {
  /** false = app ainda não publicado em nenhuma loja: mostra os selos "Em breve", sem link. */
  available: boolean;
  /** Sobrescreve `available` só para a App Store (ex.: publicado no Android, iOS ainda em revisão). */
  iosAvailable?: boolean;
  /** Sobrescreve `available` só para o Google Play. */
  androidAvailable?: boolean;
  appStoreUrl?: string;
  playStoreUrl?: string;
  /** Nome do app para os rótulos de acessibilidade. */
  appName: string;
};

/** Selos App Store / Google Play da landing; cada loja mostra "Em breve" enquanto o app não está nela. */
export default function StoreButtons({
  available,
  iosAvailable = available,
  androidAvailable = available,
  appStoreUrl = APP_STORE_URL,
  playStoreUrl = PLAY_STORE_URL,
  appName,
}: StoreButtonsProps) {
  const appleContent = (
    <>
      <FaApple size={24} />
      <span className="zl-store-text">
        <span className="zl-store-sub">{iosAvailable ? "Baixar na" : "Em breve na"}</span>
        <span className="zl-store-name">App Store</span>
      </span>
    </>
  );
  const playContent = (
    <>
      <FaGooglePlay size={20} />
      <span className="zl-store-text">
        <span className="zl-store-sub">{androidAvailable ? "Disponível no" : "Em breve no"}</span>
        <span className="zl-store-name">Google Play</span>
      </span>
    </>
  );

  return (
    <div className="zl-stores">
      {iosAvailable ? (
        <a
          className="zl-store"
          href={appStoreUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={`Baixar o ${appName} na App Store`}
        >
          {appleContent}
        </a>
      ) : (
        <span className="zl-store zl-store-soon" aria-label={`${appName} em breve na App Store`}>
          {appleContent}
        </span>
      )}
      {androidAvailable ? (
        <a
          className="zl-store"
          href={playStoreUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={`Baixar o ${appName} no Google Play`}
        >
          {playContent}
        </a>
      ) : (
        <span className="zl-store zl-store-soon" aria-label={`${appName} em breve no Google Play`}>
          {playContent}
        </span>
      )}
    </div>
  );
}
