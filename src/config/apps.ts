/**
 * Os dois apps do Zapi10 e o que cada perfil faz em cada um. Fonte única para a
 * landing (cadastro por app), a tela de cadastro e a tela "Continue no app" que o
 * cliente/motorista vê depois de entrar pela web (pela web ele não usa o sistema:
 * é encaminhado para o app).
 *
 * Regra dos apps (espelha src/config/signupProfiles.ts de cada app):
 *  - Zapi10: quem pede corrida/entrega de objeto e motorista/motoboy — inclusive quem entrega pedidos do Food.
 *  - Zapi10 Food: quem pede comida e a loja (que vende pelo app e pede motoboy).
 * Os quatro caminhos de cadastro do site saem de SIGNUP_CHOICES: é a única lista.
 */
import {
  APP_STORE_URL,
  PLAY_STORE_URL,
  FOOD_APP_STORE_URL,
  FOOD_PLAY_STORE_URL,
} from "../components/PublicMenu/platform";

export type AppId = "zapi10" | "food";
export type PublicRole = "CUSTOMER" | "COURIER" | "CLIENT";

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
    roles: ["CUSTOMER", "CLIENT"],
  },
};

/** O que o perfil faz no app (texto curto dos botões de cadastro e da tela do app). */
export const ROLE_IN_APP: Record<AppId, Partial<Record<PublicRole, { title: string; text: string }>>> = {
  zapi10: {
    CUSTOMER: {
      title: "Quero pedir uma corrida",
      text: "Corrida ou entrega de objeto",
    },
    COURIER: {
      title: "Sou motorista",
      text: "Levo passageiros ou faço entregas, de carro ou de moto",
    },
  },
  food: {
    CUSTOMER: {
      title: "Quero pedir comida",
      text: "Peça das lojas perto de você",
    },
    CLIENT: {
      title: "Tenho uma loja",
      text: "Venda pelo app e peça motoboy",
    },
  },
};

export const ROLE_LABEL: Record<PublicRole, string> = {
  CUSTOMER: "Cliente",
  COURIER: "Motorista ou motoboy",
  CLIENT: "Loja",
};

/** Um caminho de cadastro: o app e o perfil. */
export type SignupChoice = { app: AppId; role: PublicRole; icon: "car" | "bike" | "food" | "store" };

/**
 * Os quatro caminhos de cadastro, na ordem em que aparecem. Fonte única da landing, do
 * "Como você vai usar?" do cadastro e do cadastro com Google.
 */
export const SIGNUP_CHOICES: SignupChoice[] = [
  { app: "zapi10", role: "CUSTOMER", icon: "car" },
  { app: "zapi10", role: "COURIER", icon: "bike" },
  { app: "food", role: "CUSTOMER", icon: "food" },
  { app: "food", role: "CLIENT", icon: "store" },
];

export const SIGNUP_HEADING = "Como você vai usar o Zapi10?";

export function signupChoiceKey(app?: AppId, role?: string): string {
  return `${app ?? ""}-${role ?? ""}`;
}

/** App em que o perfil é usado: motorista só no Zapi10, loja só no Food; cliente, o que escolheu. */
export function appForRole(role: string | null | undefined, chosen?: AppId): AppId {
  const r = (role || "").replace(/^ROLE_/, "").toUpperCase();
  if (r === "COURIER") return "zapi10";
  if (r === "CLIENT") return "food";
  return chosen ?? "zapi10";
}

/** O perfil aceita CNPJ além de CPF? Só a loja. */
export function roleAcceptsCnpj(role: string | null | undefined): boolean {
  return (role || "").replace(/^ROLE_/, "").toUpperCase() === "CLIENT";
}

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

/** App indicado para o perfil: motorista só no Zapi10, loja só no Food; cliente, o que escolheu no cadastro. */
export function preferredAppFor(role: string | null | undefined): AppId {
  return appForRole(role, getSignupApp());
}
