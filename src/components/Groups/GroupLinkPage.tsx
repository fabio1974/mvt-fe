import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import BrandMark from "../Brand/BrandMark";
import AppDownloadCard from "../AppHandoff/AppDownloadCard";
import { signupPath, type AppId, type PublicRole } from "../../config/apps";
import { clearPendingGroupCode, normalizeGroupCode, rememberGroupCode } from "../../config/groupLink";
import {
  joinGroup,
  lookupGroupLink,
  type GroupJoinResult,
  type GroupLinkPublic,
} from "../../services/groupLinks";
import "../LandingPage/AppsLanding.css";
import "../AppHandoff/AppHandoff.css";
import "./GroupLinkPage.css";

function errorMessage(err: unknown, fallback: string): string {
  const data = (err as { response?: { data?: { message?: string; detail?: string; error?: string } } })?.response?.data;
  return data?.message || data?.detail || fallback;
}

/**
 * /g/:code — destino do link do grupo que o gerente manda no WhatsApp. Mostra de qual grupo é o
 * convite e leva a pessoa a entrar: quem tem conta entra e confirma; quem não tem faz o cadastro
 * do perfil certo (motorista/motoboy no Zapi10, loja no Zapi10 Food) e já termina no grupo.
 */
export default function GroupLinkPage() {
  const { code: rawCode } = useParams();
  const code = normalizeGroupCode(rawCode);
  const navigate = useNavigate();
  const loggedIn = !!localStorage.getItem("authToken");

  const [link, setLink] = useState<GroupLinkPublic | null>(null);
  const [loadError, setLoadError] = useState("");
  const [result, setResult] = useState<GroupJoinResult | null>(null);
  const [joinError, setJoinError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    lookupGroupLink(code)
      .then((data) => !cancelled && setLink(data))
      .catch((err) => !cancelled && setLoadError(errorMessage(err, "Não foi possível abrir este link agora.")));
    return () => {
      cancelled = true;
    };
  }, [code]);

  const app: AppId = link?.app === "FOOD" ? "food" : "zapi10";
  const role: PublicRole = link?.kind === "CLIENT" ? "CLIENT" : "COURIER";
  const isStore = role === "CLIENT";

  const join = async (confirm: boolean) => {
    setBusy(true);
    setJoinError("");
    try {
      const r = await joinGroup(code, confirm);
      setResult(r);
      if (r.status !== "NEEDS_CONFIRMATION") clearPendingGroupCode();
    } catch (err) {
      setJoinError(errorMessage(err, "Não foi possível entrar no grupo agora."));
    } finally {
      setBusy(false);
    }
  };

  const goTo = (path: string) => {
    rememberGroupCode(code);
    navigate(path);
  };

  const joined = result && result.status !== "NEEDS_CONFIRMATION";

  return (
    <div className="ah-page" data-testid="group-link-page">
      <header className="ah-topbar">
        <a href="/" aria-label="Página inicial">
          <BrandMark onDark height={34} />
        </a>
      </header>
      <main className="ah-main">
        {loadError ? (
          <>
            <h1 className="ah-title">Link do grupo</h1>
            <p className="ah-lead" data-testid="group-link-error">{loadError}</p>
          </>
        ) : !link ? (
          <p className="ah-lead">Abrindo o link…</p>
        ) : (
          <>
            <h1 className="ah-title" data-testid="group-link-title">
              {joined ? "Pronto!" : `Convite para o ${link.groupName}`}
            </h1>
            <p className="ah-lead">
              {joined
                ? result!.message
                : link.managerName
                  ? `${link.managerName} convidou ${isStore ? "sua loja" : "você"} para o grupo no Zapi10.`
                  : `${isStore ? "Sua loja foi convidada" : "Você foi convidado"} para o grupo no Zapi10.`}
            </p>

            {link.status !== "ACTIVE" && !joined ? (
              <p className="gl-warning" data-testid="group-link-unavailable">{link.message}</p>
            ) : joined ? (
              <div className="ah-cards ah-cards-1">
                <AppDownloadCard app={app} role={role} highlight highlightLabel="Abrir o app" />
              </div>
            ) : loggedIn ? (
              <div className="gl-box">
                {result?.status === "NEEDS_CONFIRMATION" ? (
                  <>
                    <p className="gl-warning" data-testid="group-link-switch-warning">{result.message}</p>
                    <div className="gl-actions">
                      <button type="button" className="gl-btn gl-btn-primary" disabled={busy} onClick={() => join(true)} data-testid="group-link-confirm-switch">
                        {busy ? "Trocando..." : "Trocar de grupo"}
                      </button>
                      <button type="button" className="gl-btn" disabled={busy} onClick={() => { clearPendingGroupCode(); navigate("/"); }} data-testid="group-link-keep">
                        Ficar onde estou
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="gl-actions">
                    <button type="button" className="gl-btn gl-btn-primary" disabled={busy} onClick={() => join(false)} data-testid="group-link-join">
                      {busy ? "Entrando..." : "Entrar no grupo"}
                    </button>
                  </div>
                )}
                {joinError && <p className="gl-error" role="alert" data-testid="group-link-join-error">{joinError}</p>}
              </div>
            ) : (
              <div className="gl-box">
                <div className="gl-actions">
                  <button type="button" className="gl-btn gl-btn-primary" onClick={() => goTo("/login")} data-testid="group-link-login">
                    Já tenho conta
                  </button>
                  <button type="button" className="gl-btn" onClick={() => goTo(signupPath(app, role))} data-testid="group-link-signup">
                    Criar conta
                  </button>
                </div>
                <p className="gl-hint">
                  Prefere o app? Baixe, entre e abra <strong>Perfil &gt; Meu grupo</strong>. O código é{" "}
                  <strong data-testid="group-link-code">{link.code}</strong>.
                </p>
                <div className="ah-cards ah-cards-1">
                  <AppDownloadCard app={app} role={role} />
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
