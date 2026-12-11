import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { QueryFailedError, Repository, type EntityManager } from 'typeorm';

import { BoardsService } from './boards.service.js';
import { Board } from './entities/board.entity.js';
import { CreateBoardDto } from './dto/create-board.dto.js';
import { UpdateBoardDto } from './dto/update-board.dto.js';

describe('BoardsService', () => {
  let service: BoardsService;
  let repository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };

  const userId = '11111111-1111-4111-8111-111111111111';
  const boardId = '22222222-2222-4222-8222-222222222222';

  const dto = (data: Partial<CreateBoardDto>): CreateBoardDto => Object.assign(new CreateBoardDto(), data);

  beforeEach(() => {
    repository = {
      create: vi.fn((data: Partial<Board>) => ({ ...data }) as Board),
      save: vi.fn((board: Board) => Promise.resolve({ ...board, id: boardId })),
      find: vi.fn(),
      findOne: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };

    service = new BoardsService(repository as unknown as Repository<Board>);
  });

  describe('create()', () => {
    it('stores the board for the user passed in, with the provided values', async () => {
      const result = await service.create(userId, dto({ title: 'Roadmap', icon: 'star', background: 'bg-07' }));

      expect(repository.create).toHaveBeenCalledWith({
        userId,
        title: 'Roadmap',
        icon: 'star',
        background: 'bg-07',
      });
      expect(repository.save).toHaveBeenCalledOnce();
      expect(result).toMatchObject({ id: boardId, userId, title: 'Roadmap', icon: 'star', background: 'bg-07' });
    });

    it('defaults to the first icon and no background when omitted', async () => {
      await service.create(userId, dto({ title: 'Roadmap' }));

      expect(repository.create).toHaveBeenCalledWith({
        userId,
        title: 'Roadmap',
        icon: 'project',
        background: 'none',
      });
    });

    it('defaults only the omitted field', async () => {
      await service.create(userId, dto({ title: 'Roadmap', icon: 'hexagon' }));

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ icon: 'hexagon', background: 'none' }));

      repository.create.mockClear();
      await service.create(userId, dto({ title: 'Roadmap', background: 'bg-15' }));

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ icon: 'project', background: 'bg-15' }));
    });

    it('always uses the session user as owner, even if the dto carries an owner-like field', async () => {
      const tampered = Object.assign(dto({ title: 'Roadmap' }), { userId: 'someone-else' });

      await service.create(userId, tampered);

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ userId }));
    });

    it('turns a foreign key violation (user no longer exists) into 401', async () => {
      const driverError = Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
      repository.save.mockRejectedValue(new QueryFailedError('INSERT', [], driverError));

      await expect(service.create(userId, dto({ title: 'Roadmap' }))).rejects.toThrow(UnauthorizedException);
    });

    it('rethrows other database errors unchanged', async () => {
      const driverError = Object.assign(new Error('connection lost'), { code: '08006' });
      const failure = new QueryFailedError('INSERT', [], driverError);
      repository.save.mockRejectedValue(failure);

      await expect(service.create(userId, dto({ title: 'Roadmap' }))).rejects.toBe(failure);
    });

    it('rethrows non-database errors unchanged', async () => {
      const failure = new Error('boom');
      repository.save.mockRejectedValue(failure);

      await expect(service.create(userId, dto({ title: 'Roadmap' }))).rejects.toBe(failure);
    });
  });

  describe('findAllByUser()', () => {
    it('queries only the given user, oldest first with id as a tiebreaker', async () => {
      repository.find.mockResolvedValue([]);

      await service.findAllByUser(userId);

      expect(repository.find).toHaveBeenCalledWith({
        where: { userId },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
    });

    it('returns an empty array when the user has no boards', async () => {
      repository.find.mockResolvedValue([]);

      await expect(service.findAllByUser(userId)).resolves.toEqual([]);
    });

    it('returns the repository result in the given order', async () => {
      const boards = [{ id: 'a' }, { id: 'b' }] as Board[];
      repository.find.mockResolvedValue(boards);

      await expect(service.findAllByUser(userId)).resolves.toBe(boards);
    });
  });

  describe('findOneOwnedOrFail()', () => {
    it('scopes the lookup by both board id and owner in a single query', async () => {
      repository.findOne.mockResolvedValue({ id: boardId, userId } as Board);

      await service.findOneOwnedOrFail(userId, boardId);

      expect(repository.findOne).toHaveBeenCalledOnce();
      expect(repository.findOne).toHaveBeenCalledWith({ where: { id: boardId, userId } });
    });

    it('runs through the given manager and takes the requested lock', async () => {
      const transactional = { findOne: vi.fn().mockResolvedValue({ id: boardId, userId } as Board) };
      const manager = { getRepository: vi.fn(() => transactional) };

      await service.findOneOwnedOrFail(userId, boardId, {
        manager: manager as unknown as EntityManager,
        lock: { mode: 'for_no_key_update' },
      });

      expect(manager.getRepository).toHaveBeenCalledWith(Board);
      expect(transactional.findOne).toHaveBeenCalledWith({
        where: { id: boardId, userId },
        lock: { mode: 'for_no_key_update' },
      });
      expect(repository.findOne).not.toHaveBeenCalled();
    });

    it('returns the board when it belongs to the user', async () => {
      const board = { id: boardId, userId } as Board;
      repository.findOne.mockResolvedValue(board);

      await expect(service.findOneOwnedOrFail(userId, boardId)).resolves.toBe(board);
    });

    it('throws NotFoundException when nothing matches (unknown or someone else’s board)', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.findOneOwnedOrFail(userId, boardId)).rejects.toThrow(NotFoundException);
    });

    it('does not reveal the requested id or owner in the error message', async () => {
      repository.findOne.mockResolvedValue(null);

      const error: unknown = await service.findOneOwnedOrFail(userId, boardId).then(
        () => null,
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(NotFoundException);
      const message = (error as NotFoundException).message;
      expect(message).toBe('Board not found');
      expect(message).not.toContain(boardId);
      expect(message).not.toContain(userId);
    });
  });

  describe('update()', () => {
    const update = (data: Partial<UpdateBoardDto>): UpdateBoardDto => Object.assign(new UpdateBoardDto(), data);
    const stored = { id: boardId, userId, title: 'Renamed', icon: 'star', background: 'bg-02' } as Board;

    beforeEach(() => {
      repository.update.mockResolvedValue({ affected: 1 });
      repository.findOne.mockResolvedValue(stored);
    });

    it('updates only the sent fields, scoped by board id and owner', async () => {
      await service.update(userId, boardId, update({ title: 'Renamed' }));

      expect(repository.update).toHaveBeenCalledExactlyOnceWith({ id: boardId, userId }, { title: 'Renamed' });
    });

    it('sends every field when all three are present', async () => {
      await service.update(userId, boardId, update({ title: 'Renamed', icon: 'star', background: 'bg-02' }));

      expect(repository.update).toHaveBeenCalledWith(
        { id: boardId, userId },
        { title: 'Renamed', icon: 'star', background: 'bg-02' },
      );
    });

    it('ignores fields that are present on the dto but undefined', async () => {
      await service.update(userId, boardId, update({ icon: 'star', title: undefined, background: undefined }));

      expect(repository.update).toHaveBeenCalledWith({ id: boardId, userId }, { icon: 'star' });
    });

    it('returns the board as stored after the update', async () => {
      await expect(service.update(userId, boardId, update({ title: 'Renamed' }))).resolves.toBe(stored);
      expect(repository.findOne).toHaveBeenCalledWith({ where: { id: boardId, userId } });
    });

    it('never writes the owner, even if the dto carries an owner-like field', async () => {
      const tampered = Object.assign(update({ title: 'Renamed' }), { userId: 'someone-else' });

      await service.update(userId, boardId, tampered);

      expect(repository.update).toHaveBeenCalledWith({ id: boardId, userId }, { title: 'Renamed' });
    });

    it('throws NotFoundException without reading when no own board matched', async () => {
      repository.update.mockResolvedValue({ affected: 0 });

      await expect(service.update(userId, boardId, update({ title: 'Renamed' }))).rejects.toThrow(
        new NotFoundException('Board not found'),
      );
      expect(repository.findOne).not.toHaveBeenCalled();
    });

    it('with nothing to change, skips the UPDATE but still checks ownership', async () => {
      await expect(service.update(userId, boardId, update({}))).resolves.toBe(stored);
      expect(repository.update).not.toHaveBeenCalled();

      repository.findOne.mockResolvedValue(null);
      await expect(service.update(userId, boardId, update({}))).rejects.toThrow(NotFoundException);
    });

    it('answers 404 when the board disappears between the update and the read', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(service.update(userId, boardId, update({ title: 'Renamed' }))).rejects.toThrow(NotFoundException);
    });

    it('rethrows database errors unchanged', async () => {
      const failure = new QueryFailedError('UPDATE', [], new Error('connection lost'));
      repository.update.mockRejectedValue(failure);

      await expect(service.update(userId, boardId, update({ title: 'Renamed' }))).rejects.toBe(failure);
    });
  });

  describe('remove()', () => {
    it('deletes with a single query scoped by board id and owner', async () => {
      repository.delete.mockResolvedValue({ affected: 1, raw: [] });

      await expect(service.remove(userId, boardId)).resolves.toBeUndefined();

      expect(repository.delete).toHaveBeenCalledExactlyOnceWith({ id: boardId, userId });
      expect(repository.findOne).not.toHaveBeenCalled();
    });

    it.each([0, null, undefined])(
      'throws NotFoundException when no own board matched (affected = %s)',
      async (affected) => {
        repository.delete.mockResolvedValue({ affected, raw: [] });

        const error: unknown = await service.remove(userId, boardId).then(
          () => null,
          (e: unknown) => e,
        );

        expect(error).toBeInstanceOf(NotFoundException);
        expect((error as NotFoundException).message).toBe('Board not found');
      },
    );

    it('rethrows database errors unchanged', async () => {
      const failure = new QueryFailedError('DELETE', [], new Error('connection lost'));
      repository.delete.mockRejectedValue(failure);

      await expect(service.remove(userId, boardId)).rejects.toBe(failure);
    });
  });
});
