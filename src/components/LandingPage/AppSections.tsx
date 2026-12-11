import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight,
  Bike,
  Car,
  ChefHat,
  ClipboardList,
  Mail,
  Package,
  Printer,
  QrCode,
  ShoppingBasket,
  Store,
  UserCog,
  UtensilsCrossed,
  Wallet,
  Armchair,
} from "lucide-react";
import BrandName from "../Brand/BrandName";
import FoodBrandName from "../Brand/FoodBrandName";
import StoreButtons from "./StoreButtons";
import { FOOD_APP_STORE_URL, FOOD_PLAY_STORE_URL } from "../PublicMenu/platform";
import carIcon from "../../assets/icon-car.png";
import motoIcon from "../../assets/icon-moto.png";
import rideImage from "../../assets/hero-ride.jpg";
import deliveryImage from "../../assets/hero-delivery.jpg";

type Feature = { icon: LucideIcon; title: string; description: string };

type AppSectionProps = {
  id: string;
  variant: "rides" | "food";
  eyebrow: string;
  icon: string;
  iconAlt: string;
  brand: ReactNode;
  title: ReactNode;
  lead: ReactNode;
  image: string;
  imageAlt: string;
  features: Feature[];
  audience: string[];
  stores: ReactNode;
  extra?: ReactNode;
};

/** Bloco de propaganda de um app: marca + ícone, benefícios, público e lojas. */
function AppSection({
  id,
  variant,
  eyebrow,
  icon,
  iconAlt,
  brand,
  title,
  lead,
  image,
  imageAlt,
  features,
  audience,
  stores,
  extra,
}: AppSectionProps) {
  return (
    <section id={id} className={`zl-app-section zl-app-section-${variant}`}>
      <div className="zl-container">
        <div className="zl-app-intro">
          <div className="zl-app-intro-copy">
            <span className={`zl-eyebrow zl-eyebrow-${variant}`}>{eyebrow}</span>
            <div className="zl-app-identity">
              <span className="zl-app-icon zl-app-icon-lg">
                <img src={icon} alt={iconAlt} />
              </span>
              <span className="zl-app-identity-brand">{brand}</span>
            </div>
            <h2 className="zl-section-title">{title}</h2>
            <p className="zl-section-lead">{lead}</p>
            {stores}
          </div>
          <div
            className="zl-app-photo"
            role="img"
            aria-label={imageAlt}
            style={{ backgroundImage: `url(${image})` }}
          />
        </div>

        <div className="zl-features">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="zl-feature">
                <div className={`zl-feature-icon zl-feature-icon-${variant}`}>
                  <Icon size={26} />
                </div>
                <h3 className="zl-feature-title">{f.title}</h3>
                <p className="zl-feature-text">{f.description}</p>
              </div>
            );
          })}
        </div>

        <div className="zl-audience">
          <span className="zl-audience-label">Quem usa:</span>
          {audience.map((a) => (
            <span key={a} className={`zl-chip zl-chip-${variant}`}>
              {a}
            </span>
          ))}
        </div>

        {extra}
      </div>
    </section>
  );
}

const rideFeatures: Feature[] = [
  {
    icon: Car,
    title: "Corrida de carro ou de moto",
    description: "Peça sua corrida de passageiro pelo app e escolha se vai de carro ou de moto.",
  },
  {
    icon: Package,
    title: "Entrega de objetos e encomendas",
    description: "Precisa mandar algo para alguém? Peça a entrega das suas encomendas no mesmo app.",
  },
  {
    icon: Bike,
    title: "Para motoristas e motoboys",
    description: "Motoristas e motoboys usam o app para atender as corridas e as entregas.",
  },
  {
    icon: UserCog,
    title: "Para gerentes",
    description: "Gerentes também usam o app no dia a dia, junto com os motoristas e motoboys.",
  },
];

