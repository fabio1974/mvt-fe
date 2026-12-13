import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import GetTheAppPage from "../components/AppHandoff/GetTheAppPage";
import { isAppOnlyRole } from "../components/AppHandoff/appOnlyRole";
import { APPS } from "../config/apps";

/**
 * Cliente e motorista não usam o sistema pela web: logados, só veem a tela
 * "Continue no app", que leva ao app certo.
 */
/** Token falso: o papel e o nome saem do JWT (utils/auth). */
function login(claims: Record<string, unknown>) {
  localStorage.setItem("authToken", `x.${btoa(JSON.stringify(claims))}.y`);
}

describe("Continue no app (cliente/motorista na web)", () => {
  beforeEach(() => localStorage.clear());

  it("só cliente e motorista ficam restritos ao app", () => {
    expect(isAppOnlyRole("CUSTOMER")).toBe(true);
    expect(isAppOnlyRole("ROLE_COURIER")).toBe(true);
    ["ADMIN", "ORGANIZER", "CLIENT", "WAITER", null].forEach((r) => expect(isAppOnlyRole(r)).toBe(false));
  });

  it("motorista vê só o Zapi10, com os links das duas lojas", () => {
    login({ name: "Marcos Motorista", authorities: ["ROLE_COURIER"] });
    render(<GetTheAppPage />);
    expect(screen.getByText(/Olá, Marcos!/)).toBeInTheDocument();
    expect(screen.getByTestId("app-card-zapi10")).toBeInTheDocument();
    expect(screen.queryByTestId("app-card-food")).not.toBeInTheDocument();
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain(APPS.zapi10.appStoreUrl);
    expect(hrefs).toContain(APPS.zapi10.playStoreUrl);
  });

  it("cliente que se cadastrou pelo Food vê o Food primeiro e o Zapi10 depois", () => {
    login({ name: "Paula Passageira", authorities: ["ROLE_CUSTOMER"] });
    localStorage.setItem("signupApp", "food");
    render(<GetTheAppPage />);
    const cards = screen.getAllByTestId(/app-card-/);
    expect(cards.map((c) => c.getAttribute("data-testid"))).toEqual(["app-card-food", "app-card-zapi10"]);
    const hrefs = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(hrefs).toContain(APPS.food.appStoreUrl);
    expect(hrefs).toContain(APPS.food.playStoreUrl);
  });

  it("não há menu nem atalhos do sistema: só baixar o app, ajuda e sair", () => {
    login({ name: "Paula Passageira", authorities: ["ROLE_CUSTOMER"] });
    render(<GetTheAppPage />);
    expect(screen.queryByText(/Fazer um pedido/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sair/ })).toBeInTheDocument();
  });
});
