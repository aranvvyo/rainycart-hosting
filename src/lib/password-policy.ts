/**
 * Single password policy used by signup, login reset, account change and admin setup.
 * Deliberately simple: length only. No forced capitals, lowercase, digits or symbols.
 * Keep this file dependency-free so it can be tested without database or hashing libraries.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 200;

export function validatePassword(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (password.length > PASSWORD_MAX_LENGTH) return `Use no more than ${PASSWORD_MAX_LENGTH} characters.`;
  return null;
}
