import { randomUUID } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';

import { JwtAuthGuard } from '../src/auth/jwt-auth.guard.js';
import { CardsController } from '../src/cards/cards.controller.js';
import { CardsService } from '../src/cards/cards.service.js';
import { Card } from '../src/cards/entities/card.entity.js';
import { createGlobalPipes } from '../src/common/pipes/create-global-pipes.js';

describe('Cards API', () => {
  const ownerId = randomUUID();
  const boardId = randomUUID();
  const columnId = randomUUID();
  const route = `/boards/${boardId}/columns/${columnId}/cards`;
  const payload = { title: 'First card', description: 'Task details' };
  const cards: Card[] = [];
  let app: INestApplication<App>;
  let token: string;
  let otherToken: string;

  const ownsColumn = (owner: string, board: string, column: string) =>
    owner === ownerId && board === boardId && column === columnId;

  const manager = {
    createQueryBuilder: () => {
      const query = {
        innerJoin: () => query,
        setLock: () => query,
        where: (_condition: string, scope: { userId: string; boardId: string; columnId: string }) => ({
          ...query,
          getOne: () => (ownsColumn(scope.userId, scope.boardId, scope.columnId) ? { id: columnId } : null),
        }),
      };
      return query;
    },
    maximum: () => cards.at(-1)?.position ?? null,
    create: (_entity: typeof Card, values: Partial<Card>) => Object.assign(new Card(), values),
    save: (card: Card) => {
      const saved = Object.assign(card, { id: randomUUID() });
      cards.push(saved);
      return saved;
    },
    delete: (_entity: typeof Card, where: { id: string; columnId: string }) => {
      const index = cards.findIndex((card) => card.id === where.id && card.columnId === where.columnId);
      if (index < 0) return { affected: 0 };
      cards.splice(index, 1);
      return { affected: 1 };
    },
    find: (
      _entity: typeof Card,
      options: { where: { column: { id: string; board: { id: string; userId: string } } }; order: object },
    ) => {
      const { id, board } = options.where.column;
      expect(options.order).toEqual({ position: 'ASC' });
      return ownsColumn(board.userId, board.id, id) ? cards : [];
    },
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'cards-test-secret' })],
      controllers: [CardsController],
      providers: [
        CardsService,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        {
          provide: DataSource,
          useValue: { manager, transaction: (_level: string, run: (value: typeof manager) => unknown) => run(manager) },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(...createGlobalPipes());
    await app.init();
    const jwt = module.get(JwtService);
    token = jwt.sign({ sub: ownerId });
    otherToken = jwt.sign({ sub: randomUUID() });
  });

  beforeEach(() => {
    cards.length = 0;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns an empty column, then lists saved cards in order', async () => {
    const server = request(app.getHttpServer());
    await server.get(route).auth(token, { type: 'bearer' }).expect(200, []);
    const beforeCreate = new Date().toISOString().slice(0, 10);
    const first = await server.post(route).auth(token, { type: 'bearer' }).send(payload).expect(201);
    const afterCreate = new Date().toISOString().slice(0, 10);
    expect([beforeCreate, afterCreate]).toContain(first.body.deadline);
    expect(first.body).toMatchObject({ ...payload, priority: 'none', position: 0, columnId });
    const second = await server
      .post(route)
      .auth(token, { type: 'bearer' })
      .send({ ...payload, title: 'Next card', priority: 'high', deadline: '2099-12-31' })
      .expect(201);
    expect(second.body).toMatchObject({ title: 'Next card', position: 1, priority: 'high', deadline: '2099-12-31' });
    await server.get(route).auth(token, { type: 'bearer' }).expect(200, [first.body, second.body]);
  });

  it.each([
    { title: ' ' },
    { description: '' },
    { priority: 'urgent' },
    { deadline: '2026-02-30' },
    { deadline: '2000-01-01' },
  ])('rejects invalid input %j', async (changes) => {
    await request(app.getHttpServer())
      .post(route)
      .auth(token, { type: 'bearer' })
      .send({ ...payload, ...changes })
      .expect(400);
    expect(cards).toHaveLength(0);
  });

  it('requires authentication and scopes reads and writes to the owner and board', async () => {
    const server = request(app.getHttpServer());
    await server.get(route).expect(401);
    await server.post(route).auth(token, { type: 'bearer' }).send(payload).expect(201);
    await server.get(route).auth(otherToken, { type: 'bearer' }).expect(404);
    await server.post(route).auth(otherToken, { type: 'bearer' }).send(payload).expect(404);
    await server.get(`/boards/${randomUUID()}/columns/${columnId}/cards`).auth(token, { type: 'bearer' }).expect(404);
    expect(cards).toHaveLength(1);
  });

  it('deletes only the requested card for the board owner', async () => {
    const server = request(app.getHttpServer());
    const first = await server.post(route).auth(token, { type: 'bearer' }).send(payload).expect(201);
    const second = await server.post(route).auth(token, { type: 'bearer' }).send(payload).expect(201);
    const firstPath = `${route}/${first.body.id}`;
    const secondPath = `${route}/${second.body.id}`;
    await server.delete(firstPath).expect(401);
    await server.delete(firstPath).auth(otherToken, { type: 'bearer' }).expect(404);
    await server.delete(`${route}/invalid`).auth(token, { type: 'bearer' }).expect(400);
    await server.get(route).auth(token, { type: 'bearer' }).expect(200, [first.body, second.body]);
    await server.delete(firstPath).auth(token, { type: 'bearer' }).expect(204, '');
    await server.delete(firstPath).auth(token, { type: 'bearer' }).expect(404);
    await server.get(route).auth(token, { type: 'bearer' }).expect(200, [second.body]);
    await server.delete(secondPath).auth(token, { type: 'bearer' }).expect(204, '');
    await server.get(route).auth(token, { type: 'bearer' }).expect(200, []);
  });
});
