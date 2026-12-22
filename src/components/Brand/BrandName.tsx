import type { CSSProperties } from "react";
import "./BrandName.css";

interface BrandNameProps {
  /**
   * Fundo onde o nome aparece. Sem informar, segue o tema do painel
   * (`data-theme` no <html>): "i" azul #2563eb no claro e #60a5fa no escuro.
   * `true` = superfície sempre ESCURA (landing, banners): degradê branco→azul
   * nas letras e "i" azul claro. `false` = superfície sempre CLARA (cartão
   * branco mesmo no tema escuro).
   */
  onDark?: boolean;
  /** Degradê em "Zap" e "10" (como na tela de boas-vindas do app); o "i" fica chapado. */
  gradient?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Nome "Zapi10" para TEXTO CORRIDO (frases/títulos), sem virar imagem.
 * Mesma regra do app (mvt-mobile/src/components/brand/BrandName.tsx): "i" azul,
 * "Zap" e "10" na cor do texto. O laranja é só do Zapi10 Food (<FoodBrandName/>).
 * Para o LOGOTIPO use <BrandMark/>.
 */
export default function BrandName({ onDark, gradient = false, className, style }: BrandNameProps) {
  const surface = onDark === true ? " zapi-brand-ondark" : onDark === false ? " zapi-brand-onlight" : "";
  const cls = `zapi-brand${surface}${gradient ? " zapi-brand-gradient" : ""}${className ? " " + className : ""}`;
  return (
    <span className={cls} style={style}>
      Zap<span className="zapi-brand-i">i</span>10
    </span>
  );
}
