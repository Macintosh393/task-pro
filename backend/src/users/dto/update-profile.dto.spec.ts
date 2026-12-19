import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateProfileDto } from './update-profile.dto.js';

describe('UpdateProfileDto', () => {
  const valid = { username: 'Ivetta', email: 'ivetta@example.com' };

  async function fieldsFor(input: Record<string, unknown>) {
    const errors = await validate(plainToInstance(UpdateProfileDto, { ...valid, ...input }));

    return errors.map((error) => error.property);
  }

  it('accepts a profile without a password', async () => {
    expect(await fieldsFor({})).toEqual([]);
  });

  it.each(['12345678', 'NewPassword123!', 'пароль-12345', ' padded password '])(
    'accepts the registration-valid password %j',
    async (password) => {
      expect(await fieldsFor({ password })).toEqual([]);
    },
  );

  it.each([
    ['a too short password', 'short'],
    ['an empty password', ''],
    ['a null password', null],
    ['a non-string password', 12345678],
    ['a password over 72 bytes', 'a'.repeat(73)],
    ['a password over 72 bytes in UTF-8 but under 72 characters', 'я'.repeat(37)],
  ])('rejects %s', async (_name, password) => {
    expect(await fieldsFor({ password })).toEqual(['password']);
  });

  it('accepts a password of exactly 72 bytes', async () => {
    expect(await fieldsFor({ password: 'a'.repeat(72) })).toEqual([]);
  });
});
