/**
 * Os dois apps do Zapi10 e o que cada perfil faz em cada um. Fonte única para a
 * landing (cadastro por app), a tela de cadastro e a tela "Continue no app" que o
 * cliente/motorista vê depois de entrar pela web (pela web ele não usa o sistema:
 * é encaminhado para o app).
 *
 * Regra dos apps (espelha zapi10-food/src/config/foodApp.ts):
 *  - Zapi10: cliente (corrida/entrega) e motorista/motoboy — inclusive quem entrega pedidos do Food.
 *  - Zapi10 Food: cliente (comida), loja e garçom (loja e garçom só por convite).
 */
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  FOOD_APP_STORE_URL,
  FOOD_PLAY_STORE_URL,
} from "../components/PublicMenu/platform";

export type AppId = "zapi10" | "food";
export type PublicRole = "CUSTOMER" | "COURIER";

export type AppInfo = {
  id: AppId;
  name: string;
  tagline: string;
  appStoreUrl: string;
  playStoreUrl: string;
  /** Perfis que se cadastram pela web para este app. */
  roles: PublicRole[];
};

export const APPS: Record<AppId, AppInfo> = {
  zapi10: {
    id: "zapi10",
    name: "Zapi10",
    tagline: "Corridas e entregas",
    appStoreUrl: APP_STORE_URL,
    playStoreUrl: PLAY_STORE_URL,
    roles: ["CUSTOMER", "COURIER"],
  },
  food: {
    id: "food",
    name: "Zapi10 Food",
    tagline: "Comida e delivery",
    appStoreUrl: FOOD_APP_STORE_URL,
    playStoreUrl: FOOD_PLAY_STORE_URL,
    roles: ["CUSTOMER"],
  },
};

/** O que o perfil faz no app (texto curto dos botões de cadastro e da tela do app). */
export const ROLE_IN_APP: Record<AppId, Partial<Record<PublicRole, { title: string; text: string }>>> = {
  zapi10: {
    CUSTOMER: {
      title: "Quero pedir corridas e entregas",
      text: "Corrida de carro ou de moto e entrega de objetos e encomendas.",
    },
    COURIER: {
      title: "Quero ser motorista ou entregador",
      text: "Atenda corridas e entregas com seu carro ou sua moto, inclusive os pedidos do Food.",
    },
  },
  food: {
    CUSTOMER: {
      title: "Quero pedir comida",
      text: "Restaurantes, lanchonetes, farmácias e mercados, com entrega ou retirada.",
    },
  },
};

export const ROLE_LABEL: Record<PublicRole, string> = {
  CUSTOMER: "Cliente",
  COURIER: "Motorista / Entregador",
};

export function parseAppId(value?: string | null): AppId | undefined {
  return value === "zapi10" || value === "food" ? value : undefined;
}

/** Link do cadastro web de um perfil num app. */
export function signupPath(app: AppId, role: PublicRole): string {
  return `/login?tab=register&app=${app}&role=${role}&lockRole=true`;
}

/** Página pública que manda para a loja certa (usada nos QR codes). */
export function downloadPath(app: AppId): string {
  return `/baixar/${app}`;
}

const SIGNUP_APP_KEY = "signupApp";

/** Guarda o app escolhido no cadastro, para a tela "Continue no app" destacá-lo. */
export function rememberSignupApp(app: AppId): void {
  try {
    localStorage.setItem(SIGNUP_APP_KEY, app);
  } catch {
    /* sem storage: só não destaca */
  }
}

export function getSignupApp(): AppId | undefined {
  try {
    return parseAppId(localStorage.getItem(SIGNUP_APP_KEY));
  } catch {
    return undefined;
  }
}

/** App indicado para o perfil: motorista só no Zapi10; cliente, o que escolheu no cadastro. */
export function preferredAppFor(role: string | null | undefined): AppId {
  const r = (role || "").replace(/^ROLE_/, "").toUpperCase();
  if (r === "COURIER") return "zapi10";
  return getSignupApp() ?? "zapi10";
}
