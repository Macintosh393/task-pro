import { randomUUID } from 'node:crypto';
import { createServer, type AddressInfo, type Server } from 'node:net';

import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types.js';

import { JwtAuthGuard } from '../src/auth/jwt-auth.guard.js';
import { createGlobalPipes } from '../src/common/pipes/create-global-pipes.js';
import { HelpController } from '../src/help/help.controller.js';
import { HelpService } from '../src/help/help.service.js';

const JWT_SECRET = 'test-secret';

/** Just enough SMTP to receive a message locally; nothing leaves the machine. */
async function startMailServer() {
  const state = { messages: [] as { recipients: string[]; data: string }[], rejectRecipients: false };

  const server = createServer((socket) => {
    let buffer = '';
    let data: string | null = null;
    let recipients: string[] = [];
    const reply = (line: string) => socket.write(`${line}\r\n`);

    socket.setEncoding('utf8');
    socket.on('error', () => undefined);
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\r\n'); end !== -1; end = buffer.indexOf('\r\n')) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);

        if (data !== null) {
          if (line === '.') {
            state.messages.push({ recipients, data });
            data = null;
            recipients = [];
            reply('250 Accepted');
          } else {
            data += `${line}\n`;
          }
        } else if (/^RCPT TO/i.test(line)) {
          recipients.push(/<(.*)>/.exec(line)?.[1] ?? '');
          reply(state.rejectRecipients ? '550 Mailbox unavailable' : '250 OK');
        } else if (/^DATA/i.test(line)) {
          data = '';
          reply('354 Send the message');
        } else if (/^STARTTLS/i.test(line)) {
          reply('502 Not implemented');
        } else if (/^QUIT/i.test(line)) {
          reply('221 Bye');
          socket.end();
        } else {
          reply('250 OK');
        }
      }
    });
    reply('220 test ESMTP');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return { server, state, port: (server.address() as AddressInfo).port };
}

const stop = (server: Server) => new Promise((resolve) => server.close(resolve));

describe('HelpController (e2e)', () => {
  let app: INestApplication<App>;
  let mail: Awaited<ReturnType<typeof startMailServer>>;
  let env: Record<string, unknown>;

  const userId = randomUUID();
  const body = { email: 'user@example.com', comment: 'The board does not open.\nPlease help.' };
  const send = (payload: object = body) =>
    request(app.getHttpServer())
      .post('/api/help-requests')
      .set({ Authorization: `Bearer ${app.get(JwtService).sign({ sub: userId })}` })
      .send(payload);

  beforeEach(async () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    mail = await startMailServer();
    env = {
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: mail.port,
      SMTP_FROM: 'TaskPro <no-reply@example.com>',
      SUPPORT_EMAIL: 'support@example.com',
    };

    const module = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: JWT_SECRET, signOptions: { expiresIn: '15m' } })],
      controllers: [HelpController],
      providers: [
        HelpService,
        { provide: ConfigService, useValue: { get: (key: string) => env[key] } },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();

    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    app.useGlobalPipes(...createGlobalPipes());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await stop(mail.server);
    vi.restoreAllMocks();
  });

  it('delivers the request to the support address only', async () => {
    const response = await send().expect(204);

    expect(response.body).toEqual({});
    expect(mail.state.messages).toHaveLength(1);
    const [{ recipients, data }] = mail.state.messages;
    expect(recipients).toEqual(['support@example.com']);
    expect(data).toContain('From: TaskPro <no-reply@example.com>');
    expect(data).toContain('To: support@example.com');
    expect(data).toContain('Reply-To: user@example.com');
    expect(data).toContain(`Account ID: ${userId}`);
    expect(data).toContain(body.comment);
  });

  it('delivers Cyrillic text and emoji intact', async () => {
    const comment = 'Не відкривається дошка 😀\n' + 'Допоможіть, будь ласка. '.repeat(20).trim();
    await send({ ...body, comment }).expect(204);

    const [{ data }] = mail.state.messages;
    expect(data).toContain('Content-Transfer-Encoding: base64');
    const encoded = data.slice(data.indexOf('\n\n') + 2);
    const text = Buffer.from(encoded, 'base64').toString('utf8').replaceAll('\r\n', '\n');
    expect(text).toContain(comment);
  });

  it('requires authentication', async () => {
    await request(app.getHttpServer()).post('/api/help-requests').send(body).expect(401);

    expect(mail.state.messages).toEqual([]);
  });

  it.each([
    ['an empty body', {}],
    ['an invalid email', { ...body, email: 'user' }],
    ['a blank comment', { ...body, comment: '  ' }],
    ['a recipient chosen by the client', { ...body, to: 'other@example.com' }],
  ])('rejects %s without sending', async (_, payload) => {
    await send(payload).expect(400);

    expect(mail.state.messages).toEqual([]);
  });

  it('explains an invalid email in words fit for the form', async () => {
    const response = await send({ ...body, email: 'user@mail-.com' }).expect(400);

    expect(response.body).toMatchObject({ message: ['Please enter a valid email address'] });
  });

  it('answers 503 when the mail server refuses the message', async () => {
    mail.state.rejectRecipients = true;

    const response = await send().expect(503);

    expect(response.body).toMatchObject({ message: 'Could not send your message. Please try again later.' });
  });

  it('answers 503 when the mail server is down', async () => {
    const { server, port } = await startMailServer();
    await stop(server);
    env.SMTP_PORT = port;

    await send().expect(503);
  });

  it('answers 503 when email is not configured', async () => {
    env.SMTP_HOST = undefined;

    await send().expect(503);
  });

  it('never sends the password to a server without STARTTLS', async () => {
    Object.assign(env, { SMTP_USER: 'mailer', SMTP_PASSWORD: 'mailer-password' });

    await send().expect(503);

    expect(mail.state.messages).toEqual([]);
  });
});