export function RidesSection() {
  return (
    <AppSection
      id="zapi10-corridas"
      variant="rides"
      eyebrow="Corridas e entregas"
      icon={carIcon}
      iconAlt="Ícone do app Zapi10: carro dentro de um balão"
      brand={<BrandName onDark />}
      title={
        <>
          Vá de carro ou de moto. <br />
          <span className="zl-highlight">Envie</span> o que precisar.
        </>
      }
      lead={
        <>
          O <BrandName onDark /> é o app de corridas: leva você de carro ou de moto e também faz a
          entrega dos seus objetos e encomendas. Já está disponível na App Store e no Google Play.
        </>
      }
      image={rideImage}
      imageAlt="Carro com adesivo Zapi10"
      features={rideFeatures}
      audience={["Passageiros", "Quem envia encomendas", "Motoristas", "Motoboys", "Gerentes"]}
      stores={<StoreButtons available appName="Zapi10" />}
    />
  );
}

const foodFeatures: Feature[] = [
  {
    icon: UtensilsCrossed,
    title: "Restaurantes e lanchonetes",
    description: "Escolha no cardápio e faça seu pedido de comida direto pelo app.",
  },
  {
    icon: ShoppingBasket,
    title: "Farmácia e mercado",
    description: "Além da comida, peça também em farmácias e mercados.",
  },
  {
    icon: Bike,
    title: "Entrega ou retirada",
    description: "Receba com entrega por motoboy ou retire o pedido no balcão.",
  },
  {
    icon: QrCode,
    title: "Pix ou dinheiro",
    description: "Pague com Pix ou em dinheiro na entrega.",
  },
];

const storeTools: { icon: LucideIcon; label: string }[] = [
  { icon: ClipboardList, label: "Cardápio" },
  { icon: Store, label: "Pedidos" },
  { icon: Armchair, label: "Mesas" },
  { icon: ChefHat, label: "Garçons" },
  { icon: Printer, label: "Impressora" },
  { icon: Wallet, label: "Caixa" },
];

function FoodStoresBlock() {
  return (
    <div className="zl-stores-block">
      <div className="zl-stores-block-copy">
        <h3 className="zl-stores-block-title">
          Para estabelecimentos
        </h3>
        <p className="zl-stores-block-text">
          Restaurantes, lanchonetes, farmácias e mercados gerenciam tudo pelo{" "}
          <FoodBrandName onDark inline />: cardápio, pedidos, mesas, garçons, impressora e caixa.
        </p>
        <p className="zl-stores-block-note">
          <Mail size={16} /> Lojas e garçons entram por convite.
        </p>
        <a
          className="zl-outline-button"
          href="/apresentacao-restaurantes.html"
          target="_blank"
          rel="noreferrer"
        >
          Conhecer para estabelecimentos <ArrowRight size={18} />
        </a>
      </div>
      <div className="zl-tools">
        {storeTools.map((t) => {
          const Icon = t.icon;
          return (
            <div key={t.label} className="zl-tool">
              <Icon size={22} />
              <span>{t.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FoodSection() {
  return (
    <AppSection
      id="zapi10-food"
      variant="food"
      eyebrow="Comida e delivery · Já no Android"
      icon={motoIcon}
      iconAlt="Ícone do app Zapi10 Food: moto dentro de um balão"
      brand={<FoodBrandName onDark />}
      title={
        <>
          Bateu a fome? <br />
          <span className="zl-highlight-food">Peça pelo app.</span>
        </>
      }
      lead={
        <>
          O <FoodBrandName onDark inline /> é o app de comida: você pede em restaurantes,
          lanchonetes, farmácias e mercados e escolhe receber por motoboy ou retirar no balcão. Já está no
          Google Play e chega em breve à App Store.
        </>
      }
      image={deliveryImage}
      imageAlt="Motoboy fazendo uma entrega"
      features={foodFeatures}
      audience={["Clientes", "Restaurantes", "Lanchonetes", "Farmácias", "Mercados", "Garçons"]}
      stores={<StoreButtons
              available={false}
              androidAvailable
              playStoreUrl={FOOD_PLAY_STORE_URL}
              appStoreUrl={FOOD_APP_STORE_URL}
              appName="Zapi10 Food"
            />}
      extra={<FoodStoresBlock />}
    />
  );
}
