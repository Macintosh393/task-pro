import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { CardsService } from './cards.service.js';
import { CreateCardDto } from './dto/create-card.dto.js';
import { MoveCardDto } from './dto/move-card.dto.js';
import { Card } from './entities/card.entity.js';

@ApiBearerAuth()
@ApiCookieAuth('accessToken')
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiNotFoundResponse({ description: 'Card or column was not found on a board owned by the current user' })
@ApiBadRequestResponse({ description: 'Invalid UUID or request body' })
@Controller('boards/:boardId/columns/:columnId/cards')
export class CardsController {
  constructor(private readonly cardsService: CardsService) {}

  @Post()
  @ApiCreatedResponse({ type: Card })
  create(
    @CurrentUser('sub') userId: string,
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('columnId', ParseUUIDPipe) columnId: string,
    @Body() dto: CreateCardDto,
  ): Promise<Card> {
    return this.cardsService.create(userId, boardId, columnId, dto);
  }

  @Get()
  @ApiOkResponse({ type: Card, isArray: true, description: 'Cards in stored order' })
  findAll(
    @CurrentUser('sub') userId: string,
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('columnId', ParseUUIDPipe) columnId: string,
  ): Promise<Card[]> {
    return this.cardsService.findAll(userId, boardId, columnId);
  }

  @Patch(':cardId/move')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Card moved to the end of another column on the same board' })
  async move(
    @CurrentUser('sub') userId: string,
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('columnId', ParseUUIDPipe) columnId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
    @Body() dto: MoveCardDto,
  ): Promise<void> {
    await this.cardsService.move(userId, boardId, columnId, cardId, dto.targetColumnId);
  }

  @Delete(':cardId')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Card deleted' })
  async remove(
    @CurrentUser('sub') userId: string,
    @Param('boardId', ParseUUIDPipe) boardId: string,
    @Param('columnId', ParseUUIDPipe) columnId: string,
    @Param('cardId', ParseUUIDPipe) cardId: string,
  ): Promise<void> {
    await this.cardsService.remove(userId, boardId, columnId, cardId);
  }
}
