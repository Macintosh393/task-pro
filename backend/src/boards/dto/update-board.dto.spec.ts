import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { BOARD_BACKGROUNDS, BOARD_ICONS } from '../board-options.js';
import { UpdateBoardDto } from './update-board.dto.js';

async function check(payload: unknown) {
  const dto = plainToInstance(UpdateBoardDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

  return { dto, fields: errors.map((error) => error.property) };
}

describe('UpdateBoardDto', () => {
  describe('valid input', () => {
    it('accepts an empty body (nothing to change)', async () => {
      const { fields } = await check({});

      expect(fields).toEqual([]);
    });

    it.each([
      ['a title only', { title: 'Roadmap' }],
      ['an icon only', { icon: 'star' }],
      ['a background only', { background: 'bg-07' }],
      ['all three fields', { title: 'Roadmap', icon: 'hexagon', background: 'none' }],
    ])('accepts %s', async (_label, payload) => {
      const { fields } = await check(payload);

      expect(fields).toEqual([]);
    });

    it.each([...BOARD_ICONS])('accepts icon "%s"', async (icon) => {
      const { fields } = await check({ icon });

      expect(fields).toEqual([]);
    });

    it.each([...BOARD_BACKGROUNDS])('accepts background "%s"', async (background) => {
      const { fields } = await check({ background });

      expect(fields).toEqual([]);
    });

    it('trims the title and measures the length after trimming', async () => {
      const { dto, fields } = await check({ title: `  ${'a'.repeat(255)}  ` });

      expect(fields).toEqual([]);
      expect(dto.title).toHaveLength(255);
    });

    it('accepts 255 code points that include variation selectors', async () => {
      const { fields } = await check({ title: `${'❤️'.repeat(127)}a` });

      expect(fields).toEqual([]);
    });

    it('leaves omitted fields undefined', async () => {
      const { dto } = await check({ title: 'Roadmap' });

      expect(dto.icon).toBeUndefined();
      expect(dto.background).toBeUndefined();
    });
  });

  describe('invalid title', () => {
    it.each([
      ['empty string', ''],
      ['whitespace only', '     '],
      ['256 characters', 'a'.repeat(256)],
      ['containing a null character', 'Road\u0000map'],
      ['200 emoji with variation selectors (400 code points)', '❤️'.repeat(200)],
      ['a number', 123],
      ['an array', ['x']],
      ['null', null],
    ])('rejects a title that is %s', async (_label, title) => {
      const { fields } = await check({ title });

      expect(fields).toContain('title');
    });
  });

  describe('invalid icon and background', () => {
    it.each([
      ['empty string', ''],
      ['unknown id', 'rocket'],
      ['wrong case', 'Star'],
      ['null', null],
    ])('rejects an icon that is %s', async (_label, icon) => {
      const { fields } = await check({ icon });

      expect(fields).toContain('icon');
    });

    it.each([
      ['out of range', 'bg-16'],
      ['wrong case', 'BG-01'],
      ['a number', 0],
      ['null', null],
    ])('rejects a background that is %s', async (_label, background) => {
      const { fields } = await check({ background });

      expect(fields).toContain('background');
    });
  });

  describe('unexpected fields', () => {
    it.each(['userId', 'id', 'iconId', 'backgroundId', 'createdAt', 'updatedAt'])(
      'rejects the extra field "%s"',
      async (field) => {
        const { fields } = await check({ title: 'Board', [field]: 'x' });

        expect(fields).toContain(field);
      },
    );
  });
});
