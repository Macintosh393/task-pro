import { Injectable, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';

import { UsersService } from '../users/users.service.js';
import { JwtService } from '@nestjs/jwt';
import { RegisterDto } from './dto/register.dto.js';
import { User } from '../users/entities/user.entity.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshTokensService } from './refresh-tokens.service.js';
import { TokenPair } from './token-pair.interface.js';
import { LoginResult } from './login-result.interface.js';
import { hashPassword } from '../common/security/hash-password.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly refreshTokensService: RefreshTokensService,
  ) {}

  async register(dto: RegisterDto): Promise<LoginResult> {
    const user = await this.usersService.create({
      username: dto.name.trim(),
      email: dto.email.trim().toLowerCase(),
      passwordHash: await hashPassword(dto.password),
    });

    return this.createSession(user);
  }

  private async createSession(user: User): Promise<LoginResult> {
    const accessToken = await this.jwtService.signAsync({ sub: user.id });
    const refreshToken = await this.refreshTokensService.issue(user.id);

    return { accessToken, refreshToken, user };
  }

  async login(loginDto: LoginDto): Promise<LoginResult> {
    const { email, password } = loginDto;

    // Stored emails are lower-cased on registration, so the lookup must match that.
    const user = await this.usersService.findByEmail(email.trim().toLowerCase());
    if (user === null) {
      throw new UnauthorizedException('Wrong email or password');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Wrong email or password');
    }

    return this.createSession(user);
  }

  async refresh(token: string): Promise<TokenPair> {
    const { userId, token: refreshToken } = await this.refreshTokensService.rotate(token);

    const accessToken = await this.jwtService.signAsync({ sub: userId });

    return { accessToken, refreshToken };
  }

  async logout(token: string): Promise<void> {
    await this.refreshTokensService.revoke(token);
  }
}
