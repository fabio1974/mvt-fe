/** Perfis que usam o Zapi10 só pelo app: logados na web, só veem a tela "Continue no app". */
export function isAppOnlyRole(role: string | null | undefined): boolean {
  const r = (role || "").replace(/^ROLE_/, "").toUpperCase();
  return r === "CUSTOMER" || r === "COURIER";
}
