import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { UpdateThemeDto } from './update-theme.dto.js';

describe('UpdateThemeDto', () => {
  async function fieldsFor(input: Record<string, unknown>) {
    const errors = await validate(plainToInstance(UpdateThemeDto, input));

    return errors.map((error) => error.property);
  }

  it.each(['light', 'dark', 'violet'])('accepts the %s theme', async (theme) => {
    expect(await fieldsFor({ theme })).toEqual([]);
  });

  it.each([
    ['a missing theme', {}],
    ['an unknown theme', { theme: 'blue' }],
    ['a differently cased theme', { theme: 'Dark' }],
    ['an empty theme', { theme: '' }],
    ['a null theme', { theme: null }],
    ['a non-string theme', { theme: 1 }],
  ])('rejects %s', async (_name, input) => {
    expect(await fieldsFor(input)).toEqual(['theme']);
  });
});
