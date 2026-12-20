import * as bcrypt from 'bcryptjs';

export const BCRYPT_SALT_ROUNDS = 12;

/** bcrypt ignores input past 72 bytes, so every password DTO rejects longer passwords. */
export const BCRYPT_MAX_PASSWORD_BYTES = 72;

/** The single place that decides how passwords are hashed, shared by registration and profile updates. */
export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}
