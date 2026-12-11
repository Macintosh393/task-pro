import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateColumnDto } from './update-column.dto.js';

async function check(payload: unknown) {
  const dto = plainToInstance(UpdateColumnDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

  return { dto, fields: errors.map((error) => error.property) };
}

describe('UpdateColumnDto', () => {
  it('accepts a new title and trims it', async () => {
    const { dto, fields } = await check({ title: '  Done  ' });

    expect(fields).toEqual([]);
    expect(dto.title).toBe('Done');
  });

  it.each<[string, unknown]>([
    ['a missing title', {}],
    ['an empty title', { title: '' }],
    ['a whitespace-only title', { title: '   ' }],
    ['a 256-character title', { title: 'a'.repeat(256) }],
    ['a title with a null character', { title: 'To\u0000Do' }],
    ['a null title', { title: null }],
  ])('rejects %s, like creation does', async (_label, payload) => {
    const { fields } = await check(payload);

    expect(fields).toEqual(['title']);
  });

  it.each(['boardId', 'position', 'id'])('rejects an extra "%s" field', async (field) => {
    const { fields } = await check({ title: 'Done', [field]: 'x' });

    expect(fields).toEqual([field]);
  });
});
