import { beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '../../../lib/api-client';
import { updateProfile, updateTheme, uploadAvatar } from './profile.api';

vi.mock('../../../lib/api-client', () => ({ apiClient: { patch: vi.fn() } }));

const user = { id: 'u-1', username: 'a', email: 'a@example.com', avatarUrl: null, theme: 'dark' };

beforeEach(() => vi.clearAllMocks());

it('updateProfile patches /users/me with the given data', async () => {
  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: user });
  await expect(updateProfile({ username: 'a', email: 'a@example.com' })).resolves.toEqual(user);
  expect(apiClient.patch).toHaveBeenCalledWith('/users/me', {
    username: 'a',
    email: 'a@example.com',
  });
});

it('updateTheme patches /users/me/theme with only the theme', async () => {
  const updated = { ...user, theme: 'violet' };
  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: updated });

  await expect(updateTheme('violet')).resolves.toEqual(updated);

  expect(apiClient.patch).toHaveBeenCalledExactlyOnceWith('/users/me/theme', { theme: 'violet' });
});

it('uploadAvatar sends the file as the "avatar" field of a FormData body', async () => {
  const updated = { ...user, avatarUrl: 'https://res.cloudinary.com/demo/avatar.png' };
  vi.mocked(apiClient.patch).mockResolvedValueOnce({ data: updated });
  const file = new File(['image'], 'me.png', { type: 'image/png' });

  await expect(uploadAvatar(file)).resolves.toEqual(updated);

  const [url, body, config] = vi.mocked(apiClient.patch).mock.calls[0];
  expect(url).toBe('/users/me/avatar');
  expect(body).toBeInstanceOf(FormData);
  expect((body as FormData).get('avatar')).toBe(file);
  expect(config).toBeUndefined();
});
