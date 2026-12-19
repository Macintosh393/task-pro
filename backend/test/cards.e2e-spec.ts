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

  // Like a database, the mock stores and returns copies, so a change the service makes to a
  // loaded card is only kept if it is saved.
  const copy = (card: Card) => Object.assign(new Card(), card);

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
      if (card.id) {
        const index = cards.findIndex((item) => item.id === card.id);
        expect(index).not.toBe(-1);
        cards[index] = copy(Object.assign(card, { updatedAt: new Date() }));
        return card;
      }
      const saved = Object.assign(card, { id: randomUUID() });
      cards.push(copy(saved));
      return saved;
    },
    findOne: (_entity: typeof Card, options: { where: { id: string; columnId: string }; lock: object }) => {
      expect(options.lock).toEqual({ mode: 'for_no_key_update' });
      const found = cards.find((card) => card.id === options.where.id && card.columnId === options.where.columnId);
      return found ? copy(found) : null;
    },
    find: (
      _entity: typeof Card,
      options: { where: { column: { id: string; board: { id: string; userId: string } } }; order: object },
    ) => {
      const { id, board } = options.where.column;
      expect(options.order).toEqual({ position: 'ASC' });
      return ownsColumn(board.userId, board.id, id) ? cards.map(copy) : [];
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

  describe('PATCH /:cardId', () => {
    const today = () => new Date().toISOString().slice(0, 10);

    async function createCard(changes: Partial<Card> = {}) {
      const response = await request(app.getHttpServer())
        .post(route)
        .auth(token, { type: 'bearer' })
        .send({ ...payload, priority: 'low', deadline: '2099-01-01', ...changes })
        .expect(201);
      return response.body as Card;
    }

    it('changes every sent field and keeps the card in its column and place', async () => {
      const card = await createCard();
      const changes = { title: '  Renamed  ', description: ' New details ', priority: 'high', deadline: '2099-12-31' };
      const response = await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send(changes)
        .expect(200);
      expect(response.body).toMatchObject({
        id: card.id,
        columnId,
        position: card.position,
        title: 'Renamed',
        description: 'New details',
        priority: 'high',
        deadline: '2099-12-31',
      });
      await request(app.getHttpServer())
        .get(route)
        .auth(token, { type: 'bearer' })
        .expect(200)
        .expect(({ body }) => expect(body).toEqual([response.body]));
    });

    it('leaves the fields that were not sent as they are', async () => {
      const card = await createCard();
      const response = await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send({ priority: 'medium' })
        .expect(200);
      expect(response.body).toMatchObject({ ...payload, priority: 'medium', deadline: '2099-01-01' });
    });

    it.each([
      { title: ' ' },
      { title: 'a'.repeat(256) },
      { title: null },
      { description: '' },
      { description: 'with\u0000null' },
      { priority: 'urgent' },
      { deadline: '2026-02-30' },
      { deadline: '2000-01-01' },
      { deadline: null },
      { position: 3 },
      { columnId: randomUUID() },
    ])('rejects invalid input %j and keeps the card', async (changes) => {
      const card = await createCard();
      await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send(changes)
        .expect(400);
      expect(cards[0]).toMatchObject({ ...payload, priority: 'low', deadline: '2099-01-01', position: 0, columnId });
    });

    it('lets an overdue deadline stay but not move to another past date', async () => {
      const card = await createCard({ deadline: today() });
      cards[0].deadline = '2000-01-01';
      await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send({ title: 'Still overdue', deadline: '2000-01-01' })
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ title: 'Still overdue', deadline: '2000-01-01' }));
      await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send({ deadline: '2000-01-02' })
        .expect(400);
      await request(app.getHttpServer())
        .patch(`${route}/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send({ deadline: today() })
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ deadline: today() }));
    });

    it('requires authentication and only lets the board owner edit the card', async () => {
      const card = await createCard();
      const server = request(app.getHttpServer());
      await server.patch(`${route}/${card.id}`).send({ title: 'Anonymous' }).expect(401);
      await server
        .patch(`${route}/${card.id}`)
        .auth(otherToken, { type: 'bearer' })
        .send({ title: 'Other' })
        .expect(404);
      await server
        .patch(`/boards/${randomUUID()}/columns/${columnId}/cards/${card.id}`)
        .auth(token, { type: 'bearer' })
        .send({ title: 'Wrong board' })
        .expect(404);
      await server
        .patch(`${route}/${randomUUID()}`)
        .auth(token, { type: 'bearer' })
        .send({ title: 'Missing' })
        .expect(404);
      await server.patch(`${route}/not-a-uuid`).auth(token, { type: 'bearer' }).send({ title: 'Bad id' }).expect(400);
      expect(cards[0]).toMatchObject({ title: payload.title });
    });
  });
});
