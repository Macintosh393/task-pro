import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

import type { EnvironmentVariables } from '../config/environment-variables.js';
import { HelpService } from './help.service.js';

vi.mock('nodemailer', () => ({ createTransport: vi.fn() }));

const smtpEnv = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_PORT: 587,
  SMTP_USER: 'mailer',
  SMTP_PASSWORD: 'mailer-password',
  SMTP_FROM: 'TaskPro <no-reply@example.com>',
  SUPPORT_EMAIL: 'support@example.com',
};
const userId = '11111111-1111-4111-8111-111111111111';
const dto = { email: 'user@example.com', comment: 'First line\nSecond line' };

describe('HelpService', () => {
  const sendMail = vi.fn();
  let logError: ReturnType<typeof vi.spyOn>;

  const createService = (env: Partial<typeof smtpEnv> = smtpEnv) =>
    new HelpService({
      get: (key: keyof typeof smtpEnv) => env[key],
    } as unknown as ConfigService<EnvironmentVariables, true>);

  beforeEach(() => {
    sendMail.mockReset().mockResolvedValue({});
    vi.mocked(createTransport)
      .mockReset()
      .mockReturnValue({ sendMail } as never);
    logError = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => vi.restoreAllMocks());

  it('emails support, with replies going to the address from the form', async () => {
    await createService().send(userId, dto);

    expect(sendMail).toHaveBeenCalledExactlyOnceWith({
      from: smtpEnv.SMTP_FROM,
      to: smtpEnv.SUPPORT_EMAIL,
      replyTo: { name: '', address: dto.email },
      subject: 'TaskPro: Need help',
      text: `Reply to: ${dto.email}\nAccount ID: ${userId}\n\n${dto.comment}`,
    });
  });

  it('requires STARTTLS when it logs in on a plain port', async () => {
    await createService().send(userId, dto);

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.example.com',
        port: 587,
        secure: false,
        requireTLS: true,
        auth: { user: 'mailer', pass: 'mailer-password' },
      }),
    );
  });

  it('uses TLS from the start on port 465', async () => {
    await createService({ ...smtpEnv, SMTP_PORT: 465 }).send(userId, dto);

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ secure: true, requireTLS: false }));
  });

  it('connects without credentials to a local test server', async () => {
    await createService({ ...smtpEnv, SMTP_USER: '', SMTP_PASSWORD: '' }).send(userId, dto);

    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ auth: undefined, requireTLS: false }));
  });

  it.each([undefined, ''])('answers 503 without connecting when SMTP_HOST is %j', async (SMTP_HOST) => {
    await expect(createService({ SMTP_HOST }).send(userId, dto)).rejects.toThrow(ServiceUnavailableException);

    expect(createTransport).not.toHaveBeenCalled();
  });

  it('answers 503 without leaking the mail server error, which is logged', async () => {
    sendMail.mockRejectedValue(new Error('535 bad credentials for mailer'));

    await expect(createService().send(userId, dto)).rejects.toMatchObject({
      status: 503,
      message: 'Could not send your message. Please try again later.',
    });
    expect(logError).toHaveBeenCalledWith('Help request was not sent', expect.stringContaining('535 bad credentials'));
  });
});
