import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RegisterForm from "../components/Auth/RegisterForm";
import AuthTabs from "../components/Auth/AuthTabs";
import SignupChoiceCards from "../components/Auth/SignupChoiceCards";
import SignupSection from "../components/LandingPage/SignupSection";
import ForgotPasswordPage from "../components/Auth/ForgotPasswordPage";
import ResendConfirmationPage from "../components/Auth/ResendConfirmationPage";
import GroupLinkPage from "../components/Groups/GroupLinkPage";
import GroupLinksCard from "../components/Groups/GroupLinksCard";
import { SERVICE_TYPES } from "../components/Auth/GoogleOnboardingWizard";
import { api } from "../services/api";
import { ROLE_IN_APP, SIGNUP_CHOICES, appForRole, preferredAppFor, signupPath } from "../config/apps";
import { PASSWORD_MIN_LENGTH, validatePassword } from "../config/passwordPolicy";
import { getPendingGroupCode, normalizeGroupCode, rememberGroupCode } from "../config/groupLink";
import { groupLinkShareText } from "../services/groupLinks";
import {
  documentLabelForRole,
  identifierError,
  identifierForServer,
  isValidDocumentForRole,
  maskDocumentForRole,
  maskIdentifier,
} from "../utils/signupDocument";

vi.mock("../services/api", () => ({
  api: { post: vi.fn(), get: vi.fn(), put: vi.fn(), delete: vi.fn() },
}));

vi.mock("../components/Auth/GoogleSignInButton", () => ({ default: () => null }));

const CNPJ = "11.222.333/0001-81";
const CPF = "529.982.247-25";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("os quatro caminhos de cadastro (fonte única)", () => {
  it("são quatro, na ordem: corrida, motorista, comida, loja", () => {
    expect(SIGNUP_CHOICES.map((c) => `${c.app}-${c.role}`)).toEqual([
      "zapi10-CUSTOMER",
      "zapi10-COURIER",
      "food-CUSTOMER",
      "food-CLIENT",
    ]);
  });

  it("usam as mesmas palavras dos apps, sem termo técnico", () => {
    expect(ROLE_IN_APP.zapi10.CUSTOMER).toEqual({ title: "Quero pedir uma corrida", text: "Corrida ou entrega de objeto" });
    expect(ROLE_IN_APP.zapi10.COURIER).toEqual({ title: "Sou motorista", text: "Levo passageiros ou faço entregas, de carro ou de moto" });
    expect(ROLE_IN_APP.food.CUSTOMER).toEqual({ title: "Quero pedir comida", text: "Peça das lojas perto de você" });
    expect(ROLE_IN_APP.food.CLIENT).toEqual({ title: "Tenho uma loja", text: "Venda pelo app e peça motoboy" });
    const all = SIGNUP_CHOICES.map((c) => `${ROLE_IN_APP[c.app][c.role]!.title} ${ROLE_IN_APP[c.app][c.role]!.text}`).join(" ");
    expect(all).not.toMatch(/Pessoa Física|CLIENT|COURIER|CUSTOMER|garçom/i);
  });

  it("cada perfil leva ao app certo", () => {
    expect(appForRole("COURIER", "food")).toBe("zapi10");
    expect(appForRole("CLIENT", "zapi10")).toBe("food");
    expect(appForRole("CUSTOMER", "food")).toBe("food");
    expect(appForRole("CUSTOMER")).toBe("zapi10");
    expect(preferredAppFor("ROLE_CLIENT")).toBe("food");
  });

  it("cartões: os quatro aparecem e tocar já avança (sem botão Continuar)", async () => {
    const onSelect = vi.fn();
    render(<SignupChoiceCards onSelect={onSelect} note="Gerente entra por convite." />);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(screen.queryByText("Continuar")).not.toBeInTheDocument();
    expect(screen.getByTestId("invite-only-notice")).toHaveTextContent("Gerente entra por convite.");
    await userEvent.click(screen.getByTestId("choice-food-CLIENT"));
    expect(onSelect).toHaveBeenCalledWith({ app: "food", role: "CLIENT", icon: "store" });
  });

  it("cartões restritos a um app mostram só os perfis dele", () => {
    render(<SignupChoiceCards onSelect={vi.fn()} app="food" />);
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText("Tenho uma loja")).toBeInTheDocument();
    expect(screen.queryByText("Sou motorista")).not.toBeInTheDocument();
  });

  it("landing: os quatro caminhos levam ao cadastro certo", () => {
    render(
      <MemoryRouter>
        <SignupSection />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("signup-zapi10-CUSTOMER")).toHaveAttribute("href", signupPath("zapi10", "CUSTOMER"));
    expect(screen.getByTestId("signup-zapi10-COURIER")).toHaveAttribute("href", signupPath("zapi10", "COURIER"));
    expect(screen.getByTestId("signup-food-CUSTOMER")).toHaveAttribute("href", signupPath("food", "CUSTOMER"));
    expect(screen.getByTestId("signup-food-CLIENT")).toHaveAttribute("href", signupPath("food", "CLIENT"));
    expect(screen.queryByText(/entram por\s+convite/)).not.toBeInTheDocument();
  });

  it("cadastro: 'Preencher Cadastro' abre os cartões e a loja cai no formulário do Zapi10 Food", async () => {
    render(
      <MemoryRouter initialEntries={["/login?tab=register"]}>
        <AuthTabs />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByText("Preencher Cadastro"));
    expect(screen.getByText("Como você vai usar o Zapi10?")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("choice-food-CLIENT"));
    expect(screen.getByText("CRIAR CONTA · ZAPI10 FOOD")).toBeInTheDocument();
    expect(screen.getByTestId("signup-profile")).toHaveTextContent("Cadastro como Loja · app Zapi10 Food");
    expect(screen.getByText("CPF ou CNPJ")).toBeInTheDocument();
  });

  it("link ?app=food&role=CLIENT abre direto o cadastro da loja; motorista no link do Food vira quem pede", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={[signupPath("food", "CLIENT")]}>
        <AuthTabs />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("signup-profile")).toHaveTextContent("Cadastro como Loja");
    unmount();
    render(
      <MemoryRouter initialEntries={["/login?tab=register&app=food&role=COURIER&lockRole=true"]}>
        <AuthTabs />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("signup-profile")).toHaveTextContent("Cadastro como Cliente · app Zapi10 Food");
  });
});

