import type { CSSProperties } from "react";
import wordmarkLight from "../../assets/zapi10-wordmark-light.png";
import wordmarkDark from "../../assets/zapi10-wordmark-dark.png";
import "./BrandName.css";

interface BrandMarkProps {
  /**
   * Fundo onde o logo aparece. Sem informar, segue o tema do painel
   * (`data-theme` no <html>). `true` = superfície sempre ESCURA (versão
   * branca/degradê); `false` = superfície sempre CLARA (versão navy).
   */
  onDark?: boolean;
  /** altura do wordmark em px (a largura é automática). */
  height?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Marca oficial "Zapi10" — fonte ÚNICA do wordmark em todas as páginas.
 * Mesmo logotipo em duas versões (mesma tipografia), com o pingo e a haste do
 * "i" em azul, como no app:
 *  - fundo claro  -> navy com degradê, "i" #2563eb (zapi10-wordmark-light.png)
 *  - fundo escuro -> branco com degradê azul, "i" #60a5fa (zapi10-wordmark-dark.png)
 *
 * Para clicar/navegar, envolva num <Link>/<a> no chamador.
 */
export default function BrandMark({ onDark, height = 32, className, style }: BrandMarkProps) {
  const base: CSSProperties = { height, width: "auto", display: "block", ...style };
  if (onDark === undefined) {
    // Segue o tema: as duas versões no DOM e o CSS mostra a do tema ativo.
    const cls = (variant: string) => `zapi-mark zapi-mark--auto-${variant}${className ? " " + className : ""}`;
    return (
      <>
        <img src={wordmarkLight} alt="Zapi10" className={cls("light")} style={base} />
        <img src={wordmarkDark} alt="" aria-hidden="true" className={cls("dark")} style={base} />
      </>
    );
  }
  return (
    <img
      src={onDark ? wordmarkDark : wordmarkLight}
      alt="Zapi10"
      className={`zapi-mark${className ? " " + className : ""}`}
      style={base}
    />
  );
}
