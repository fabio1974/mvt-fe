import { describe, it, expect } from "vitest";
import LOGO_PATH, { LOGO_PATH_DARK } from "../config/logo";

describe("logo do app (Sidebar / compartilhamento)", () => {
  it("usa o ícone novo do carro, não a moto antiga", () => {
    expect(String(LOGO_PATH)).toMatch(/icon-car/);
    expect(String(LOGO_PATH)).not.toMatch(/new_icon_cropped|moto/);
  });
  it("tem a versão azul (fundo claro) e a clara (fundo escuro)", () => {
    expect(String(LOGO_PATH_DARK)).toMatch(/icon-car-dark/);
    expect(LOGO_PATH).not.toBe(LOGO_PATH_DARK);
  });
});
