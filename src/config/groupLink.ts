/**
 * Link/código do grupo no site. Quem abre /g/CODIGO e ainda não tem conta segue para o cadastro
 * com o código guardado: o cadastro já termina no grupo. Quem tem conta entra e confirma.
 */
const KEY = "pendingGroupCode";

/** Aceita o código puro, com espaços/hífen ou o link inteiro colado. */
export function normalizeGroupCode(value?: string | null): string {
  if (!value) return "";
  let c = value.trim();
  const slash = c.lastIndexOf("/");
  if (slash >= 0) c = c.slice(slash + 1);
  const query = c.indexOf("?");
  if (query >= 0) c = c.slice(0, query);
  return c.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function rememberGroupCode(code: string): void {
  try {
    const c = normalizeGroupCode(code);
    if (c) sessionStorage.setItem(KEY, c);
  } catch {
    /* sem storage: a pessoa pode abrir o link de novo depois de entrar */
  }
}

export function getPendingGroupCode(): string {
  try {
    return normalizeGroupCode(sessionStorage.getItem(KEY));
  } catch {
    return "";
  }
}

export function clearPendingGroupCode(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nada a limpar */
  }
}

export function groupLinkPath(code: string): string {
  return `/g/${normalizeGroupCode(code)}`;
}
