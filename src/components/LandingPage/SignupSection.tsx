import { Link } from "react-router-dom";
import { ArrowRight, Bike, Car, Mail, UtensilsCrossed } from "lucide-react";
import BrandName from "../Brand/BrandName";
import FoodBrandName from "../Brand/FoodBrandName";
import { ROLE_IN_APP, signupPath, type AppId, type PublicRole } from "../../config/apps";
import carIcon from "../../assets/icon-car.png";
import motoIcon from "../../assets/icon-moto.png";

type Option = { app: AppId; role: PublicRole; icon: typeof Car };

function SignupOption({ app, role, icon: Icon }: Option) {
  const copy = ROLE_IN_APP[app][role]!;
  return (
    <Link to={signupPath(app, role)} className={`zl-signup-option zl-signup-option-${app}`} data-testid={`signup-${app}-${role}`}>
      <span className="zl-signup-option-icon">
        <Icon size={22} />
      </span>
      <span className="zl-signup-option-copy">
        <span className="zl-signup-option-title">{copy.title}</span>
        <span className="zl-signup-option-text">{copy.text}</span>
      </span>
      <ArrowRight size={18} className="zl-signup-option-arrow" />
    </Link>
  );
}

/**
 * "Crie sua conta": cadastro pela web separado por app e por perfil. Depois do
 * cadastro a pessoa é levada a baixar o app certo (o uso é todo pelo app).
 */
export default function SignupSection() {
  return (
    <section id="cadastro" className="zl-signup">
      <div className="zl-container">
        <span className="zl-eyebrow zl-eyebrow-rides">Cadastro grátis</span>
        <h2 className="zl-section-title">Crie sua conta</h2>
        <p className="zl-section-lead">
          Escolha o app e o que você quer fazer. Depois do cadastro, é só baixar o app e entrar com o
          mesmo e-mail e senha.
        </p>

        <div className="zl-signup-grid">
          <div className="zl-signup-card zl-signup-card-zapi10">
            <div className="zl-signup-card-head">
              <img src={carIcon} alt="Ícone do app Zapi10" className="zl-signup-card-icon" />
              <div>
                <div className="zl-signup-card-brand">
                  <BrandName onDark />
                </div>
                <div className="zl-signup-card-kind">Corridas e entregas</div>
              </div>
            </div>
            <SignupOption app="zapi10" role="CUSTOMER" icon={Car} />
            <SignupOption app="zapi10" role="COURIER" icon={Bike} />
          </div>

          <div className="zl-signup-card zl-signup-card-food">
            <div className="zl-signup-card-head">
              <img src={motoIcon} alt="Ícone do app Zapi10 Food" className="zl-signup-card-icon" />
              <div>
                <div className="zl-signup-card-brand">
                  <FoodBrandName onDark inline />
                </div>
                <div className="zl-signup-card-kind">Comida e delivery</div>
              </div>
            </div>
            <SignupOption app="food" role="CUSTOMER" icon={UtensilsCrossed} />
            <p className="zl-signup-note">
              Quer entregar os pedidos do Food? Cadastre-se como <strong>motorista ou entregador</strong> no{" "}
              <BrandName onDark />: as entregas chegam por lá.
            </p>
            <p className="zl-signup-note">
              <Mail size={15} /> Restaurante, lanchonete, farmácia ou mercado? Lojas e garçons entram por
              convite.{" "}
              <a href="/apresentacao-restaurantes.html" target="_blank" rel="noreferrer">
                Conheça
              </a>
              .
            </p>
          </div>
        </div>

        <p className="zl-signup-login">
          Já tem conta? Entre direto pelo app ou <Link to="/login">faça login aqui</Link>.
        </p>
      </div>
    </section>
  );
}
