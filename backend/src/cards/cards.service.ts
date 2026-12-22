import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { BoardColumn } from '../columns/entities/column.entity.js';
import { CreateCardDto } from './dto/create-card.dto.js';
import { Card } from './entities/card.entity.js';

@Injectable()
export class CardsService {
  constructor(private readonly dataSource: DataSource) {}

  async create(userId: string, boardId: string, columnId: string, dto: CreateCardDto): Promise<Card> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const column = await this.findOwnedColumn(manager, userId, boardId, columnId, true);
      const today = new Date().toISOString().slice(0, 10);
      const deadline = dto.deadline ?? today;

      if (deadline < today) {
        throw new BadRequestException('deadline must be today or later (UTC)');
      }

      const lastPosition = await manager.maximum(Card, 'position', { columnId: column.id });
      const card = manager.create(Card, {
        columnId: column.id,
        title: dto.title,
        description: dto.description,
        priority: dto.priority ?? 'none',
        deadline,
        position: (lastPosition ?? -1) + 1,
      });

      return manager.save(card);
    });
  }

  async findAll(userId: string, boardId: string, columnId: string): Promise<Card[]> {
    const manager = this.dataSource.manager;
    const cards = await manager.find(Card, {
      where: { column: { id: columnId, board: { id: boardId, userId } } },
      order: { position: 'ASC' },
    });

    if (cards.length === 0) {
      await this.findOwnedColumn(manager, userId, boardId, columnId);
    }

    return cards;
  }

  async remove(userId: string, boardId: string, columnId: string, cardId: string): Promise<void> {
    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const column = await this.findOwnedColumn(manager, userId, boardId, columnId, true);
      const result = await manager.delete(Card, { id: cardId, columnId: column.id });
      if (!result.affected) throw new NotFoundException('Card not found');
    });
  }

  async move(userId: string, boardId: string, columnId: string, cardId: string, targetColumnId: string): Promise<void> {
    const sourceId = columnId.toLowerCase();
    const destinationId = targetColumnId.toLowerCase();
    if (sourceId === destinationId) {
      throw new BadRequestException('Choose a different column');
    }

    await this.dataSource.transaction('READ COMMITTED', async (manager) => {
      for (const id of [sourceId, destinationId].sort()) {
        await this.findOwnedColumn(manager, userId, boardId, id, true);
      }
      const lastPosition = await manager.maximum(Card, 'position', { columnId: destinationId });
      const result = await manager.update(
        Card,
        { id: cardId, columnId: sourceId },
        { columnId: destinationId, position: (lastPosition ?? -1) + 1 },
      );
      if (!result.affected) throw new NotFoundException('Card not found');
    });
  }

  private async findOwnedColumn(
    manager: EntityManager,
    userId: string,
    boardId: string,
    columnId: string,
    lock = false,
  ): Promise<BoardColumn> {
    const query = manager
      .createQueryBuilder(BoardColumn, 'board_column')
      .innerJoin('board_column.board', 'board')
      .where('board_column.id = :columnId AND board.id = :boardId AND board.userId = :userId', {
        columnId,
        boardId,
        userId,
      });

    if (lock) {
      query.setLock('for_no_key_update', undefined, ['board_column']);
    }

    const column = await query.getOne();
    if (!column) {
      throw new NotFoundException('Column not found');
    }

    return column;
  }
}
