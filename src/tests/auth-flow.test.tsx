import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter } from "react-router-dom";
import RegisterForm from "../components/Auth/RegisterForm";
import { api } from "../services/api";

// Mock do módulo api
vi.mock("../services/api", () => ({
  api: {
    post: vi.fn(),
    get: vi.fn(),
  },
}));

// Mock do useNavigate
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

/**
 * Testes unitários de auth — rodam no build (deploy).
 * Fluxos visuais completos (login, logout) estão nos testes E2E (Playwright).
 */
describe("Auth - Register Form", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  async function fillValid(user: ReturnType<typeof userEvent.setup>, cpf = "039.056.943-79") {
    await user.type(screen.getByPlaceholderText("Nome e sobrenome"), "João Teste");
    await user.type(screen.getByPlaceholderText("000.000.000-00"), cpf);
    await user.type(screen.getByPlaceholderText("seu@email.com"), "joao@test.com");
    const passwordFields = screen.getAllByPlaceholderText("••••••");
    await user.type(passwordFields[0], "teste@123");
    await user.type(passwordFields[1], "teste@123");
  }

  it("formulário de registro renderiza com campos obrigatórios e o perfil escolhido (sem lista de perfis)", () => {
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="CUSTOMER" app="food" />
      </BrowserRouter>
    );

    expect(screen.getByPlaceholderText("Nome e sobrenome")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByTestId("signup-profile")).toHaveTextContent(/Cliente/);
    expect(screen.getByTestId("signup-profile")).toHaveTextContent(/Zapi10 Food/);
    expect(screen.getByRole("button", { name: /cadastrar/i })).toBeInTheDocument();
  });

  it("validação: nome obrigatório exibe mensagem de erro", async () => {
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="CUSTOMER" />
      </BrowserRouter>
    );
    await user.type(screen.getByPlaceholderText("seu@email.com"), "test@example.com");
    await user.click(screen.getByRole("button", { name: /cadastrar/i }));
    await waitFor(() => {
      expect(screen.getByText(/nome é obrigatório/i)).toBeInTheDocument();
    });
  });

  it("validação igual à do app: CPF com dígito verificador errado é recusado", async () => {
    const user = userEvent.setup();
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="CUSTOMER" />
      </BrowserRouter>
    );
    await fillValid(user, "039.056.943-70");
    await user.click(screen.getByRole("button", { name: /cadastrar/i }));
    await waitFor(() => expect(screen.getByText(/CPF inválido/i)).toBeInTheDocument());
    expect(api.post).not.toHaveBeenCalled();
  });

  it("papel de convite pedido por link (ORGANIZER) nunca é enviado", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} } as any);
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="ORGANIZER" />
      </BrowserRouter>
    );
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /cadastrar/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const payload = vi.mocked(api.post).mock.calls[0][1] as { role: string };
    expect(["CUSTOMER", "COURIER"]).toContain(payload.role);
  });

  it("registro envia payload correto e mostra o passo a passo até o app Zapi10 (motorista)", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({ data: { message: "Cadastro realizado!" } } as any);
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="COURIER" app="zapi10" />
      </BrowserRouter>
    );
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /cadastrar/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/auth/register",
        expect.objectContaining({ name: "João Teste", username: "joao@test.com", role: "COURIER", cpf: "03905694379" })
      );
    });
    expect(await screen.findByTestId("signup-next-steps")).toHaveTextContent("joao@test.com");
    expect(screen.getByTestId("app-card-zapi10")).toBeInTheDocument();
    expect(localStorage.getItem("signupApp")).toBe("zapi10");
  });

  it("cliente do Food: o passo a passo leva ao app Zapi10 Food", async () => {
    const user = userEvent.setup();
    vi.mocked(api.post).mockResolvedValueOnce({ data: {} } as any);
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="CUSTOMER" app="food" />
      </BrowserRouter>
    );
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /cadastrar/i }));
    expect(await screen.findByTestId("app-card-food")).toBeInTheDocument();
    expect(localStorage.getItem("signupApp")).toBe("food");
  });
});