describe("documento por perfil e regra única de senha", () => {
  it("loja aceita CPF ou CNPJ; os outros perfis, só CPF", () => {
    expect(documentLabelForRole("CLIENT")).toBe("CPF ou CNPJ");
    expect(documentLabelForRole("COURIER")).toBe("CPF");
    expect(maskDocumentForRole("11222333000181", "CLIENT")).toBe(CNPJ);
    expect(maskDocumentForRole("11222333000181", "CUSTOMER")).toBe("112.223.330-00");
    expect(isValidDocumentForRole(CNPJ, "CLIENT")).toBe(true);
    expect(isValidDocumentForRole(CPF, "CLIENT")).toBe(true);
    expect(isValidDocumentForRole(CNPJ, "COURIER")).toBe(false);
    expect(isValidDocumentForRole("11.222.333/0001-82", "CLIENT")).toBe(false);
  });

  it("campo 'E-mail, CPF ou CNPJ': mascara o documento e manda só os números", () => {
    expect(maskIdentifier("52998224725")).toBe(CPF);
    expect(maskIdentifier("11222333000181")).toBe(CNPJ);
    expect(maskIdentifier("ana@gmail.com")).toBe("ana@gmail.com");
    expect(identifierForServer(CNPJ)).toBe("11222333000181");
    expect(identifierForServer(" ana@gmail.com ")).toBe("ana@gmail.com");
    expect(identifierError("")).toBe("Informe o e-mail, o CPF ou o CNPJ");
    expect(identifierError("123")).toBe("CPF tem 11 números e CNPJ tem 14");
    expect(identifierError("ana@")).toBe("E-mail inválido");
    expect(identifierError(CPF)).toBeNull();
  });

  it("senha: mínimo 6, sem exigir número nem caractere especial", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(6);
    expect(validatePassword("abcdef")).toBeNull();
    expect(validatePassword("abcde")).toBe("A senha deve ter no mínimo 6 caracteres");
    expect(validatePassword(undefined)).not.toBeNull();
  });

  it("motorista escolhe entre Entregas, Passageiros e As duas", () => {
    expect(SERVICE_TYPES.map((s) => s.label)).toEqual(["Entregas", "Passageiros", "As duas"]);
  });
});

