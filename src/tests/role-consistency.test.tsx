import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import RegisterForm from "../components/Auth/RegisterForm";
import { PUBLIC_SIGNUP_ROLE_VALUES, sanitizePublicRole } from "../config/userTypes";
import { APPS, signupPath } from "../config/apps";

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
 * Testes de consistencia de roles no RegisterForm.
 *
 * Garante que os roles disponíveis para seleção no frontend
 * correspondem aos roles validos no backend (User.Role enum).
 * Previne erros como o MANAGER → ORGANIZER.
 */
describe("Role Consistency - RegisterForm", () => {
  // Roles validos no backend
  const BACKEND_VALID_ROLES = [
    "USER",
    "ORGANIZER",
    "ADMIN",
    "CLIENT",
    "COURIER",
    "CUSTOMER",
  ];

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("o cadastro público oferece CUSTOMER, COURIER e CLIENT (gerente entra por convite)", () => {
    expect(PUBLIC_SIGNUP_ROLE_VALUES).toEqual(["CUSTOMER", "COURIER", "CLIENT"]);
    PUBLIC_SIGNUP_ROLE_VALUES.forEach((v) => expect(BACKEND_VALID_ROLES).toContain(v));
  });

  it("papel de convite ou inexistente vindo do link é descartado", () => {
    expect(sanitizePublicRole("ORGANIZER")).toBeUndefined();
    expect(sanitizePublicRole("MANAGER")).toBeUndefined();
    expect(sanitizePublicRole("CLIENT")).toBe("CLIENT");
    expect(sanitizePublicRole("WAITER")).toBeUndefined();
    expect(sanitizePublicRole("courier")).toBe("COURIER");
  });

  it("os links de cadastro da landing só usam papéis públicos; o Food tem quem pede comida e a loja", () => {
    Object.values(APPS).forEach((app) =>
      app.roles.forEach((r) => expect(PUBLIC_SIGNUP_ROLE_VALUES).toContain(r))
    );
    expect(APPS.food.roles).toEqual(["CUSTOMER", "CLIENT"]);
    expect(APPS.zapi10.roles).toEqual(["CUSTOMER", "COURIER"]);
    expect(signupPath("food", "CLIENT")).toBe("/login?tab=register&app=food&role=CLIENT&lockRole=true");
    expect(signupPath("food", "CUSTOMER")).toBe("/login?tab=register&app=food&role=CUSTOMER&lockRole=true");
  });

  it("o formulário não tem mais lista de perfis (o perfil vem da landing ou do passo anterior)", () => {
    render(
      <BrowserRouter>
        <RegisterForm preselectedRole="COURIER" />
      </BrowserRouter>
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByTestId("signup-profile")).toHaveTextContent(/Motorista/);
  });
});
