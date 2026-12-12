import 'reflect-metadata';

import { validate } from './environment-variables.js';

const required = {
  NODE_ENV: 'test',
  POSTGRES_HOST: 'localhost',
  POSTGRES_PORT: '5432',
  POSTGRES_USER: 'user',
  POSTGRES_PASSWORD: 'password',
  POSTGRES_DB: 'taskpro',
  JWT_SECRET: 'secret',
  REFRESH_TOKEN_TTL_DAYS: '7',
};
const smtp = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_FROM: 'TaskPro <no-reply@example.com>',
  SUPPORT_EMAIL: 'support@example.com',
};

describe('environment variables', () => {
  it('starts without any email settings', () => {
    expect(validate(required).SMTP_HOST).toBeUndefined();
  });

  it('ignores the other email settings while SMTP_HOST is empty', () => {
    const empty = { SMTP_HOST: '', SMTP_PORT: '', SMTP_USER: '', SMTP_PASSWORD: '', SMTP_FROM: '', SUPPORT_EMAIL: '' };

    expect(() => validate({ ...required, ...empty })).not.toThrow();
  });

  it('accepts a server without a login and defaults to port 587', () => {
    expect(validate({ ...required, ...smtp })).toMatchObject({ ...smtp, SMTP_PORT: 587 });
  });

  it('reads the port as a number', () => {
    expect(validate({ ...required, ...smtp, SMTP_PORT: '465' }).SMTP_PORT).toBe(465);
  });

  it.each([
    ['SMTP_FROM', { SMTP_FROM: '' }],
    ['SMTP_FROM', { SMTP_FROM: 'TaskPro' }],
    ['SUPPORT_EMAIL', { SUPPORT_EMAIL: '' }],
    ['SMTP_PORT', { SMTP_PORT: 'smtp' }],
    ['SMTP_USER', { SMTP_PASSWORD: 'mailer-password' }],
    ['SMTP_PASSWORD', { SMTP_USER: 'mailer' }],
    ['SMTP_PASSWORD', { SMTP_USER: 'mailer', SMTP_PASSWORD: '' }],
  ])('refuses to start with an incomplete email setup: %s %j', (name, override) => {
    expect(() => validate({ ...required, ...smtp, ...override })).toThrow(name);
  });
});
