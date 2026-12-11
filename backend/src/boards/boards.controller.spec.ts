import { NotFoundException } from '@nestjs/common';

import { BoardsController } from './boards.controller.js';
import type { BoardsService } from './boards.service.js';
import { CreateBoardDto } from './dto/create-board.dto.js';
import { UpdateBoardDto } from './dto/update-board.dto.js';
import type { Board } from './entities/board.entity.js';

describe('BoardsController', () => {
  let controller: BoardsController;
  let boardsService: {
    create: ReturnType<typeof vi.fn>;
    findAllByUser: ReturnType<typeof vi.fn>;
    findOneOwnedOrFail: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const boardId = '22222222-2222-4222-8222-222222222222';
  const board = { id: boardId, userId, title: 'Roadmap', icon: 'project', background: 'none' } as Board;

  beforeEach(() => {
    boardsService = {
      create: vi.fn(),
      findAllByUser: vi.fn(),
      findOneOwnedOrFail: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
    };

    controller = new BoardsController(boardsService as unknown as BoardsService);
  });

  it('create() passes the session user id and the dto to the service', async () => {
    const dto = Object.assign(new CreateBoardDto(), { title: 'Roadmap' });
    boardsService.create.mockResolvedValue(board);

    const result = await controller.create(userId, dto);

    expect(boardsService.create).toHaveBeenCalledWith(userId, dto);
    expect(result).toBe(board);
  });

  it('findAll() lists boards of the session user only', async () => {
    boardsService.findAllByUser.mockResolvedValue([board]);

    const result = await controller.findAll(userId);

    expect(boardsService.findAllByUser).toHaveBeenCalledWith(userId);
    expect(result).toEqual([board]);
  });

  it('findOne() looks the board up by session user and path id', async () => {
    boardsService.findOneOwnedOrFail.mockResolvedValue(board);

    const result = await controller.findOne(userId, boardId);

    expect(boardsService.findOneOwnedOrFail).toHaveBeenCalledWith(userId, boardId);
    expect(result).toBe(board);
  });

  it('findOne() propagates NotFoundException', async () => {
    boardsService.findOneOwnedOrFail.mockRejectedValue(new NotFoundException('Board not found'));

    await expect(controller.findOne(userId, boardId)).rejects.toThrow(NotFoundException);
  });

  it('update() passes the session user, the path id and the dto to the service', async () => {
    const dto = Object.assign(new UpdateBoardDto(), { title: 'Renamed' });
    boardsService.update.mockResolvedValue(board);

    const result = await controller.update(userId, boardId, dto);

    expect(boardsService.update).toHaveBeenCalledWith(userId, boardId, dto);
    expect(result).toBe(board);
  });

  it('update() propagates NotFoundException', async () => {
    boardsService.update.mockRejectedValue(new NotFoundException('Board not found'));

    await expect(controller.update(userId, boardId, new UpdateBoardDto())).rejects.toThrow(NotFoundException);
  });

  it('remove() deletes by session user and path id and returns nothing', async () => {
    boardsService.remove.mockResolvedValue(undefined);

    await expect(controller.remove(userId, boardId)).resolves.toBeUndefined();

    expect(boardsService.remove).toHaveBeenCalledWith(userId, boardId);
  });

  it('remove() propagates NotFoundException', async () => {
    boardsService.remove.mockRejectedValue(new NotFoundException('Board not found'));

    await expect(controller.remove(userId, boardId)).rejects.toThrow(NotFoundException);
  });
});
