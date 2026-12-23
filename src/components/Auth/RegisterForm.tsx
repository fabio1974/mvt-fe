import { useForm } from "react-hook-form";
import { sanitizePublicRole } from "../../config/userTypes";
import { useNavigate } from "react-router-dom";
import { api } from "../../services/api";
import { useState, useEffect } from "react";
import {
  FormField,
  FormInput,
  FormButton,
  FormPasswordInput,
} from "../Common/FormComponents";
import AppDownloadCard from "../AppHandoff/AppDownloadCard";
import "../LandingPage/AppsLanding.css";
import { APPS, ROLE_LABEL, appForRole, rememberSignupApp, type AppId, type PublicRole } from "../../config/apps";
import { passwordFieldRules, PASSWORD_RULES_HINT } from "../../config/passwordPolicy";
import {
  documentKindOf,
  documentLabelForRole,
  documentMaxLengthForRole,
  documentPlaceholderForRole,
  invalidDocumentMessage,
  isValidDocumentForRole,
  maskDocumentForRole,
} from "../../utils/signupDocument";
import { getPendingGroupCode } from "../../config/groupLink";

/** Nomes técnicos dos campos nunca aparecem para a pessoa: viram o rótulo da tela. */
const FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  username: "E-mail",
  email: "E-mail",
  password: "Senha",
  documentNumber: "Documento",
  cpf: "Documento",
  role: "Perfil",
};

interface RegisterFormData {
  name: string;
  username: string;
  cpf: string;
  password: string;
  confirmPassword: string;
  role: string;
}

interface RegisterFormProps {
  onSuccess?: () => void;
  preselectedRole?: string;
  lockRole?: boolean;
  onChangeRole?: () => void;
  /** App para o qual a pessoa está se cadastrando (link da landing). */
  app?: AppId;
}

