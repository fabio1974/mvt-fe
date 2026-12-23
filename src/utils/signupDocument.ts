/**
 * Documento do cadastro conforme o perfil: a loja aceita CPF ou CNPJ; os demais, só CPF.
 * Mesmas regras e palavras dos apps (src/utils/signupDocument.ts em cada app).
 */
import { roleAcceptsCnpj } from "../config/apps";
import { isValidCNPJ, maskCNPJ, maskCPF, validateCPF } from "./masks";

export type DocumentKind = "CPF" | "CNPJ";

const digitsOf = (value: string): string => (value || "").replace(/\D/g, "");

export function documentLabelForRole(role?: string | null): string {
  return roleAcceptsCnpj(role) ? "CPF ou CNPJ" : "CPF";
}

/** Tamanho máximo do campo já com a máscara. */
export function documentMaxLengthForRole(role?: string | null): number {
  return roleAcceptsCnpj(role) ? 18 : 14;
}

export function documentPlaceholderForRole(role?: string | null): string {
  return roleAcceptsCnpj(role) ? "CPF ou CNPJ da loja" : "000.000.000-00";
}

/** CNPJ quando passa de 11 dígitos; senão CPF. */
export function documentKindOf(value: string): DocumentKind {
  return digitsOf(value).length > 11 ? "CNPJ" : "CPF";
}

/** Máscara conforme o que já foi digitado: até 11 dígitos é CPF; daí em diante (só na loja), CNPJ. */
export function maskDocumentForRole(value: string, role?: string | null): string {
  const digits = digitsOf(value);
  if (roleAcceptsCnpj(role) && digits.length > 11) return maskCNPJ(digits.slice(0, 14));
  return maskCPF(digits.slice(0, 11));
}

export function isValidDocumentForRole(value: string, role?: string | null): boolean {
  const digits = digitsOf(value);
  if (digits.length === 11) return validateCPF(digits);
  if (digits.length === 14 && roleAcceptsCnpj(role)) return isValidCNPJ(digits);
  return false;
}

export function invalidDocumentMessage(value: string, role?: string | null): string {
  const kind = roleAcceptsCnpj(role) ? (digitsOf(value).length > 11 ? "CNPJ" : "CPF ou CNPJ") : "CPF";
  return `${kind} inválido. Confira os números digitados.`;
}

/** Login, esqueci a senha e reenvio aceitam e-mail, CPF ou CNPJ: é documento quando não tem letra nem @. */
export function looksLikeDocument(value: string): boolean {
  const v = (value || "").trim();
  return v.length > 0 && !/[a-zA-Z@]/.test(v);
}

/** Máscara do campo "E-mail, CPF ou CNPJ": só mascara quando é documento. */
export function maskIdentifier(value: string): string {
  if (!looksLikeDocument(value)) return value;
  const digits = digitsOf(value).slice(0, 14);
  return digits.length > 11 ? maskCNPJ(digits) : maskCPF(digits);
}

/** O que vai para o servidor: e-mail como digitado (sem espaços) ou só os dígitos do documento. */
export function identifierForServer(value: string): string {
  return looksLikeDocument(value) ? digitsOf(value) : (value || "").trim();
}

/** Erro do campo "E-mail, CPF ou CNPJ", ou null. */
export function identifierError(value: string): string | null {
  const v = (value || "").trim();
  if (!v) return "Informe o e-mail, o CPF ou o CNPJ";
  if (looksLikeDocument(v)) {
    const n = digitsOf(v).length;
    return n === 11 || n === 14 ? null : "CPF tem 11 números e CNPJ tem 14";
  }
  return /^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(v) ? null : "E-mail inválido";
}
