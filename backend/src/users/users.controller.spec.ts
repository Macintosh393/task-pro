import { NotFoundException } from '@nestjs/common';

import { UsersController } from './users.controller.js';
import type { UsersService } from './users.service.js';
import type { User } from './entities/user.entity.js';

describe('UsersController', () => {
  let controller: UsersController;
  let usersService: {
    findByIdOrFail: ReturnType<typeof vi.fn>;
    updateProfile: ReturnType<typeof vi.fn>;
    updateAvatar: ReturnType<typeof vi.fn>;
    updateTheme: ReturnType<typeof vi.fn>;
  };

  const mockUser: User = {
    id: 'user-123',
    username: 'testuser',
    email: 'test@example.com',
    passwordHash: 'hashed-password',
    avatarUrl: null,
    theme: 'dark',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-02'),
  };

  beforeEach(() => {
    usersService = {
      findByIdOrFail: vi.fn(),
      updateProfile: vi.fn(),
      updateAvatar: vi.fn(),
      updateTheme: vi.fn(),
    };

    controller = new UsersController(usersService as unknown as UsersService);
  });

  describe('me()', () => {
    it('should return the user from usersService.findByIdOrFail', async () => {
      usersService.findByIdOrFail.mockResolvedValue(mockUser);

      const result = await controller.me('user-123');

      expect(result).toBe(mockUser);
    });

    it('should pass the userId argument to findByIdOrFail', async () => {
      usersService.findByIdOrFail.mockResolvedValue(mockUser);

      await controller.me('user-456');

      expect(usersService.findByIdOrFail).toHaveBeenCalledOnce();
      expect(usersService.findByIdOrFail).toHaveBeenCalledWith('user-456');
    });

    it('should propagate NotFoundException when findByIdOrFail throws', async () => {
      usersService.findByIdOrFail.mockRejectedValue(new NotFoundException('User not found'));

      await expect(controller.me('nonexistent-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateProfile()', () => {
    it('passes the authenticated user id and the whole dto, including the password, to the service', async () => {
      usersService.updateProfile.mockResolvedValue(mockUser);
      const dto = { username: 'testuser', email: 'test@example.com', password: 'NewPassword123!' };

      const result = await controller.updateProfile('user-123', dto);

      expect(result).toBe(mockUser);
      expect(usersService.updateProfile).toHaveBeenCalledWith('user-123', dto);
    });
  });

  describe('updateTheme()', () => {
    it('passes the authenticated user id and the theme to the service', async () => {
      usersService.updateTheme.mockResolvedValue(mockUser);

      const result = await controller.updateTheme('user-123', { theme: 'violet' });

      expect(result).toBe(mockUser);
      expect(usersService.updateTheme).toHaveBeenCalledExactlyOnceWith('user-123', 'violet');
    });
  });

  describe('updateAvatar()', () => {
    it('passes the authenticated user id and the uploaded bytes to the service', async () => {
      usersService.updateAvatar.mockResolvedValue(mockUser);
      const buffer = Buffer.from('image');

      const result = await controller.updateAvatar('user-123', { buffer });

      expect(result).toBe(mockUser);
      expect(usersService.updateAvatar).toHaveBeenCalledWith('user-123', buffer);
    });

    it('passes undefined when no file was attached', async () => {
      usersService.updateAvatar.mockResolvedValue(mockUser);

      await controller.updateAvatar('user-123', undefined);

      expect(usersService.updateAvatar).toHaveBeenCalledWith('user-123', undefined);
    });
  });
});