export default function RegisterForm({ preselectedRole: rawPreselectedRole, onChangeRole, app }: RegisterFormProps) {
  // Gerente (ORGANIZER) não se cadastra sozinho: entra por convite.
  const preselectedRole = sanitizePublicRole(rawPreselectedRole);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    defaultValues: {
      role: preselectedRole || "COURIER",
    },
  });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isEmailAlreadyRegistered, setIsEmailAlreadyRegistered] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [pendingGroup, setPendingGroup] = useState("");
  const navigate = useNavigate();

  // Atualiza o role quando preselectedRole muda
  useEffect(() => {
    if (preselectedRole) {
      setValue("role", preselectedRole);
    }
  }, [preselectedRole, setValue]);

  const password = watch("password");
  const role = watch("role");

  // A loja aceita CPF ou CNPJ; os demais perfis, só CPF (utils/signupDocument).
  const isStore = role === "CLIENT";
  const targetApp: AppId = appForRole(role, app);

  const onSubmit = async (data: RegisterFormData) => {
    setError("");
    setSuccess("");
    setIsEmailAlreadyRegistered(false);
    try {
      // Remover formatação do CPF antes de enviar
      const cpfNumbers = data.cpf.replace(/\D/g, "");

      // Veio do link do grupo (/g/CODIGO)? O cadastro já termina no grupo.
      const groupCode = getPendingGroupCode();
      const { data: created } = await api.post<{ pendingGroup?: string }>("/auth/register", {
        name: data.name,
        username: data.username,
        cpf: cpfNumbers,
        password: data.password,
        role: data.role || "COURIER",
        ...(groupCode ? { groupCode } : {}),
      });
      setPendingGroup(created?.pendingGroup || "");
      // O app do cadastro fica guardado: a confirmação do e-mail e a tela "Continue no
      // app" mostram primeiro o app certo. Motorista é sempre Zapi10; loja, sempre Food.
      rememberSignupApp(appForRole(data.role, app));
      setRegisteredEmail(data.username);
      setSuccess("ok");
    } catch (err) {
      // Extrair mensagens de erro do backend
      let errorMessage = "";

      if (err && typeof err === "object" && "response" in err) {
        const response = (
          err as {
            response?: {
              data?: {
                fieldErrors?: Record<string, string>;
                message?: string;
                error?: string;
              };
            };
          }
        ).response;

        if (response?.data) {
          const { fieldErrors, message, error } = response.data;

          // Prioridade 1: fieldErrors - erros específicos de cada campo
          if (fieldErrors && Object.keys(fieldErrors).length > 0) {
            errorMessage = Object.entries(fieldErrors)
              .map(([field, msg]) => (FIELD_LABELS[field] ? `${FIELD_LABELS[field]}: ${msg}` : msg))
              .join("; ");
          }
          // Prioridade 2: message - mensagem geral
          else if (message) {
            errorMessage = message;
          }
          // Prioridade 3: error
          else if (error) {
            errorMessage = error;
          }
        }
      }
      // Prioridade 4: mensagem genérica do erro
      else if (err && typeof err === "object" && "message" in err) {
        errorMessage = (err as { message: string }).message;
      }

      // Fallback
      if (!errorMessage) {
        errorMessage = "Erro ao registrar usuário.";
      }

      // "CPF já cadastrado" numa loja que digitou CNPJ: fala do documento certo.
      if (documentKindOf(data.cpf) === "CNPJ") {
        errorMessage = errorMessage.replace(/\bCPF já cadastrado\b/i, "CNPJ já cadastrado").replace(/^Este CPF\b/, "Este CNPJ");
      }

      // Detectar se é erro de email já cadastrado
      const errorLower = errorMessage.toLowerCase();
      if (errorLower.includes("já está cadastrado") || errorLower.includes("already registered") || errorLower.includes("already exists") || errorLower.includes("já existe")) {
        setIsEmailAlreadyRegistered(true);
      }

      setError(errorMessage);
      console.error(err);
    }
  };

  // Cadastro concluído: passo a passo claro até o app. A loja também pode seguir pelo site.
  if (success) {
    return (
      <div data-testid="signup-next-steps" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div
          style={{
            color: "#065f46",
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            borderRadius: 10,
            padding: 14,
            fontSize: "0.95rem",
          }}
        >
          <strong>Conta criada!</strong> Enviamos um link de confirmação para <strong>{registeredEmail}</strong>.
          {pendingGroup && (
            <span data-testid="signup-pending-group">
              {" "}Ao confirmar o e-mail, {isStore ? "sua loja" : "você"} entra no <strong>{pendingGroup}</strong>.
            </span>
          )}
        </div>
        <ol style={{ margin: 0, paddingLeft: 20, color: "#374151", lineHeight: 1.7, fontSize: "0.95rem", textAlign: "left" }}>
          <li>Abra o e-mail e toque no link para confirmar sua conta (veja também o spam).</li>
          <li>Baixe o app {APPS[targetApp].name} no seu celular.</li>
          <li>Entre no app com o mesmo e-mail e senha.</li>
        </ol>
        <AppDownloadCard app={targetApp} role={(role as PublicRole) || "CUSTOMER"} light highlight />
        {isStore && (
          <p data-testid="signup-store-web" style={{ margin: 0, textAlign: "center", fontSize: "0.92rem", color: "#4b5563" }}>
            Prefere o computador? Depois de confirmar o e-mail,{" "}
            <button
              type="button"
              onClick={() => navigate("/login")}
              style={{ background: "none", border: "none", color: "#2563eb", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}
            >
              entre aqui pelo site
            </button>
            .
          </p>
        )}
        <p style={{ margin: 0, textAlign: "center", fontSize: "0.88rem", color: "#6b7280" }}>
          Errou o e-mail?{" "}
          <button
            type="button"
            data-testid="signup-fix-email"
            onClick={() => navigate(`/reenviar-confirmacao?modo=corrigir&email=${encodeURIComponent(registeredEmail)}`)}
            style={{ background: "none", border: "none", color: "#2563eb", textDecoration: "underline", cursor: "pointer", padding: 0, font: "inherit" }}
          >
            Corrigir e reenviar o link
          </button>
        </p>
      </div>
    );
  }

  return (
    <form
      style={{
        width: "100%",
        display: "flex",
        flexDirection: "column",
        gap: 16,
      }}
      onSubmit={handleSubmit(onSubmit)}
    >
      {/* Primeira linha - 2 colunas */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <FormField label={isStore ? "Nome do responsável" : "Nome"} required error={errors.name?.message}>
          <FormInput
            type="text"
            placeholder="Nome e sobrenome"
            {...register("name", {
              required: "Nome é obrigatório",
              minLength: {
                value: 3,
                message: "Nome deve ter no mínimo 3 caracteres",
              },
              validate: {
                hasTwoWords: (value) => {
                  const words = value.trim().split(/\s+/).filter(word => word.length > 0);
                  return words.length >= 2 || "Informe nome e sobrenome";
                },
                // Mesmo limite do app (Pagar.me): menos de 30 caracteres.
                maxLength: (value) =>
                  value.trim().length < 30 || "Use menos de 30 caracteres (abrevie os sobrenomes do meio)",
              }
            })}
          />
        </FormField>

        <FormField label={documentLabelForRole(role)} required error={errors.cpf?.message}>
          <FormInput
            type="text"
            inputMode="numeric"
            data-testid="register-document"
            placeholder={documentPlaceholderForRole(role)}
            maxLength={documentMaxLengthForRole(role)}
            {...register("cpf", {
              required: `${documentLabelForRole(role)} é obrigatório`,
              validate: (value) => isValidDocumentForRole(value, role) || invalidDocumentMessage(value, role),
              onChange: (e) => {
                e.target.value = maskDocumentForRole(e.target.value, role);
              },
            })}
          />
        </FormField>
      </div>

      {/* Segunda linha - E-mail em coluna única */}
      <FormField label="E-mail" required error={errors.username?.message}>
        <FormInput
          type="email"
          placeholder="seu@email.com"
          {...register("username", {
            required: "E-mail é obrigatório",
            pattern: {
              value: /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i,
              message: "E-mail inválido",
            },
          })}
        />
      </FormField>

      {/* Terceira linha - 2 colunas para senhas */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <FormField label="Senha" required error={errors.password?.message}>
          <FormPasswordInput
            placeholder="••••••"
            title={PASSWORD_RULES_HINT}
            {...register("password", passwordFieldRules)}
          />
        </FormField>

        <FormField
          label="Confirmar Senha"
          required
          error={errors.confirmPassword?.message}
        >
          <FormPasswordInput
            placeholder="••••••"
            {...register("confirmPassword", {
              required: "Confirmação de senha é obrigatória",
              validate: (value) =>
                value === password || "As senhas não coincidem",
            })}
          />
        </FormField>
      </div>

      {/* Perfil escolhido (na landing ou no passo anterior) — sem lista para não confundir. */}
      <input type="hidden" {...register("role", { required: true })} />
      <div
        data-testid="signup-profile"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "10px 14px",
          borderRadius: 10,
          background: "#eff6ff",
          border: "1px solid #bfdbfe",
          fontSize: "0.92rem",
          color: "#1e3a8a",
        }}
      >
        <span>
          Cadastro como <strong>{ROLE_LABEL[(role as PublicRole) || "CUSTOMER"] ?? "Cliente"}</strong>
          {" · app "}
          <strong>{APPS[targetApp].name}</strong>
        </span>
        {onChangeRole && (
          <button
            type="button"
            onClick={onChangeRole}
            style={{ background: "none", border: "none", color: "#2563eb", textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: "0.88rem" }}
          >
            Trocar
          </button>
        )}
      </div>

      <div style={{ marginTop: 8 }}>
        <FormButton
          type="submit"
          variant="primary"
          disabled={isSubmitting}
          style={{
            width: "100%",
            background: "linear-gradient(90deg, #5b4cfa, #2563eb)",
            color: "#fff",
            padding: "14px 0",
            borderRadius: "10px",
            fontWeight: 600,
            fontSize: "1rem",
            border: "none",
            cursor: isSubmitting ? "not-allowed" : "pointer",
            transition: "all 0.3s ease",
            boxShadow: "0 4px 12px rgba(91, 76, 250, 0.3)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
          }}
        >
          {isSubmitting ? "Enviando..." : "Cadastrar"}
        </FormButton>
      </div>

      {error && (
        <div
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
          {error}
          {isEmailAlreadyRegistered && (
            <div style={{ marginTop: 12 }}>
              <p style={{ fontSize: "0.85rem", color: "#6b7280", marginBottom: 8 }}>
                Se você ainda não confirmou seu email:
              </p>
              <button
                type="button"
                onClick={() => navigate("/reenviar-confirmacao")}
                style={{
                  background: "linear-gradient(135deg, #b45309 0%, #92400e 100%)",
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  padding: "10px 20px",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(245, 158, 11, 0.3)",
                }}
              >
                Reenviar Email de Confirmação
              </button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
