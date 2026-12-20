import { z } from 'zod';

export const USERNAME_MAX_CODE_POINTS = 32;
export const EMAIL_MAX_LENGTH = 255;
/** Mirrors the backend `RegisterDto` / `UpdateProfileDto` password rules. */
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt ignores everything after the first 72 bytes, so the server rejects longer passwords. */
export const PASSWORD_MAX_BYTES = 72;

/** Same count as the backend's `@MinLength` (validator.js `isLength`): surrogate pairs and variation selectors count once. */
export const passwordLength = (value: string) =>
  value.length -
  (value.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g)?.length ?? 0) -
  (value.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);

const utf8Bytes = (value: string) => new TextEncoder().encode(value).length;

export const profileSchema = z.object({
  username: z
    .string()
    .refine(
      (value) => {
        const name = value.trim();
        return (
          name.length > 0 &&
          Array.from(name).length <= USERNAME_MAX_CODE_POINTS &&
          !value.includes('\u0000')
        );
      },
      { message: 'Name must contain between 1 and 32 characters.' },
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .max(EMAIL_MAX_LENGTH, 'Email must be at most 255 characters')
    .email({ pattern: z.regexes.html5Email, message: 'Please enter a valid email address' }),
  // Empty means "keep the current password"; anything else must be a valid registration password.
  password: z
    .string()
    .refine((value) => value === '' || passwordLength(value) >= PASSWORD_MIN_LENGTH, {
      message: 'Password must be at least 8 characters.',
    })
    .refine((value) => utf8Bytes(value) <= PASSWORD_MAX_BYTES, {
      message: 'Password must be at most 72 bytes long.',
    }),
});

export type ProfileFormValues = z.input<typeof profileSchema>;

export type ProfileUpdate = { username: string; email: string; password?: string };

/** Normalized request body: trimmed name, lower-cased email, and no password unless one was typed. */
export function toProfileUpdate(values: ProfileFormValues): ProfileUpdate {
  const { username, email, password } = profileSchema.parse(values);
  return { username: username.trim(), email, ...(password === '' ? {} : { password }) };
}
