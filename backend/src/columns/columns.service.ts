import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { BoardsService } from '../boards/boards.service.js';
import { CreateColumnDto } from './dto/create-column.dto.js';
import { UpdateColumnDto } from './dto/update-column.dto.js';
import { BoardColumn } from './entities/column.entity.js';

@Injectable()
export class ColumnsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly boardsService: BoardsService,
  ) {}

  async create(userId: string, boardId: string, dto: CreateColumnDto): Promise<BoardColumn> {
    // READ COMMITTED is load-bearing: each statement takes a fresh snapshot, so the INSERT
    // below sees the columns committed by whoever held the board lock before us. Under
    // REPEATABLE READ it would read the snapshot taken before the lock was granted.
    return this.dataSource.transaction('READ COMMITTED', async (manager) => {
      // The row lock serializes column creation per board, so two concurrent requests
      // cannot both read the same max position. FOR NO KEY UPDATE does not block the
      // FK checks (KEY SHARE) of inserts into other tables that reference the board.
      const board = await this.boardsService.findOneOwnedOrFail(userId, boardId, {
        manager,
        lock: { mode: 'for_no_key_update' },
      });

      const nextPosition = manager
        .createQueryBuilder(BoardColumn, 'existing')
        .select('COALESCE(MAX(existing.position) + 1, 0)')
        .where('existing.boardId = :boardId');

      // The position is computed inside the INSERT, saving a round trip while the board is locked.
      // `board.id` comes from the database, so the response carries the canonical lower-case uuid
      // even when the path used upper case.
      const { raw } = await manager
        .createQueryBuilder()
        .insert()
        .into(BoardColumn)
        .values({ boardId: board.id, title: dto.title, position: () => `(${nextPosition.getQuery()})` })
        .setParameter('boardId', board.id)
        .returning('*')
        .execute();

      return manager.create(BoardColumn, (raw as Partial<BoardColumn>[])[0]);
    });
  }

  async findAllByBoard(userId: string, boardId: string): Promise<BoardColumn[]> {
    // Ownership is part of the query, so a non-empty board costs a single round trip.
    const columns = await this.dataSource.manager.find(BoardColumn, {
      where: { board: { id: boardId, userId } },
      order: { position: 'ASC' },
    });

    if (columns.length === 0) {
      // Tells an empty board apart from a missing or foreign one. Checked after the read,
      // so a board deleted in between answers 404 rather than [].
      await this.boardsService.findOneOwnedOrFail(userId, boardId);
    }

    return columns;
  }

  async update(userId: string, boardId: string, columnId: string, dto: UpdateColumnDto): Promise<BoardColumn> {
    // A missing or foreign board answers "Board not found", as the other column routes do.
    const board = await this.boardsService.findOneOwnedOrFail(userId, boardId);

    // Scoped to the board that was just checked, so a column of another board, even one of the
    // same user, is never renamed through this path. No lock is needed: ownership of a board
    // never changes, and a board deleted in between takes its columns with it (ON DELETE
    // CASCADE), so the UPDATE then matches nothing and answers 404.
    const { raw } = await this.dataSource.manager
      .createQueryBuilder()
      .update(BoardColumn)
      .set({ title: dto.title })
      .where({ id: columnId, boardId: board.id })
      .returning('*')
      .execute();

    const [row] = raw as Partial<BoardColumn>[];

    if (row === undefined) {
      throw new NotFoundException('Column not found');
    }

    return this.dataSource.manager.create(BoardColumn, row);
  }

  async remove(userId: string, boardId: string, columnId: string): Promise<void> {
    // A missing or foreign board answers "Board not found", as the other column routes do.
    const board = await this.boardsService.findOneOwnedOrFail(userId, boardId);

    // Scoped to the board that was just checked, so a column of another board, even one of the
    // same user, is never deleted through this path. The column's cards go with it through
    // their foreign key (ON DELETE CASCADE). The other columns keep their positions: the gap
    // left behind does not change their order, and new columns still go after the highest one.
    const { affected } = await this.dataSource.manager.delete(BoardColumn, { id: columnId, boardId: board.id });

    if (!affected) {
      throw new NotFoundException('Column not found');
    }
  }
}
