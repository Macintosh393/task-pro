import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateHelpRequestDto, HELP_COMMENT_MAX_LENGTH } from './create-help-request.dto.js';

async function check(payload: unknown) {
  const dto = plainToInstance(CreateHelpRequestDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

  return { dto, fields: errors.map((error) => error.property) };
}

const email = 'user@example.com';
const comment = 'I cannot log in';

describe('CreateHelpRequestDto', () => {
  it('trims the fields and keeps line breaks inside the comment', async () => {
    const { dto, fields } = await check({ email: ` ${email} `, comment: '\n first line\nsecond line  ' });

    expect(fields).toEqual([]);
    expect(dto).toEqual({ email, comment: 'first line\nsecond line' });
  });

  it.each([
    undefined,
    null,
    '',
    'user',
    'user@',
    'a@example.com, b@example.com',
    'a@example.com\r\nBcc: b@example.com',
    ['a@example.com'],
  ])('rejects email %j', async (value) => {
    const { fields } = await check({ email: value, comment });

    expect(fields).toEqual(['email']);
  });

  it.each([undefined, null, '', '  \n ', 5, ['text'], 'null \0 character'])('rejects comment %j', async (value) => {
    const { fields } = await check({ email, comment: value });

    expect(fields).toEqual(['comment']);
  });

  it('limits the comment length in code points', async () => {
    expect((await check({ email, comment: '😀'.repeat(HELP_COMMENT_MAX_LENGTH) })).fields).toEqual([]);
    expect((await check({ email, comment: 'a'.repeat(HELP_COMMENT_MAX_LENGTH + 1) })).fields).toEqual(['comment']);
  });

  it('rejects extra fields such as a recipient', async () => {
    const { fields } = await check({ email, comment, to: 'other@example.com' });

    expect(fields).toEqual(['to']);
  });
});
