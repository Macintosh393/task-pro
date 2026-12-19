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

  describe('avatar storage', () => {
    const cloudinary = { CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key', CLOUDINARY_API_SECRET: 'secret' };

    it('starts without any avatar storage settings', () => {
      expect(validate(required).CLOUDINARY_CLOUD_NAME).toBeUndefined();
    });

    it('ignores empty avatar storage settings', () => {
      const empty = { CLOUDINARY_CLOUD_NAME: '', CLOUDINARY_API_KEY: '', CLOUDINARY_API_SECRET: '' };

      expect(() => validate({ ...required, ...empty })).not.toThrow();
    });

    it('accepts a complete setup', () => {
      expect(validate({ ...required, ...cloudinary })).toMatchObject(cloudinary);
    });

    it.each(Object.keys(cloudinary))('refuses to start when only %s is missing or empty', (name) => {
      expect(() => validate({ ...required, ...cloudinary, [name]: '' })).toThrow(name);
      expect(() => validate({ ...required, ...cloudinary, [name]: undefined })).toThrow(name);
    });

    it.each(Object.keys(cloudinary))('refuses to start when only %s is set', (name) => {
      const message = (() => {
        try {
          validate({ ...required, [name]: 'value' });
        } catch (error) {
          return (error as Error).message;
        }
        return '';
      })();

      for (const other of Object.keys(cloudinary).filter((key) => key !== name)) {
        expect(message).toContain(other);
      }
    });
  });
});
