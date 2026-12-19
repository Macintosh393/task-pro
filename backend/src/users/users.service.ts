import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { User } from './entities/user.entity.js';
import { QueryFailedError, Repository } from 'typeorm';
import { hashPassword } from '../common/security/hash-password.js';
import { isSupportedAvatarImage } from './avatar-image.js';
import { AvatarStorageService } from './avatar-storage.service.js';
import type { Theme } from './theme.js';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly avatarStorage: AvatarStorageService,
  ) {}

  async create(data: Pick<User, 'username' | 'email' | 'passwordHash'>): Promise<User> {
    if (await this.findByEmail(data.email)) {
      throw new ConflictException('Email is already registered');
    }

    try {
      return await this.usersRepository.save(this.usersRepository.create(data));
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { username } });
  }

  /**
   * Updates name and email and, when `password` is given, replaces the password hash.
   * Existing sessions are left unchanged: what to do with the user's other sessions after a password
   * change is a team decision that issue #33 does not make, so no session policy is invented here.
   */
  async updateProfile(id: string, data: Pick<User, 'username' | 'email'> & { password?: string }): Promise<User> {
    const user = await this.findByIdOrFail(id);
    const email = data.email.trim().toLowerCase();
    const existing = await this.findByEmail(email);
    if (existing && existing.id !== id) {
      throw new ConflictException('Email is already registered');
    }
    const passwordHash = data.password === undefined ? undefined : await hashPassword(data.password);
    try {
      await this.usersRepository.update(id, {
        username: data.username.trim(),
        email,
        ...(passwordHash === undefined ? {} : { passwordHash }),
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Email is already registered');
      }
      throw error;
    }
    return this.findByIdOrFail(user.id);
  }

  /** Stores the selected theme; the value is validated by `UpdateThemeDto`. Other fields stay untouched. */
  async updateTheme(id: string, theme: Theme): Promise<User> {
    await this.findByIdOrFail(id);
    await this.usersRepository.update(id, { theme });

    return this.findByIdOrFail(id);
  }

  /**
   * Replaces the user's avatar with the uploaded image. The database is written only after the storage
   * accepted the image, so a failed upload leaves the current avatar untouched.
   */
  async updateAvatar(id: string, image: Buffer | undefined): Promise<User> {
    this.avatarStorage.assertConfigured();
    if (!image || image.length === 0) {
      throw new BadRequestException('Attach an image in the "avatar" field');
    }
    if (!isSupportedAvatarImage(image)) {
      throw new BadRequestException('The avatar must be a JPEG, PNG or WebP image');
    }
    await this.findByIdOrFail(id);

    const avatarUrl = await this.avatarStorage.upload(id, image);
    await this.usersRepository.update(id, { avatarUrl });

    return this.findByIdOrFail(id);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  async findByIdOrFail(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });

    if (user === null) {
      throw new NotFoundException(`User with id: ${id} not found`);
    }

    return user;
  }
}
