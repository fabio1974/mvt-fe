/**
 * Regra única de senha do Zapi10 (cadastro, troca, nova senha e primeiro acesso): mínimo de 6
 * caracteres, sem exigir número nem caractere especial. Igual aos apps e ao servidor
 * (PasswordPolicy no mvt-events).
 */
export const PASSWORD_MIN_LENGTH = 6;

export const PASSWORD_RULES_HINT = `Mínimo de ${PASSWORD_MIN_LENGTH} caracteres`;

export const PASSWORD_TOO_SHORT = `A senha deve ter no mínimo ${PASSWORD_MIN_LENGTH} caracteres`;

/** Mensagem de erro, ou null quando a senha vale. */
export function validatePassword(password: string | null | undefined): string | null {
  return (password ?? "").length >= PASSWORD_MIN_LENGTH ? null : PASSWORD_TOO_SHORT;
}

/** Regras para o `register` do react-hook-form. */
export const passwordFieldRules = {
  required: "Senha é obrigatória",
  minLength: { value: PASSWORD_MIN_LENGTH, message: PASSWORD_TOO_SHORT },
};
