import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("../components/Generic/PageContainer", () => ({
  default: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div><h1>{title}</h1>{children}</div>
  ),
}));

import DownloadsPage from "../components/Downloads/DownloadsPage";

describe("página Downloads", () => {
  it("fala do aplicativo certo (Zapi10 Food) e que o programa é para impressora USB", () => {
    const { container } = render(<DownloadsPage />);
    const text = container.textContent ?? "";
    expect(text).toContain("Zapi10 Food");
    expect(text).toContain("cabo USB");
    expect(text).not.toMatch(/app Zapi10 do celular/i);
    expect(text).toMatch(/Bluetooth ou Wi-Fi\?.*não precisa instalar nada/);
  });

  it("um arquivo por sistema: .exe e .dmg, mais nada", () => {
    render(<DownloadsPage />);
    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toHaveLength(2);
    expect(links.some((h) => h?.endsWith("/Zapi10PrintBridgeSetup.exe"))).toBe(true);
    expect(links.some((h) => h?.endsWith(".dmg"))).toBe(true);
  });

  it("ensina os dois usos depois de instalar: painel neste computador e aplicativo pela rede", () => {
    const { container } = render(<DownloadsPage />);
    const text = container.textContent ?? "";
    expect(text).toContain("No painel da loja, neste computador");
    expect(text).toContain("porta 9100");
  });
});
