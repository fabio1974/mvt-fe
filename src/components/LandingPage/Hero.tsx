import { ArrowDown, Car, UserPlus, UtensilsCrossed } from "lucide-react";
import BrandName from "../Brand/BrandName";
import FoodBrandName from "../Brand/FoodBrandName";
import StoreButtons from "./StoreButtons";
import { FOOD_APP_STORE_URL, FOOD_PLAY_STORE_URL } from "../PublicMenu/platform";
import carIcon from "../../assets/icon-car.png";
import motoIcon from "../../assets/icon-moto.png";

/** Rola até a seção do app (sem mudar a rota). */
const scrollTo = (id: string) => {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
};

/**
 * Topo da landing: apresenta os dois apps (Zapi10 e Zapi10 Food), cada um com
 * seu ícone, sua marca e o atalho para a seção de propaganda dele.
 */
const Hero = () => {
  return (
    <section className="zl-hero">
      <div className="zl-glow zl-glow-blue" aria-hidden="true" />
      <div className="zl-glow zl-glow-orange" aria-hidden="true" />

      <div className="zl-container zl-hero-inner">
        <div className="zl-hero-copy">
          <span className="zl-badge">Dois apps, o mesmo Zapi10</span>
          <h1 className="zl-hero-title">
            Corridas, entregas <br />
            e <span className="zl-highlight">comida</span> na palma da mão
          </h1>
          <p className="zl-hero-text">
            Com o <BrandName onDark />, você pede corrida de carro ou de moto e envia suas
            encomendas. Com o <FoodBrandName onDark inline />, você pede comida em restaurantes e
            lanchonetes, e também em farmácias e mercados.
          </p>
        </div>

        <div className="zl-hero-cards">
          <article className="zl-app-card zl-app-card-rides">
            <div className="zl-app-card-head">
              <span className="zl-app-icon">
                <img src={carIcon} alt="Ícone do app Zapi10" />
              </span>
              <div>
                <div className="zl-app-card-brand">
                  <BrandName onDark />
                </div>
                <div className="zl-app-card-kind">
                  <Car size={16} /> Corridas e entregas
                </div>
              </div>
            </div>
            <p className="zl-app-card-text">
              Corrida de passageiro de carro ou de moto e entrega de objetos e encomendas.
            </p>
            <StoreButtons available appName="Zapi10" />
            <button type="button" className="zl-cta-button" onClick={() => scrollTo("cadastro")} data-testid="hero-signup-zapi10">
              <UserPlus size={18} /> Criar conta grátis
            </button>
            <button type="button" className="zl-link-button" onClick={() => scrollTo("zapi10-corridas")}>
              Conhecer o <BrandName onDark /> <ArrowDown size={16} />
            </button>
          </article>

          <article className="zl-app-card zl-app-card-food">
            <div className="zl-app-card-head">
              <span className="zl-app-icon">
                <img src={motoIcon} alt="Ícone do app Zapi10 Food" />
              </span>
              <div>
                <div className="zl-app-card-brand">
                  <FoodBrandName onDark />
                </div>
                <div className="zl-app-card-kind">
                  <UtensilsCrossed size={16} /> Comida e delivery
                </div>
              </div>
            </div>
            <p className="zl-app-card-text">
              Peça em restaurantes, lanchonetes, farmácias e mercados, com entrega por motoboy ou
              retirada no balcão.
            </p>
            <StoreButtons
              available
              playStoreUrl={FOOD_PLAY_STORE_URL}
              appStoreUrl={FOOD_APP_STORE_URL}
              appName="Zapi10 Food"
            />
            <button type="button" className="zl-cta-button zl-cta-button-food" onClick={() => scrollTo("cadastro")} data-testid="hero-signup-food">
              <UserPlus size={18} /> Criar conta grátis
            </button>
            <button type="button" className="zl-link-button" onClick={() => scrollTo("zapi10-food")}>
              Conhecer o <FoodBrandName onDark inline /> <ArrowDown size={16} />
            </button>
          </article>
        </div>
      </div>
    </section>
  );
};

export default Hero;
