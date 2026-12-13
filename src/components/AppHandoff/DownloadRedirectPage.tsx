import { useEffect } from "react";
import { useParams } from "react-router-dom";
import BrandMark from "../Brand/BrandMark";
import AppDownloadCard from "./AppDownloadCard";
import { detectPlatform } from "../PublicMenu/platform";
import { APPS, parseAppId } from "../../config/apps";
import "../LandingPage/AppsLanding.css";
import "./AppHandoff.css";

/**
 * /baixar/:app — destino dos QR codes. No celular vai direto para a loja certa
 * (App Store ou Google Play); no computador mostra os dois botões.
 */
export default function DownloadRedirectPage() {
  const { app: rawApp } = useParams();
  const app = parseAppId(rawApp) ?? "zapi10";
  const info = APPS[app];
  const platform = detectPlatform();

  useEffect(() => {
    if (platform === "ios") window.location.replace(info.appStoreUrl);
    else if (platform === "android") window.location.replace(info.playStoreUrl);
  }, [platform, info]);

  return (
    <div className="ah-page">
      <header className="ah-topbar">
        <a href="/" aria-label="Página inicial">
          <BrandMark onDark height={34} />
        </a>
      </header>
      <main className="ah-main">
        <h1 className="ah-title">Baixe o {info.name}</h1>
        <p className="ah-lead">
          {platform === "desktop"
            ? "Escolha a loja do seu celular."
            : "Abrindo a loja de aplicativos… Se não abrir, toque no botão abaixo."}
        </p>
        <div className="ah-cards ah-cards-1">
          <AppDownloadCard app={app} />
        </div>
      </main>
    </div>
  );
}
