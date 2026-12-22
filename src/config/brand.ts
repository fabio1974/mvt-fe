/**
 * Paleta oficial da marca Zapi10 — FONTE ÚNICA DE VERDADE.
 *
 * Estes hex são "travados" pelo teste src/tests/brand-palette.test.ts: mudar
 * qualquer valor aqui (ou nos CSS que os usam) quebra o build de propósito, pra
 * evitar drift acidental da identidade visual. Mudança real = atualizar este
 * arquivo E o teste, conscientemente.
 *
 * Componentes da marca: src/components/Brand/BrandMark (logotipo) e BrandName
 * (nome em texto corrido). Geração dos logos: marketing/brand/make_dark_logo.py.
 */
export const BRAND = {
  /** fundo escuro base (TV/promo) */
  navy: "#0f172a",
  /** fundo escuro 2 — cards/superfícies */
  navy2: "#1e293b",
  /** acento azul da identidade (TV/promo) */
  cyan: "#22d3ee",
  /** laranja de acento de UI (TV/promo, landing) */
  orange: "#f59e0b",
  /** azul do "i" do Zapi10 em fundo claro (BrandName/BrandMark; igual ao app) */
  blueMark: "#2563eb",
  /** azul do "i" do Zapi10 em fundo escuro */
  blueMarkDark: "#60a5fa",
  /** laranja de destaque da landing/promo (já não é a cor do "i": essa é azul) */
  orangeMark: "#fb7600",
  /** laranja queimado da marca Zapi10 Food ("i" e "Food"; mesmo do ícone do app) */
  foodMark: "#e8510a",
  /** texto suave sobre fundo escuro */
  muted: "#cbd5e1",
} as const;

export type BrandColor = keyof typeof BRAND;
