import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { compare } from 'bcryptjs';
import { QueryFailedError, Repository } from 'typeorm';
import { UsersService } from './users.service.js';
import { User } from './entities/user.entity.js';
import type { AvatarStorageService } from './avatar-storage.service.js';

describe('UsersService', () => {
  let service: UsersService;
  let usersRepository: { findOne: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

  let avatarStorage: { assertConfigured: ReturnType<typeof vi.fn>; upload: ReturnType<typeof vi.fn> };

  const mockUser: User = {
    id: 'user-id-123',
    username: 'testuser',
    email: 'test@example.com',
    passwordHash: 'hashed-password',
    avatarUrl: null,
    theme: 'light',
    createdAt: new Date('2025-01-01'),
    updatedAt: new Date('2025-01-01'),
  } as User;

  beforeEach(() => {
    usersRepository = {
      findOne: vi.fn(),
      update: vi.fn(),
    };

    avatarStorage = { assertConfigured: vi.fn(), upload: vi.fn() };

    service = new UsersService(
      usersRepository as unknown as Repository<User>,
      avatarStorage as unknown as AvatarStorageService,
    );
  });

  describe('findByUsername()', () => {
    it('should return the user when found', async () => {
      usersRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.findByUsername('testuser');

      expect(result).toBe(mockUser);
    });

    it('should return null when user is not found', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      const result = await service.findByUsername('nonexistent');

      expect(result).toBeNull();
    });

    it('should call repository.findOne with { where: { username } }', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      await service.findByUsername('testuser');

      expect(usersRepository.findOne).toHaveBeenCalledWith({
        where: { username: 'testuser' },
      });
    });
  });

  describe('findByEmail()', () => {
    it('should return the user when found', async () => {
      usersRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.findByEmail('test@example.com');

      expect(result).toBe(mockUser);
    });

    it('should return null when user is not found', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      const result = await service.findByEmail('missing@example.com');

      expect(result).toBeNull();
    });

    it('should call repository.findOne with { where: { email } }', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      await service.findByEmail('test@example.com');

      expect(usersRepository.findOne).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
    });
  });

  describe('findByIdOrFail()', () => {
    it('should return the user when found', async () => {
      usersRepository.findOne.mockResolvedValue(mockUser);

      const result = await service.findByIdOrFail('user-id-123');

      expect(result).toBe(mockUser);
    });

    it('should throw NotFoundException with message containing the id when user is not found', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      await expect(service.findByIdOrFail('user-id-123')).rejects.toThrow(NotFoundException);
      await expect(service.findByIdOrFail('user-id-123')).rejects.toThrow(/user-id-123/i);
    });

    it('should call repository.findOne with { where: { id } }', async () => {
      usersRepository.findOne.mockResolvedValue(mockUser);

      await service.findByIdOrFail('user-id-123');

      expect(usersRepository.findOne).toHaveBeenCalledWith({
        where: { id: 'user-id-123' },
      });
    });
  });

  describe('updateProfile()', () => {
    const profile = { username: ' New name ', email: ' New@Example.com ' };

    beforeEach(() => {
      usersRepository.findOne.mockImplementation(async ({ where }: { where: Partial<User> }) =>
        where.id === mockUser.id ? mockUser : null,
      );
      usersRepository.update.mockResolvedValue({ affected: 1 });
    });

    it('updates only the normalized name and email when no password is given', async () => {
      await service.updateProfile(mockUser.id, profile);

      expect(usersRepository.update).toHaveBeenCalledWith(mockUser.id, {
        username: 'New name',
        email: 'new@example.com',
      });
    });

    it('stores a bcrypt hash of the new password instead of the password itself', async () => {
      await service.updateProfile(mockUser.id, { ...profile, password: 'NewPassword123!' });

      const [, changes] = usersRepository.update.mock.calls[0] as [string, Partial<User>];
      expect(changes.passwordHash).not.toBe('NewPassword123!');
      expect(await compare('NewPassword123!', changes.passwordHash!)).toBe(true);
    });

    it('rejects an email that belongs to another user without writing', async () => {
      usersRepository.findOne.mockResolvedValue({ ...mockUser, id: 'someone-else' });

      await expect(service.updateProfile(mockUser.id, { ...profile, password: 'NewPassword123!' })).rejects.toThrow(
        ConflictException,
      );
      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it('maps a concurrent duplicate email to a conflict', async () => {
      usersRepository.update.mockRejectedValue(
        new QueryFailedError('UPDATE users', [], Object.assign(new Error('duplicate'), { code: '23505' })),
      );

      await expect(service.updateProfile(mockUser.id, profile)).rejects.toThrow(ConflictException);
    });
  });
  describe('updateTheme()', () => {
    it('writes only the theme and returns the reloaded user', async () => {
      const reloaded = { ...mockUser, theme: 'violet' };
      usersRepository.findOne.mockResolvedValueOnce(mockUser).mockResolvedValueOnce(reloaded);
      usersRepository.update.mockResolvedValue({ affected: 1 });

      const result = await service.updateTheme(mockUser.id, 'violet');

      expect(usersRepository.update).toHaveBeenCalledExactlyOnceWith(mockUser.id, { theme: 'violet' });
      expect(result).toBe(reloaded);
    });

    it('throws NotFoundException for an unknown user without writing', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      await expect(service.updateTheme('missing', 'dark')).rejects.toThrow(NotFoundException);
      expect(usersRepository.update).not.toHaveBeenCalled();
    });
  });

  describe('updateAvatar()', () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]);
    const url = 'https://res.cloudinary.com/demo/image/upload/v1/taskpro/avatars/user-id-123.png';

    beforeEach(() => {
      usersRepository.findOne.mockResolvedValue(mockUser);
      avatarStorage.upload.mockResolvedValue(url);
    });

    it.each([
      ['PNG', png],
      ['JPEG', jpeg],
      ['WebP', webp],
    ])('uploads a %s image, saves the returned URL and returns the user', async (_name, image) => {
      usersRepository.findOne.mockResolvedValueOnce(mockUser).mockResolvedValueOnce({ ...mockUser, avatarUrl: url });

      const result = await service.updateAvatar(mockUser.id, image);

      expect(avatarStorage.upload).toHaveBeenCalledExactlyOnceWith(mockUser.id, image);
      expect(usersRepository.update).toHaveBeenCalledExactlyOnceWith(mockUser.id, { avatarUrl: url });
      expect(result.avatarUrl).toBe(url);
    });

    it('rejects a missing or empty file without touching the storage', async () => {
      await expect(service.updateAvatar(mockUser.id, undefined)).rejects.toThrow(BadRequestException);
      await expect(service.updateAvatar(mockUser.id, Buffer.alloc(0))).rejects.toThrow(BadRequestException);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it.each([
      ['a GIF', Buffer.from('GIF89a......')],
      ['an HTML file', Buffer.from('<html><script>alert(1)</script></html>')],
      ['a RIFF file that is not WebP', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')])],
      ['a truncated PNG signature', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
    ])('rejects %s by its content', async (_name, image) => {
      await expect(service.updateAvatar(mockUser.id, image)).rejects.toThrow(BadRequestException);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it('answers 503 when the storage is not configured, before anything else', async () => {
      avatarStorage.assertConfigured.mockImplementation(() => {
        throw new ServiceUnavailableException();
      });

      await expect(service.updateAvatar(mockUser.id, png)).rejects.toThrow(ServiceUnavailableException);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it('does not write to the database when the storage fails', async () => {
      avatarStorage.upload.mockRejectedValue(new BadGatewayException());

      await expect(service.updateAvatar(mockUser.id, png)).rejects.toThrow(BadGatewayException);

      expect(usersRepository.update).not.toHaveBeenCalled();
    });

    it('does not upload for a user that no longer exists', async () => {
      usersRepository.findOne.mockResolvedValue(null);

      await expect(service.updateAvatar(mockUser.id, png)).rejects.toThrow(NotFoundException);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
    });
  });
});