describe("cadastro da loja pelo site", () => {
  const fill = async (document: string, password = "abcdef") => {
    await userEvent.type(screen.getByPlaceholderText("Nome e sobrenome"), "Maria Souza");
    await userEvent.type(screen.getByTestId("register-document"), document);
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "loja@teste.com");
    const [pass, confirm] = screen.getAllByPlaceholderText("••••••");
    await userEvent.type(pass, password);
    await userEvent.type(confirm, password);
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar" }));
  };

  it("envia o CNPJ só com números, senha de 6 letras vale e mostra o app Food e o caminho pelo site", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} } as never);
    render(
      <MemoryRouter>
        <RegisterForm preselectedRole="CLIENT" app="food" />
      </MemoryRouter>,
    );
    expect(screen.getByText("Nome do responsável")).toBeInTheDocument();
    await fill("11222333000181");
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect(vi.mocked(api.post).mock.calls[0]).toEqual([
      "/auth/register",
      { name: "Maria Souza", username: "loja@teste.com", cpf: "11222333000181", password: "abcdef", role: "CLIENT" },
    ]);
    expect(await screen.findByTestId("signup-next-steps")).toHaveTextContent("Baixe o app Zapi10 Food");
    expect(screen.getByTestId("app-card-food")).toBeInTheDocument();
    expect(screen.getByTestId("signup-store-web")).toHaveTextContent("entre aqui pelo site");
    expect(screen.getByTestId("signup-fix-email")).toHaveTextContent("Corrigir e reenviar o link");
    expect(localStorage.getItem("signupApp")).toBe("food");
  });

  it("CNPJ com dígito errado não envia e avisa em palavras simples", async () => {
    render(
      <MemoryRouter>
        <RegisterForm preselectedRole="CLIENT" app="food" />
      </MemoryRouter>,
    );
    await fill("11222333000182");
    expect(await screen.findByText("CNPJ inválido. Confira os números digitados.")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("senha de 5 caracteres é recusada com a regra única", async () => {
    render(
      <MemoryRouter>
        <RegisterForm preselectedRole="CUSTOMER" app="zapi10" />
      </MemoryRouter>,
    );
    await fill("52998224725", "abcde");
    expect(await screen.findByText("A senha deve ter no mínimo 6 caracteres")).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it("erro de campo do servidor aparece sem o nome técnico do campo", async () => {
    vi.mocked(api.post).mockRejectedValueOnce({ response: { data: { fieldErrors: { documentNumber: "já cadastrado" } } } });
    render(
      <MemoryRouter>
        <RegisterForm preselectedRole="CUSTOMER" app="zapi10" />
      </MemoryRouter>,
    );
    await fill("52998224725");
    expect(await screen.findByText("Documento: já cadastrado")).toBeInTheDocument();
    expect(screen.queryByText(/documentNumber/)).not.toBeInTheDocument();
  });

  it("vindo do link do grupo, manda o código e avisa que entra no grupo ao confirmar", async () => {
    rememberGroupCode("abcd2345");
    vi.mocked(api.post).mockResolvedValueOnce({ data: { pendingGroup: "Grupo Centro" } } as never);
    render(
      <MemoryRouter>
        <RegisterForm preselectedRole="CLIENT" app="food" />
      </MemoryRouter>,
    );
    await fill("11222333000181");
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    expect((vi.mocked(api.post).mock.calls[0][1] as { groupCode?: string }).groupCode).toBe("ABCD2345");
    expect(await screen.findByTestId("signup-pending-group")).toHaveTextContent(
      "Ao confirmar o e-mail, sua loja entra no Grupo Centro.",
    );
  });
});

describe("esqueci a senha e confirmar e-mail por e-mail, CPF ou CNPJ", () => {
  it("esqueci a senha pelo CNPJ: manda só os números e mostra o e-mail mascarado", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { maskedEmail: "l***@gmail.com" } } as never);
    render(
      <MemoryRouter>
        <ForgotPasswordPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("E-mail, CPF ou CNPJ")).toBeInTheDocument();
    await userEvent.type(screen.getByTestId("forgot-identifier"), "11222333000181");
    expect(screen.getByTestId("forgot-identifier")).toHaveValue(CNPJ);
    await userEvent.click(screen.getByRole("button", { name: "Enviar link de recuperação" }));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/auth/forgot-password", { email: "11222333000181" }),
    );
    expect(await screen.findByTestId("forgot-result")).toHaveTextContent("Enviamos o link para l***@gmail.com.");
  });

  it("confirmar e-mail: reenvia pelo CPF", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: { message: "Enviamos um novo link para a***@gmail.com. Veja também o spam." } } as never);
    render(
      <MemoryRouter initialEntries={["/reenviar-confirmacao"]}>
        <ResendConfirmationPage />
      </MemoryRouter>,
    );
    await userEvent.type(screen.getByTestId("resend-identifier"), "52998224725");
    await userEvent.click(screen.getByTestId("confirmation-help-submit"));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/auth/resend-confirmation", { username: "52998224725" }),
    );
    expect(await screen.findByTestId("confirmation-help-text")).toHaveTextContent("a***@gmail.com");
  });

  it("confirmar e-mail: ?modo=corrigir troca o e-mail errado com a senha", async () => {
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} } as never);
    render(
      <MemoryRouter initialEntries={["/reenviar-confirmacao?modo=corrigir&email=errado%40gmial.com"]}>
        <ResendConfirmationPage />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("resend-identifier")).toHaveValue("errado@gmial.com");
    expect(screen.getByTestId("confirmation-help-submit")).toHaveTextContent("Corrigir e enviar o link");
    await userEvent.type(screen.getByTestId("correct-email"), "certo@gmail.com");
    await userEvent.type(screen.getByTestId("correct-password"), "abcdef");
    await userEvent.click(screen.getByTestId("confirmation-help-submit"));
    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith("/auth/correct-email", {
        currentEmail: "errado@gmial.com",
        newEmail: "certo@gmail.com",
        password: "abcdef",
      }),
    );
    expect(await screen.findByTestId("confirmation-help-text")).toHaveTextContent("certo@gmail.com");
  });

  it("confirmar e-mail: o link de baixo troca entre reenviar e corrigir", async () => {
    render(
      <MemoryRouter initialEntries={["/reenviar-confirmacao"]}>
        <ResendConfirmationPage />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("confirmation-help-switch")).toHaveTextContent("Errei o e-mail no cadastro");
    fireEvent.click(screen.getByTestId("confirmation-help-switch"));
    expect(screen.getByTestId("confirmation-help-switch")).toHaveTextContent("O e-mail está certo: só reenviar o link");
    expect(screen.getByTestId("correct-email")).toBeInTheDocument();
  });
});

