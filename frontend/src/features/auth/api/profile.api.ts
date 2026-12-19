import { apiClient } from '../../../lib/api-client';
import type { Theme } from '../../theme/theme';
import type { User } from '../types';
import type { ProfileUpdate } from '../validation/profile.schema';

export async function updateProfile(data: ProfileUpdate): Promise<User> {
  const response = await apiClient.patch<User>('/users/me', data);
  return response.data;
}

/** Stores the selected theme in the profile and returns the updated user. */
export async function updateTheme(theme: Theme): Promise<User> {
  const response = await apiClient.patch<User>('/users/me/theme', { theme });
  return response.data;
}

/** Sends the image as `multipart/form-data` (field `avatar`) and returns the user with the new `avatarUrl`. */
export async function uploadAvatar(file: File): Promise<User> {
  const body = new FormData();
  body.append('avatar', file);
  // No Content-Type: the browser adds the multipart boundary itself.
  const response = await apiClient.patch<User>('/users/me/avatar', body);
  return response.data;
}
