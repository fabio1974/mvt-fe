import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { X } from "lucide-react";
import LoginForm from "./LoginForm";
import RegisterForm from "./RegisterForm";
import GoogleSignInButton from "./GoogleSignInButton";
import { buildSupportWhatsappUrl } from "../../config/support";

// Perfis do cadastro: fonte única em config/apps (SIGNUP_CHOICES). Gerente entra por convite.
import { INVITE_ONLY_NOTICE, sanitizePublicRole } from "../../config/userTypes";
import { APPS, SIGNUP_HEADING, appForRole, parseAppId, type AppId, type SignupChoice } from "../../config/apps";
import SignupChoiceCards from "./SignupChoiceCards";

export default function AuthTabs() {
  const [searchParams] = useSearchParams();
  // ?role=ORGANIZER (link antigo) é ignorado: gerente só entra por convite do admin.
  // ?app=zapi10|food: cadastro vindo da landing para um app específico. Cada app só aceita os
  // perfis dele (APPS[app].roles): perfil de outro app no link cai no "quem pede" daquele app.
  const signupApp = parseAppId(searchParams.get("app"));
  const requestedRole = sanitizePublicRole(searchParams.get("role"));
  const preselectedRole =
    signupApp && requestedRole && !(APPS[signupApp].roles as string[]).includes(requestedRole)
      ? "CUSTOMER"
      : signupApp === "food" && !requestedRole
        ? "CUSTOMER"
        : requestedRole;
  const lockRole = searchParams.get("lockRole") === "true";
  // Sem role no link de cadastro → tela de escolha (Google vs formulário). Com role
  // (links de parceiro) → vai direto pro formulário manual com o papel travado.
  const initialView: "login" | "register" | "registerChoice" =
    searchParams.get("tab") === "register"
      ? (preselectedRole ? "register" : "registerChoice")
      : "login";

  const [activeView, setActiveView] = useState<"login" | "register" | "registerChoice">(initialView);
  const [showWizard, setShowWizard] = useState(false);
  const [selectedRole, setSelectedRole] = useState<string>(preselectedRole || "");
  // App escolhido no "Qual é o seu perfil?" (quando não veio no link).
  const [chosenApp, setChosenApp] = useState<AppId | undefined>(signupApp);
  const activeApp = signupApp ?? chosenApp;
  const [isMobile, setIsMobile] = useState(false);

  // Detecta se é mobile
  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);
  const [isRoleLocked, setIsRoleLocked] = useState(lockRole);
  
  useEffect(() => {
    // Atualiza a view quando os search params mudam
    if (searchParams.get("tab") === "register") {
      // Se veio com role, vai direto pro cadastro
      if (preselectedRole) {
        setSelectedRole(preselectedRole);
        setIsRoleLocked(lockRole);
        setActiveView("register");
      } else {
        // Sem role: tela de escolha (Google vs preencher formulário)
        setActiveView("registerChoice");
      }
    }
  }, [searchParams, preselectedRole, lockRole]);

  // "Criar conta" → tela de escolha do método de cadastro
  const handleNotRegisteredClick = () => {
    setActiveView("registerChoice");
  };

  // "Preencher Cadastro" → escolhe o papel no wizard e segue pro formulário manual
  const handlePreencherCadastro = () => {
    setShowWizard(true);
  };

  // Tocar no cartão do perfil já avança para o formulário.
  const handleChoice = (choice: SignupChoice) => {
    setSelectedRole(choice.role);
    setChosenApp(choice.app);
    setIsRoleLocked(true);
    setShowWizard(false);
    setActiveView("register");
  };

  // Handler para fechar o wizard
  const handleCloseWizard = () => {
    setShowWizard(false);
    setSelectedRole("");
  };

  // Handler para voltar ao login
  const handleBackToLogin = () => {
    setActiveView("login");
    setSelectedRole("");
    setIsRoleLocked(false);
  };

  // Modal styles
  const modalStyles: { [key: string]: React.CSSProperties } = {
    overlay: {
      position: isMobile ? "fixed" : "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(255, 255, 255, 0.98)",
      display: "flex",
      alignItems: "flex-start",
      justifyContent: "center",
      zIndex: isMobile ? 1000 : 10,
      padding: isMobile ? "0" : "1rem",
      paddingTop: isMobile ? "0" : "5vh",
      overflowY: "auto",
      WebkitOverflowScrolling: "touch",
    },
    modal: {
      backgroundColor: "#ffffff",
      borderRadius: isMobile ? "0" : "1rem",
      maxWidth: isMobile ? "100%" : "500px",
      width: "100%",
      minHeight: isMobile ? "100%" : "auto",
      maxHeight: isMobile ? "none" : "90vh",
      overflow: isMobile ? "visible" : "auto",
      position: "relative",
      boxShadow: isMobile ? "none" : "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
      marginBottom: isMobile ? "0" : 0,
      paddingBottom: isMobile ? "100px" : 0,
    },
    header: {
      padding: "1.5rem",
      borderBottom: "1px solid #e5e7eb",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    },
    title: {
      fontSize: "1.25rem",
      fontWeight: 600,
      color: "#111827",
      margin: 0,
    },
    closeButton: {
      background: "none",
      border: "none",
      cursor: "pointer",
      padding: "0.5rem",
      borderRadius: "0.5rem",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      transition: "background-color 0.2s",
    },
    body: {
      padding: "1.5rem",
    },
    question: {
      fontSize: "1.125rem",
      color: "#374151",
      marginBottom: "1.5rem",
      textAlign: "center",
    },
  };

  // Link styles
  const linkStyles: React.CSSProperties = {
    marginTop: "1.5rem",
    textAlign: "center",
    fontSize: "0.95rem",
    color: "#6b7280",
  };

  const linkButtonStyles: React.CSSProperties = {
    background: "none",
    border: "none",
    color: "#1d4ed8",
    fontWeight: 500,
    cursor: "pointer",
    textDecoration: "underline",
    fontSize: "0.95rem",
    padding: 0,
  };

  const supportLinkStyles: React.CSSProperties = {
    color: "#6b7280",
    fontWeight: 500,
    cursor: "pointer",
    textDecoration: "underline",
    fontSize: "0.9rem",
  };

  const dividerWrap: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 12,
    margin: "16px 0",
  };
  const dividerLine: React.CSSProperties = { flex: 1, height: 1, background: "#e5e7eb" };
  const dividerText: React.CSSProperties = { color: "#6b7280", fontSize: "0.85rem" };

  // Botão secundário "Preencher Cadastro" — neutro/outline pra não competir com o do Google.
  const fillFormButtonStyles: React.CSSProperties = {
    width: "100%",
    padding: "12px 0",
    borderRadius: 9999,
    border: "1px solid #d1d5db",
    background: "#fff",
    color: "#374151",
    fontWeight: 600,
    fontSize: "0.95rem",
    cursor: "pointer",
  };

  return (
    <div className="auth-panel">
      {activeView === "login" ? (
        <>
          <div className="auth-tabs">
            <div className="auth-tab active" style={{ cursor: "default", flex: 1 }}>
              ACESSAR CONTA
            </div>
          </div>
          <LoginForm />
          <GoogleSignInButton mode="login" />
          <div style={linkStyles}>
            Ainda não está cadastrado?{" "}
            <button
              style={linkButtonStyles}
              onClick={handleNotRegisteredClick}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#2563eb")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#3b82f6")}
            >
              Criar conta
            </button>
          </div>
          {/* Saída pros casos em que o usuário fica preso (e-mail errado no cadastro,
              não confirmado e sem recuperar) — WhatsApp, único canal sem login. Espelha o app. */}
          <div style={{ ...linkStyles, marginTop: 8 }}>
            <a
              href={buildSupportWhatsappUrl(
                "Olá! Estou com problema para acessar minha conta no Zapi10."
              )}
              target="_blank"
              rel="noopener noreferrer"
              style={supportLinkStyles}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#374151")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#6b7280")}
            >
              Problemas para entrar? Falar no WhatsApp
            </a>
          </div>
        </>
      ) : activeView === "registerChoice" ? (
        <>
          <div className="auth-tabs">
            <div className="auth-tab active" style={{ cursor: "default", flex: 1 }}>
              CRIAR CONTA
            </div>
          </div>
          {/* Cadastro com Google: abre o wizard de onboarding (papel → CPF → requisitos). */}
          <GoogleSignInButton mode="signup" showDivider={false} />
          <div style={dividerWrap}>
            <span style={dividerLine} />
            <span style={dividerText}>ou</span>
            <span style={dividerLine} />
          </div>
          <button style={fillFormButtonStyles} onClick={handlePreencherCadastro}>
            Preencher Cadastro
          </button>
          <div style={linkStyles}>
            Já possui uma conta?{" "}
            <button
              style={linkButtonStyles}
              onClick={handleBackToLogin}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#2563eb")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#3b82f6")}
            >
              Fazer login
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="auth-tabs">
            <div className="auth-tab active" style={{ cursor: "default", flex: 1 }}>
              {`CRIAR CONTA · ${APPS[appForRole(selectedRole || preselectedRole, activeApp)].name.toUpperCase()}`}
            </div>
          </div>
          <RegisterForm
            onSuccess={() => setActiveView("login")}
            preselectedRole={selectedRole || preselectedRole}
            lockRole={isRoleLocked}
            app={appForRole(selectedRole || preselectedRole, activeApp)}
            onChangeRole={signupApp ? undefined : () => {
              setSelectedRole("");
              setIsRoleLocked(false);
              setShowWizard(true);
            }}
          />
          <div style={linkStyles}>
            Já possui uma conta?{" "}
            <button
              style={linkButtonStyles}
              onClick={handleBackToLogin}
              onMouseEnter={(e) => (e.currentTarget.style.color = "#2563eb")}
              onMouseLeave={(e) => (e.currentTarget.style.color = "#3b82f6")}
            >
              Fazer login
            </button>
          </div>
        </>
      )}

      {/* Wizard Modal */}
      {showWizard && (
        <div style={{...modalStyles.overlay, width: "100%", maxWidth: "none"}} onClick={handleCloseWizard}>
          <div style={modalStyles.modal} onClick={(e) => e.stopPropagation()}>
            <div style={modalStyles.header}>
              <h2 style={modalStyles.title}>Criar conta</h2>
              <button
                style={modalStyles.closeButton}
                onClick={handleCloseWizard}
                aria-label="Fechar"
                onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#f3f4f6")}
                onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
              >
                <X size={20} color="#6b7280" />
              </button>
            </div>

            <div style={modalStyles.body}>
              <p style={modalStyles.question}>{SIGNUP_HEADING}</p>
              <SignupChoiceCards onSelect={handleChoice} app={signupApp} note={INVITE_ONLY_NOTICE} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
