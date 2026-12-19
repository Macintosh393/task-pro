import * as bcrypt from 'bcryptjs';

export const BCRYPT_SALT_ROUNDS = 12;

/** The single place that decides how passwords are hashed, shared by registration and profile updates. */
export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
}