describe("link do grupo", () => {
  const page = (code = "ABCD2345") =>
    render(
      <MemoryRouter initialEntries={[`/g/${code}`]}>
        <Routes>
          <Route path="/g/:code" element={<GroupLinkPage />} />
          <Route path="*" element={<div data-testid="elsewhere" />} />
        </Routes>
      </MemoryRouter>,
    );
  const link = (over: Record<string, unknown> = {}) => ({
    code: "ABCD2345",
    kind: "CLIENT",
    app: "FOOD",
    status: "ACTIVE",
    groupName: "Grupo Centro",
    managerName: "Zé",
    message: null,
    ...over,
  });

  it("normaliza o código digitado ou o link colado", () => {
    expect(normalizeGroupCode(" abcd-2345 ")).toBe("ABCD2345");
    expect(normalizeGroupCode("https://zapi10.com.br/g/abcd2345?x=1")).toBe("ABCD2345");
    expect(normalizeGroupCode(null)).toBe("");
  });

  it("sem conta: mostra o grupo, o gerente, o código e os dois caminhos; criar conta guarda o código", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: link() } as never);
    page("abcd2345");
    expect(await screen.findByTestId("group-link-title")).toHaveTextContent("Convite para o Grupo Centro");
    expect(api.get).toHaveBeenCalledWith("/auth/group-links/ABCD2345");
    expect(screen.getByText("Zé convidou sua loja para o grupo no Zapi10.")).toBeInTheDocument();
    expect(screen.getByTestId("group-link-code")).toHaveTextContent("ABCD2345");
    expect(screen.getByTestId("app-card-food")).toBeInTheDocument();
    expect(screen.getByTestId("group-link-login")).toHaveTextContent("Já tenho conta");
    await userEvent.click(screen.getByTestId("group-link-signup"));
    expect(getPendingGroupCode()).toBe("ABCD2345");
    expect(screen.getByTestId("elsewhere")).toBeInTheDocument();
  });

  it("link de motorista aponta para o app Zapi10", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: link({ kind: "COURIER", app: "ZAPI10", managerName: null }) } as never);
    page();
    expect(await screen.findByText("Você foi convidado para o grupo no Zapi10.")).toBeInTheDocument();
    expect(screen.getByTestId("app-card-zapi10")).toBeInTheDocument();
  });

  it("link cancelado, vencido ou esgotado mostra o motivo e não oferece entrar", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      data: link({ status: "REVOKED", message: "Este link foi cancelado. Peça um novo ao gerente do grupo." }),
    } as never);
    page();
    expect(await screen.findByTestId("group-link-unavailable")).toHaveTextContent("Este link foi cancelado");
    expect(screen.queryByTestId("group-link-signup")).not.toBeInTheDocument();
    expect(screen.queryByTestId("group-link-join")).not.toBeInTheDocument();
  });

  it("código que não existe mostra a mensagem do servidor", async () => {
    vi.mocked(api.get).mockRejectedValueOnce({ response: { data: { message: "Código de grupo não encontrado. Confira com quem te mandou." } } });
    page("ZZZZ9999");
    expect(await screen.findByTestId("group-link-error")).toHaveTextContent("Código de grupo não encontrado");
  });

  it("com conta: entra; se já está em outro grupo, vê o aviso antes de trocar", async () => {
    localStorage.setItem("authToken", "t");
    rememberGroupCode("ABCD2345");
    vi.mocked(api.get).mockResolvedValueOnce({ data: link() } as never);
    vi.mocked(api.post)
      .mockResolvedValueOnce({
        data: {
          status: "NEEDS_CONFIRMATION",
          message: "Você já está no Grupo Norte. Ao entrar no Grupo Centro, você sai do Grupo Norte.",
          groupName: "Grupo Centro",
          currentGroups: ["Grupo Norte"],
        },
      } as never)
      .mockResolvedValueOnce({
        data: { status: "JOINED", message: "Sua loja agora faz parte do Grupo Centro. Para sair, abra Perfil > Meu grupo.", groupName: "Grupo Centro", currentGroups: [] },
      } as never);
    page();
    await userEvent.click(await screen.findByTestId("group-link-join"));
    expect(api.post).toHaveBeenLastCalledWith("/group-links/ABCD2345/join");
    expect(await screen.findByTestId("group-link-switch-warning")).toHaveTextContent("você sai do Grupo Norte");
    expect(getPendingGroupCode()).toBe("ABCD2345");
    await userEvent.click(screen.getByTestId("group-link-confirm-switch"));
    expect(api.post).toHaveBeenLastCalledWith("/group-links/ABCD2345/join?confirm=true");
    expect(await screen.findByTestId("group-link-title")).toHaveTextContent("Pronto!");
    expect(screen.getByText(/Sua loja agora faz parte do Grupo Centro/)).toBeInTheDocument();
    expect(getPendingGroupCode()).toBe("");
  });

  it("com conta de outro perfil: mostra o motivo que o servidor devolve", async () => {
    localStorage.setItem("authToken", "t");
    vi.mocked(api.get).mockResolvedValueOnce({ data: link() } as never);
    vi.mocked(api.post).mockRejectedValueOnce({ response: { data: { detail: "Este link é para loja. Entre com a conta da sua loja no app Zapi10 Food." } } });
    page();
    await userEvent.click(await screen.findByTestId("group-link-join"));
    expect(await screen.findByTestId("group-link-join-error")).toHaveTextContent("Este link é para loja");
  });

  it("gerente: gera o link com validade e limite escolhidos e vê o link pronto para mandar", async () => {
    const created = {
      id: 1, code: "ABCD2345", url: "https://zapi10.com.br/g/ABCD2345", kind: "COURIER", app: "ZAPI10",
      status: "ACTIVE", expiresAt: "2027-01-22T10:00:00-03:00", maxUses: 10, uses: 1, organizationId: 7, organizationName: "Centro",
    };
    vi.mocked(api.get).mockResolvedValueOnce({ data: [] } as never).mockResolvedValueOnce({ data: [created] } as never);
    vi.mocked(api.post).mockResolvedValueOnce({ data: created } as never);
    render(<GroupLinksCard />);
    await userEvent.selectOptions(await screen.findByTestId("group-link-max-uses"), "10");
    await userEvent.selectOptions(screen.getByTestId("group-link-validity"), "7");
    await userEvent.click(screen.getByTestId("group-link-generate-COURIER"));
    expect(api.post).toHaveBeenCalledWith("/group-links", { kind: "COURIER", validityDays: 7, maxUses: 10, organizationId: undefined });
    expect(await screen.findByDisplayValue("https://zapi10.com.br/g/ABCD2345")).toBeInTheDocument();
    expect(screen.getByTestId("group-link-COURIER")).toHaveTextContent("1 pessoa entrou de 10");
    expect(screen.getByText("Mandar no WhatsApp")).toHaveAttribute("href", expect.stringContaining("wa.me"));
    expect(screen.getByTestId("group-link-CLIENT")).toHaveTextContent("Gerar link");
  });

  it("texto pronto para o WhatsApp", () => {
    expect(groupLinkShareText({ url: "https://zapi10.com.br/g/ABCD2345", kind: "CLIENT", organizationName: "Centro", code: "ABCD2345" }))
      .toBe("Entre no Grupo Centro no Zapi10: abra https://zapi10.com.br/g/ABCD2345 e sua loja já entra no grupo. Código: ABCD2345");
  });
});
