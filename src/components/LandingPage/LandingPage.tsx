import Hero from "./Hero";
import { RidesSection, FoodSection } from "./AppSections";
import Franchise from "./Franchise";
import SignupSection from "./SignupSection";
import { useEffect } from "react";
import LandingFooter from "./LandingFooter";
import PromoRibbon from "../Promotions/PromoRibbon";
import "./AppsLanding.css";

/**
 * Landing pública com os dois apps que usam o mesmo backend:
 *  - Zapi10 (corridas de passageiro e entregas de encomendas)
 *  - Zapi10 Food (pedidos de comida, farmácia e mercado)
 */
const LandingPage = () => {
  // Links com âncora (ex.: /#cadastro, vindo das páginas antigas de parceiro) rolam até a seção.
  useEffect(() => {
    const id = window.location.hash.replace("#", "");
    if (!id) return;
    const t = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <>
      <style>
        {`
          @keyframes fadeUp {
            from {
              opacity: 0;
              transform: translateY(30px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          @keyframes fadeIn {
            from {
              opacity: 0;
            }
            to {
              opacity: 1;
            }
          }
        `}
      </style>
      <PromoRibbon />
      <div
        className="zapi10-landing"
        style={{
          minHeight: "100vh",
          width: "100%",
          backgroundColor: "hsl(220, 25%, 10%)",
          color: "hsl(0, 0%, 100%)",
          fontFamily: "Inter, system-ui, Avenir, Helvetica, Arial, sans-serif",
          lineHeight: 1.5,
          fontWeight: 400,
          overflow: "hidden",
        }}
      >
        <Hero />
        <RidesSection />
        <FoodSection />
        <SignupSection />
        <Franchise />
        <LandingFooter />
      </div>
    </>
  );
};

export default LandingPage;
