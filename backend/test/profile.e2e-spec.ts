import {
  BadGatewayException,
  ClassSerializerInterceptor,
  INestApplication,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { QueryFailedError } from 'typeorm';
import { AuthController } from '../src/auth/auth.controller.js';
import { AuthService } from '../src/auth/auth.service.js';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard.js';
import { RefreshTokensService } from '../src/auth/refresh-tokens.service.js';
import { createGlobalPipes } from '../src/common/pipes/create-global-pipes.js';
import { hashPassword } from '../src/common/security/hash-password.js';
import { User } from '../src/users/entities/user.entity.js';
import { UsersController } from '../src/users/users.controller.js';
import { UsersService } from '../src/users/users.service.js';
import { AvatarStorageService } from '../src/users/avatar-storage.service.js';
import { AVATAR_MAX_BYTES } from '../src/users/avatar-image.js';

describe('Profile (e2e)', () => {
  let app: INestApplication<App>;
  let users: User[];
  const jwt = new JwtService({ secret: 'profile-test-secret' });
  const repository = {
    findOne: vi.fn(
      async ({ where }: { where: Partial<User> }) =>
        users.find((user) => Object.entries(where).every(([key, value]) => user[key] === value)) ?? null,
    ),
    update: vi.fn(async (id: string, data: Partial<User>) => {
      Object.assign(
        users.find((user) => user.id === id)!,
        data,
      );
      return { affected: 1 };
    }),
  };
  const avatarStorage = { assertConfigured: vi.fn(), upload: vi.fn() };
  const avatarUrl = 'https://res.cloudinary.com/demo/image/upload/v1700000000/taskpro/avatars/self.png';
  const profile = { username: 'Updated name', email: 'updated@example.com' };
  const auth = () => `Bearer ${jwt.sign({ sub: 'self' })}`;

  beforeEach(async () => {
    vi.clearAllMocks();
    avatarStorage.assertConfigured.mockReset();
    avatarStorage.upload.mockReset().mockResolvedValue(avatarUrl);
    users = ['self', 'other'].map((id) =>
      Object.assign(new User(), {
        id,
        username: id,
        email: `${id}@example.com`,
        passwordHash: 'private-hash',
        avatarUrl: null,
        theme: 'dark',
      }),
    );
    const module = await Test.createTestingModule({
      controllers: [UsersController, AuthController],
      providers: [
        UsersService,
        { provide: AvatarStorageService, useValue: avatarStorage },
        AuthService,
        { provide: RefreshTokensService, useValue: { issue: vi.fn(async () => 'refresh-token') } },
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) => ({ NODE_ENV: 'test', ACCESS_TOKEN_TTL_MINUTES: 15, REFRESH_TOKEN_TTL_DAYS: 7 })[key],
          },
        },
        { provide: getRepositoryToken(User), useValue: repository },
        { provide: JwtService, useValue: jwt },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(...createGlobalPipes());
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('normalizes and saves only the authenticated profile, then reads it back without secrets', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', auth())
      .send({ username: ' Updated name ', email: ' Updated@Example.COM ' })
      .expect(200);
    expect(response.body).toMatchObject({ id: 'self', ...profile });
    expect(response.body).not.toHaveProperty('passwordHash');
    expect(users[1].username).toBe('other');
    expect(users[0].passwordHash).toBe('private-hash');
    expect(users[0].theme).toBe('dark');
    const read = await request(app.getHttpServer()).get('/api/users/me').set('Authorization', auth()).expect(200);
    expect(read.body).toEqual(response.body);
  });

  it('allows keeping the current email', async () => {
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', auth())
      .send({ ...profile, email: 'self@example.com' })
      .expect(200);
  });

  it('rejects an occupied email without changing the name', async () => {
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', auth())
      .send({ ...profile, email: 'OTHER@example.com' })
      .expect(409);
    expect(users[0].username).toBe('self');
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('handles a concurrent email conflict without a partial write', async () => {
    repository.update.mockRejectedValueOnce(new QueryFailedError('UPDATE users', [], { code: '23505' } as Error));
    await request(app.getHttpServer()).patch('/api/users/me').set('Authorization', auth()).send(profile).expect(409);
    expect(users[0].username).toBe('self');
  });

  it.each([
    { username: '   ' },
    { username: 'x'.repeat(33) },
    { username: '\u2764\uFE0F'.repeat(32) },
    { username: 'User\u0000name' },
    { username: null },
    { email: 'invalid' },
    { email: null },
    { id: 'other' },
    { passwordHash: 'changed' },
    { theme: 'light' },
  ])('rejects invalid or forbidden data: %j', async (invalid) => {
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', auth())
      .send({ ...profile, ...invalid })
      .expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it.each(['a'.repeat(32), '\u2764\uFE0F'.repeat(16), '\u{1F600}'.repeat(32)])(
    'accepts usernames with at most 32 database code points: %s',
    async (username) => {
      const response = await request(app.getHttpServer())
        .patch('/api/users/me')
        .set('Authorization', auth())
        .send({ ...profile, username })
        .expect(200);
      expect(response.body.username).toBe(username);
    },
  );

  it('requires both profile fields', async () => {
    await request(app.getHttpServer()).patch('/api/users/me').set('Authorization', auth()).send({}).expect(400);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('rejects missing or invalid authorization', async () => {
    await request(app.getHttpServer()).patch('/api/users/me').send(profile).expect(401);
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Authorization', 'Bearer invalid')
      .send(profile)
      .expect(401);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('does not expose an endpoint for editing another user', async () => {
    await request(app.getHttpServer()).patch('/api/users/other').set('Authorization', auth()).send(profile).expect(404);
    expect(repository.update).not.toHaveBeenCalled();
  });

  describe('password change', () => {
    const oldPassword = 'OldPassword123!';
    const newPassword = 'NewPassword456!';
    const patch = (body: Record<string, unknown>) =>
      request(app.getHttpServer())
        .patch('/api/users/me')
        .set('Authorization', auth())
        .send({ ...profile, ...body });
    const login = (password: string, email = 'self@example.com') =>
      request(app.getHttpServer()).post('/api/auth/login').send({ email, password });

    beforeEach(async () => {
      users[0].passwordHash = await hashPassword(oldPassword);
    });

    it('saves a hash of the new password, never returns it, and switches login to the new password', async () => {
      const response = await patch({ password: newPassword }).expect(200);

      expect(response.body).toMatchObject({ id: 'self', ...profile });
      expect(response.body).not.toHaveProperty('password');
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(users[0].passwordHash).not.toContain(newPassword);
      await login(newPassword, profile.email).expect(200);
      await login(oldPassword, profile.email).expect(401);
    });

    it('keeps the current password when none is sent', async () => {
      const hash = users[0].passwordHash;

      await patch({}).expect(200);

      expect(users[0].passwordHash).toBe(hash);
      await login(oldPassword, profile.email).expect(200);
    });

    it('does not change the password of another user', async () => {
      await patch({ password: newPassword }).expect(200);

      expect(users[1].passwordHash).toBe('private-hash');
    });

    it('stores the password exactly as typed, without Unicode normalization or trimming', async () => {
      const typed = ' Cafe\u0301 password ';

      await patch({ password: typed }).expect(200);

      await login(typed, profile.email).expect(200);
      await login(typed.normalize('NFC'), profile.email).expect(401);
    });

    it.each([
      ['too short', 'short'],
      ['empty', ''],
      ['null', null],
      ['not a string', 12345678],
      ['longer than 72 bytes', 'a'.repeat(73)],
    ])('rejects a password that is %s without changing anything', async (_name, password) => {
      const hash = users[0].passwordHash;

      await patch({ password }).expect(400);

      expect(repository.update).not.toHaveBeenCalled();
      expect(users[0].passwordHash).toBe(hash);
      await login(oldPassword).expect(200);
    });

    it('does not change the password when the email is already taken', async () => {
      await patch({ password: newPassword, email: 'OTHER@example.com' }).expect(409);

      expect(repository.update).not.toHaveBeenCalled();
      await login(oldPassword).expect(200);
    });
  });

  describe('theme', () => {
    const patchTheme = (body: Record<string, unknown>) =>
      request(app.getHttpServer()).patch('/api/users/me/theme').set('Authorization', auth()).send(body);

    it.each(['light', 'dark', 'violet'])('saves the %s theme and returns the user without secrets', async (theme) => {
      const response = await patchTheme({ theme }).expect(200);

      expect(response.body).toMatchObject({ id: 'self', theme });
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(users[0].theme).toBe(theme);
      const read = await request(app.getHttpServer()).get('/api/users/me').set('Authorization', auth()).expect(200);
      expect(read.body).toEqual(response.body);
    });

    it('changes only the theme of the authenticated user', async () => {
      const before = { ...users[0] };

      await patchTheme({ theme: 'violet' }).expect(200);

      expect(users[0]).toEqual({ ...before, theme: 'violet' });
      expect(users[1].theme).toBe('dark');
      expect(repository.update).toHaveBeenCalledExactlyOnceWith('self', { theme: 'violet' });
    });

    it.each([
      { theme: 'blue' },
      { theme: 'Dark' },
      { theme: '' },
      { theme: null },
      { theme: 1 },
      {},
      { theme: 'light', username: 'changed' },
      { theme: 'light', id: 'other' },
    ])('rejects invalid or forbidden data without writing: %j', async (invalid) => {
      await patchTheme(invalid).expect(400);

      expect(repository.update).not.toHaveBeenCalled();
      expect(users[0].theme).toBe('dark');
    });

    it('rejects missing or invalid authorization', async () => {
      await request(app.getHttpServer()).patch('/api/users/me/theme').send({ theme: 'light' }).expect(401);
      await request(app.getHttpServer())
        .patch('/api/users/me/theme')
        .set('Authorization', 'Bearer invalid')
        .send({ theme: 'light' })
        .expect(401);

      expect(repository.update).not.toHaveBeenCalled();
    });

    it('keeps the theme when the profile is saved', async () => {
      await patchTheme({ theme: 'violet' }).expect(200);

      const response = await request(app.getHttpServer())
        .patch('/api/users/me')
        .set('Authorization', auth())
        .send(profile)
        .expect(200);

      expect(response.body.theme).toBe('violet');
    });
  });

  describe('avatar upload', () => {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const png = Buffer.concat([pngSignature, Buffer.alloc(64)]);
    const patchAvatar = () => request(app.getHttpServer()).patch('/api/users/me/avatar').set('Authorization', auth());
    const upload = (file: Buffer = png, options: { field?: string; contentType?: string } = {}) =>
      patchAvatar().attach(options.field ?? 'avatar', file, {
        filename: 'avatar.png',
        contentType: options.contentType ?? 'image/png',
      });

    beforeEach(() => {
      vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    it('saves the URL from the storage for the authenticated user only and returns the user without secrets', async () => {
      users[0].passwordHash = 'private-hash';

      const response = await upload().expect(200);

      expect(response.body).toMatchObject({ id: 'self', avatarUrl });
      expect(response.body).not.toHaveProperty('passwordHash');
      expect(avatarStorage.upload).toHaveBeenCalledExactlyOnceWith('self', png);
      expect(users[0].avatarUrl).toBe(avatarUrl);
      expect(users[1].avatarUrl).toBeNull();
      const read = await request(app.getHttpServer()).get('/api/users/me').set('Authorization', auth()).expect(200);
      expect(read.body).toEqual(response.body);
    });

    it.each([
      ['JPEG', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]), 'image/jpeg'],
      ['WebP', Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')]), 'image/webp'],
    ])('accepts a %s image', async (_name, file, contentType) => {
      await upload(file, { contentType }).expect(200);
    });

    it('accepts an image of exactly the size limit', async () => {
      await upload(Buffer.concat([pngSignature, Buffer.alloc(AVATAR_MAX_BYTES - pngSignature.length)])).expect(200);
    });

    it('rejects an image above the size limit with 413 and nothing is stored', async () => {
      await upload(Buffer.concat([pngSignature, Buffer.alloc(AVATAR_MAX_BYTES)])).expect(413);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(users[0].avatarUrl).toBeNull();
    });

    it.each([
      ['a text file labeled as image/png', Buffer.from('<script>alert(1)</script>')],
      ['a GIF labeled as image/png', Buffer.from('GIF89a......')],
      ['an empty file labeled as image/png', Buffer.alloc(0)],
    ])('checks the content, not the label: %s', async (_name, file) => {
      const response = await upload(file).expect(400);

      expect(response.body.message).toMatch(/JPEG, PNG or WebP|Attach an image/);
      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(users[0].avatarUrl).toBeNull();
    });

    it('ignores the declared type of a real image', async () => {
      await upload(png, { contentType: 'text/plain' }).expect(200);
    });

    it('rejects a request without a file', async () => {
      await patchAvatar().expect(400);
      await patchAvatar().field('other', 'value').expect(400);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
    });

    it('rejects a file in another field and more than one file', async () => {
      await upload(png, { field: 'file' }).expect(400);
      await patchAvatar()
        .attach('avatar', png, { filename: 'a.png', contentType: 'image/png' })
        .attach('avatar', png, { filename: 'b.png', contentType: 'image/png' })
        .expect(400);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
    });

    it('answers 503 when the image storage is not configured', async () => {
      avatarStorage.assertConfigured.mockImplementation(() => {
        throw new ServiceUnavailableException('Avatar upload is temporarily unavailable. Please try again later.');
      });

      await upload().expect(503);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
      expect(users[0].avatarUrl).toBeNull();
    });

    it('answers 502 and leaves the current avatar when the storage fails', async () => {
      users[0].avatarUrl = 'https://example.com/old.png';
      avatarStorage.upload.mockRejectedValue(new BadGatewayException('Could not upload your avatar.'));

      await upload().expect(502);

      expect(repository.update).not.toHaveBeenCalled();
      expect(users[0].avatarUrl).toBe('https://example.com/old.png');
    });

    it('requires authorization before reading the body', async () => {
      await request(app.getHttpServer()).patch('/api/users/me/avatar').attach('avatar', png, 'avatar.png').expect(401);

      expect(avatarStorage.upload).not.toHaveBeenCalled();
    });

    it('is not overwritten by a later profile save, which does not send the avatar', async () => {
      await upload().expect(200);

      const response = await request(app.getHttpServer())
        .patch('/api/users/me')
        .set('Authorization', auth())
        .send(profile)
        .expect(200);

      expect(response.body.avatarUrl).toBe(avatarUrl);
    });
  });
});
