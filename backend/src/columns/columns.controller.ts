import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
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
import { ColumnsService } from './columns.service.js';
import { CreateColumnDto } from './dto/create-column.dto.js';
import { UpdateColumnDto } from './dto/update-column.dto.js';
import { BoardColumn } from './entities/column.entity.js';

@ApiBearerAuth()
@ApiCookieAuth('accessToken')
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiNotFoundResponse({ description: 'Board does not exist or belongs to another user' })
@Controller('boards/:boardId/columns')
export class ColumnsController {
  constructor(private readonly columnsService: ColumnsService) {}

  @Post()
  @ApiCreatedResponse({ type: BoardColumn, description: 'The new column, placed after the existing ones' })
  @ApiBadRequestResponse({ description: 'Invalid title or board id is not a UUID' })
  create(
    @CurrentUser('sub') userId: string,
    @Param('boardId', new ParseUUIDPipe()) boardId: string,
    @Body() dto: CreateColumnDto,
  ): Promise<BoardColumn> {
    return this.columnsService.create(userId, boardId, dto);
  }

  @Get()
  @ApiOkResponse({ type: BoardColumn, isArray: true, description: 'Columns of the board in their stored order' })
  @ApiBadRequestResponse({ description: 'Board id is not a UUID' })
  findAll(
    @CurrentUser('sub') userId: string,
    @Param('boardId', new ParseUUIDPipe()) boardId: string,
  ): Promise<BoardColumn[]> {
    return this.columnsService.findAllByBoard(userId, boardId);
  }

  @Patch(':columnId')
  @ApiOkResponse({ type: BoardColumn, description: 'The renamed column; its place on the board does not change' })
  @ApiBadRequestResponse({ description: 'Invalid title, or board or column id is not a UUID' })
  @ApiNotFoundResponse({
    description: 'Board does not exist or belongs to another user, or the column is not on this board',
  })
  update(
    @CurrentUser('sub') userId: string,
    @Param('boardId', new ParseUUIDPipe()) boardId: string,
    @Param('columnId', new ParseUUIDPipe()) columnId: string,
    @Body() dto: UpdateColumnDto,
  ): Promise<BoardColumn> {
    return this.columnsService.update(userId, boardId, columnId, dto);
  }

  @Delete(':columnId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse({ description: 'The column and its cards are deleted; other columns keep their order' })
  @ApiBadRequestResponse({ description: 'Board or column id is not a UUID' })
  @ApiNotFoundResponse({
    description: 'Board does not exist or belongs to another user, or the column is not on this board',
  })
  remove(
    @CurrentUser('sub') userId: string,
    @Param('boardId', new ParseUUIDPipe()) boardId: string,
    @Param('columnId', new ParseUUIDPipe()) columnId: string,
  ): Promise<void> {
    return this.columnsService.remove(userId, boardId, columnId);
  }
}
