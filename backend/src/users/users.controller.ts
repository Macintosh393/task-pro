import { Body, Controller, Get, Patch, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { UpdateProfileDto } from './dto/update-profile.dto.js';
import { UpdateThemeDto } from './dto/update-theme.dto.js';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCookieAuth,
  ApiOkResponse,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { User } from './entities/user.entity.js';
import { UsersService } from './users.service.js';
import { AVATAR_MAX_BYTES } from './avatar-image.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';

/** The part of a multer memory-storage file that is used here. */
interface UploadedImage {
  buffer: Buffer;
}

@ApiBearerAuth()
@ApiCookieAuth('accessToken')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me')
  @ApiOkResponse({ type: User })
  @ApiBadRequestResponse({ description: 'Invalid username, email or password' })
  @ApiConflictResponse({ description: 'Email is already registered' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required' })
  async updateProfile(@CurrentUser('sub') userId: string, @Body() dto: UpdateProfileDto): Promise<User> {
    return this.usersService.updateProfile(userId, dto);
  }

  @Patch('me/theme')
  @ApiOkResponse({ type: User, description: 'The user with the new theme' })
  @ApiBadRequestResponse({ description: 'The theme is not one of light, dark or violet' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required' })
  async updateTheme(@CurrentUser('sub') userId: string, @Body() dto: UpdateThemeDto): Promise<User> {
    return this.usersService.updateTheme(userId, dto.theme);
  }

  @Patch('me/avatar')
  // Memory storage (the multer default) and a hard size limit: a larger body is cut off, not buffered.
  @UseInterceptors(FileInterceptor('avatar', { limits: { fileSize: AVATAR_MAX_BYTES, files: 1, fields: 0 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['avatar'],
      properties: {
        avatar: { type: 'string', format: 'binary', description: 'JPEG, PNG or WebP image, up to 5 MB' },
      },
    },
  })
  @ApiOkResponse({ type: User, description: 'The user with the new avatarUrl' })
  @ApiBadRequestResponse({ description: 'The "avatar" file is missing or is not a JPEG, PNG or WebP image' })
  @ApiUnauthorizedResponse({ description: 'Authentication is required' })
  @ApiPayloadTooLargeResponse({ description: 'The image is larger than 5 MB' })
  @ApiBadGatewayResponse({ description: 'The image storage rejected the upload' })
  @ApiServiceUnavailableResponse({ description: 'Image storage is not configured' })
  async updateAvatar(
    @CurrentUser('sub') userId: string,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<User> {
    return this.usersService.updateAvatar(userId, file?.buffer);
  }

  @Get('me')
  @ApiOkResponse({ type: User })
  @ApiUnauthorizedResponse({ description: 'Authentication is required' })
  async me(@CurrentUser('sub') userId: string): Promise<User> {
    return this.usersService.findByIdOrFail(userId);
  }
}
