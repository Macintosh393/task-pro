import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import { BoardColumn } from '../columns/entities/column.entity.js';
import { CreateCardDto } from './dto/create-card.dto.js';
import { UpdateCardDto } from './dto/update-card.dto.js';
import { Card } from './entities/card.entity.js';

@Injectable()
export class CardsService {
  constructor(private readonly dataSource: DataSource) {}

  async create(userId: string, boardId: string, columnId: string, dto: CreateCardDto): Promise<Card> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      const column = await this.findOwnedColumn(manager, userId, boardId, columnId, true);
      const today = utcToday();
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

  async update(userId: string, boardId: string, columnId: string, cardId: string, dto: UpdateCardDto): Promise<Card> {
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // Ownership first: a card of another user's board answers 404 like a missing one.
      const column = await this.findOwnedColumn(manager, userId, boardId, columnId);
      // The row lock keeps a concurrent delete from removing the card between this read and
      // the save below, which would otherwise insert it again.
      const card = await manager.findOne(Card, {
        where: { id: cardId, columnId: column.id },
        lock: { mode: 'for_no_key_update' },
      });
      if (!card) {
        throw new NotFoundException('Card not found');
      }

      // Like creation, a new deadline cannot be in the past. An overdue deadline sent back
      // unchanged is kept, so the other fields of an overdue card can still be edited.
      if (dto.deadline !== undefined && dto.deadline !== card.deadline && dto.deadline < utcToday()) {
        throw new BadRequestException('deadline must be today or later (UTC)');
      }

      // Only the fields the client sent; the others keep their stored values.
      if (dto.title !== undefined) card.title = dto.title;
      if (dto.description !== undefined) card.description = dto.description;
      if (dto.priority !== undefined) card.priority = dto.priority;
      if (dto.deadline !== undefined) card.deadline = dto.deadline;

      return manager.save(card);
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

function utcToday(): string {
  return new Date().toISOString().slice(0, 10);
}
