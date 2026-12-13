import type { CSSProperties } from "react";
import BrandName from "./BrandName";
import "./BrandName.css";

interface FoodBrandNameProps {
  /** true sobre fundo escuro (degradê branco→azul no "Zap" e "10"). */
  onDark?: boolean;
  /**
   * true para usar dentro de frases: "Zapi10 Food" numa linha só.
   * Padrão (false): "Food" menor embaixo, alinhado à direita sob o "10".
   */
  inline?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * Marca do app Zapi10 Food: "Zapi10" com o "i" e a palavra "Food" no laranja
 * queimado (#E8510A). Espelha zapi10-food/src/components/brand/BrandName.tsx.
 */
export default function FoodBrandName({ onDark = false, inline = false, className, style }: FoodBrandNameProps) {
  if (inline) {
    return (
      <span className={`zapi-brand-food-inline${className ? " " + className : ""}`} style={style}>
        <BrandName onDark={onDark} /> <span className="zapi-brand-food-word">Food</span>
      </span>
    );
  }
  return (
    <span
      className={`zapi-brand-food${className ? " " + className : ""}`}
      style={style}
      role="img"
      aria-label="Zapi10 Food"
    >
      <BrandName onDark={onDark} />
      <span className="zapi-brand-food-tag" aria-hidden="true">
        Food
      </span>
    </span>
  );
}
