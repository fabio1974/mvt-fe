import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../../services/api";
import { FiMail, FiCheckCircle, FiLoader } from "react-icons/fi";
import { identifierError, identifierForServer, looksLikeDocument, maskIdentifier } from "../../utils/signupDocument";
import "./LoginRegisterPage.css";

type Mode = "resend" | "correct";

function serverMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "response" in err) {
    const data = (err as { response?: { status?: number; data?: { message?: string; error?: string } } }).response;
    if (data?.status === 429) return "Muitas tentativas. Aguarde alguns minutos antes de tentar de novo.";
    if (data?.data?.message) return data.data.message;
  }
  return fallback;
}

/**
 * Confirmar e-mail: reenviar o link (pelo e-mail, CPF ou CNPJ do cadastro) ou corrigir o e-mail
 * digitado errado no cadastro (com a senha) e receber o link no e-mail certo. Mesmas palavras da
 * tela "Confirmar e-mail" dos apps.
 *
 * ?modo=corrigir abre direto na correção; ?email= já preenche o e-mail do cadastro.
 */
export default function ResendConfirmationPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get("modo") === "corrigir" ? "correct" : "resend");
  const [identifier, setIdentifier] = useState(params.get("email") || "");
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");

  const fail = (text: string) => {
    setStatus("error");
    setMessage(text);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const idError = identifierError(identifier);
    if (idError) return fail(idError);

    if (mode === "resend") {
      setStatus("loading");
      setMessage("");
      try {
        const { data } = await api.post<{ message?: string }>("/auth/resend-confirmation", {
          username: identifierForServer(identifier),
        });
        setStatus("success");
        setMessage(data?.message || "Enviamos um novo link. Veja também o spam.");
      } catch (err) {
        fail(serverMessage(err, "Não foi possível reenviar agora. Tente de novo em instantes."));
      }
      return;
    }

    const email = newEmail.trim();
    if (!/^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(email)) return fail("Informe o e-mail certo.");
    if (!password) return fail("Informe a senha que você criou no cadastro.");
    setStatus("loading");
    setMessage("");
    try {
      const id = identifierForServer(identifier);
      const { data } = await api.post<{ message?: string }>("/auth/correct-email", {
        ...(looksLikeDocument(identifier) ? { document: id } : { currentEmail: id }),
        newEmail: email,
        password,
      });
      setStatus("success");
      setMessage(data?.message || `Pronto! Enviamos o link de confirmação para ${email}.`);
    } catch (err) {
      fail(serverMessage(err, "Não foi possível corrigir agora. Tente de novo em instantes."));
    }
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    padding: "14px 16px",
    fontSize: "1rem",
    border: "1px solid var(--field-border)",
    borderRadius: "8px",
    outline: "none",
    boxSizing: "border-box",
  };
  const labelStyle: React.CSSProperties = { fontSize: "0.85rem", fontWeight: 600, color: "#374151", textAlign: "left" };
  const linkStyle: React.CSSProperties = {
    background: "none",
    border: "none",
    color: "#1d4ed8",
    fontSize: "0.95rem",
    cursor: "pointer",
    textDecoration: "underline",
    padding: 0,
  };
  const loading = status === "loading";

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #1e3a5f 0%, #0f172a 100%)",
        padding: "20px",
      }}
    >
      <div
        style={{
          background: "white",
          borderRadius: "16px",
          padding: "40px 32px",
          maxWidth: "450px",
          width: "100%",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.3)",
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            margin: "0 auto 20px",
            background:
              status === "success"
                ? "linear-gradient(135deg, #047857 0%, #065f46 100%)"
                : "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
          }}
        >
          {loading ? (
            <FiLoader size={36} color="white" style={{ animation: "spin 1s linear infinite" }} />
          ) : status === "success" ? (
            <FiCheckCircle size={36} color="white" />
          ) : (
            <FiMail size={36} color="white" />
          )}
        </div>

        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, color: "#1e293b", marginBottom: 12, textAlign: "center" }}>
          {status === "success" ? "Link enviado!" : "Confirmar e-mail"}
        </h1>
        <p
          data-testid="confirmation-help-text"
          style={{ fontSize: "1rem", color: "#64748b", lineHeight: 1.6, marginBottom: 24, textAlign: "center" }}
        >
          {status === "success"
            ? message
            : mode === "resend"
              ? "Informe o e-mail, o CPF ou o CNPJ do cadastro para receber um novo link de confirmação."
              : "Digitou o e-mail errado no cadastro? Informe o certo e a senha que você criou."}
        </p>

        {status !== "success" && (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label style={labelStyle} htmlFor="confirmation-identifier">
              {mode === "resend" ? "E-mail, CPF ou CNPJ" : "E-mail errado, CPF ou CNPJ do cadastro"}
            </label>
            <input
              id="confirmation-identifier"
              data-testid="resend-identifier"
              type="text"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(maskIdentifier(e.target.value))}
              style={inputStyle}
              disabled={loading}
            />
            {mode === "correct" && (
              <>
                <label style={labelStyle} htmlFor="confirmation-new-email">
                  E-mail certo
                </label>
                <input
                  id="confirmation-new-email"
                  data-testid="correct-email"
                  type="email"
                  autoComplete="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  style={inputStyle}
                  disabled={loading}
                />
                <label style={labelStyle} htmlFor="confirmation-password">
                  Senha do cadastro
                </label>
                <input
                  id="confirmation-password"
                  data-testid="correct-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  style={inputStyle}
                  disabled={loading}
                />
              </>
            )}
            <button
              type="submit"
              data-testid="confirmation-help-submit"
              disabled={loading}
              style={{
                width: "100%",
                marginTop: 4,
                background: "linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)",
                color: "white",
                border: "none",
                borderRadius: 8,
                padding: "14px 32px",
                fontSize: "1rem",
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? "Enviando..." : mode === "resend" ? "Reenviar o link" : "Corrigir e enviar o link"}
            </button>
            {status === "error" && message && (
              <div
                role="alert"
                style={{
                  color: "#ef4444",
                  textAlign: "center",
                  fontSize: "0.9rem",
                  padding: 12,
                  background: "#fef2f2",
                  borderRadius: 8,
                  border: "1px solid #fecaca",
                }}
              >
                {message}
              </div>
            )}
            <button
              type="button"
              data-testid="confirmation-help-switch"
              style={{ ...linkStyle, alignSelf: "center", marginTop: 4 }}
              onClick={() => {
                setMode(mode === "resend" ? "correct" : "resend");
                setStatus("idle");
                setMessage("");
              }}
            >
              {mode === "resend" ? "Errei o e-mail no cadastro" : "O e-mail está certo: só reenviar o link"}
            </button>
          </form>
        )}

        <div style={{ marginTop: 24, textAlign: "center" }}>
          <button style={linkStyle} onClick={() => navigate("/login")}>
            Voltar para o login
          </button>
        </div>
      </div>
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
