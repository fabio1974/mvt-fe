// Papéis que o cadastro público pode criar (espelha a whitelist do BE em
// AuthController.PUBLIC_SIGNUP_ROLES): quem pede (CUSTOMER), motorista/motoboy (COURIER) e loja
// (CLIENT). Gerente (ORGANIZER) entra por convite. A lista de caminhos (app + perfil) fica em
// config/apps.ts (SIGNUP_CHOICES); aqui ficam só os papéis.
import { ROLE_LABEL, SIGNUP_CHOICES } from "./apps";

export type UserTypeOption = {
  value: string;
  label: string;
};

export const USER_TYPE_OPTIONS: UserTypeOption[] = Array.from(new Set(SIGNUP_CHOICES.map((c) => c.role))).map(
  (role) => ({ value: role, label: ROLE_LABEL[role] }),
);

/** Aviso discreto no cadastro: o único perfil que não se cadastra sozinho. */
export const INVITE_ONLY_NOTICE = "Gerente entra por convite.";

/** Papéis aceitos no cadastro público (o resto é recusado pelo BE). */
export const PUBLIC_SIGNUP_ROLE_VALUES = USER_TYPE_OPTIONS.map((o) => o.value);

/** Papel pedido por link (?role=) só vale se for de cadastro público; senão, ignora. */
export function sanitizePublicRole(role?: string | null): string | undefined {
  if (!role) return undefined;
  const r = role.trim().toUpperCase();
  return PUBLIC_SIGNUP_ROLE_VALUES.includes(r) ? r : undefined;
}
