/** Mirrors the backend limits of `PATCH /users/me/avatar`; the server stays the authority and re-checks the bytes. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** For the `accept` attribute of the file input. */
export const AVATAR_ACCEPT = AVATAR_TYPES.join(',');

export const AVATAR_TYPE_MESSAGE = 'Choose a JPEG, PNG or WebP image.';
export const AVATAR_SIZE_MESSAGE = 'The image must be 5 MB or smaller.';

/** The reason the file cannot be used as an avatar, or `undefined` when it can. */
export function validateAvatarFile(file: Pick<File, 'type' | 'size'>): string | undefined {
  if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) return AVATAR_TYPE_MESSAGE;
  if (file.size > AVATAR_MAX_BYTES) return AVATAR_SIZE_MESSAGE;
  return undefined;
}
