import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { CreateHelpRequestDto } from './dto/create-help-request.dto.js';
import { HelpService } from './help.service.js';

@ApiBearerAuth()
@ApiCookieAuth('accessToken')
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@Controller('help-requests')
export class HelpController {
  constructor(private readonly helpService: HelpService) {}

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The mail server accepted the request' })
  @ApiBadRequestResponse({ description: 'Invalid email or comment' })
  @ApiServiceUnavailableResponse({ description: 'Email is not configured or could not be sent' })
  async create(@CurrentUser('sub') userId: string, @Body() dto: CreateHelpRequestDto): Promise<void> {
    await this.helpService.send(userId, dto);
  }
}
