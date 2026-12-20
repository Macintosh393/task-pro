import { apiClient } from '../../../lib/api-client';
import type { User } from '../types';
import type { ProfileUpdate } from '../validation/profile.schema';

export async function updateProfile(data: ProfileUpdate): Promise<User> {
  const response = await apiClient.patch<User>('/users/me', data);
  return response.data;
}
