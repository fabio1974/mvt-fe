import { describe, it, expect } from "vitest";
import { BRAND } from "../config/brand";
import brandNameCss from "../components/Brand/BrandName.css?raw";
import promotionsCss from "../components/Promotions/Promotions.css?raw";
import wordmarkLight from "../assets/zapi10-wordmark-light.png";
import wordmarkDark from "../assets/zapi10-wordmark-dark.png";

/**
 * LOCK da paleta de marca Zapi10.
 *
 * Trava os hex oficiais E garante que os CSS reais (BrandName, Promotions) e os
 * assets do logo continuem usando esses valores. Se alguém alterar a identidade
 * sem querer, este teste quebra no build (o script "build" roda vitest antes).
 *
 * Lê os CSS via `?raw` do Vite (sem node:fs) pra typecheckar no tsconfig do app.
 */
const lower = (s: string) => s.toLowerCase();

describe("lock da paleta de marca", () => {
  it("BRAND mantém os hex oficiais travados", () => {
    expect(BRAND).toEqual({
      navy: "#0f172a",
      navy2: "#1e293b",
      cyan: "#22d3ee",
      orange: "#f59e0b",
      blueMark: "#2563eb",
      blueMarkDark: "#60a5fa",
      orangeMark: "#fb7600",
      foodMark: "#e8510a",
      muted: "#cbd5e1",
    });
  });

  it('BrandName usa o azul do "i" (claro e escuro), como no app, e não o laranja', () => {
    const css = lower(brandNameCss);
    expect(css).toContain(`color: ${BRAND.blueMark}`);
    expect(css).toContain(`color: ${BRAND.blueMarkDark}`);
    expect(css).not.toContain(BRAND.orangeMark);
  });

  it('marca Food usa o laranja queimado no "i" e no "Food"', () => {
    expect(lower(brandNameCss)).toContain(`.zapi-brand-food .zapi-brand-i`);
    expect(lower(brandNameCss)).toContain(BRAND.foodMark);
  });

  it("Promotions.css declara os tokens da paleta (sem drift)", () => {
    const css = lower(promotionsCss);
    expect(css).toContain(`--navy: ${BRAND.navy}`);
    expect(css).toContain(`--navy-2: ${BRAND.navy2}`);
    expect(css).toContain(`--cyan: ${BRAND.cyan}`);
    expect(css).toContain(`--orange: ${BRAND.orange}`);
    expect(css).toContain(`--muted: ${BRAND.muted}`);
  });

  it("os dois wordmarks (claro/escuro) existem para o BrandMark", () => {
    expect(wordmarkLight).toBeTruthy();
    expect(wordmarkDark).toBeTruthy();
  });
});
